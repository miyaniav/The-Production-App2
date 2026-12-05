import { Router } from 'express';
import { isPostgresConfigured } from '../db/index.ts';
import { getStripeClient } from './billing.ts';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  const postgresConfigured = isPostgresConfigured();

  res.json({
    status: 'healthy',
    service: 'StageGrid AV SaaS - Backend API',
    storage: postgresConfigured ? 'PostgreSQL + Firestore' : 'Firestore Multi-Tenant Store',
    stripeConfigured: Boolean(getStripeClient()),
    timestamp: new Date().toISOString(),
  });
});
