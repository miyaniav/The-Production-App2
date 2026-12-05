import { normalizePathname } from './router';

export interface ApprovalTokenVerification {
  validFormat: boolean;
  hmacVerified: boolean;
  expired: boolean;
  tokenHash: string;
  quoteId?: string;
  expiresAt?: string;
}

export async function hashApprovalToken(token: string): Promise<string> {
  const clean = token.trim();
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(clean);
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic 64-hex digest if SubtleCrypto unavailable in non-secure context
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`.repeat(4);
}

export function buildClientApprovalPath(token: string): string {
  return `/client-approval?token=${encodeURIComponent(token.trim())}`;
}

export function buildClientApprovalAbsoluteUrl(token: string): string {
  const path = buildClientApprovalPath(token);
  if (typeof window === 'undefined') return path;
  return `${window.location.origin}${path}`;
}

export function extractApprovalTokenFromLocation(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const queryToken = params.get('token') || params.get('t') || '';
  if (queryToken.trim()) {
    return queryToken.trim();
  }

  const rawPath = window.location.pathname || '';
  const normalized = normalizePathname(rawPath);
  if (normalized.startsWith('/client-approval/')) {
    return rawPath.replace(/^\/client-approval\//i, '').split('/')[0]?.trim() || '';
  }
  if (normalized.startsWith('/approve/')) {
    return rawPath.replace(/^\/approve\//i, '').split('/')[0]?.trim() || '';
  }
  return '';
}

export function parseApprovalTokenPayloadUnsafe(token: string): {
  quoteId?: string;
  expiresAtMs?: number;
  readOnly?: boolean;
  validFormat: boolean;
} {
  const parts = token.trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'itw1') {
    return { validFormat: false };
  }
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = atob(padded);
    const parsed = JSON.parse(json);
    if (
      parsed &&
      parsed.v === 1 &&
      typeof parsed.q === 'string' &&
      typeof parsed.exp === 'number' &&
      parsed.ro === 1
    ) {
      return {
        validFormat: true,
        quoteId: parsed.q,
        expiresAtMs: parsed.exp,
        readOnly: true,
      };
    }
  } catch {
    return { validFormat: false };
  }
  return { validFormat: false };
}

export function formatApprovalCountdown(
  expiresAtIso: string,
  nowMs: number = Date.now()
): { expired: boolean; label: string; remainingMs: number } {
  const targetMs = new Date(expiresAtIso).getTime();
  if (!Number.isFinite(targetMs)) {
    return { expired: true, label: 'Invalid expiration', remainingMs: 0 };
  }
  const remainingMs = targetMs - nowMs;
  if (remainingMs <= 0) {
    return { expired: true, label: 'Expired', remainingMs: 0 };
  }

  const totalMinutes = Math.floor(remainingMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;

  if (days > 0) {
    return {
      expired: false,
      label: `${days}d ${hours}h`,
      remainingMs,
    };
  }
  if (hours > 0) {
    return {
      expired: false,
      label: `${hours}h ${mins}m`,
      remainingMs,
    };
  }
  const secs = Math.max(1, Math.floor(remainingMs / 1000));
  return {
    expired: false,
    label: mins > 0 ? `${mins}m` : `${secs}s`,
    remainingMs,
  };
}

export function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const APPROVAL_LINK_TTL_OPTIONS: { hours: number; label: string; sublabel: string }[] = [
  { hours: 24, label: '24 Hours', sublabel: 'Rush Review' },
  { hours: 72, label: '72 Hours', sublabel: '3-Day Window' },
  { hours: 168, label: '7 Days', sublabel: 'Standard' },
  { hours: 336, label: '14 Days', sublabel: 'Extended' },
  { hours: 720, label: '30 Days', sublabel: 'Maximum' },
];
