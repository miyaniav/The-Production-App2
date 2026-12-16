import express, { Express } from 'express';
import helmet from 'helmet';
import { apiRouter } from './routes/index.ts';
import { stripeWebhookRouter } from './routes/stripeWebhook.ts';

export function createBackendApp(): Express {
  const app = express();

  app.use(helmet());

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
  app.use('/api/billing/webhook', stripeWebhookRouter);
  app.use('/api/webhooks/stripe', stripeWebhookRouter);

  app.use(express.json({ limit: '35mb' }));

  // Mount master /api router
  app.use('/api', apiRouter);

  return app;
}

export const app = createBackendApp();
