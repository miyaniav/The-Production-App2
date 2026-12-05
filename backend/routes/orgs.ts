import crypto from 'crypto';
import { Router, Response } from 'express';
import {
  AuthRequest,
  isValidOrgId,
  requireAuth,
  requireOrgAccess,
} from '../middleware/auth.ts';
import {
  createInitialOrgRecord,
  getOrganizationRecord,
  getOrgMemberByUid,
  getOrgMembers,
  upsertOrganizationRecord,
  upsertOrgMemberRecord,
} from '../services/billingStore.ts';
import {
  canAddSeatForPlan,
  isValidBillingInterval,
  isValidPlanTier,
} from '../../src/config/plans.ts';
import type { UserRole } from '../../src/types/roles.ts';

export const orgsRouter = Router();

const VALID_ROLES = new Set<UserRole>([
  'Admin',
  'Production Manager',
  'Warehouse Lead',
  'Lead Engineer',
  'Technician',
  'Finance & Billing',
]);

function slugifyOrgName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'av-workspace';
}

// Provision or sync a tenant workspace record on the server
orgsRouter.post('/provision', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const requestedOrgId = typeof req.body?.orgId === 'string' ? req.body.orgId.trim() : '';
    const requestedSlug = typeof req.body?.slug === 'string' ? req.body.slug.trim() : '';
    const requestedTier = req.body?.planTier;
    const requestedInterval = req.body?.billingInterval;

    if (!rawName || rawName.length < 2 || rawName.length > 128) {
      return res.status(400).json({ error: 'Workspace name must be between 2 and 128 characters.' });
    }

    const orgId =
      requestedOrgId && isValidOrgId(requestedOrgId)
        ? requestedOrgId
        : `org-${crypto.randomBytes(6).toString('hex')}`;

    const existing = await getOrganizationRecord(orgId);
    if (existing) {
      const existingMember = await getOrgMemberByUid(orgId, uid);
      const isOwner = existing.ownerUid === uid;
      const isAdmin = existingMember?.status === 'Active' && existingMember.role === 'Admin';
      if (!isOwner && !isAdmin) {
        return res.status(403).json({
          error: 'Forbidden: Only a workspace Admin or owner can provision or modify this workspace.',
        });
      }

      const updated = await upsertOrganizationRecord({
        ...existing,
        name: rawName,
        slug: requestedSlug ? slugifyOrgName(requestedSlug) : existing.slug,
        updatedAt: new Date().toISOString(),
      });

      return res.json({ organization: updated, created: false });
    }

    const initial = createInitialOrgRecord({
      id: orgId,
      name: rawName,
      slug: slugifyOrgName(requestedSlug || rawName),
      ownerUid: uid,
      planTier: isValidPlanTier(requestedTier) ? requestedTier : 'starter',
      billingInterval: isValidBillingInterval(requestedInterval) ? requestedInterval : 'monthly',
    });

    const savedOrg = await upsertOrganizationRecord(initial);
    const ownerEmail = (req.user?.email || '').toLowerCase() || `${uid}@workspace.local`;
    await upsertOrgMemberRecord({
      id: `${orgId}:${uid}`,
      orgId,
      uid,
      email: ownerEmail,
      displayName: req.user?.name || ownerEmail.split('@')[0],
      role: 'Admin',
      status: 'Active',
      createdAt: new Date().toISOString(),
    });

    return res.status(201).json({ organization: savedOrg, created: true });
  } catch (err: any) {
    console.error('[Orgs] Provision error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to provision workspace.' });
  }
});

// List members & invites for an organization
orgsRouter.get('/:orgId/members', requireAuth, requireOrgAccess(['Admin']), async (req: AuthRequest, res: Response) => {
  try {
    const members = await getOrgMembers(req.org!.id);
    return res.json({
      members: members.map(({ inviteCode: _inviteCode, ...member }) => member),
    });
  } catch (err: any) {
    console.error('[Orgs] List members error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to load workspace members.' });
  }
});

// Invite or add a team member with server-side plan seat-limit enforcement
orgsRouter.post(
  '/:orgId/members',
  requireAuth,
  requireOrgAccess(['Admin']),
  async (req: AuthRequest, res: Response) => {
    try {
      const org = req.org!;
      const email =
        typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const displayName =
        typeof req.body?.displayName === 'string' ? req.body.displayName.trim().slice(0, 128) : '';
      const role = req.body?.role as UserRole;

      if (!email || !email.includes('@') || email.length > 256) {
        return res.status(400).json({ error: 'Valid team member email is required.' });
      }
      if (!VALID_ROLES.has(role)) {
        return res.status(400).json({ error: 'Invalid team role specified.' });
      }

      const currentMembers = await getOrgMembers(org.id);
      const existingByEmail = currentMembers.find((m) => m.email.toLowerCase() === email);
      const occupiedSeats = currentMembers.filter((m) => m.status !== 'Suspended').length;

      if (!existingByEmail && !canAddSeatForPlan(org.planTier, occupiedSeats, org.seatLimit)) {
        return res.status(403).json({
          code: 'SEAT_LIMIT_REACHED',
          error: `Seat limit reached (${org.seatLimit} seats on ${org.planTier} plan). Upgrade your subscription in Billing Settings to add more team members.`,
        });
      }

      const inviteCode =
        existingByEmail?.inviteCode || crypto.randomBytes(12).toString('base64url');
      const memberRecord = await upsertOrgMemberRecord({
        id: existingByEmail?.id || `${org.id}:invite-${crypto.randomBytes(6).toString('hex')}`,
        orgId: org.id,
        uid: existingByEmail?.uid || null,
        email,
        displayName: displayName || existingByEmail?.displayName || email.split('@')[0],
        role,
        status: existingByEmail?.uid ? 'Active' : 'Invited',
        inviteCode,
        createdAt: existingByEmail?.createdAt || new Date().toISOString(),
      });

      return res.status(existingByEmail ? 200 : 201).json({
        member: memberRecord,
        inviteCode,
      });
    } catch (err: any) {
      console.error('[Orgs] Add member error:', err?.message || err);
      return res.status(500).json({ error: 'Failed to create team invite.' });
    }
  }
);

// Accept an organization invite via inviteCode or verified matching email
orgsRouter.post('/:orgId/accept-invite', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const orgId = req.params.orgId;
    if (!isValidOrgId(orgId)) {
      return res.status(400).json({ error: 'Invalid orgId.' });
    }

    const org = await getOrganizationRecord(orgId);
    if (!org) {
      return res.status(404).json({ error: 'Workspace not found.' });
    }

    const uid = req.user!.uid;
    const callerEmail = (req.user?.email || '').toLowerCase();
    const emailVerified = Boolean(req.user?.email_verified);
    const inviteCode = typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim() : '';

    const members = await getOrgMembers(orgId);
    const match = members.find(
      (m) =>
        m.status === 'Invited' &&
        !m.uid &&
        ((inviteCode && m.inviteCode === inviteCode) ||
          (emailVerified && callerEmail && m.email.toLowerCase() === callerEmail))
    );

    if (!match) {
      return res.status(403).json({
        error: 'No matching invitation found for your account or invite code.',
      });
    }

    const activated = await upsertOrgMemberRecord({
      ...match,
      uid,
      email: callerEmail || match.email,
      displayName: req.user?.name || match.displayName,
      status: 'Active',
      inviteCode: null,
    });

    return res.json({ member: activated, organization: org });
  } catch (err: any) {
    console.error('[Orgs] Accept invite error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to accept workspace invite.' });
  }
});
