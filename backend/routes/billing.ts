import { Router, Request, Response } from 'express';
import Stripe from 'stripe';
import {
  AuthRequest,
  createRateLimiter,
  isValidOrgId,
  requireAuth,
  requireOrgAccess,
} from '../middleware/auth.ts';
import {
  findOrganizationByStripeCustomer,
  getOrganizationRecord,
  getWebhookHealthMetrics24h,
  listAdminOrganizationsForUid,
  ServerOrgRecord,
  upsertOrganizationRecord,
  webhookTelemetryEmitter,
} from '../services/billingStore.ts';
import {
  applySubscriptionToOrg,
  buildUpdatedRecordFromSubscription,
  getStripeClient,
  getStripeConfigIssue,
  getStripePriceId,
} from '../services/stripeSync.ts';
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
export { getStripeClient, getStripeConfigIssue };

function resolveSafeReturnOrigin(req: Request): string | null {
  const configuredAppUrl = process.env.APP_URL?.trim();
  const requestOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  const refererHeader = typeof req.headers.referer === 'string' ? req.headers.referer.trim() : '';
  const forwardedHostHeader = req.headers['x-forwarded-host'];
  const rawForwardedHost = Array.isArray(forwardedHostHeader)
    ? forwardedHostHeader[0]
    : forwardedHostHeader;
  const reqHost = (rawForwardedHost || req.get('host') || '').split(',')[0].trim();

  const allowedSet = new Set<string>([
    'https://stagegrid.shop',
    'https://www.stagegrid.shop',
  ]);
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

  const isTrustedCandidateOrigin = (rawOrigin: string): string | null => {
    if (!rawOrigin) return null;
    try {
      const parsedOrigin = new URL(rawOrigin);
      if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
        return null;
      }
      const isSameHost = Boolean(reqHost && parsedOrigin.host === reqHost);
      const isStageGridDomain =
        parsedOrigin.protocol === 'https:' &&
        (parsedOrigin.hostname === 'stagegrid.shop' ||
          parsedOrigin.hostname.endsWith('.stagegrid.shop'));
      const isPreviewHost =
        process.env.NODE_ENV !== 'production' &&
        parsedOrigin.protocol === 'https:' &&
        parsedOrigin.hostname.endsWith('.run.app');
      const isLocalDevelopmentOrigin =
        process.env.NODE_ENV !== 'production' &&
        ['localhost', '127.0.0.1'].includes(parsedOrigin.hostname);

      if (
        allowedSet.has(parsedOrigin.origin) ||
        isSameHost ||
        isStageGridDomain ||
        isPreviewHost ||
        isLocalDevelopmentOrigin
      ) {
        return parsedOrigin.origin;
      }
    } catch {
      // ignore invalid origin
    }
    return null;
  };

  const trustedOrigin = isTrustedCandidateOrigin(requestOrigin);
  if (trustedOrigin) return trustedOrigin;

  if (refererHeader) {
    try {
      const trustedRefererOrigin = isTrustedCandidateOrigin(new URL(refererHeader).origin);
      if (trustedRefererOrigin) return trustedRefererOrigin;
    } catch {
      // ignore invalid referer
    }
  }

  const reqHostName = reqHost.split(':')[0]?.toLowerCase() || '';
  const isLoopbackReqHost = ['localhost', '127.0.0.1', '0.0.0.0'].includes(reqHostName);
  if (isLoopbackReqHost && configuredOrigin) {
    return configuredOrigin;
  }

  if (reqHost) {
    const proto =
      req.protocol === 'https' || req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
    return `${proto}://${reqHost}`;
  }

  return configuredOrigin;
}

async function findStripeCustomerForOrg(
  stripe: Stripe,
  orgId: string
): Promise<Stripe.Customer | null> {
  if (!isValidOrgId(orgId)) return null;
  try {
    const search = await stripe.customers.search({
      query: `metadata['orgId']:'${orgId}'`,
      limit: 1,
    });
    const found = search.data.find(
      (c) => (c as unknown as { deleted?: boolean }).deleted !== true
    );
    return found || null;
  } catch {
    return null;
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
    hasActiveSubscription:
      Boolean(org.stripeSubscriptionId) && org.subscriptionStatus !== 'canceled',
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

const syncRateLimiter = createRateLimiter(10, 60_000);

const SUBSCRIPTION_PRIORITY: Record<string, number> = {
  active: 5,
  trialing: 4,
  past_due: 3,
  unpaid: 2,
  incomplete: 2,
  paused: 1,
  canceled: 1,
  incomplete_expired: 0,
};

function selectAuthoritativeSubscription(
  subs: Stripe.Subscription[]
): Stripe.Subscription | null {
  if (!subs.length) return null;
  return [...subs].sort((a, b) => {
    const scoreDiff =
      (SUBSCRIPTION_PRIORITY[b.status] ?? 0) - (SUBSCRIPTION_PRIORITY[a.status] ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    return (b.created || 0) - (a.created || 0);
  })[0];
}

interface SyncWorkspaceOutcome {
  orgId: string;
  orgName: string;
  outcome: 'updated' | 'unchanged' | 'no_stripe_record' | 'error';
  previousStatus: SubscriptionStatus;
  currentStatus: SubscriptionStatus;
  previousPlanTier: PlanTier;
  currentPlanTier: PlanTier;
  billingInterval: BillingInterval;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  message: string;
  updatedRecord: ServerOrgRecord;
}

async function syncSingleOrganizationFromStripe(
  stripe: Stripe,
  org: ServerOrgRecord
): Promise<SyncWorkspaceOutcome> {
  const previousStatus = org.subscriptionStatus;
  const previousPlanTier = org.planTier;

  let resolvedCustomerId: string | null = org.stripeCustomerId || null;
  let staleSubscriptionCleared = false;
  let staleCustomerCleared = false;
  let authoritativeSub: Stripe.Subscription | null = null;

  // 1. Direct lookup via stored stripeSubscriptionId when available
  if (org.stripeSubscriptionId) {
    try {
      const sub = await stripe.subscriptions.retrieve(org.stripeSubscriptionId);
      authoritativeSub = sub;
      if (typeof sub.customer === 'string') {
        resolvedCustomerId = sub.customer;
      } else if (sub.customer?.id) {
        resolvedCustomerId = sub.customer.id;
      }
    } catch (err: any) {
      if (err?.code === 'resource_missing') {
        staleSubscriptionCleared = true;
      } else {
        throw err;
      }
    }
  }

  // 2. Verify or discover Stripe Customer when subscription not yet resolved
  if (!authoritativeSub) {
    if (resolvedCustomerId) {
      try {
        const cust = await stripe.customers.retrieve(resolvedCustomerId);
        if ('deleted' in cust && cust.deleted) {
          resolvedCustomerId = null;
          staleCustomerCleared = true;
        }
      } catch (err: any) {
        if (err?.code === 'resource_missing') {
          resolvedCustomerId = null;
          staleCustomerCleared = true;
        } else {
          throw err;
        }
      }
    }

    if (!resolvedCustomerId) {
      const recovered = await findStripeCustomerForOrg(stripe, org.id);
      if (recovered) {
        resolvedCustomerId = recovered.id;
      }
    }

    if (resolvedCustomerId) {
      const listed = await stripe.subscriptions.list({
        customer: resolvedCustomerId,
        status: 'all',
        limit: 10,
      });
      authoritativeSub = selectAuthoritativeSubscription(listed.data);
    }
  }

  // 3. Fallback search by subscription orgId metadata
  if (!authoritativeSub) {
    try {
      const searched = await stripe.subscriptions.search({
        query: `metadata['orgId']:'${org.id}'`,
        limit: 5,
      });
      authoritativeSub = selectAuthoritativeSubscription(searched.data);
      if (authoritativeSub && !resolvedCustomerId) {
        resolvedCustomerId =
          typeof authoritativeSub.customer === 'string'
            ? authoritativeSub.customer
            : authoritativeSub.customer?.id || null;
      }
    } catch {
      // Search may be unavailable on restricted keys; non-fatal fallback
    }
  }

  // 4. Reconcile database record cleanly
  if (authoritativeSub) {
    const { nextRecord, changed } = buildUpdatedRecordFromSubscription(org, authoritativeSub);
    const saved = changed ? await upsertOrganizationRecord(nextRecord) : org;
    const diffs: string[] = [];
    if (previousStatus !== saved.subscriptionStatus) {
      diffs.push(`status ${previousStatus} → ${saved.subscriptionStatus}`);
    }
    if (previousPlanTier !== saved.planTier) {
      diffs.push(`plan ${previousPlanTier} → ${saved.planTier}`);
    }
    if (org.billingInterval !== saved.billingInterval) {
      diffs.push(`interval ${org.billingInterval} → ${saved.billingInterval}`);
    }
    if (org.stripeSubscriptionId !== saved.stripeSubscriptionId) {
      diffs.push('linked subscription ID');
    }

    return {
      orgId: saved.id,
      orgName: saved.name,
      outcome: changed ? 'updated' : 'unchanged',
      previousStatus,
      currentStatus: saved.subscriptionStatus,
      previousPlanTier,
      currentPlanTier: saved.planTier,
      billingInterval: saved.billingInterval,
      stripeCustomerId: saved.stripeCustomerId || null,
      stripeSubscriptionId: saved.stripeSubscriptionId || null,
      message: changed
        ? `Reconciled from Stripe (${diffs.length ? diffs.join(', ') : 'period dates refreshed'}).`
        : `Already in sync with Stripe (${saved.subscriptionStatus}, ${SAAS_PLANS[saved.planTier].name}).`,
      updatedRecord: saved,
    };
  }

  // 5. Stripe customer exists with no active/historical subscriptions, OR stale local Stripe IDs
  const hasActiveTrialWindow = Boolean(
    org.trialEndsAt && !Number.isNaN(Date.parse(org.trialEndsAt)) && Date.parse(org.trialEndsAt) > Date.now()
  );
  const reconciledStatus: SubscriptionStatus =
    org.stripeSubscriptionId || staleSubscriptionCleared || org.subscriptionStatus === 'active'
      ? hasActiveTrialWindow
        ? 'trialing'
        : 'canceled'
      : org.subscriptionStatus;

  const needsCleanupUpdate =
    Boolean(org.stripeSubscriptionId) ||
    staleSubscriptionCleared ||
    staleCustomerCleared ||
    (org.stripeCustomerId || null) !== resolvedCustomerId ||
    reconciledStatus !== org.subscriptionStatus;

  if (resolvedCustomerId || needsCleanupUpdate) {
    let saved = org;
    if (needsCleanupUpdate) {
      saved = await upsertOrganizationRecord({
        ...org,
        subscriptionStatus: reconciledStatus,
        stripeCustomerId: resolvedCustomerId,
        stripeSubscriptionId: null,
        cancelAtPeriodEnd: false,
        updatedAt: new Date().toISOString(),
      });
    }

    return {
      orgId: saved.id,
      orgName: saved.name,
      outcome: needsCleanupUpdate ? 'updated' : resolvedCustomerId ? 'unchanged' : 'no_stripe_record',
      previousStatus,
      currentStatus: saved.subscriptionStatus,
      previousPlanTier,
      currentPlanTier: saved.planTier,
      billingInterval: saved.billingInterval,
      stripeCustomerId: saved.stripeCustomerId || null,
      stripeSubscriptionId: null,
      message: resolvedCustomerId
        ? needsCleanupUpdate
          ? `Linked Stripe customer (${resolvedCustomerId}) with no subscriptions; status set to ${saved.subscriptionStatus}.`
          : 'Stripe customer found with no subscriptions yet.'
        : 'Cleared stale Stripe references from another environment; no matching Stripe record found.',
      updatedRecord: saved,
    };
  }

  return {
    orgId: org.id,
    orgName: org.name,
    outcome: 'no_stripe_record',
    previousStatus,
    currentStatus: org.subscriptionStatus,
    previousPlanTier,
    currentPlanTier: org.planTier,
    billingInterval: org.billingInterval,
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    message: 'No Stripe customer or subscription found yet for this workspace.',
    updatedRecord: org,
  };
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
        if (
          session.metadata?.orgId === org.id ||
          session.client_reference_id === org.id
        ) {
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

// Admin Utility: Manually reconcile local database subscription statuses from live Stripe API
billingRouter.post(
  '/sync',
  requireAuth,
  syncRateLimiter,
  requireOrgAccess(['Admin']),
  async (req: AuthRequest, res: Response) => {
    try {
      const stripe = getStripeClient();
      if (!stripe) {
        const keyIssue = getStripeConfigIssue();
        return res.status(503).json({
          code: keyIssue ? 'STRIPE_KEY_INVALID' : 'STRIPE_NOT_CONFIGURED',
          error:
            keyIssue ||
            'Stripe billing is not configured yet. Add a valid STRIPE_SECRET_KEY (rk_... or sk_...) in Settings -> Secrets.',
        });
      }

      const rawScope = req.body?.scope;
      if (rawScope !== undefined && rawScope !== 'current' && rawScope !== 'all') {
        return res.status(400).json({ error: 'Invalid scope. Use "current" or "all".' });
      }
      const scope: 'current' | 'all' = rawScope === 'all' ? 'all' : 'current';

      const activeOrg = req.org!;
      let targets: ServerOrgRecord[] = [activeOrg];

      if (scope === 'all') {
        const adminOrgs = await listAdminOrganizationsForUid(req.user!.uid);
        const byId = new Map<string, ServerOrgRecord>();
        byId.set(activeOrg.id, activeOrg);
        for (const item of adminOrgs) {
          if (!byId.has(item.id)) {
            byId.set(item.id, item);
          }
        }
        targets = Array.from(byId.values());
      }

      const results: Array<Omit<SyncWorkspaceOutcome, 'updatedRecord'>> = [];
      let updatedActiveOrg = activeOrg;
      const summary = {
        total: targets.length,
        updated: 0,
        unchanged: 0,
        noStripeRecord: 0,
        errors: 0,
      };

      for (const target of targets) {
        try {
          const outcome = await syncSingleOrganizationFromStripe(stripe, target);
          if (outcome.orgId === activeOrg.id) {
            updatedActiveOrg = outcome.updatedRecord;
          }
          if (outcome.outcome === 'updated') summary.updated += 1;
          else if (outcome.outcome === 'unchanged') summary.unchanged += 1;
          else if (outcome.outcome === 'no_stripe_record') summary.noStripeRecord += 1;

          const { updatedRecord: _omit, ...publicRow } = outcome;
          results.push(publicRow);
        } catch (itemErr: any) {
          if (itemErr?.type === 'StripeAuthenticationError') {
            throw itemErr;
          }
          summary.errors += 1;
          results.push({
            orgId: target.id,
            orgName: target.name,
            outcome: 'error',
            previousStatus: target.subscriptionStatus,
            currentStatus: target.subscriptionStatus,
            previousPlanTier: target.planTier,
            currentPlanTier: target.planTier,
            billingInterval: target.billingInterval,
            stripeCustomerId: target.stripeCustomerId || null,
            stripeSubscriptionId: target.stripeSubscriptionId || null,
            message: itemErr?.message || 'Failed to query Stripe API for this workspace.',
          });
        }
      }

      return res.json({
        syncedAt: new Date().toISOString(),
        scope,
        summary,
        organization: sanitizeOrgBillingResponse(updatedActiveOrg),
        stripeConfigured: true,
        stripeConfigError: getStripeConfigIssue(),
        results,
      });
    } catch (err: any) {
      if (err?.type === 'StripeAuthenticationError') {
        console.warn('[Billing] Manual Stripe sync rejected due to invalid API credentials.');
        return res.status(503).json({
          code: 'STRIPE_KEY_INVALID',
          error:
            'Stripe rejected the configured STRIPE_SECRET_KEY. Ensure STRIPE_SECRET_KEY is an active Restricted key (rk_...) or Secret key (sk_...) in Settings -> Secrets.',
        });
      }
      if (err?.type === 'StripePermissionError') {
        return res.status(503).json({
          code: 'STRIPE_KEY_PERMISSIONS',
          error:
            'The configured Stripe Restricted Key lacks read permissions for Customers or Subscriptions. Grant Customers & Subscriptions read permissions in Stripe Dashboard -> API keys.',
        });
      }
      console.error('[Billing] Manual Stripe sync failed:', err?.message || err);
      return res.status(500).json({
        error: err?.message || 'Unable to synchronize subscription status from Stripe.',
      });
    }
  }
);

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

      let orgRecord = req.org!;
      let customerId = orgRecord.stripeCustomerId || undefined;
      if (!customerId) {
        const recovered = await findStripeCustomerForOrg(stripe, orgRecord.id);
        if (recovered) {
          customerId = recovered.id;
          orgRecord = await upsertOrganizationRecord({
            ...orgRecord,
            stripeCustomerId: customerId,
            updatedAt: new Date().toISOString(),
          });
        }
      }

      const ensureFreshCustomer = async (): Promise<string> => {
        const customer = await stripe.customers.create({
          name: orgRecord.name,
          email: req.user?.email || undefined,
          metadata: {
            orgId: orgRecord.id,
            ownerUid: orgRecord.ownerUid,
          },
        });
        orgRecord = await upsertOrganizationRecord({
          ...orgRecord,
          stripeCustomerId: customer.id,
          updatedAt: new Date().toISOString(),
        });
        return customer.id;
      };

      if (!customerId) {
        customerId = await ensureFreshCustomer();
      }

      const configuredPriceId = getStripePriceId(requestedTier, requestedInterval);
      const unitAmountCents =
        (requestedInterval === 'annual' ? plan.annualTotalUsd : plan.monthlyPriceUsd) * 100;

      const inlinePriceLineItem: Stripe.Checkout.SessionCreateParams.LineItem = {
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

      const shouldOfferTrial =
        !orgRecord.stripeSubscriptionId && orgRecord.subscriptionStatus === 'trialing';

      const buildCheckoutParams = (
        targetCustomerId: string,
        useInlinePrice = false
      ): Stripe.Checkout.SessionCreateParams => ({
        mode: 'subscription',
        customer: targetCustomerId,
        client_reference_id: orgRecord.id,
        allow_promotion_codes: true,
        billing_address_collection: 'auto',
        line_items: [
          !useInlinePrice && configuredPriceId
            ? { price: configuredPriceId, quantity: 1 }
            : inlinePriceLineItem,
        ],
        subscription_data: {
          ...(shouldOfferTrial ? { trial_period_days: TRIAL_PERIOD_DAYS } : {}),
          metadata: {
            orgId: orgRecord.id,
            planTier: requestedTier,
            billingInterval: requestedInterval,
          },
        },
        metadata: {
          orgId: orgRecord.id,
          planTier: requestedTier,
          billingInterval: requestedInterval,
          initiatedByUid: req.user!.uid,
        },
        success_url: `${returnOrigin}/settings?tab=billing&checkout=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${returnOrigin}/settings?tab=billing&checkout=canceled`,
      });

      const createCheckoutWithRecovery = async (
        targetCustomerId: string,
        useInlinePrice = false
      ): Promise<Stripe.Checkout.Session> => {
        try {
          return await stripe.checkout.sessions.create(
            buildCheckoutParams(targetCustomerId, useInlinePrice)
          );
        } catch (sessionErr: any) {
          // Recover cleanly if stored stripeCustomerId belongs to another Stripe mode/account
          if (sessionErr?.code === 'resource_missing' && sessionErr?.param === 'customer') {
            const freshId = await ensureFreshCustomer();
            return createCheckoutWithRecovery(freshId, useInlinePrice);
          }
          // Fall back to inline price_data if configured STRIPE_PRICE_* is missing/archived/wrong mode
          if (
            !useInlinePrice &&
            configuredPriceId &&
            sessionErr?.code === 'resource_missing' &&
            String(sessionErr?.param || '').includes('price')
          ) {
            console.warn(
              `[Billing] Configured Stripe price "${configuredPriceId}" not found; falling back to inline price_data.`
            );
            return createCheckoutWithRecovery(targetCustomerId, true);
          }
          throw sessionErr;
        }
      };

      const session = await createCheckoutWithRecovery(customerId);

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
      if (err?.type === 'StripePermissionError') {
        return res.status(503).json({
          code: 'STRIPE_KEY_PERMISSIONS',
          error:
            'The configured Stripe Restricted Key lacks write permissions for Customers or Checkout Sessions. Update permissions in Stripe Dashboard -> API keys.',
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

      let org = req.org!;
      let customerId = org.stripeCustomerId || undefined;
      if (!customerId) {
        const recovered = await findStripeCustomerForOrg(stripe, org.id);
        if (recovered) {
          customerId = recovered.id;
          org = await upsertOrganizationRecord({
            ...org,
            stripeCustomerId: customerId,
            updatedAt: new Date().toISOString(),
          });
        }
      }

      if (!customerId) {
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
      let portalSession: Stripe.BillingPortal.Session;
      try {
        portalSession = await stripe.billingPortal.sessions.create({
          customer: customerId,
          return_url: `${returnOrigin}/settings?tab=billing`,
        });
      } catch (portalErr: any) {
        if (portalErr?.code === 'resource_missing' && portalErr?.param === 'customer') {
          const recovered = await findStripeCustomerForOrg(stripe, org.id);
          if (recovered) {
            await upsertOrganizationRecord({
              ...org,
              stripeCustomerId: recovered.id,
              updatedAt: new Date().toISOString(),
            });
            portalSession = await stripe.billingPortal.sessions.create({
              customer: recovered.id,
              return_url: `${returnOrigin}/settings?tab=billing`,
            });
          } else {
            await upsertOrganizationRecord({
              ...org,
              stripeCustomerId: null,
              stripeSubscriptionId: null,
              updatedAt: new Date().toISOString(),
            });
            return res.status(400).json({
              error:
                'No Stripe customer found for the active Stripe mode. Select a plan below to start a new subscription.',
            });
          }
        } else {
          throw portalErr;
        }
      }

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
      if (err?.type === 'StripePermissionError') {
        return res.status(503).json({
          code: 'STRIPE_KEY_PERMISSIONS',
          error:
            'The configured Stripe Restricted Key lacks Customer Portal write permissions. Grant Customer Portal permissions in Stripe Dashboard -> API keys.',
        });
      }
      if (
        typeof err?.message === 'string' &&
        err.message.includes('default configuration has not been created')
      ) {
        return res.status(503).json({
          code: 'STRIPE_PORTAL_NOT_CONFIGURED',
          error:
            'Stripe Customer Portal is not enabled in your Stripe Dashboard yet. Save a default configuration under Stripe Dashboard -> Billing -> Customer Portal.',
        });
      }
      console.error('[Billing] Customer Portal session failed:', err?.message || err);
      return res.status(500).json({
        error: err?.message || 'Unable to open Stripe Customer Portal.',
      });
    }
  }
);

// Real-Time 24h Stripe Webhook Health Metrics (Snapshot)
billingRouter.get(
  '/webhook-metrics',
  requireAuth,
  requireOrgAccess(['Admin', 'Production Manager', 'Finance & Billing']),
  async (req: AuthRequest, res: Response) => {
    try {
      const metrics = await getWebhookHealthMetrics24h({
        orgId: req.org!.id,
        stripeConfigured: Boolean(getStripeClient()),
        webhookSecretConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim()),
      });
      return res.json(metrics);
    } catch (err: any) {
      console.error('[Billing] Webhook metrics fetch failed:', err?.message || err);
      return res.status(500).json({ error: 'Unable to load webhook health metrics.' });
    }
  }
);

// Real-Time 24h Stripe Webhook Health Metrics (Server-Sent Events Stream)
billingRouter.get(
  '/webhook-metrics/stream',
  requireAuth,
  requireOrgAccess(['Admin', 'Production Manager', 'Finance & Billing']),
  async (req: AuthRequest, res: Response) => {
    const orgId = req.org!.id;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let closed = false;

    const pushMetricsSnapshot = async () => {
      if (closed) return;
      try {
        const metrics = await getWebhookHealthMetrics24h({
          orgId,
          stripeConfigured: Boolean(getStripeClient()),
          webhookSecretConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim()),
        });
        if (!closed) {
          res.write(`data: ${JSON.stringify(metrics)}\n\n`);
        }
      } catch (err: any) {
        console.warn('[Billing] Webhook SSE snapshot push failed:', err?.message || err);
      }
    };

    const onTelemetryUpdate = (payload?: { orgId?: string | null }) => {
      if (closed) return;
      if (payload?.orgId && payload.orgId !== orgId) return;
      void pushMetricsSnapshot();
    };

    webhookTelemetryEmitter.on('update', onTelemetryUpdate);

    const keepaliveTimer = setInterval(() => {
      if (!closed) {
        res.write(': keepalive\n\n');
      }
    }, 15_000);

    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearInterval(keepaliveTimer);
      webhookTelemetryEmitter.off('update', onTelemetryUpdate);
      res.end();
    };

    req.on('close', cleanup);
    res.on('close', cleanup);

    await pushMetricsSnapshot();
  }
);

export { stripeWebhookHandler as billingWebhookHandler } from './stripeWebhook.ts';
