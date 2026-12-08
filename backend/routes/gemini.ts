import { Router, Request, Response } from 'express';
import { Type } from '@google/genai';
import { getDecisionsClient, getGeminiClient, parseGeminiError } from '../lib/gemini.ts';
import {
  createOpenRouterChatCompletion,
  isOpenRouterModel,
  normalizeMessagesForOpenRouter,
  streamOpenRouterChatCompletion,
} from '../lib/openrouter.ts';
import { createRateLimiter, requireAuth } from '../middleware/auth.ts';

export const geminiRouter = Router();

geminiRouter.use(requireAuth);
geminiRouter.use(createRateLimiter(30, 60_000));

const VALID_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-4-argon',
  'gemini-4-neon',
  'gemini-4-carbon',
];

const BINARY_RFP_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const TEXT_RFP_MIMES = new Set([
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'text/html',
]);

const VALID_CATEGORIES = new Set([
  'Audio',
  'Video',
  'Lighting',
  'Rigging & Power',
  'Staging & Truss',
  'Cables & Comms',
  'Packages & Bundles',
]);

const VALID_CREW_ROLES = new Set([
  'A1 Audio Lead',
  'A2 Audio Assistant',
  'V1 Video Lead / Switcher',
  'V2 Video Tech / Projection',
  'L1 Lighting Designer / Board Op',
  'L2 Lighting Tech',
  'Rigging Lead',
  'Stage Manager',
  'General AV Tech',
  'Production Manager',
  'Logistics & Truck Driver',
]);

interface ChatMessage {
  role: 'user' | 'model';
  content: string;
}

interface GroundingSource {
  title: string;
  uri: string;
}

function extractGroundingSources(candidateContainer: any): GroundingSource[] {
  const chunks = candidateContainer?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    if (typeof uri !== 'string') continue;
    try {
      const parsed = new URL(uri);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
      const safeUri = parsed.toString();
      if (seen.has(safeUri)) continue;
      seen.add(safeUri);
      sources.push({
        title:
          typeof chunk?.web?.title === 'string' && chunk.web.title.trim()
            ? chunk.web.title.trim()
            : parsed.hostname,
        uri: safeUri,
      });
    } catch {
      // ignore invalid URLs
    }
  }
  return sources;
}

function normalizeIsoDate(raw: unknown, fallbackDaysAhead: number): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().split('T')[0];
    }
  }
  return new Date(Date.now() + fallbackDaysAhead * 86400000).toISOString().split('T')[0];
}

geminiRouter.post('/chat', async (req: Request, res: Response) => {
  try {
    const {
      messages,
      model: requestedModel,
      systemInstruction,
      stream,
      useSearchGrounding,
    } = req.body;

    if (!Array.isArray(messages) || messages.length === 0) {
      return res
        .status(400)
        .json({ error: 'Messages array is required with at least one message' });
    }

    if (!useSearchGrounding && isOpenRouterModel(requestedModel)) {
      const openRouterMessages = normalizeMessagesForOpenRouter(messages, systemInstruction);
      const siteUrl =
        typeof req.headers.origin === 'string' && /^https?:\/\//i.test(req.headers.origin)
          ? req.headers.origin
          : undefined;

      if (stream) {
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders?.();

        try {
          await streamOpenRouterChatCompletion(
            {
              model: requestedModel.trim(),
              messages: openRouterMessages,
              siteUrl,
              siteTitle: 'StageGrid AV',
            },
            (chunkText) => {
              res.write(`data: ${JSON.stringify({ text: chunkText })}\n\n`);
            }
          );
          res.write('data: [DONE]\n\n');
          res.end();
        } catch (streamErr: any) {
          const message = streamErr?.message || 'Error streaming response from OpenRouter';
          res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
          res.end();
        }
        return;
      }

      const result = await createOpenRouterChatCompletion({
        model: requestedModel.trim(),
        messages: openRouterMessages,
        siteUrl,
        siteTitle: 'StageGrid AV',
      });

      return res.json({
        text: result.text,
        model: result.model,
        provider: 'openrouter',
        usage: result.usage,
        sources: [],
      });
    }

    // Normalize model name (strip "models/" prefix if provided)
    let selectedModel = (requestedModel || 'gemini-4-hydrogen').replace(/^models\//, '').trim();
    if (!VALID_MODELS.includes(selectedModel)) {
      selectedModel = 'gemini-4-hydrogen';
    }
    if (useSearchGrounding) {
      selectedModel = 'gemini-4-hydrogen';
    }

    // Convert client messages to Gemini contents format
    const contents = messages.map((m: ChatMessage) => ({
      role: m.role === 'model' ? 'model' : 'user',
      parts: [{ text: m.content || '' }],
    }));

    const config: Record<string, any> = {};
    if (
      systemInstruction &&
      typeof systemInstruction === 'string' &&
      systemInstruction.trim().length > 0
    ) {
      config.systemInstruction = systemInstruction.trim();
    }
    if (useSearchGrounding) {
      config.tools = [{ googleSearch: {} }];
    }

    // Handle Streaming response if client requested SSE
    const ai = getGeminiClient();

    if (stream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      try {
        const streamResponse = await ai.models.generateContentStream({
          model: selectedModel,
          contents,
          config,
        });

        const collectedSources = new Map<string, GroundingSource>();

        for await (const chunk of streamResponse) {
          const chunkText = chunk.text || '';
          if (chunkText) {
            res.write(`data: ${JSON.stringify({ text: chunkText })}\n\n`);
          }
          const chunkSources = extractGroundingSources(chunk);
          for (const src of chunkSources) {
            collectedSources.set(src.uri, src);
          }
        }

        if (collectedSources.size > 0) {
          res.write(
            `data: ${JSON.stringify({ sources: Array.from(collectedSources.values()) })}\n\n`
          );
        }

        res.write('data: [DONE]\n\n');
        res.end();
      } catch (streamErr: any) {
        const parsedErr = parseGeminiError(streamErr, 'Error streaming response from Gemini');
        if (parsedErr.status >= 500) {
          console.error('Gemini streaming error:', parsedErr.message);
        } else {
          console.warn(`Gemini streaming rejected (${parsedErr.status}):`, parsedErr.message);
        }
        res.write(`data: ${JSON.stringify({ error: parsedErr.message })}\n\n`);
        res.end();
      }
      return;
    }

    // Standard non-streaming generateContent
    const response = await ai.models.generateContent({
      model: selectedModel,
      contents,
      config,
    });

    return res.json({
      text: response.text || '',
      model: selectedModel,
      sources: extractGroundingSources(response),
    });
  } catch (error: any) {
    const parsedErr = parseGeminiError(error, 'Internal server error while processing Gemini chat');
    if (parsedErr.status >= 500) {
      console.error('Gemini Chat endpoint error:', parsedErr.message);
    } else {
      console.warn(`Gemini Chat rejected (${parsedErr.status}):`, parsedErr.message);
    }

    return res.status(parsedErr.status).json({
      error: parsedErr.message,
      details: parsedErr.details,
    });
  }
});

geminiRouter.post('/rfp-proposal', async (req: Request, res: Response) => {
  try {
    const ai = getGeminiClient();

    const {
      fileName,
      mimeType,
      fileBase64,
      rfpText,
      additionalNotes,
      companySettings,
      inventoryCatalog,
      staffRoster,
    } = req.body || {};

    const hasFile = typeof fileBase64 === 'string' && fileBase64.trim().length > 0;
    const hasText = typeof rfpText === 'string' && rfpText.trim().length > 0;

    if (!hasFile && !hasText) {
      return res.status(400).json({
        error: 'Upload an RFP file (PDF, TXT, MD, CSV, PNG/JPG) or paste RFP text to analyze.',
      });
    }

    const parts: any[] = [];
    let resolvedFileName = typeof fileName === 'string' && fileName.trim() ? fileName.trim() : 'Pasted RFP Scope';

    if (hasFile) {
      const normalizedMime = typeof mimeType === 'string' ? mimeType.trim().toLowerCase() : '';
      const rawBase64 = fileBase64.includes('base64,')
        ? fileBase64.split('base64,').pop() || ''
        : fileBase64.trim();

      if (!rawBase64 || rawBase64.length > 15_000_000) {
        return res.status(400).json({
          error: 'Uploaded RFP file is empty or exceeds the 11 MB raw size limit.',
        });
      }

      if (BINARY_RFP_MIMES.has(normalizedMime)) {
        parts.push({
          inlineData: {
            mimeType: normalizedMime,
            data: rawBase64,
          },
        });
      } else if (TEXT_RFP_MIMES.has(normalizedMime)) {
        const decodedText = Buffer.from(rawBase64, 'base64').toString('utf-8').slice(0, 120_000);
        parts.push({
          text: `UPLOADED RFP DOCUMENT (${resolvedFileName}):\n\n${decodedText}`,
        });
      } else {
        return res.status(400).json({
          error: `Unsupported file type (${normalizedMime || 'unknown'}). Please upload a PDF, TXT, Markdown, CSV, JSON, PNG, JPG, or WEBP file, or paste the RFP text directly.`,
        });
      }
    }

    if (hasText) {
      parts.push({
        text: `RFP SOURCE TEXT / SUPPLEMENTAL EXCERPT:\n\n${rfpText.trim().slice(0, 100_000)}`,
      });
    }

    const safeCompany = {
      companyName: String(companySettings?.companyName || 'Production Services Co.'),
      tagline: String(companySettings?.tagline || 'Live Event Audio, Video, Lighting & Rigging Staging'),
      address: String(companySettings?.address || 'On-Site Production Operations'),
      phone: String(companySettings?.phone || ''),
      email: String(companySettings?.email || 'estimating@production.local'),
      website: String(companySettings?.website || ''),
      defaultTaxRate: Number(companySettings?.defaultTaxRate ?? 8.5),
      defaultDamageWaiver: Number(companySettings?.defaultDamageWaiver ?? 6.0),
    };

    const safeInventory = Array.isArray(inventoryCatalog)
      ? inventoryCatalog.slice(0, 65).map((item: any) => ({
          id: String(item.id || ''),
          sku: String(item.sku || ''),
          name: String(item.name || ''),
          category: String(item.category || 'Audio'),
          dayRate: Number(item.dayRate || 0),
          availableQuantity: Number(item.availableQuantity || 0),
        }))
      : [];

    const safeStaff = Array.isArray(staffRoster)
      ? staffRoster.slice(0, 25).map((member: any) => ({
          id: String(member.id || ''),
          name: String(member.name || ''),
          role: String(member.role || 'General AV Tech'),
          dayRate: Number(member.dayRate || 550),
          skills: Array.isArray(member.skills) ? member.skills.slice(0, 6) : [],
        }))
      : [];

    const promptText = `You are a Senior AV Production Estimator and Proposal Director at ${safeCompany.companyName} (${safeCompany.tagline}).
Company Contact: ${safeCompany.address} | ${safeCompany.phone} | ${safeCompany.email} | ${safeCompany.website}

Analyze the uploaded RFP document/text thoroughly and perform two synchronized tasks:
1. Extract all key solicitation, venue, schedule, scope, deliverable, and evaluation criteria details from the RFP.
2. Author a complete, formal, client-ready AV Production Proposal tailored specifically to win this RFP, grounded in our real fleet inventory and crew roster below.

OUR LIVE FLEET INVENTORY CATALOG (use exact id & realistic quantities/dayRates whenever matching gear fits the RFP; if specialized gear is needed beyond catalog, set inventoryId to "custom-subrent"):
${JSON.stringify(safeInventory)}

OUR LIVE CERTIFIED CREW ROSTER (assign real staffId, name, role, skills, and dayRate from this roster for Key Personnel and Labor lines):
${JSON.stringify(safeStaff)}

${additionalNotes ? `ESTIMATOR / BIDDER NOTES TO INCORPORATE:\n${String(additionalNotes).trim().slice(0, 4000)}\n` : ''}
PROPOSAL REQUIREMENTS:
- Letter of Transmittal: Formal signed business letter on ${safeCompany.companyName} letterhead addressed to the RFP issuing organization/contact, referencing the RFP number & title, confirming compliance, insurance/safety readiness, and validity.
- Executive Summary: Compelling overview of our understanding of the RFP objectives, our end-to-end production methodology, redundancy guarantees, and client value.
- Key Personnel: Both an executive narrative AND structured entries assigning real leads from our Crew Roster (Production Manager, A1, V1, L1, Rigging Lead, etc.) with responsibilities and certifications.
- Company Qualifications & Certifications: Narrative + list of verified industry credentials (AVIXA CTS / CTS-I / CTS-D, Dante Certification Levels 1-3, ETCP Arena/Theatre Rigging, OSHA 10/30, L-Acoustics & grandMA factory certification, General Liability & Workers' Comp COI readiness).
- Pricing Proposal: Pricing narrative explaining fee structure/value, PLUS itemized equipment lines, itemized labor lines, realistic logisticsFee, damageWaiverPercent (${safeCompany.defaultDamageWaiver}), and taxPercent (${safeCompany.defaultTaxRate}, or 0 if RFP states tax-exempt government/non-profit agency).
- Technical Proposal: Detailed systems engineering narrative + bulleted highlights covering Audio/RF coordination, Video/LED/Switching/Streaming, Lighting & Atmosphere, Power/Rigging & Load Calculations, Comms/Networking, and Hot-Backup Redundancy.
- Timeline of Production to Event Day: Comprehensive chronological milestones starting from RFP Award & Kickoff -> Venue Site Survey -> CAD / Draw.io Plot Sign-Off -> Pre-Production Engineering & Warehouse Pull/QC -> Load-In & Rigging -> System Tuning & Technical Rehearsal -> Event Day(s) Show Execution -> Strike & Post-Event Debrief. Use YYYY-MM-DD dates anchored to the RFP's event dates when known.`;

    parts.push({ text: promptText });

    const rfpResponseSchema = {
      type: Type.OBJECT,
      properties: {
        extractedRfp: {
          type: Type.OBJECT,
          properties: {
            rfpNumber: { type: Type.STRING },
            rfpTitle: { type: Type.STRING },
            issuingOrganization: { type: Type.STRING },
            contactName: { type: Type.STRING },
            contactEmail: { type: Type.STRING },
            contactPhone: { type: Type.STRING },
            submissionDeadline: { type: Type.STRING },
            eventName: { type: Type.STRING },
            venueName: { type: Type.STRING },
            venueAddress: { type: Type.STRING },
            loadInDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
            showStartDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
            showEndDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
            strikeDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
            estimatedAttendance: { type: Type.STRING },
            scopeSummary: { type: Type.STRING },
            keyRequirements: { type: Type.ARRAY, items: { type: Type.STRING } },
            mandatoryDeliverables: { type: Type.ARRAY, items: { type: Type.STRING } },
            evaluationCriteria: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: [
            'rfpNumber',
            'rfpTitle',
            'issuingOrganization',
            'eventName',
            'venueName',
            'scopeSummary',
            'keyRequirements',
            'mandatoryDeliverables',
          ],
        },
        proposal: {
          type: Type.OBJECT,
          properties: {
            letterOfTransmittal: { type: Type.STRING },
            executiveSummary: { type: Type.STRING },
            keyPersonnelNarrative: { type: Type.STRING },
            keyPersonnel: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  staffId: { type: Type.STRING },
                  name: { type: Type.STRING },
                  role: { type: Type.STRING },
                  responsibilities: { type: Type.STRING },
                  certifications: { type: Type.ARRAY, items: { type: Type.STRING } },
                  experienceSummary: { type: Type.STRING },
                  dayRate: { type: Type.NUMBER },
                },
                required: ['name', 'role', 'responsibilities', 'certifications'],
              },
            },
            companyQualificationsAndCertifications: { type: Type.STRING },
            certificationsList: { type: Type.ARRAY, items: { type: Type.STRING } },
            pricingNarrative: { type: Type.STRING },
            technicalProposal: { type: Type.STRING },
            technicalArchitectureHighlights: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            productionTimeline: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  phase: { type: Type.STRING },
                  targetDateOrWindow: { type: Type.STRING },
                  owner: { type: Type.STRING },
                  deliverables: { type: Type.STRING },
                },
                required: ['phase', 'targetDateOrWindow', 'owner', 'deliverables'],
              },
            },
          },
          required: [
            'letterOfTransmittal',
            'executiveSummary',
            'keyPersonnelNarrative',
            'keyPersonnel',
            'companyQualificationsAndCertifications',
            'certificationsList',
            'pricingNarrative',
            'technicalProposal',
            'technicalArchitectureHighlights',
            'productionTimeline',
          ],
        },
        pricingEstimate: {
          type: Type.OBJECT,
          properties: {
            logisticsFee: { type: Type.NUMBER },
            damageWaiverPercent: { type: Type.NUMBER },
            taxPercent: { type: Type.NUMBER },
            equipmentItems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  inventoryId: { type: Type.STRING },
                  name: { type: Type.STRING },
                  category: { type: Type.STRING },
                  quantity: { type: Type.NUMBER },
                  days: { type: Type.NUMBER },
                  dayRate: { type: Type.NUMBER },
                  discountPercent: { type: Type.NUMBER },
                },
                required: ['name', 'category', 'quantity', 'days', 'dayRate'],
              },
            },
            laborItems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  staffId: { type: Type.STRING },
                  staffName: { type: Type.STRING },
                  role: { type: Type.STRING },
                  callType: { type: Type.STRING },
                  daysOrHours: { type: Type.NUMBER },
                  rateType: { type: Type.STRING },
                  rate: { type: Type.NUMBER },
                  quantity: { type: Type.NUMBER },
                },
                required: ['role', 'callType', 'daysOrHours', 'rate'],
              },
            },
          },
          required: ['logisticsFee', 'damageWaiverPercent', 'taxPercent', 'equipmentItems', 'laborItems'],
        },
      },
      required: ['extractedRfp', 'proposal', 'pricingEstimate'],
    };

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [{ role: 'user', parts }],
      config: {
        responseMimeType: 'application/json',
        responseSchema: rfpResponseSchema,
      },
    });

    const rawText = response.text || '';
    if (!rawText) {
      return res.status(502).json({ error: 'Gemini returned an empty response for the RFP analysis.' });
    }

    const parsed = JSON.parse(rawText);
    const extracted = parsed.extractedRfp || {};
    const proposal = parsed.proposal || {};
    const pricing = parsed.pricingEstimate || {};

    const showStartDate = normalizeIsoDate(extracted.showStartDate, 45);
    const showEndDate = normalizeIsoDate(extracted.showEndDate, 47);
    const loadInDate = normalizeIsoDate(extracted.loadInDate, 44);
    const strikeDate = normalizeIsoDate(extracted.strikeDate, 48);

    const normalizedEquipment = (Array.isArray(pricing.equipmentItems) ? pricing.equipmentItems : []).map(
      (item: any, idx: number) => {
        const qty = Math.max(1, Number(item.quantity) || 1);
        const days = Math.max(1, Number(item.days) || 2);
        const dayRate = Math.max(0, Number(item.dayRate) || 0);
        const discountPercent = Math.min(100, Math.max(0, Number(item.discountPercent) || 0));
        const total = Number((qty * days * dayRate * (1 - discountPercent / 100)).toFixed(2));
        const category = VALID_CATEGORIES.has(item.category) ? item.category : 'Packages & Bundles';
        return {
          id: `qe-rfp-${Date.now()}-${idx}`,
          inventoryId: String(item.inventoryId || `custom-rfp-${idx}`),
          name: String(item.name || 'AV Equipment Package'),
          category,
          quantity: qty,
          days,
          dayRate,
          discountPercent,
          total,
        };
      }
    );

    const normalizedLabor = (Array.isArray(pricing.laborItems) ? pricing.laborItems : []).map(
      (line: any, idx: number) => {
        const calls = Math.max(1, Number(line.daysOrHours) || 2);
        const rate = Math.max(0, Number(line.rate) || 650);
        const quantity = Math.max(1, Number(line.quantity) || 1);
        const total = Number((calls * rate * quantity).toFixed(2));
        const role = VALID_CREW_ROLES.has(line.role) ? line.role : 'General AV Tech';
        const rateType = line.rateType === 'Hourly' ? 'Hourly' : 'Day Rate';
        return {
          id: `ql-rfp-${Date.now()}-${idx}`,
          staffId: line.staffId ? String(line.staffId) : undefined,
          staffName: line.staffName ? String(line.staffName) : undefined,
          role,
          callType: String(line.callType || 'Load-In, Show Ops & Strike'),
          daysOrHours: calls,
          rateType,
          rate,
          quantity,
          total,
        };
      }
    );

    const equipmentSubtotal = normalizedEquipment.reduce((s: number, e: any) => s + e.total, 0);
    const laborSubtotal = normalizedLabor.reduce((s: number, l: any) => s + l.total, 0);
    const logisticsFee = Math.max(0, Number(pricing.logisticsFee) || 850);
    const damageWaiverPercent = Math.max(
      0,
      Number(pricing.damageWaiverPercent ?? safeCompany.defaultDamageWaiver)
    );
    const taxPercent = Math.max(0, Number(pricing.taxPercent ?? safeCompany.defaultTaxRate));
    const damageWaiverAmount = Number(((equipmentSubtotal * damageWaiverPercent) / 100).toFixed(2));
    const taxAmount = Number((((equipmentSubtotal + damageWaiverAmount) * taxPercent) / 100).toFixed(2));
    const totalAmount = Number(
      (equipmentSubtotal + laborSubtotal + logisticsFee + damageWaiverAmount + taxAmount).toFixed(2)
    );
    const estimatedLaborCost = Number((laborSubtotal * 0.75).toFixed(2));

    const rfpProposal = {
      sourceFileName: resolvedFileName,
      generatedAt: new Date().toISOString().split('T')[0],
      extractedRfp: {
        rfpNumber: String(extracted.rfpNumber || 'RFP-2026-01'),
        rfpTitle: String(extracted.rfpTitle || extracted.eventName || 'AV Production Services RFP'),
        issuingOrganization: String(extracted.issuingOrganization || 'Client Organization'),
        contactName: String(extracted.contactName || 'Procurement Officer'),
        contactEmail: String(extracted.contactEmail || 'procurement@client.org'),
        contactPhone: String(extracted.contactPhone || ''),
        submissionDeadline: String(extracted.submissionDeadline || ''),
        eventName: String(extracted.eventName || extracted.rfpTitle || 'Turnkey AV Production'),
        venueName: String(extracted.venueName || 'Primary Event Venue'),
        venueAddress: String(extracted.venueAddress || ''),
        loadInDate,
        showStartDate,
        showEndDate,
        strikeDate,
        estimatedAttendance: String(extracted.estimatedAttendance || 'TBD'),
        scopeSummary: String(extracted.scopeSummary || ''),
        keyRequirements: Array.isArray(extracted.keyRequirements)
          ? extracted.keyRequirements.map(String)
          : [],
        mandatoryDeliverables: Array.isArray(extracted.mandatoryDeliverables)
          ? extracted.mandatoryDeliverables.map(String)
          : [],
        evaluationCriteria: Array.isArray(extracted.evaluationCriteria)
          ? extracted.evaluationCriteria.map(String)
          : [],
      },
      letterOfTransmittal: String(proposal.letterOfTransmittal || ''),
      executiveSummary: String(proposal.executiveSummary || ''),
      keyPersonnelNarrative: String(proposal.keyPersonnelNarrative || ''),
      keyPersonnel: Array.isArray(proposal.keyPersonnel) ? proposal.keyPersonnel : [],
      companyQualificationsAndCertifications: String(
        proposal.companyQualificationsAndCertifications || ''
      ),
      certificationsList: Array.isArray(proposal.certificationsList)
        ? proposal.certificationsList.map(String)
        : [],
      pricingNarrative: String(proposal.pricingNarrative || ''),
      technicalProposal: String(proposal.technicalProposal || ''),
      technicalArchitectureHighlights: Array.isArray(proposal.technicalArchitectureHighlights)
        ? proposal.technicalArchitectureHighlights.map(String)
        : [],
      productionTimeline: Array.isArray(proposal.productionTimeline)
        ? proposal.productionTimeline
        : [],
    };

    return res.json({
      model: 'gemini-4-hydrogen',
      rfpProposal,
      suggestedQuote: {
        clientName: rfpProposal.extractedRfp.contactName,
        clientCompany: rfpProposal.extractedRfp.issuingOrganization,
        clientEmail: rfpProposal.extractedRfp.contactEmail,
        clientPhone: rfpProposal.extractedRfp.contactPhone,
        eventName: rfpProposal.extractedRfp.eventName,
        venueName: rfpProposal.extractedRfp.venueName,
        venueAddress: rfpProposal.extractedRfp.venueAddress,
        loadInDate,
        showStartDate,
        showEndDate,
        strikeDate,
        equipmentItems: normalizedEquipment,
        laborItems: normalizedLabor,
        logisticsFee,
        damageWaiverPercent,
        taxPercent,
        clientDiscountPercent: 0,
        equipmentSubtotal,
        laborSubtotal,
        damageWaiverAmount,
        taxAmount,
        totalAmount,
        estimatedLaborCost,
      },
    });
  } catch (error: any) {
    const parsedErr = parseGeminiError(error, 'Failed to extract RFP and generate proposal.');
    if (parsedErr.status >= 500) {
      console.error('Gemini RFP proposal generation error:', parsedErr.message);
    } else {
      console.warn(`Gemini RFP proposal rejected (${parsedErr.status}):`, parsedErr.message);
    }
    return res.status(parsedErr.status).json({
      error: parsedErr.message,
      details: parsedErr.details,
    });
  }
});

geminiRouter.post('/rental-agreement', async (req: Request, res: Response) => {
  try {
    const ai = getGeminiClient();
    const { quote, companySettings, customInstructions } = req.body || {};

    if (!quote || typeof quote !== 'object') {
      return res.status(400).json({
        error: 'An active quote object is required to generate the rental agreement.',
      });
    }

    const safeCompany = {
      companyName: String(companySettings?.companyName || 'Production Services Co.').slice(0, 128),
      tagline: String(
        companySettings?.tagline || 'Live Event Audio, Video, Lighting & Rigging Staging'
      ).slice(0, 200),
      address: String(
        companySettings?.address || 'On-Site Production Operations'
      ).slice(0, 256),
      phone: String(companySettings?.phone || '').slice(0, 64),
      email: String(companySettings?.email || 'contracts@production.local').slice(0, 128),
      website: String(companySettings?.website || '').slice(0, 128),
    };

    const quoteNumber = String(quote.quoteNumber || 'QT-DRAFT').slice(0, 64);
    const projectCode = String(quote.projectCode || '').slice(0, 64);
    const clientName = String(quote.clientName || 'Authorized Client Representative').slice(0, 128);
    const clientCompany = String(quote.clientCompany || clientName).slice(0, 128);
    const clientEmail = String(quote.clientEmail || '').slice(0, 128);
    const clientPhone = String(quote.clientPhone || '').slice(0, 64);
    const eventName = String(quote.eventName || 'Live AV Production Event').slice(0, 256);
    const venueName = String(quote.venueName || 'Designated Event Venue').slice(0, 256);
    const venueAddress = String(quote.venueAddress || '').slice(0, 256);
    const loadInDate = String(quote.loadInDate || '').slice(0, 32);
    const showStartDate = String(quote.showStartDate || '').slice(0, 32);
    const showEndDate = String(quote.showEndDate || '').slice(0, 32);
    const strikeDate = String(quote.strikeDate || '').slice(0, 32);
    const validUntil = String(quote.validUntil || '').slice(0, 32);

    const equipmentItems = Array.isArray(quote.equipmentItems)
      ? quote.equipmentItems.slice(0, 60).map((item: any) => ({
          name: String(item.name || 'AV Equipment').slice(0, 160),
          category: String(item.category || 'Audio').slice(0, 64),
          quantity: Math.max(1, Number(item.quantity || 1)),
          days: Math.max(1, Number(item.days || 1)),
          dayRate: Math.max(0, Number(item.dayRate || 0)),
          total: Math.max(0, Number(item.total || 0)),
          adiPartNumber: item.adiPartNumber ? String(item.adiPartNumber).slice(0, 64) : undefined,
          adiUnitCost: item.adiUnitCost ? Number(item.adiUnitCost) : undefined,
          pricingMode: item.pricingMode === 'integration' ? 'integration' : 'rental',
          eventDayLabel: item.eventDayLabel ? String(item.eventDayLabel).slice(0, 32) : undefined,
          scheduledDate: item.scheduledDate ? String(item.scheduledDate).slice(0, 32) : undefined,
          roomName: item.roomName ? String(item.roomName).slice(0, 128) : undefined,
          sessionName: item.sessionName ? String(item.sessionName).slice(0, 128) : undefined,
          sessionStartTime: item.sessionStartTime ? String(item.sessionStartTime).slice(0, 16) : undefined,
          sessionEndTime: item.sessionEndTime ? String(item.sessionEndTime).slice(0, 16) : undefined,
        }))
      : [];

    const conferenceSessions = Array.isArray(quote.conferenceSessions)
      ? quote.conferenceSessions.slice(0, 40).map((s: any) => ({
          dayLabel: String(s.dayLabel || 'Day 1').slice(0, 32),
          date: String(s.date || showStartDate).slice(0, 32),
          roomName: String(s.roomName || 'Main Room').slice(0, 128),
          sessionName: String(s.sessionName || 'Conference Session').slice(0, 128),
          startTime: String(s.startTime || '08:00').slice(0, 16),
          endTime: String(s.endTime || '17:00').slice(0, 16),
          roomSetup: s.roomSetup ? String(s.roomSetup).slice(0, 128) : '',
          avNotes: s.avNotes ? String(s.avNotes).slice(0, 256) : '',
        }))
      : [];

    const policy = quote.termsAndCancellationPolicy || null;

    const laborItems = Array.isArray(quote.laborItems)
      ? quote.laborItems.slice(0, 30).map((item: any) => ({
          role: String(item.role || 'AV Technician').slice(0, 96),
          callType: String(item.callType || 'Show Call').slice(0, 96),
          quantity: Math.max(1, Number(item.quantity || 1)),
          daysOrHours: Math.max(1, Number(item.daysOrHours || 1)),
          rateType: String(item.rateType || 'Day Rate').slice(0, 32),
          rate: Math.max(0, Number(item.rate || 0)),
          total: Math.max(0, Number(item.total || 0)),
        }))
      : [];

    const equipmentSubtotal = Math.max(0, Number(quote.equipmentSubtotal || 0));
    const laborSubtotal = Math.max(0, Number(quote.laborSubtotal || 0));
    const logisticsFee = Math.max(0, Number(quote.logisticsFee || 0));
    const damageWaiverPercent = Math.max(0, Number(quote.damageWaiverPercent || 0));
    const damageWaiverAmount = Math.max(0, Number(quote.damageWaiverAmount || 0));
    const taxPercent = Math.max(0, Number(quote.taxPercent || 0));
    const taxAmount = Math.max(0, Number(quote.taxAmount || 0));
    const totalAmount = Math.max(0, Number(quote.totalAmount || 0));

    // Estimate replacement value of the gear fleet (~12.5x daily rental rate or explicit ADI unit cost)
    const estimatedReplacementValue = Math.round(
      equipmentItems.reduce((sum: number, item: any) => {
        if (item.adiUnitCost && item.adiUnitCost > 0) {
          return sum + item.adiUnitCost * item.quantity;
        }
        return sum + Math.max(item.dayRate * 12.5, 450) * item.quantity;
      }, 0)
    );

    const extraNotes =
      typeof customInstructions === 'string' && customInstructions.trim()
        ? customInstructions.trim().slice(0, 1500)
        : '';

    const promptText = `You are General Counsel and Senior Production Contracts Director for ${safeCompany.companyName} (${safeCompany.tagline}), located at ${safeCompany.address}.
Draft a formal, comprehensive, PDF-ready PROFESSIONAL AV EQUIPMENT RENTAL, INTEGRATION & PRODUCTION SERVICES AGREEMENT tailored specifically to the active quote below.

ACTIVE QUOTE & PRODUCTION MANIFEST:
- Agreement / Quote Number: ${quoteNumber}${projectCode ? ` (Project Code: ${projectCode})` : ''}
- Lessor / Production Provider: ${safeCompany.companyName} (${safeCompany.address} | ${safeCompany.phone} | ${safeCompany.email})
- Lessee / Client Organization: ${clientCompany} (Primary Contact: ${clientName}${clientEmail ? ` | ${clientEmail}` : ''}${clientPhone ? ` | ${clientPhone}` : ''})
- Event Title: ${eventName}
- Venue & Location: ${venueName}${venueAddress ? `, ${venueAddress}` : ''}
- Schedule Window: Load-In: ${loadInDate} | Show Dates: ${showStartDate} to ${showEndDate} | Strike / Load-Out: ${strikeDate}
${
  conferenceSessions.length > 0
    ? `- Conference Room & Session Breakdown (${conferenceSessions.length} scheduled sessions):\n${conferenceSessions
        .map(
          (s: any, idx: number) =>
            `  ${idx + 1}. [${s.dayLabel} · ${s.date} · ${s.startTime}–${s.endTime}] Room: ${s.roomName} — Session: "${s.sessionName}"${s.roomSetup ? ` (${s.roomSetup})` : ''}${s.avNotes ? ` | AV Notes: ${s.avNotes}` : ''}`
        )
        .join('\n')}`
    : ''
}
- Multi-Day Equipment Schedule (${equipmentItems.length} line items, Subtotal: $${equipmentSubtotal.toFixed(2)}, Estimated Replacement Value: $${estimatedReplacementValue.toLocaleString()}):
${equipmentItems
  .map(
    (i: any, idx: number) =>
      `  ${idx + 1}. ${i.name} [${i.category}] — Qty ${i.quantity} × ${i.days} day(s) @ $${i.dayRate.toFixed(2)} = $${i.total.toFixed(2)}${
        i.eventDayLabel || i.roomName || i.sessionName
          ? ` [Assigned: ${[
              i.eventDayLabel,
              i.scheduledDate,
              i.roomName,
              i.sessionName ? `${i.sessionName} (${i.sessionStartTime || ''}–${i.sessionEndTime || ''})` : '',
            ]
              .filter(Boolean)
              .join(' | ')}]`
          : ''
      }${
        i.adiPartNumber ? ` (ADI Global Part #${i.adiPartNumber}, Mode: ${i.pricingMode})` : ''
      }`
  )
  .join('\n')}
- Technical Engineering & Crew Schedule (${laborItems.length} roles, Subtotal: $${laborSubtotal.toFixed(2)}):
${laborItems
  .map(
    (l: any, idx: number) =>
      `  ${idx + 1}. ${l.role} (${l.callType}) — ${l.quantity} tech(s) × ${l.daysOrHours} (${l.rateType}) @ $${l.rate.toFixed(2)} = $${l.total.toFixed(2)}`
  )
  .join('\n')}
- Financial Summary:
  - Equipment Rental & Integration Subtotal: $${equipmentSubtotal.toFixed(2)}
  - Technical Labor Subtotal: $${laborSubtotal.toFixed(2)}
  - Trucking & Logistics Fee: $${logisticsFee.toFixed(2)}
  - Damage Waiver (${damageWaiverPercent}%): $${damageWaiverAmount.toFixed(2)}
  - Estimated Tax (${taxPercent}%): $${taxAmount.toFixed(2)}
  - TOTAL CONTRACT VALUE: $${totalAmount.toFixed(2)} (Proposal Valid Until: ${validUntil || '30 Days from Issue'})
${
  policy
    ? `- Proposal Terms & Cancellation Policy Schedule:
  - Deposit / Payment Terms: ${policy.depositPercent ?? 50}% Deposit (${policy.paymentTermsLabel || ''})
  - Cancellation Fee Tiers: 30+ Days Out = ${policy.tier30PlusDaysPercent ?? 25}% | 15–29 Days Out = ${policy.tier15To29DaysPercent ?? 50}% | <14 Days Out = ${policy.tierUnder14DaysPercent ?? 100}%
  - Terms Summary: ${String(policy.termsText || '').slice(0, 800)}
  - Cancellation Policy Summary: ${String(policy.cancellationPolicyText || '').slice(0, 800)}`
    : ''
}
${extraNotes ? `- Special Rider / Custom Instructions: ${extraNotes}` : ''}

MANDATORY STANDARD PROFESSIONAL AV GEAR LIABILITY CLAUSES TO INCLUDE:
You MUST generate at least 9 numbered legal clauses covering all of the following in rigorous, enforceable commercial AV production language:
1. Scope of Equipment Rental, Integration Hardware & Production Services (referencing the specific event, venue, load-in/show/strike dates, and itemized equipment/crew manifest).
2. Care, Custody, Control & Risk of Loss for Professional AV Gear (Lessee assumes full responsibility from dock delivery/load-in through strike/return; strict prohibition on removing serial tags, opening DSP/amplifier chassis, or sub-renting; full replacement cost liability estimated at $${estimatedReplacementValue.toLocaleString()} for lost, stolen, dropped, or destroyed audio arrays, LED walls, consoles, wireless RF racks, optical lenses, and moving lights).
3. Equipment Damage Waiver (${damageWaiverPercent}%) & Explicit Exclusions (Clarify what the ${damageWaiverPercent}% Damage Waiver covers regarding accidental minor show wear vs. explicit exclusions where Lessee remains 100% liable: theft, mysterious disappearance, unattended venue overnight loss, rain/water/humidity/pyrotechnic/confetti/haze residue damage, power surges from non-isolated venue generators, unauthorized rigging or operation by non-${safeCompany.companyName} personnel, and gross negligence).
4. Certificate of Insurance (COI) & Additional Insured Endorsements (Mandatory Commercial General Liability of at least $2,000,000 per occurrence, Inland Marine / Rented Equipment Floater covering full replacement value of $${estimatedReplacementValue.toLocaleString()}, and Workers' Compensation, naming ${safeCompany.companyName} as Additional Insured and Loss Payee at least 7 business days prior to ${loadInDate}).
5. Rigging, Structural Load, Electrical Power & Venue Safety Compliance (ETCP/ANSI/OSHA compliance; Lessee/Venue must provide certified structural hang points, dedicated clean isolated 3-phase cam-lock or company switch power drops, climate control, and secure loading dock access; ${safeCompany.companyName} Stage Manager or Rigging Lead has absolute authority to halt operation or power down outdoor/indoor systems during severe weather, high winds, lightning, or unsafe crowd conditions without penalty).
6. ADI Global Integration Hardware & Title of Ownership (All rental fleet gear remains the sole property of ${safeCompany.companyName}; any permanently installed or ADI Global sourced integration hardware transfers title only upon 100% final payment clearance; OEM warranty pass-through terms).
7. Payment Schedule, Retainer, Overtime & Late Charges (50% non-refundable booking deposit required upon execution to lock gear allocations; balance due prior to load-in or Net terms if pre-approved; crew overtime beyond standard 10-hour day billed at 1.5x after 10 hrs and 2.0x after 12 hrs or turnaround <10 hrs; 1.5% monthly late fee).
8. Cancellation, Postponement & Force Majeure (Graduated cancellation fee schedule: 30+ days out, 15-29 days out 50%, <14 days or after truck load-out 100% of contract total; Force Majeure protection).
9. Indemnification, Hold Harmless, Limitation of Liability & Governing Law (Mutual and Lessee indemnification for third-party claims, copyright/broadcast clearances for content displayed on LED/projection/PA systems, limitation of consequential damages to contract total, governing law State of California).

Return valid JSON matching the schema.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [{ role: 'user', parts: [{ text: promptText }] }],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            agreementNumber: { type: Type.STRING },
            title: { type: Type.STRING },
            effectiveDate: { type: Type.STRING },
            preamble: { type: Type.STRING },
            equipmentReplacementValueEstimate: { type: Type.NUMBER },
            clauses: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  clauseNumber: { type: Type.STRING },
                  title: { type: Type.STRING },
                  body: { type: Type.STRING },
                },
                required: ['clauseNumber', 'title', 'body'],
              },
            },
            executionAttestation: { type: Type.STRING },
          },
          required: [
            'agreementNumber',
            'title',
            'effectiveDate',
            'preamble',
            'equipmentReplacementValueEstimate',
            'clauses',
            'executionAttestation',
          ],
        },
      },
    });

    const rawText = response.text || '{}';
    const parsed = JSON.parse(rawText);
    const generatedAt = new Date().toISOString();

    const clauses = Array.isArray(parsed.clauses)
      ? parsed.clauses.map((c: any, idx: number) => ({
          clauseNumber: String(c.clauseNumber || `SECTION ${idx + 1}`),
          title: String(c.title || 'Standard AV Liability Provision'),
          body: String(c.body || ''),
        }))
      : [];

    const agreementNumber = String(parsed.agreementNumber || `AGR-${quoteNumber}`);
    const title = String(
      parsed.title ||
        'MASTER PROFESSIONAL AV EQUIPMENT RENTAL, INTEGRATION & PRODUCTION SERVICES AGREEMENT'
    );
    const effectiveDate = String(parsed.effectiveDate || new Date().toISOString().split('T')[0]);
    const preamble = String(parsed.preamble || '');
    const executionAttestation = String(
      parsed.executionAttestation ||
        `IN WITNESS WHEREOF, the parties hereto have executed this Professional AV Equipment Rental & Production Services Agreement for Quote ${quoteNumber} (${eventName}) as of the date of electronic or written signature.`
    );

    const formattedLines: string[] = [
      `${title.toUpperCase()}`,
      `Agreement Ref: ${agreementNumber} | Quote Ref: ${quoteNumber}${projectCode ? ` | Project Code: ${projectCode}` : ''}`,
      `Effective Date: ${effectiveDate}`,
      `Lessor: ${safeCompany.companyName} (${safeCompany.address} | ${safeCompany.phone} | ${safeCompany.email})`,
      `Lessee / Client: ${clientCompany} (Attn: ${clientName}${clientEmail ? ` | ${clientEmail}` : ''})`,
      `Event & Venue: ${eventName} at ${venueName}${venueAddress ? `, ${venueAddress}` : ''}`,
      `Production Dates: Load-In ${loadInDate} | Show ${showStartDate} – ${showEndDate} | Strike ${strikeDate}`,
      `Contract Value: $${totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} | Scheduled Gear Replacement Value: $${estimatedReplacementValue.toLocaleString()}`,
      '================================================================================',
      '',
      preamble,
      '',
      ...clauses.map(
        (c: { clauseNumber: string; title: string; body: string }) =>
          `${c.clauseNumber.toUpperCase()}. ${c.title.toUpperCase()}\n${c.body}\n`
      ),
      '================================================================================',
      'BINDING EXECUTION & LIABILITY ATTESTATION',
      executionAttestation,
    ];

    const formattedText = formattedLines.join('\n').trim();

    return res.json({
      agreement: {
        agreementNumber,
        title,
        effectiveDate,
        preamble,
        equipmentReplacementValueEstimate:
          Number(parsed.equipmentReplacementValueEstimate) || estimatedReplacementValue,
        clauses,
        executionAttestation,
        formattedText,
        generatedAt,
        model: 'gemini-4-hydrogen',
      },
    });
  } catch (error: any) {
    const parsedErr = parseGeminiError(
      error,
      'Failed to generate PDF-ready AV rental agreement with Gemini.'
    );
    if (parsedErr.status >= 500) {
      console.error('Gemini rental agreement generation error:', parsedErr.message);
    } else {
      console.warn(`Gemini rental agreement rejected (${parsedErr.status}):`, parsedErr.message);
    }
    return res.status(parsedErr.status).json({
      error: parsedErr.message,
      details: parsedErr.details,
    });
  }
});

// ==================== GEMINI DECISION 1: SORT, SCORE & DECIDE ====================

const DECISION_KEY_RE = /^[A-Za-z0-9_-]{1,64}$/;
const DECISION_ATTACHMENT_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

geminiRouter.post('/decide', async (req: Request, res: Response) => {
  try {
    const { inputText, attachment, questions } = req.body || {};

    const inputBlocks: any[] = [];
    if (typeof inputText === 'string' && inputText.trim().length > 0) {
      inputBlocks.push({
        type: 'text',
        text: inputText.trim().slice(0, 120_000),
      });
    }

    if (attachment && typeof attachment === 'object' && typeof attachment.dataBase64 === 'string') {
      const attMime = String(attachment.mimeType || '').trim().toLowerCase();
      if (!DECISION_ATTACHMENT_MIMES.has(attMime)) {
        return res.status(400).json({
          error: 'Decision attachment must be a PDF, PNG, JPEG, or WEBP file.',
        });
      }
      const rawB64 = attachment.dataBase64.includes('base64,')
        ? attachment.dataBase64.split('base64,').pop() || ''
        : attachment.dataBase64.trim();

      if (!rawB64 || rawB64.length > 20_000_000) {
        return res.status(400).json({
          error: 'Decision attachment is empty or exceeds the size limit.',
        });
      }

      if (attMime === 'application/pdf') {
        inputBlocks.push({
          type: 'document',
          data: rawB64,
          mime_type: 'application/pdf',
        });
      } else {
        inputBlocks.push({
          type: 'image',
          data: rawB64,
          mime_type: attMime,
          resolution: 'medium',
        });
      }
    }

    if (inputBlocks.length === 0) {
      return res.status(400).json({
        error: 'Provide evaluation text, JSON context, or a PDF/image attachment.',
      });
    }

    if (!questions || typeof questions !== 'object' || Array.isArray(questions)) {
      return res.status(400).json({
        error: 'A questions map is required for Decisions evaluation.',
      });
    }

    const questionEntries = Object.entries(questions);
    if (questionEntries.length === 0 || questionEntries.length > 100) {
      return res.status(400).json({
        error: 'Provide between 1 and 100 evaluation questions.',
      });
    }

    const sanitizedQuestions: Record<string, any> = {};

    for (const [key, rawQuestion] of questionEntries) {
      if (!DECISION_KEY_RE.test(key)) {
        return res.status(400).json({
          error: `Invalid question key "${key}". Keys must match [A-Za-z0-9_-]{1,64}.`,
        });
      }
      if (!rawQuestion || typeof rawQuestion !== 'object') {
        return res.status(400).json({ error: `Invalid configuration for question "${key}".` });
      }
      const q = rawQuestion as any;
      const instructions = typeof q.instructions === 'string' ? q.instructions.trim() : '';
      if (!instructions) {
        return res.status(400).json({
          error: `Question "${key}" requires non-empty instructions.`,
        });
      }

      if (q.type === 'noul') {
        const trueDesc =
          typeof q.criteria?.true_description === 'string'
            ? q.criteria.true_description.trim()
            : '';
        const falseDesc =
          typeof q.criteria?.false_description === 'string'
            ? q.criteria.false_description.trim()
            : '';
        sanitizedQuestions[key] = {
          type: 'noul',
          instructions: instructions.slice(0, 1000),
          ...(trueDesc || falseDesc
            ? {
                criteria: {
                  ...(trueDesc ? { true_description: trueDesc.slice(0, 500) } : {}),
                  ...(falseDesc ? { false_description: falseDesc.slice(0, 500) } : {}),
                },
              }
            : {}),
        };
      } else if (q.type === 'choice') {
        if (!q.criteria || typeof q.criteria !== 'object' || Array.isArray(q.criteria)) {
          return res.status(400).json({
            error: `Choice question "${key}" requires a criteria map of options.`,
          });
        }
        const optionPairs = Object.entries(q.criteria)
          .map(([optKey, desc]) => [String(optKey).trim(), String(desc ?? '').trim()] as const)
          .filter(([optKey]) => optKey.length > 0);

        if (optionPairs.length < 2 || optionPairs.length > 255) {
          return res.status(400).json({
            error: `Choice question "${key}" requires between 2 and 255 options.`,
          });
        }
        const criteriaMap: Record<string, string> = {};
        for (const [optKey, desc] of optionPairs) {
          criteriaMap[optKey.slice(0, 64)] = desc.slice(0, 500);
        }
        sanitizedQuestions[key] = {
          type: 'choice',
          instructions: instructions.slice(0, 1000),
          criteria: criteriaMap,
        };
      } else if (q.type === 'score') {
        if (!Array.isArray(q.criteria)) {
          return res.status(400).json({
            error: `Score question "${key}" requires an ordered array of rubric level descriptions.`,
          });
        }
        const levels = q.criteria
          .map((item: unknown) => String(item ?? '').trim())
          .filter(Boolean)
          .slice(0, 255);
        if (levels.length < 2) {
          return res.status(400).json({
            error: `Score question "${key}" requires at least 2 rubric levels.`,
          });
        }
        sanitizedQuestions[key] = {
          type: 'score',
          instructions: instructions.slice(0, 1000),
          criteria: levels.map((lvl: string) => lvl.slice(0, 500)),
        };
      } else {
        return res.status(400).json({
          error: `Unsupported question type "${String(q.type)}" for "${key}". Use noul, choice, or score.`,
        });
      }
    }

    const decisionsAi = getDecisionsClient();
    const result = await decisionsAi.decisions.create({
      model: 'gemini-decision-1',
      input: inputBlocks,
      questions: sanitizedQuestions,
    });

    if (!result.answers) {
      return res.status(400).json({
        error:
          result.prompt_feedback?.block_reason ||
          'Decision evaluation returned no answers for the provided input.',
        promptFeedback: result.prompt_feedback || null,
      });
    }

    return res.json({
      model: 'gemini-decision-1',
      answers: result.answers,
      usage: result.usage || null,
    });
  } catch (error: any) {
    const parsedErr = parseGeminiError(error, 'Failed to evaluate input with Gemini Decision 1.');
    if (parsedErr.status >= 500) {
      console.error('Gemini Decisions API error:', parsedErr.message);
    } else {
      console.warn(`Gemini Decisions API rejected (${parsedErr.status}):`, parsedErr.message);
    }
    return res.status(parsedErr.status).json({
      error: parsedErr.message,
      details: parsedErr.details,
    });
  }
});

// ==================== GEMINI 4 HYDROGEN: ANALYZE DOCS & FILES ====================

const DOCUMENT_MIME_BY_EXTENSION: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.json': 'application/json',
};

const SUPPORTED_DOC_MIMES = new Set(Object.values(DOCUMENT_MIME_BY_EXTENSION));
const INLINE_DOC_MAX_BYTES = 12 * 1024 * 1024; // 12 MB inlineData; larger files use Gemini Files API
const UPLOAD_DOC_MAX_BYTES = 26 * 1024 * 1024; // 26 MB safety cap for base64 payload

function resolveDocumentMimeType(rawMime: unknown, fileName: string): string {
  const normalized = typeof rawMime === 'string' ? rawMime.trim().toLowerCase() : '';
  if (SUPPORTED_DOC_MIMES.has(normalized)) return normalized;
  const extMatch = fileName.toLowerCase().match(/(\.[a-z0-9]+)$/);
  if (extMatch && DOCUMENT_MIME_BY_EXTENSION[extMatch[1]]) {
    return DOCUMENT_MIME_BY_EXTENSION[extMatch[1]];
  }
  return normalized;
}

geminiRouter.post('/analyze-document', async (req: Request, res: Response) => {
  try {
    const {
      mode = 'analyze',
      fileName,
      mimeType,
      fileBase64,
      fileUri,
      focusPrompt,
      question,
      history,
    } = req.body || {};

    const safeFileName =
      typeof fileName === 'string' && fileName.trim() ? fileName.trim().slice(0, 200) : 'document';
    const resolvedMime = resolveDocumentMimeType(mimeType, safeFileName);

    if (!SUPPORTED_DOC_MIMES.has(resolvedMime)) {
      return res.status(400).json({
        error:
          'Unsupported document format. Please upload a PDF (.pdf), Word (.docx), Excel (.xlsx), PowerPoint (.pptx), CSV, TXT, or Markdown file.',
      });
    }

    const ai = getGeminiClient();
    let docPart: any = null;
    let activeFileUri: string | null =
      typeof fileUri === 'string' && fileUri.startsWith('https://') ? fileUri : null;
    let uploadMethod: 'inlineData' | 'filesApi' = activeFileUri ? 'filesApi' : 'inlineData';

    if (activeFileUri) {
      docPart = {
        fileData: {
          fileUri: activeFileUri,
          mimeType: resolvedMime,
        },
      };
    } else {
      if (typeof fileBase64 !== 'string' || !fileBase64.trim()) {
        return res.status(400).json({
          error: 'Uploaded document payload is required.',
        });
      }
      const rawBase64 = fileBase64.includes('base64,')
        ? fileBase64.split('base64,').pop() || ''
        : fileBase64.trim();
      const buffer = Buffer.from(rawBase64, 'base64');

      if (!buffer.length || buffer.length > UPLOAD_DOC_MAX_BYTES) {
        return res.status(400).json({
          error: 'Document is empty or exceeds the 26 MB upload limit.',
        });
      }

      if (buffer.length <= INLINE_DOC_MAX_BYTES) {
        uploadMethod = 'inlineData';
        docPart = {
          inlineData: {
            mimeType: resolvedMime,
            data: rawBase64,
          },
        };
      } else {
        uploadMethod = 'filesApi';
        const uploaded = await ai.files.upload({
          file: new Blob([buffer], { type: resolvedMime }),
          config: {
            mimeType: resolvedMime,
            displayName: safeFileName,
          },
        });

        let readyFile = uploaded;
        for (let attempt = 0; attempt < 15; attempt++) {
          if (readyFile.state !== 'PROCESSING' || !readyFile.name) break;
          await new Promise((resolve) => setTimeout(resolve, 1000));
          readyFile = await ai.files.get({ name: readyFile.name });
        }

        if (!readyFile.uri || readyFile.state === 'FAILED') {
          return res.status(502).json({
            error: 'Gemini Files API failed to process the large uploaded file.',
          });
        }

        activeFileUri = readyFile.uri;
        docPart = {
          fileData: {
            fileUri: readyFile.uri,
            mimeType: readyFile.mimeType || resolvedMime,
          },
        };
      }
    }

    if (mode === 'qa') {
      const userQuestion = typeof question === 'string' ? question.trim() : '';
      if (!userQuestion) {
        return res.status(400).json({
          error: 'A question is required for document Q&A.',
        });
      }

      const safeHistory = Array.isArray(history)
        ? history.slice(-8).map((turn: any) => ({
            role: turn?.role === 'model' ? 'model' : 'user',
            parts: [{ text: String(turn?.content || '').slice(0, 8000) }],
          }))
        : [];

      const contents = [
        {
          role: 'user',
          parts: [
            docPart,
            {
              text: `Reference document attached: "${safeFileName}" (${resolvedMime}). Answer all questions strictly grounded in this uploaded file.`,
            },
          ],
        },
        ...safeHistory,
        {
          role: 'user',
          parts: [{ text: userQuestion.slice(0, 6000) }],
        },
      ];

      const qaResponse = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction:
            'You are an enterprise AV production document analyst. Answer questions strictly and accurately using the attached file. Cite specific sections, tables, slide numbers, dates, or figures present in the document. If a detail is not present in the file, state that explicitly.',
        },
      });

      return res.json({
        model: 'gemini-4-hydrogen',
        uploadMethod,
        fileUri: activeFileUri,
        answer: qaResponse.text || '',
      });
    }

    const focusText =
      typeof focusPrompt === 'string' && focusPrompt.trim()
        ? `\nSpecific analyst focus requested: ${focusPrompt.trim().slice(0, 1500)}`
        : '';

    const analysisPrompt = `Analyze the attached file "${safeFileName}" (${resolvedMime}) thoroughly.
Extract key points, structured entities (dates, parties, venues, specs, gear counts, financial figures, contract terms), important quantitative metrics/tables, and concrete action items strictly grounded in the file contents.${focusText}`;

    const analysisSchema = {
      type: Type.OBJECT,
      properties: {
        documentTitle: { type: Type.STRING },
        documentCategory: { type: Type.STRING },
        executiveSummary: { type: Type.STRING },
        keyPoints: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        structuredEntities: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              category: { type: Type.STRING },
              label: { type: Type.STRING },
              value: { type: Type.STRING },
            },
            required: ['category', 'label', 'value'],
          },
        },
        metricsAndFigures: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              metricName: { type: Type.STRING },
              value: { type: Type.STRING },
              context: { type: Type.STRING },
            },
            required: ['metricName', 'value', 'context'],
          },
        },
        actionItems: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              task: { type: Type.STRING },
              owner: { type: Type.STRING },
              priority: { type: Type.STRING },
            },
            required: ['task', 'owner', 'priority'],
          },
        },
      },
      required: [
        'documentTitle',
        'documentCategory',
        'executiveSummary',
        'keyPoints',
        'structuredEntities',
        'metricsAndFigures',
        'actionItems',
      ],
    };

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [
        {
          role: 'user',
          parts: [docPart, { text: analysisPrompt }],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: analysisSchema,
      },
    });

    const rawText = response.text || '';
    if (!rawText) {
      return res.status(502).json({
        error: 'Gemini returned an empty response for document analysis.',
      });
    }

    const analysis = JSON.parse(rawText);

    return res.json({
      model: 'gemini-4-hydrogen',
      uploadMethod,
      fileUri: activeFileUri,
      fileName: safeFileName,
      mimeType: resolvedMime,
      analysis,
    });
  } catch (error: any) {
    const parsedErr = parseGeminiError(error, 'Failed to analyze uploaded document with Gemini.');
    if (parsedErr.status >= 500) {
      console.error('Gemini document analysis error:', parsedErr.message);
    } else {
      console.warn(`Gemini document analysis rejected (${parsedErr.status}):`, parsedErr.message);
    }
    return res.status(parsedErr.status).json({
      error: parsedErr.message,
      details: parsedErr.details,
    });
  }
});

