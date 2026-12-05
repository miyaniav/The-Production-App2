import { ClientQuote } from '../types';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const KNOWN_SEEDED_CODES: Record<string, string> = {
  'quote-01': 'PRJ-089-APEX',
  'quote-02': 'PRJ-090-VGND',
  'quote-03': 'PRJ-091-BIOG',
};

export function normalizeProjectCode(code: string): string {
  return String(code || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

export function generateRandomProjectCode(quoteNumber?: string): string {
  const numDigits = (quoteNumber || '').replace(/[^0-9]/g, '');
  const mid = numDigits.length >= 3 ? numDigits.slice(-3) : 'ITW';

  let suffix = '';
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const bytes = new Uint8Array(4);
    window.crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i += 1) {
      suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
  } else {
    for (let i = 0; i < 4; i += 1) {
      suffix += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
  }

  return `PRJ-${mid}-${suffix}`;
}

export function deriveFallbackProjectCode(
  quote: Pick<ClientQuote, 'id' | 'quoteNumber' | 'projectCode'>
): string {
  if (quote.projectCode && quote.projectCode.trim()) {
    return normalizeProjectCode(quote.projectCode);
  }
  if (KNOWN_SEEDED_CODES[quote.id]) {
    return KNOWN_SEEDED_CODES[quote.id];
  }
  const numDigits = (quote.quoteNumber || '').replace(/[^0-9]/g, '');
  const mid = numDigits.length >= 3 ? numDigits.slice(-3) : 'ITW';
  const cleanId = (quote.id || '0000')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(-4)
    .padStart(4, 'X');
  return `PRJ-${mid}-${cleanId}`;
}

export function buildClientPortalPath(projectCode: string): string {
  const normalized = normalizeProjectCode(projectCode);
  return `/portal?code=${encodeURIComponent(normalized)}`;
}

export function buildClientPortalAbsoluteUrl(projectCode: string): string {
  const path = buildClientPortalPath(projectCode);
  if (typeof window === 'undefined') return path;
  return `${window.location.origin}${path}`;
}

export async function computeContractDigest(payload: Record<string, unknown>): Promise<string> {
  const serialized = JSON.stringify(payload);
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    try {
      const encoded = new TextEncoder().encode(serialized);
      const buffer = await window.crypto.subtle.digest('SHA-256', encoded);
      const hex = Array.from(new Uint8Array(buffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();
      return `SHA256-${hex.slice(0, 24)}`;
    } catch {
      // Fallback below
    }
  }

  let hash = 2166136261;
  for (let i = 0; i < serialized.length; i += 1) {
    hash ^= serialized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `ITW-${(hash >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}
