import express, { Express } from 'express';
import { apiRouter } from './routes/index.ts';
import { billingWebhookHandler } from './routes/billing.ts';

export function createBackendApp(): Express {
  const app = express();

  // Required behind Cloud Run / reverse proxies for accurate protocol and rate limiting
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Baseline security headers (preserve iframe embed compatibility for preview/Cloud Run)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Stripe webhook requires the raw unparsed request Buffer BEFORE express.json()
  app.post(
    '/api/billing/webhook',
    express.raw({ type: 'application/json', limit: '2mb' }),
    billingWebhookHandler
  );

  app.use(express.json({ limit: '18mb' }));

  // Mount master /api router
  app.use('/api', apiRouter);

  return app;
}

export const app = createBackendApp();
