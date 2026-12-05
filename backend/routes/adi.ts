import { Router, Request, Response } from 'express';
import { getGeminiApiKey, getGeminiClient, parseGeminiError } from '../lib/gemini.ts';
import { createRateLimiter, requireAuth } from '../middleware/auth.ts';

export const adiRouter = Router();

adiRouter.use(requireAuth);
adiRouter.use(createRateLimiter(30, 60_000));

interface GroundingSource {
  title: string;
  uri: string;
}

const ALLOWED_CATEGORIES = new Set([
  'Audio',
  'Video',
  'Lighting',
  'Rigging & Power',
  'Staging & Truss',
  'Cables & Comms',
  'Packages & Bundles',
]);

let cachedAdiToken: { token: string; expiresAt: number } | null = null;

function isSafeExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '[::1]' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function sanitizePublicUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function extractGroundingSources(response: any): GroundingSource[] {
  const chunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];

  for (const chunk of chunks) {
    const uri = sanitizePublicUrl(chunk?.web?.uri);
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    const title =
      typeof chunk?.web?.title === 'string' && chunk.web.title.trim()
        ? chunk.web.title.trim()
        : new URL(uri).hostname;
    sources.push({ title, uri });
  }
  return sources;
}

function extractJsonBlock(rawText: string): any {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return null;

  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const arrStart = candidate.indexOf('[');
    const arrEnd = candidate.lastIndexOf(']');
    if (arrStart !== -1 && arrEnd > arrStart) {
      try {
        return JSON.parse(candidate.slice(arrStart, arrEnd + 1));
      } catch {
        // ignore
      }
    }
    const objStart = candidate.indexOf('{');
    const objEnd = candidate.lastIndexOf('}');
    if (objStart !== -1 && objEnd > objStart) {
      try {
        return JSON.parse(candidate.slice(objStart, objEnd + 1));
      } catch {
        // ignore
      }
    }
    return null;
  }
}

async function getAdiPartnerAccessToken(baseUrl: string): Promise<string | null> {
  const clientId = process.env.ADI_GLOBAL_CLIENT_ID?.trim();
  const clientSecret = process.env.ADI_GLOBAL_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;

  if (cachedAdiToken && Date.now() < cachedAdiToken.expiresAt - 30_000) {
    return cachedAdiToken.token;
  }

  const tokenUrl = `${baseUrl.replace(/\/+$/, '')}/oauth/token`;
  if (!isSafeExternalHttpsUrl(tokenUrl)) return null;

  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    throw new Error(`ADI Partner OAuth returned HTTP ${res.status}`);
  }
  const data: any = await res.json();
  if (typeof data?.access_token === 'string' && data.access_token) {
    const expiresInSec = Number(data.expires_in) || 3600;
    cachedAdiToken = {
      token: data.access_token,
      expiresAt: Date.now() + expiresInSec * 1000,
    };
    return cachedAdiToken.token;
  }
  return null;
}

async function queryAdiPartnerApi(
  query: string,
  branchZip: string
): Promise<{ items: any[]; used: boolean; note?: string }> {
  const baseUrl = process.env.ADI_GLOBAL_API_BASE_URL?.trim();
  const apiKey = process.env.ADI_GLOBAL_API_KEY?.trim();
  const hasOAuth = Boolean(process.env.ADI_GLOBAL_CLIENT_ID?.trim() && process.env.ADI_GLOBAL_CLIENT_SECRET?.trim());

  if (!baseUrl || (!apiKey && !hasOAuth)) {
    return { items: [], used: false };
  }

  if (!isSafeExternalHttpsUrl(baseUrl)) {
    return {
      items: [],
      used: false,
      note: 'ADI_GLOBAL_API_BASE_URL must be a public HTTPS URL.',
    };
  }

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (apiKey) headers['x-api-key'] = apiKey;
    if (process.env.ADI_GLOBAL_ACCOUNT_NUMBER?.trim()) {
      headers['x-adi-account'] = process.env.ADI_GLOBAL_ACCOUNT_NUMBER.trim();
    }
    const token = await getAdiPartnerAccessToken(baseUrl);
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const searchUrl = new URL(`${baseUrl.replace(/\/+$/, '')}/v1/products/search`);
    searchUrl.searchParams.set('q', query);
    if (branchZip) searchUrl.searchParams.set('zip', branchZip);

    const response = await fetch(searchUrl.toString(), {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      return {
        items: [],
        used: false,
        note: `ADI Partner API responded with HTTP ${response.status}; supplemented with Search Grounding.`,
      };
    }

    const payload: any = await response.json();
    const rawList = Array.isArray(payload?.items)
      ? payload.items
      : Array.isArray(payload?.products)
      ? payload.products
      : [];

    const mapped = rawList.slice(0, 8).map((p: any) => ({
      adiPartNumber: String(p.adiPartNumber || p.partNumber || p.sku || '').slice(0, 64),
      manufacturerSku: String(p.manufacturerSku || p.mfrPartNumber || p.model || '').slice(0, 64),
      brand: String(p.brand || p.manufacturer || 'ADI Partner'),
      name: String(p.name || p.description || 'Catalog Item').slice(0, 200),
      category: ALLOWED_CATEGORIES.has(p.category) ? p.category : 'Audio',
      subcategory: String(p.subcategory || 'Pro AV Hardware'),
      description: String(p.longDescription || p.description || '').slice(0, 400),
      estimatedUnitCost: Math.max(0, Number(p.unitPrice || p.dealerPrice || p.price || 0)),
      suggestedDayRate: Math.max(25, Math.round((Number(p.unitPrice || p.price || 500)) * 0.08)),
      powerWatts: Number(p.powerWatts || 0),
      weightLbs: Number(p.weightLbs || 0),
      availabilityStatus: String(p.stockStatus || p.availability || 'Check Branch Stock'),
      sourceMode: 'adi-partner-api',
      productUrl: sanitizePublicUrl(p.productUrl || p.url),
    }));

    return { items: mapped, used: mapped.length > 0 };
  } catch (err: any) {
    return {
      items: [],
      used: false,
      note: `ADI Partner API unreachable (${err?.message || 'network error'}); using Search Grounding.`,
    };
  }
}

adiRouter.get('/status', (_req: Request, res: Response) => {
  const baseUrl = process.env.ADI_GLOBAL_API_BASE_URL?.trim();
  const hasCreds = Boolean(
    process.env.ADI_GLOBAL_API_KEY?.trim() ||
      (process.env.ADI_GLOBAL_CLIENT_ID?.trim() && process.env.ADI_GLOBAL_CLIENT_SECRET?.trim())
  );
  const acct = process.env.ADI_GLOBAL_ACCOUNT_NUMBER?.trim();
  const maskedAccount =
    acct && acct.length > 4 ? `••••${acct.slice(-4)}` : acct ? 'Configured' : null;

  res.json({
    adiPartnerApiConfigured: Boolean(baseUrl && hasCreds),
    searchGroundingConfigured: Boolean(getGeminiApiKey()),
    groundingModel: 'gemini-4-hydrogen',
    maskedAccount,
  });
});

adiRouter.post('/search', async (req: Request, res: Response) => {
  try {
    const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    const categoryHint = typeof req.body?.category === 'string' ? req.body.category.trim() : 'All';
    const branchZip = typeof req.body?.branchZip === 'string' ? req.body.branchZip.trim().slice(0, 12) : '94107';

    if (!rawQuery || rawQuery.length < 2) {
      return res.status(400).json({ error: 'Search query must be at least 2 characters.' });
    }
    const ai = getGeminiClient();

    const partnerResult = await queryAdiPartnerApi(rawQuery, branchZip);

    const prompt = `Search ADI Global Distribution (adiglobaldistribution.com) and official manufacturer specifications for Pro AV / Commercial AV products matching: "${rawQuery}"${
      categoryHint && categoryHint !== 'All' ? ` (focus category: ${categoryHint})` : ''
    }, shipping near ZIP ${branchZip}.

Return ONLY valid JSON (no prose outside the JSON) with this exact structure:
{
  "summary": "1-2 sentence summary of ADI Global availability and catalog matches found via search",
  "items": [
    {
      "adiPartNumber": "exact ADI part number or SKU if found, otherwise manufacturer code",
      "manufacturerSku": "OEM manufacturer model / part number",
      "brand": "Manufacturer brand name",
      "name": "Full commercial product title",
      "category": "One of: Audio | Video | Lighting | Rigging & Power | Staging & Truss | Cables & Comms | Packages & Bundles",
      "subcategory": "Short subcategory e.g. Wireless Microphones, DSP Matrix, Display Mounts, Coax Cabling",
      "description": "Concise technical summary from datasheet / ADI listing (max 220 chars)",
      "estimatedUnitCost": 0,
      "suggestedDayRate": 0,
      "powerWatts": 0,
      "weightLbs": 0,
      "availabilityStatus": "e.g. In Stock / ADI Distribution / Check Branch Stock / Special Order",
      "productUrl": "Direct HTTPS URL from search if available"
    }
  ]
}

Rules:
- Provide 3 to 6 accurate, real commercial AV / security / networking / pro-audio catalog products from search results.
- estimatedUnitCost should be realistic US wholesale/MSRP USD unit price found from search.
- suggestedDayRate should be realistic live-event daily rental rate (roughly 8%-12% of replacement cost, minimum 15).
- Always use numeric numbers (not strings) for estimatedUnitCost, suggestedDayRate, powerWatts, weightLbs.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const groundingSources = extractGroundingSources(response);
    const parsed = extractJsonBlock(response.text || '');
    const groundedItemsRaw = Array.isArray(parsed?.items) ? parsed.items : [];

    const groundedItems = groundedItemsRaw.slice(0, 8).map((item: any, idx: number) => {
      const unitCost = Math.max(0, Number(item.estimatedUnitCost) || 0);
      const dayRate = Math.max(
        10,
        Number(item.suggestedDayRate) || Math.round((unitCost || 300) * 0.08)
      );
      return {
        adiPartNumber: String(item.adiPartNumber || item.manufacturerSku || `ADI-${idx + 1}`).slice(0, 64),
        manufacturerSku: String(item.manufacturerSku || item.adiPartNumber || `OEM-${idx + 1}`).slice(0, 64),
        brand: String(item.brand || 'Pro AV OEM').slice(0, 64),
        name: String(item.name || rawQuery).slice(0, 200),
        category: ALLOWED_CATEGORIES.has(item.category) ? item.category : 'Audio',
        subcategory: String(item.subcategory || 'Pro AV Hardware').slice(0, 80),
        description: String(item.description || '').slice(0, 320),
        estimatedUnitCost: Math.round(unitCost * 100) / 100,
        suggestedDayRate: Math.round(dayRate),
        powerWatts: Math.max(0, Math.round(Number(item.powerWatts) || 0)),
        weightLbs: Math.max(0, Math.round((Number(item.weightLbs) || 0) * 10) / 10),
        availabilityStatus: String(item.availabilityStatus || 'Verified via ADI / Web Search').slice(0, 64),
        sourceMode: 'google-search-grounded' as const,
        productUrl: sanitizePublicUrl(item.productUrl) || groundingSources[0]?.uri,
      };
    });

    const mergedItems =
      partnerResult.items.length > 0
        ? [...partnerResult.items, ...groundedItems]
        : groundedItems;

    return res.json({
      items: mergedItems,
      groundingSources,
      searchSummary:
        typeof parsed?.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim()
          : `Found ${mergedItems.length} catalog matches grounded with Google Search (${'gemini-4-hydrogen'}).`,
      partnerApiUsed: partnerResult.used,
      partnerApiNote: partnerResult.note || null,
      model: 'gemini-4-hydrogen',
    });
  } catch (error: any) {
    const parsedErr = parseGeminiError(error, 'Failed to search ADI Global catalog.');
    if (parsedErr.status >= 500) {
      console.error('ADI catalog search error:', parsedErr.message);
    } else {
      console.warn(`ADI catalog search rejected (${parsedErr.status}):`, parsedErr.message);
    }
    return res.status(parsedErr.status).json({
      error: parsedErr.message,
    });
  }
});

adiRouter.post('/verify-item', async (req: Request, res: Response) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const sku = typeof req.body?.sku === 'string' ? req.body.sku.trim() : '';
    const model = typeof req.body?.model === 'string' ? req.body.model.trim() : '';

    if (!name && !sku && !model) {
      return res.status(400).json({ error: 'Provide an item name, SKU, or model to verify.' });
    }
    const ai = getGeminiClient();

    const prompt = `Verify current commercial Pro AV distributor pricing (ADI Global Distribution / authorized dealers) and technical specifications for:
Product Name: "${name}"
Model / OEM Code: "${model}"
SKU / Part #: "${sku}"

Return ONLY valid JSON:
{
  "verifiedName": "Official product name",
  "adiPartNumber": "ADI Global or OEM part number",
  "estimatedReplacementCost": 0,
  "suggestedDayRate": 0,
  "powerWatts": 0,
  "weightLbs": 0,
  "lifecycleStatus": "Active Production | Limited Stock | Discontinued / Legacy",
  "technicalNotes": "2-sentence summary of verified specs, rack/rigging footprint, or replacement notice"
}`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const groundingSources = extractGroundingSources(response);
    const parsed = extractJsonBlock(response.text || '');

    return res.json({
      verification: {
        verifiedName: String(parsed?.verifiedName || name || model),
        adiPartNumber: String(parsed?.adiPartNumber || sku || model),
        estimatedReplacementCost: Math.max(0, Number(parsed?.estimatedReplacementCost) || 0),
        suggestedDayRate: Math.max(0, Number(parsed?.suggestedDayRate) || 0),
        powerWatts: Math.max(0, Math.round(Number(parsed?.powerWatts) || 0)),
        weightLbs: Math.max(0, Math.round((Number(parsed?.weightLbs) || 0) * 10) / 10),
        lifecycleStatus: String(parsed?.lifecycleStatus || 'Active Production'),
        technicalNotes: String(
          parsed?.technicalNotes ||
            (response.text ? response.text.slice(0, 320) : 'Verified via Google Search grounding.')
        ),
      },
      groundingSources,
      model: 'gemini-4-hydrogen',
    });
  } catch (error: any) {
    const parsedErr = parseGeminiError(error, 'Failed to verify item specifications.');
    if (parsedErr.status >= 500) {
      console.error('ADI spec verification error:', parsedErr.message);
    } else {
      console.warn(`ADI spec verification rejected (${parsedErr.status}):`, parsedErr.message);
    }
    return res.status(parsedErr.status).json({
      error: parsedErr.message,
    });
  }
});
