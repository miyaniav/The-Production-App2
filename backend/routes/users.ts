import { Router } from 'express';
import { requireAuth, requireOrgAccess, AuthRequest } from '../middleware/auth.ts';
import { isPostgresConfigured } from '../db/index.ts';
import { getOrCreateUser } from '../db/users.ts';
import { getOrgMembers } from '../services/billingStore.ts';

export const usersRouter = Router();

// Synchronize authenticated Firebase Auth user with PostgreSQL if configured
usersRouter.post('/sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized: No verified user' });
    }
    const email = req.user.email || `${req.user.uid}@user.local`;

    if (!isPostgresConfigured()) {
      return res.json({
        uid: req.user.uid,
        email,
        displayName: req.user.name || email.split('@')[0],
      });
    }

    const user = await getOrCreateUser(req.user.uid, email, req.user.name || undefined);
    res.json(user);
  } catch (error: any) {
    console.error('Failed to sync user:', error);
    res.status(500).json({ error: error.message || 'Failed to sync user' });
  }
});

// Retrieve team members scoped strictly to caller's authorized organization
usersRouter.get('/', requireAuth, requireOrgAccess(), async (req: AuthRequest, res) => {
  try {
    const members = await getOrgMembers(req.org!.id);
    res.json(
      members
        .filter((member) => member.status !== 'Invited')
        .map(({ inviteCode: _inviteCode, ...member }) => member)
    );
  } catch (error: any) {
    console.error('Failed to fetch organization users:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch users' });
  }
});
