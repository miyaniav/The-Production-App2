import { Router, Request, Response } from 'express';
import Stripe from 'stripe';
import {
  AuthRequest,
  isValidOrgId,
  requireAuth,
  requireOrgAccess,
} from '../middleware/auth.ts';
import {
  findOrganizationByStripeCustomer,
  getOrganizationRecord,
  isWebhookEventProcessed,
  markWebhookEventProcessed,
  ServerOrgRecord,
  upsertOrganizationRecord,
} from '../services/billingStore.ts';
import {
  BillingInterval,
  getPlanDefinition,
  isValidBillingInterval,
  isValidPlanTier,
  PlanTier,
  SAAS_PLAN_LIST,
  SAAS_PLANS,
  SubscriptionStatus,
  TRIAL_PERIOD_DAYS,
} from '../../src/config/plans.ts';

export const billingRouter = Router();

let cachedStripeClient: Stripe | null = null;
let cachedStripeKey: string | null = null;

export function getStripeConfigIssue(): string | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim() || '';
  if (!key || key === 'sk_live_or_test_...') {
    return null;
  }
  if (key.startsWith('mk_')) {
    return 'STRIPE_SECRET_KEY is set to a Stripe API key ID (mk_...) instead of the secret key. Copy a Secret key (sk_test_... or sk_live_...) or Restricted key (rk_...) from Stripe Dashboard -> API keys and update STRIPE_SECRET_KEY in Settings -> Secrets.';
  }
  if (key.startsWith('pk_')) {
    return 'STRIPE_SECRET_KEY is set to a Publishable key (pk_...). Use a Secret key (sk_test_... or sk_live_...) or Restricted key (rk_...) in Settings -> Secrets.';
  }
  if (!/^(sk|rk)_(test|live)_[A-Za-z0-9]+$/.test(key) && !/^(sk|rk)_[A-Za-z0-9_]+$/.test(key)) {
    return 'STRIPE_SECRET_KEY must be a valid Stripe Secret key (sk_...) or Restricted key (rk_...). Update STRIPE_SECRET_KEY in Settings -> Secrets.';
  }
  return null;
}

export function getStripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim() || '';
  if (!key || key === 'sk_live_or_test_...' || getStripeConfigIssue()) {
    cachedStripeClient = null;
    cachedStripeKey = null;
    return null;
  }
  if (!cachedStripeClient || cachedStripeKey !== key) {
    cachedStripeClient = new Stripe(key);
    cachedStripeKey = key;
  }
  return cachedStripeClient;
}

function getStripePriceId(tier: PlanTier, interval: BillingInterval): string | null {
  const envKey = `STRIPE_PRICE_${tier.toUpperCase()}_${interval.toUpperCase()}`;
  const value = process.env[envKey]?.trim();
  return value || null;
}

function resolveSafeReturnOrigin(req: Request): string | null {
  const configuredAppUrl = process.env.APP_URL?.trim();
  const requestOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';

  const allowedSet = new Set<string>();
  const extraOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const item of extraOrigins) {
    try {
      const parsed = new URL(item);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        allowedSet.add(parsed.origin);
      }
    } catch {
      // Ignore invalid configured origins.
    }
  }

  let configuredOrigin: string | null = null;

  if (configuredAppUrl) {
    try {
      const parsed = new URL(configuredAppUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        configuredOrigin = parsed.origin;
        allowedSet.add(configuredOrigin);
      }
    } catch {
      // ignore invalid APP_URL
    }
  }

  if (requestOrigin) {
    try {
      const parsedOrigin = new URL(requestOrigin);
      if (parsedOrigin.protocol === 'http:' || parsedOrigin.protocol === 'https:') {
        const isLocalDevelopmentOrigin =
          process.env.NODE_ENV !== 'production' &&
          ['localhost', '127.0.0.1'].includes(parsedOrigin.hostname);
        if (allowedSet.has(parsedOrigin.origin) || isLocalDevelopmentOrigin) {
          return parsedOrigin.origin;
        }
      }
    } catch {
      // ignore invalid origin
    }
  }

  return configuredOrigin;
}

function mapStripeStatus(rawStatus: string | undefined | null): SubscriptionStatus {
  switch (rawStatus) {
    case 'active':
      return 'active';
    case 'trialing':
      return 'trialing';
    case 'past_due':
    case 'unpaid':
    case 'incomplete':
      return 'past_due';
    case 'canceled':
    case 'incomplete_expired':
    case 'paused':
      return 'canceled';
    default:
      return 'trialing';
  }
}

function sanitizeOrgBillingResponse(org: ServerOrgRecord) {
  const plan = getPlanDefinition(org.planTier);
  return {
    id: org.id,
    name: org.name,
    slug: org.slug,
    planTier: org.planTier,
    planName: plan.name,
    billingInterval: org.billingInterval,
    subscriptionStatus: org.subscriptionStatus,
    seatLimit: org.seatLimit,
    activeQuotesLimit: org.activeQuotesLimit,
    trialEndsAt: org.trialEndsAt,
    currentPeriodEnd: org.currentPeriodEnd,
    cancelAtPeriodEnd: org.cancelAtPeriodEnd,
    hasStripeCustomer: Boolean(org.stripeCustomerId),
    hasActiveSubscription: Boolean(org.stripeSubscriptionId),
    features: {
      aiAssistantIncluded: plan.aiAssistantIncluded,
      googleWorkspaceSyncIncluded: plan.googleWorkspaceSyncIncluded,
      customWhiteLabelBranding: plan.customWhiteLabelBranding,
      clientApprovalPortals: plan.clientApprovalPortals,
      payrollTaxEngine: plan.payrollTaxEngine,
    },
    updatedAt: org.updatedAt,
  };
}

function extractSubscriptionPeriodEnd(sub: Stripe.Subscription): string | null {
  const firstItemEnd = sub.items?.data?.[0]?.current_period_end;
  const rawEnd = firstItemEnd || (sub as any).current_period_end || sub.trial_end;
  if (typeof rawEnd === 'number' && rawEnd > 0) {
    return new Date(rawEnd * 1000).toISOString();
  }
  return null;
}

function inferTierFromSubscription(sub: Stripe.Subscription, fallback: PlanTier): PlanTier {
  const metaTier = sub.metadata?.planTier;
  if (isValidPlanTier(metaTier)) return metaTier;

  const priceId = sub.items?.data?.[0]?.price?.id;
  if (priceId) {
    for (const tier of ['starter', 'studio', 'enterprise'] as PlanTier[]) {
      if (
        getStripePriceId(tier, 'monthly') === priceId ||
        getStripePriceId(tier, 'annual') === priceId
      ) {
        return tier;
      }
    }
  }
  return fallback;
}

function inferIntervalFromSubscription(
  sub: Stripe.Subscription,
  fallback: BillingInterval
): BillingInterval {
  const metaInterval = sub.metadata?.billingInterval;
  if (isValidBillingInterval(metaInterval)) return metaInterval;
  const recurringInterval = sub.items?.data?.[0]?.price?.recurring?.interval;
  if (recurringInterval === 'year') return 'annual';
  if (recurringInterval === 'month') return 'monthly';
  return fallback;
}

async function applySubscriptionToOrg(
  org: ServerOrgRecord,
  sub: Stripe.Subscription,
  overrideTier?: PlanTier,
  overrideInterval?: BillingInterval
): Promise<ServerOrgRecord> {
  const nextTier = overrideTier || inferTierFromSubscription(sub, org.planTier);
  const nextInterval = overrideInterval || inferIntervalFromSubscription(sub, org.billingInterval);
  const plan = SAAS_PLANS[nextTier];

  const updated: ServerOrgRecord = {
    ...org,
    planTier: nextTier,
    billingInterval: nextInterval,
    subscriptionStatus: mapStripeStatus(sub.status),
    stripeCustomerId:
      typeof sub.customer === 'string' ? sub.customer : sub.customer?.id || org.stripeCustomerId,
    stripeSubscriptionId: sub.id,
    seatLimit: plan.seatLimit,
    activeQuotesLimit: plan.activeQuotesLimit,
    trialEndsAt: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : org.trialEndsAt,
    currentPeriodEnd: extractSubscriptionPeriodEnd(sub) || org.currentPeriodEnd,
    cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
    updatedAt: new Date().toISOString(),
  };

  return upsertOrganizationRecord(updated);
}

// Public SaaS Plan Catalog
billingRouter.get('/plans', (_req: Request, res: Response) => {
  res.json({
    plans: SAAS_PLAN_LIST,
    trialDays: TRIAL_PERIOD_DAYS,
    stripeConfigured: Boolean(getStripeClient()),
    stripeConfigError: getStripeConfigIssue(),
    webhookConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim()),
  });
});

// Authenticated Org Billing Status (+ optional Checkout Session reconciliation)
billingRouter.get('/status', requireAuth, requireOrgAccess(), async (req: AuthRequest, res: Response) => {
  try {
    let org = req.org!;
    const stripe = getStripeClient();
    const sessionId = typeof req.query.session_id === 'string' ? req.query.session_id.trim() : '';

    if (stripe && sessionId && /^cs_[a-zA-Z0-9_]+$/.test(sessionId)) {
      try {
        const session = await stripe.checkout.sessions.retrieve(sessionId, {
          expand: ['subscription'],
        });
        if (session.metadata?.orgId === org.id) {
          const customerId =
            typeof session.customer === 'string'
              ? session.customer
              : session.customer?.id || org.stripeCustomerId;
          const metaTier = isValidPlanTier(session.metadata?.planTier)
            ? session.metadata.planTier
            : undefined;
          const metaInterval = isValidBillingInterval(session.metadata?.billingInterval)
            ? session.metadata.billingInterval
            : undefined;

          if (session.subscription && typeof session.subscription !== 'string') {
            org = await applySubscriptionToOrg(
              { ...org, stripeCustomerId: customerId || org.stripeCustomerId },
              session.subscription,
              metaTier,
              metaInterval
            );
          } else if (typeof session.subscription === 'string') {
            const sub = await stripe.subscriptions.retrieve(session.subscription);
            org = await applySubscriptionToOrg(
              { ...org, stripeCustomerId: customerId || org.stripeCustomerId },
              sub,
              metaTier,
              metaInterval
            );
          }
        }
      } catch (reconcileErr: any) {
        console.warn('[Billing] Checkout session reconciliation non-fatal:', reconcileErr?.message);
      }
    }

    return res.json({
      organization: sanitizeOrgBillingResponse(org),
      stripeConfigured: Boolean(stripe),
      stripeConfigError: getStripeConfigIssue(),
      webhookConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim()),
    });
  } catch (err: any) {
    console.error('[Billing] Status lookup failed:', err?.message || err);
    return res.status(500).json({ error: 'Unable to retrieve workspace billing status.' });
  }
});

// Create Stripe Checkout Session for Subscription Upgrade / Activation
billingRouter.post(
  '/checkout',
  requireAuth,
  requireOrgAccess(['Admin', 'Finance & Billing']),
  async (req: AuthRequest, res: Response) => {
    try {
      const stripe = getStripeClient();
      if (!stripe) {
        const keyIssue = getStripeConfigIssue();
        return res.status(503).json({
          code: keyIssue ? 'STRIPE_KEY_INVALID' : 'STRIPE_NOT_CONFIGURED',
          error:
            keyIssue ||
            'Stripe billing is not configured yet. Add a valid STRIPE_SECRET_KEY (sk_...) in server environment secrets to activate live subscriptions.',
        });
      }

      const org = req.org!;
      const requestedTier = req.body?.planTier;
      const requestedInterval = req.body?.interval || 'monthly';

      if (!isValidPlanTier(requestedTier)) {
        return res.status(400).json({ error: 'Invalid planTier. Choose starter, studio, or enterprise.' });
      }
      if (!isValidBillingInterval(requestedInterval)) {
        return res.status(400).json({ error: 'Invalid billing interval. Choose monthly or annual.' });
      }

      const plan = SAAS_PLANS[requestedTier];
      const returnOrigin = resolveSafeReturnOrigin(req);
      if (!returnOrigin) {
        return res.status(503).json({
          code: 'APP_URL_NOT_CONFIGURED',
          error: 'Set APP_URL or an allowed ALLOWED_ORIGINS entry before enabling Stripe billing.',
        });
      }

      let customerId = org.stripeCustomerId || undefined;
      if (!customerId) {
        const customer = await stripe.customers.create({
          name: org.name,
          email: req.user?.email || undefined,
          metadata: {
            orgId: org.id,
            ownerUid: org.ownerUid,
          },
        });
        customerId = customer.id;
        await upsertOrganizationRecord({
          ...org,
          stripeCustomerId: customerId,
          updatedAt: new Date().toISOString(),
        });
      }

      const configuredPriceId = getStripePriceId(requestedTier, requestedInterval);
      const unitAmountCents =
        (requestedInterval === 'annual' ? plan.annualTotalUsd : plan.monthlyPriceUsd) * 100;

      const lineItem: Stripe.Checkout.SessionCreateParams.LineItem = configuredPriceId
        ? { price: configuredPriceId, quantity: 1 }
        : {
            price_data: {
              currency: 'usd',
              product_data: {
                name: `StageGrid AV — ${plan.name} Plan`,
                description: plan.tagline,
              },
              unit_amount: unitAmountCents,
              recurring: {
                interval: requestedInterval === 'annual' ? 'year' : 'month',
              },
            },
            quantity: 1,
          };

      const shouldOfferTrial = !org.stripeSubscriptionId && org.subscriptionStatus === 'trialing';

      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        customer: customerId,
        allow_promotion_codes: true,
        billing_address_collection: 'auto',
        line_items: [lineItem],
        subscription_data: {
          ...(shouldOfferTrial ? { trial_period_days: TRIAL_PERIOD_DAYS } : {}),
          metadata: {
            orgId: org.id,
            planTier: requestedTier,
            billingInterval: requestedInterval,
          },
        },
        metadata: {
          orgId: org.id,
          planTier: requestedTier,
          billingInterval: requestedInterval,
          initiatedByUid: req.user!.uid,
        },
        success_url: `${returnOrigin}/settings?tab=billing&checkout=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${returnOrigin}/settings?tab=billing&checkout=canceled`,
      });

      if (!session.url) {
        return res.status(502).json({ error: 'Stripe Checkout session did not return a redirect URL.' });
      }

      return res.json({
        url: session.url,
        sessionId: session.id,
      });
    } catch (err: any) {
      if (err?.type === 'StripeAuthenticationError') {
        console.warn('[Billing] Checkout rejected due to invalid Stripe API credentials.');
        return res.status(503).json({
          code: 'STRIPE_KEY_INVALID',
          error:
            'Stripe rejected the configured STRIPE_SECRET_KEY. Ensure STRIPE_SECRET_KEY is an active Secret key (sk_...) or Restricted key (rk_...) from Stripe Dashboard -> API keys.',
        });
      }
      console.error('[Billing] Checkout session creation failed:', err?.message || err);
      return res.status(500).json({
        error: err?.message || 'Unable to start Stripe Checkout session.',
      });
    }
  }
);

// Create Stripe Customer Portal Session for Self-Serve Management & Invoices
billingRouter.post(
  '/portal',
  requireAuth,
  requireOrgAccess(['Admin', 'Finance & Billing']),
  async (req: AuthRequest, res: Response) => {
    try {
      const stripe = getStripeClient();
      if (!stripe) {
        const keyIssue = getStripeConfigIssue();
        return res.status(503).json({
          code: keyIssue ? 'STRIPE_KEY_INVALID' : 'STRIPE_NOT_CONFIGURED',
          error:
            keyIssue ||
            'Stripe billing is not configured yet. Add a valid STRIPE_SECRET_KEY (sk_...) in server environment secrets.',
        });
      }

      const org = req.org!;
      if (!org.stripeCustomerId) {
        return res.status(400).json({
          error: 'Activate a subscription plan first before opening the billing portal.',
        });
      }

      const returnOrigin = resolveSafeReturnOrigin(req);
      if (!returnOrigin) {
        return res.status(503).json({
          code: 'APP_URL_NOT_CONFIGURED',
          error: 'Set APP_URL or an allowed ALLOWED_ORIGINS entry before enabling Stripe billing.',
        });
      }
      const portalSession = await stripe.billingPortal.sessions.create({
        customer: org.stripeCustomerId,
        return_url: `${returnOrigin}/settings?tab=billing`,
      });

      return res.json({ url: portalSession.url });
    } catch (err: any) {
      if (err?.type === 'StripeAuthenticationError') {
        console.warn('[Billing] Customer Portal rejected due to invalid Stripe API credentials.');
        return res.status(503).json({
          code: 'STRIPE_KEY_INVALID',
          error:
            'Stripe rejected the configured STRIPE_SECRET_KEY. Ensure STRIPE_SECRET_KEY is an active Secret key (sk_...) or Restricted key (rk_...) from Stripe Dashboard -> API keys.',
        });
      }
      console.error('[Billing] Customer Portal session failed:', err?.message || err);
      return res.status(500).json({
        error: err?.message || 'Unable to open Stripe Customer Portal.',
      });
    }
  }
);

// Raw-Body Stripe Webhook Handler (mounted BEFORE express.json() in app.ts)
export async function billingWebhookHandler(req: Request, res: Response) {
  const stripe = getStripeClient();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();

  if (!stripe || !webhookSecret) {
    return res.status(503).json({ error: 'Stripe webhook secret not configured.' });
  }

  const signature = req.headers['stripe-signature'];
  if (!signature || typeof signature !== 'string') {
    return res.status(400).json({ error: 'Missing Stripe-Signature header.' });
  }

  if (!Buffer.isBuffer(req.body)) {
    return res.status(400).json({ error: 'Webhook endpoint requires raw request body buffer.' });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.body, signature, webhookSecret);
  } catch (err: any) {
    console.warn('[Stripe Webhook] Signature verification failed:', err?.message || err);
    return res.status(400).json({ error: 'Invalid Stripe webhook signature.' });
  }

  try {
    if (await isWebhookEventProcessed(event.id)) {
      return res.json({ received: true, deduplicated: true });
    }

    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const orgId = session.metadata?.orgId;
        if (isValidOrgId(orgId)) {
          const org = await getOrganizationRecord(orgId);
          if (org) {
            const customerId =
              typeof session.customer === 'string'
                ? session.customer
                : session.customer?.id || org.stripeCustomerId;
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
              await applySubscriptionToOrg(
                { ...org, stripeCustomerId: customerId || org.stripeCustomerId },
                sub,
                metaTier,
                metaInterval
              );
            } else {
              await upsertOrganizationRecord({
                ...org,
                stripeCustomerId: customerId || org.stripeCustomerId,
                updatedAt: new Date().toISOString(),
              });
              console.warn(
                '[Stripe Webhook] Checkout session completed without a subscription; billing status was not activated.'
              );
            }
          }
        }
        break;
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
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
          await applySubscriptionToOrg(org, subscription);
        }
        break;
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice;
        const customerId =
          typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id || '';
        const org = customerId ? await findOrganizationByStripeCustomer(customerId) : null;
        if (org) {
          await upsertOrganizationRecord({
            ...org,
            subscriptionStatus: 'past_due',
            updatedAt: new Date().toISOString(),
          });
        }
        break;
      }

      case 'invoice.paid': {
        const invoice = event.data.object as Stripe.Invoice;
        const customerId =
          typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id || '';
        const org = customerId ? await findOrganizationByStripeCustomer(customerId) : null;
        if (org && org.subscriptionStatus === 'past_due') {
          await upsertOrganizationRecord({
            ...org,
            subscriptionStatus: 'active',
            updatedAt: new Date().toISOString(),
          });
        }
        break;
      }

      default:
        break;
    }

    await markWebhookEventProcessed(event.id);
    return res.json({ received: true });
  } catch (err: any) {
    console.error('[Stripe Webhook] Processing error:', err?.message || err);
    return res.status(500).json({ error: 'Webhook handler error.' });
  }
}
