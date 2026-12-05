import { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  getOrganizationRecord,
  getOrgMemberByUid,
  ServerOrgMemberRecord,
  ServerOrgRecord,
} from '../services/billingStore.ts';
import type { UserRole } from '../../src/types/roles.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  org?: ServerOrgRecord;
  orgMember?: ServerOrgMemberRecord | null;
}

export function isValidOrgId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{3,128}$/.test(value);
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Empty authentication token' });
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid authentication token' });
  }
};

export function requireOrgAccess(allowedRoles?: UserRole[]) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized: Authentication required' });
    }

    const rawOrgId =
      req.params?.orgId ||
      (typeof req.query?.orgId === 'string' ? req.query.orgId : undefined) ||
      (typeof req.body?.orgId === 'string' ? req.body.orgId : undefined);

    if (!isValidOrgId(rawOrgId)) {
      return res.status(400).json({ error: 'Valid orgId is required.' });
    }

    const org = await getOrganizationRecord(rawOrgId);
    if (!org) {
      return res.status(404).json({
        code: 'ORG_NOT_PROVISIONED',
        error: 'Workspace billing record not found. Provision the workspace first.',
      });
    }

    const member = await getOrgMemberByUid(rawOrgId, req.user.uid);
    const isOwner = org.ownerUid === req.user.uid;
    const isActiveMember = Boolean(member && member.status === 'Active');

    if (!isOwner && !isActiveMember) {
      return res.status(403).json({
        error: 'Forbidden: You do not belong to this workspace.',
      });
    }

    const effectiveRole: UserRole = isOwner
      ? 'Admin'
      : member?.role || 'Technician';

    if (
      allowedRoles &&
      allowedRoles.length > 0 &&
      !allowedRoles.includes(effectiveRole)
    ) {
      return res.status(403).json({
        error: `Forbidden: Requires one of roles [${allowedRoles.join(', ')}].`,
      });
    }

    req.org = org;
    req.orgMember = member;
    next();
  };
}

// Lightweight per-user sliding window rate limiter for expensive AI/external API endpoints
export function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, number[]>();

  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const key = req.user?.uid || req.ip || 'anonymous';
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (buckets.get(key) || []).filter((t) => t > cutoff);

    if (timestamps.length >= maxRequests) {
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment before trying again.',
      });
    }

    timestamps.push(now);
    buckets.set(key, timestamps);

    // Opportunistic map cleanup to bound memory
    if (buckets.size > 2000) {
      for (const [k, list] of buckets.entries()) {
        if (list.every((t) => t <= cutoff)) buckets.delete(k);
      }
    }

    next();
  };
}
