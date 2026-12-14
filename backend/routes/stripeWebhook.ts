import express, { Router, Request, Response } from 'express';
import Stripe from 'stripe';
import { isValidOrgId } from '../middleware/auth.ts';
import {
  findOrganizationByStripeCustomer,
  getOrganizationRecord,
  isWebhookEventProcessed,
  markWebhookEventProcessed,
  recordWebhookEventLog,
  ServerOrgRecord,
  upsertOrganizationRecord,
  WebhookEventLogStatus,
} from '../services/billingStore.ts';
import {
  applySubscriptionToOrg,
  extractSubscriptionPeriodEnd,
  getStripeClient,
} from '../services/stripeSync.ts';
import { isValidBillingInterval, isValidPlanTier } from '../../src/config/plans.ts';

function extractInvoiceCustomerId(invoice: Stripe.Invoice): string {
  if (typeof invoice.customer === 'string') return invoice.customer;
  return invoice.customer?.id || '';
}

function extractInvoiceSubscriptionId(invoice: Stripe.Invoice): string {
  const legacySub = (invoice as any).subscription;
  if (typeof legacySub === 'string') return legacySub;
  if (legacySub?.id) return String(legacySub.id);

  const parentSub = invoice.parent?.subscription_details?.subscription;
  if (typeof parentSub === 'string') return parentSub;
  if (parentSub?.id) return String(parentSub.id);

  return '';
}

function extractInvoiceOrgId(invoice: Stripe.Invoice): string | null {
  const candidates = [
    invoice.parent?.subscription_details?.metadata?.orgId,
    (invoice as any).subscription_details?.metadata?.orgId,
    invoice.lines?.data?.[0]?.metadata?.orgId,
    invoice.metadata?.orgId,
  ];
  for (const candidate of candidates) {
    if (isValidOrgId(candidate)) return candidate;
  }
  return null;
}

async function resolveOrgForInvoice(
  stripe: Stripe,
  invoice: Stripe.Invoice
): Promise<ServerOrgRecord | null> {
  const directOrgId = extractInvoiceOrgId(invoice);
  if (directOrgId) {
    const org = await getOrganizationRecord(directOrgId);
    if (org) return org;
  }

  const customerId = extractInvoiceCustomerId(invoice);
  if (customerId) {
    const org = await findOrganizationByStripeCustomer(customerId);
    if (org) return org;
  }

  const subId = extractInvoiceSubscriptionId(invoice);
  if (subId) {
    try {
      const sub = await stripe.subscriptions.retrieve(subId);
      const subOrgId = sub.metadata?.orgId;
      if (isValidOrgId(subOrgId)) {
        const org = await getOrganizationRecord(subOrgId);
        if (org) return org;
      }
      const subCustomerId =
        typeof sub.customer === 'string' ? sub.customer : sub.customer?.id || '';
      if (subCustomerId) {
        return await findOrganizationByStripeCustomer(subCustomerId);
      }
    } catch {
      // ignore if subscription lookup fails
    }
  }

  return null;
}

async function safeRecordWebhookTelemetry(params: {
  eventId?: string | null;
  eventType: string;
  status: WebhookEventLogStatus;
  orgId?: string | null;
  subscriptionStatus?: string | null;
  httpStatus: number;
  startedAt: number;
  errorMessage?: string | null;
  endpointPath: string;
}) {
  try {
    await recordWebhookEventLog({
      eventId: params.eventId,
      eventType: params.eventType,
      status: params.status,
      orgId: params.orgId,
      subscriptionStatus: params.subscriptionStatus,
      httpStatus: params.httpStatus,
      latencyMs: Date.now() - params.startedAt,
      errorMessage: params.errorMessage,
      endpointPath: params.endpointPath,
    });
  } catch (err) {
    console.warn('[Stripe Webhook] Telemetry logging error:', err);
  }
}

/**
 * Verified Stripe Webhook Handler (expects raw Buffer body before express.json()).
 * Listens for subscription & invoice lifecycle events and synchronizes
 * the organization's subscription status into Firestore (`organizations/{orgId}`
 * and `organizations/{orgId}/billing/subscription`), PostgreSQL, and local fallback store.
 */
export async function stripeWebhookHandler(req: Request, res: Response) {
  const startedAt = Date.now();
  const endpointPath = req.originalUrl?.split('?')[0] || '/api/billing/webhook';
  const stripe = getStripeClient();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();

  if (!stripe || !webhookSecret) {
    await safeRecordWebhookTelemetry({
      eventType: 'webhook.not_configured',
      status: 'failed',
      httpStatus: 503,
      startedAt,
      errorMessage: 'Stripe webhook secret or client not configured.',
      endpointPath,
    });
    return res.status(503).json({ error: 'Stripe webhook secret not configured.' });
  }

  const signature = req.headers['stripe-signature'];
  if (!signature || typeof signature !== 'string') {
    await safeRecordWebhookTelemetry({
      eventType: 'signature.missing',
      status: 'failed',
      httpStatus: 400,
      startedAt,
      errorMessage: 'Missing Stripe-Signature header.',
      endpointPath,
    });
    return res.status(400).json({ error: 'Missing Stripe-Signature header.' });
  }

  if (!Buffer.isBuffer(req.body)) {
    await safeRecordWebhookTelemetry({
      eventType: 'payload.not_raw',
      status: 'failed',
      httpStatus: 400,
      startedAt,
      errorMessage: 'Webhook endpoint requires raw request body buffer.',
      endpointPath,
    });
    return res.status(400).json({ error: 'Webhook endpoint requires raw request body buffer.' });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.body, signature, webhookSecret);
  } catch (err: any) {
    const errMsg = String(err?.message || err || 'Invalid Stripe webhook signature.');
    console.warn('[Stripe Webhook] Signature verification failed:', errMsg);
    await safeRecordWebhookTelemetry({
      eventType: 'signature.verification_failed',
      status: 'failed',
      httpStatus: 400,
      startedAt,
      errorMessage: errMsg,
      endpointPath,
    });
    return res.status(400).json({ error: 'Invalid Stripe webhook signature.' });
  }

  try {
    if (await isWebhookEventProcessed(event.id)) {
      await safeRecordWebhookTelemetry({
        eventId: event.id,
        eventType: event.type,
        status: 'deduplicated',
        httpStatus: 200,
        startedAt,
        endpointPath,
      });
      return res.json({ received: true, deduplicated: true });
    }

    let updatedOrg: ServerOrgRecord | null = null;

    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        const session = event.data.object as Stripe.Checkout.Session;
        const customerId =
          typeof session.customer === 'string'
            ? session.customer
            : session.customer?.id || '';
        const candidateOrgId = session.metadata?.orgId || session.client_reference_id;
        const org =
          (isValidOrgId(candidateOrgId) ? await getOrganizationRecord(candidateOrgId) : null) ||
          (customerId ? await findOrganizationByStripeCustomer(customerId) : null);
        if (org) {
          const resolvedCustomerId = customerId || org.stripeCustomerId;
          const metaTier = isValidPlanTier(session.metadata?.planTier)
            ? session.metadata.planTier
            : undefined;
          const metaInterval = isValidBillingInterval(session.metadata?.billingInterval)
            ? session.metadata.billingInterval
            : undefined;

          if (session.subscription) {
            const sub =
              typeof session.subscription === 'string'
                ? await stripe.subscriptions.retrieve(session.subscription)
                : session.subscription;
            updatedOrg = await applySubscriptionToOrg(
              { ...org, stripeCustomerId: resolvedCustomerId },
              sub,
              metaTier,
              metaInterval
            );
          } else {
            updatedOrg = await upsertOrganizationRecord({
              ...org,
              stripeCustomerId: resolvedCustomerId,
              updatedAt: new Date().toISOString(),
            });
            console.warn(
              '[Stripe Webhook] Checkout session completed without a subscription; billing status was not activated.'
            );
          }
        }
        break;
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
      case 'customer.subscription.paused':
      case 'customer.subscription.resumed': {
        const subscription = event.data.object as Stripe.Subscription;
        const metaOrgId = subscription.metadata?.orgId;
        const customerId =
          typeof subscription.customer === 'string'
            ? subscription.customer
            : subscription.customer?.id || '';

        const org =
          (isValidOrgId(metaOrgId) ? await getOrganizationRecord(metaOrgId) : null) ||
          (customerId ? await findOrganizationByStripeCustomer(customerId) : null);

        if (org) {
          if (event.type === 'customer.subscription.deleted') {
            updatedOrg = await upsertOrganizationRecord({
              ...org,
              stripeCustomerId: customerId || org.stripeCustomerId || null,
              stripeSubscriptionId: subscription.id || org.stripeSubscriptionId || null,
              subscriptionStatus: 'canceled',
              currentPeriodEnd:
                extractSubscriptionPeriodEnd(subscription) || org.currentPeriodEnd,
              cancelAtPeriodEnd: false,
              updatedAt: new Date().toISOString(),
            });
          } else {
            updatedOrg = await applySubscriptionToOrg(org, subscription);
          }
        }
        break;
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice;
        const org = await resolveOrgForInvoice(stripe, invoice);
        if (org) {
          const customerId = extractInvoiceCustomerId(invoice);
          const subId = extractInvoiceSubscriptionId(invoice);
          updatedOrg = await upsertOrganizationRecord({
            ...org,
            stripeCustomerId: customerId || org.stripeCustomerId || null,
            stripeSubscriptionId: subId || org.stripeSubscriptionId || null,
            subscriptionStatus: 'past_due',
            updatedAt: new Date().toISOString(),
          });
        }
        break;
      }

      case 'invoice.paid':
      case 'invoice.payment_succeeded': {
        const invoice = event.data.object as Stripe.Invoice;
        const org = await resolveOrgForInvoice(stripe, invoice);
        if (org) {
          const subId = extractInvoiceSubscriptionId(invoice);
          if (subId && org.subscriptionStatus !== 'active') {
            try {
              const sub = await stripe.subscriptions.retrieve(subId);
              updatedOrg = await applySubscriptionToOrg(org, sub);
            } catch {
              if (org.subscriptionStatus === 'past_due') {
                updatedOrg = await upsertOrganizationRecord({
                  ...org,
                  subscriptionStatus: 'active',
                  updatedAt: new Date().toISOString(),
                });
              }
            }
          } else if (org.subscriptionStatus === 'past_due') {
            updatedOrg = await upsertOrganizationRecord({
              ...org,
              subscriptionStatus: 'active',
              updatedAt: new Date().toISOString(),
            });
          }
        }
        break;
      }

      default:
        break;
    }

    await markWebhookEventProcessed(event.id);
    await safeRecordWebhookTelemetry({
      eventId: event.id,
      eventType: event.type,
      status: 'processed',
      orgId: updatedOrg?.id || null,
      subscriptionStatus: updatedOrg?.subscriptionStatus || null,
      httpStatus: 200,
      startedAt,
      endpointPath,
    });

    return res.json({
      received: true,
      eventType: event.type,
      ...(updatedOrg
        ? {
            orgId: updatedOrg.id,
            subscriptionStatus: updatedOrg.subscriptionStatus,
          }
        : {}),
    });
  } catch (err: any) {
    const errMsg = String(err?.message || err || 'Webhook handler error.');
    console.error('[Stripe Webhook] Processing error:', errMsg);
    await safeRecordWebhookTelemetry({
      eventId: event.id,
      eventType: event.type,
      status: 'failed',
      httpStatus: 500,
      startedAt,
      errorMessage: errMsg,
      endpointPath,
    });
    return res.status(500).json({ error: 'Webhook handler error.' });
  }
}

export const stripeWebhookRouter = Router();

stripeWebhookRouter.post(
  '/',
  express.raw({ type: 'application/json', limit: '2mb' }),
  stripeWebhookHandler
);
