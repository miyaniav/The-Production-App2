import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { AuthRequest, isValidOrgId, requireAuth } from '../middleware/auth.ts';

export const approvalLinksRouter = Router();

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const configuredSecret =
    process.env.APPROVAL_LINK_HMAC_SECRET?.trim() || process.env.APPROVAL_LINK_SECRET?.trim();
  if (configuredSecret) return configuredSecret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('APPROVAL_LINK_HMAC_SECRET must be configured in production.');
  }
  return EPHEMERAL_SECRET;
}

function isValidQuoteId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

function computeHmacSignature(payloadB64Url: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64Url)
    .digest('base64url');
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

interface SignedApprovalTokenPayload {
  v: 1;
  jti: string;
  q: string;
  o?: string;
  exp: number;
  ro: 1;
}

approvalLinksRouter.post('/generate', requireAuth, (req: AuthRequest, res: Response) => {
  try {
    const { quoteId, orgId, ttlHours, recipientEmail } = req.body || {};

    if (!isValidQuoteId(quoteId)) {
      return res.status(400).json({ error: 'Valid quoteId is required.' });
    }

    if (orgId !== undefined && !isValidOrgId(orgId)) {
      return res.status(400).json({ error: 'Invalid orgId.' });
    }

    const parsedTtl = Number(ttlHours);
    if (!Number.isFinite(parsedTtl) || parsedTtl < 1 || parsedTtl > 720) {
      return res.status(400).json({ error: 'ttlHours must be a number between 1 and 720.' });
    }

    if (
      recipientEmail !== undefined &&
      (typeof recipientEmail !== 'string' || recipientEmail.length > 256)
    ) {
      return res.status(400).json({ error: 'recipientEmail must be a valid string under 256 chars.' });
    }

    const nowMs = Date.now();
    const expiresAtMs = nowMs + Math.round(parsedTtl * 3600 * 1000);
    const issuedAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(expiresAtMs).toISOString();

    const jti = crypto.randomBytes(16).toString('base64url');
    const payloadObj: SignedApprovalTokenPayload = {
      v: 1,
      jti,
      q: quoteId,
      ...(orgId ? { o: orgId } : {}),
      exp: expiresAtMs,
      ro: 1,
    };

    const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
    const signatureB64 = computeHmacSignature(payloadB64);
    const token = `itw1.${payloadB64}.${signatureB64}`;
    const tokenHash = sha256Hex(token);
    const tokenHint = `itw1_...${token.slice(-6)}`;

    return res.json({
      token,
      tokenHash,
      tokenHint,
      issuedAt,
      expiresAt,
      ttlHours: Math.round(parsedTtl),
      readOnly: true,
    });
  } catch (err: any) {
    console.error('[ApprovalLinks] Generate error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to generate signed approval link.' });
  }
});

approvalLinksRouter.post('/verify', (req: Request, res: Response) => {
  try {
    const { token } = req.body || {};
    if (typeof token !== 'string' || token.length < 20 || token.length > 512) {
      return res.status(400).json({
        validFormat: false,
        hmacVerified: false,
        expired: false,
        error: 'Malformed approval token.',
      });
    }

    const parts = token.trim().split('.');
    if (parts.length !== 3 || parts[0] !== 'itw1') {
      return res.json({
        validFormat: false,
        hmacVerified: false,
        expired: false,
        tokenHash: sha256Hex(token.trim()),
      });
    }

    const [, payloadB64, signatureB64] = parts;
    const expectedSig = computeHmacSignature(payloadB64);
    const sigBuf = Buffer.from(signatureB64, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');

    const hmacVerified =
      sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);

    let parsed: Partial<SignedApprovalTokenPayload> | null = null;
    try {
      const jsonStr = Buffer.from(payloadB64, 'base64url').toString('utf8');
      parsed = JSON.parse(jsonStr);
    } catch {
      parsed = null;
    }

    if (
      !parsed ||
      parsed.v !== 1 ||
      !isValidQuoteId(parsed.q) ||
      typeof parsed.exp !== 'number' ||
      parsed.ro !== 1
    ) {
      return res.json({
        validFormat: false,
        hmacVerified: false,
        expired: false,
        tokenHash: sha256Hex(token.trim()),
      });
    }

    const expired = Date.now() >= parsed.exp;

    return res.json({
      validFormat: true,
      hmacVerified,
      expired,
      tokenHash: sha256Hex(token.trim()),
      quoteId: parsed.q,
      orgId: typeof parsed.o === 'string' ? parsed.o : undefined,
      expiresAt: new Date(parsed.exp).toISOString(),
    });
  } catch (err: any) {
    console.error('[ApprovalLinks] Verify error:', err?.message || err);
    return res.status(500).json({ error: 'Token verification failed.' });
  }
});
