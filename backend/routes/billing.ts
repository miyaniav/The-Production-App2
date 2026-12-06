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
  isWebhookEventProcessed,
  listAdminOrganizationsForUid,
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
  if (!/^(sk|rk)_[A-Za-z0-9_-]{10,}$/.test(key)) {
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
  if (!value || !/^price_[A-Za-z0-9]+$/.test(value)) {
    return null;
  }
  return value;
}

function resolveSafeReturnOrigin(req: Request): string | null {
  const configuredAppUrl = process.env.APP_URL?.trim();
  const requestOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  const forwardedHostHeader = req.headers['x-forwarded-host'];
  const rawForwardedHost = Array.isArray(forwardedHostHeader)
    ? forwardedHostHeader[0]
    : forwardedHostHeader;
  const reqHost = (rawForwardedHost || req.get('host') || '').split(',')[0].trim();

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
        const isSameHost = Boolean(reqHost && parsedOrigin.host === reqHost);
        const isLocalDevelopmentOrigin =
          process.env.NODE_ENV !== 'production' &&
          ['localhost', '127.0.0.1'].includes(parsedOrigin.hostname);
        if (allowedSet.has(parsedOrigin.origin) || isSameHost || isLocalDevelopmentOrigin) {
          return parsedOrigin.origin;
        }
      }
    } catch {
      // ignore invalid origin
    }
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
    const found = search.data.find((c) => !('deleted' in c && c.deleted));
    return found || null;
  } catch {
    return null;
  }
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

  const price = sub.items?.data?.[0]?.price;
  const priceMetaTier = price?.metadata?.planTier;
  if (isValidPlanTier(priceMetaTier)) return priceMetaTier;

  if (typeof price?.lookup_key === 'string') {
    const match = price.lookup_key.match(/^stagegrid_av_(starter|studio|enterprise)_(monthly|annual)$/);
    if (match && isValidPlanTier(match[1])) {
      return match[1];
    }
  }

  const priceId = price?.id;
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
  const price = sub.items?.data?.[0]?.price;
  const priceMetaInterval = price?.metadata?.billingInterval;
  if (isValidBillingInterval(priceMetaInterval)) return priceMetaInterval;
  const recurringInterval = price?.recurring?.interval;
  if (recurringInterval === 'year') return 'annual';
  if (recurringInterval === 'month') return 'monthly';
  return fallback;
}

function buildUpdatedRecordFromSubscription(
  org: ServerOrgRecord,
  sub: Stripe.Subscription,
  overrideTier?: PlanTier,
  overrideInterval?: BillingInterval
): { nextRecord: ServerOrgRecord; changed: boolean } {
  const nextTier = overrideTier || inferTierFromSubscription(sub, org.planTier);
  const nextInterval = overrideInterval || inferIntervalFromSubscription(sub, org.billingInterval);
  const plan = SAAS_PLANS[nextTier];
  const nextStatus = mapStripeStatus(sub.status);
  const nextCustomerId =
    typeof sub.customer === 'string' ? sub.customer : sub.customer?.id || org.stripeCustomerId || null;
  const nextTrialEndsAt = sub.trial_end
    ? new Date(sub.trial_end * 1000).toISOString()
    : org.trialEndsAt;
  const nextPeriodEnd = extractSubscriptionPeriodEnd(sub) || org.currentPeriodEnd;
  const nextCancelAtPeriodEnd = Boolean(sub.cancel_at_period_end);

  const changed =
    org.planTier !== nextTier ||
    org.billingInterval !== nextInterval ||
    org.subscriptionStatus !== nextStatus ||
    (org.stripeCustomerId || null) !== nextCustomerId ||
    (org.stripeSubscriptionId || null) !== sub.id ||
    org.seatLimit !== plan.seatLimit ||
    org.activeQuotesLimit !== plan.activeQuotesLimit ||
    (org.trialEndsAt || null) !== (nextTrialEndsAt || null) ||
    (org.currentPeriodEnd || null) !== (nextPeriodEnd || null) ||
    Boolean(org.cancelAtPeriodEnd) !== nextCancelAtPeriodEnd;

  const nextRecord: ServerOrgRecord = {
    ...org,
    planTier: nextTier,
    billingInterval: nextInterval,
    subscriptionStatus: nextStatus,
    stripeCustomerId: nextCustomerId,
    stripeSubscriptionId: sub.id,
    seatLimit: plan.seatLimit,
    activeQuotesLimit: plan.activeQuotesLimit,
    trialEndsAt: nextTrialEndsAt,
    currentPeriodEnd: nextPeriodEnd,
    cancelAtPeriodEnd: nextCancelAtPeriodEnd,
    updatedAt: changed ? new Date().toISOString() : org.updatedAt,
  };

  return { nextRecord, changed };
}

async function applySubscriptionToOrg(
  org: ServerOrgRecord,
  sub: Stripe.Subscription,
  overrideTier?: PlanTier,
  overrideInterval?: BillingInterval
): Promise<ServerOrgRecord> {
  const { nextRecord } = buildUpdatedRecordFromSubscription(
    org,
    sub,
    overrideTier,
    overrideInterval
  );
  return upsertOrganizationRecord(nextRecord);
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

      const shouldOfferTrial =
        !orgRecord.stripeSubscriptionId && orgRecord.subscriptionStatus === 'trialing';

      const buildCheckoutParams = (targetCustomerId: string): Stripe.Checkout.SessionCreateParams => ({
        mode: 'subscription',
        customer: targetCustomerId,
        allow_promotion_codes: true,
        billing_address_collection: 'auto',
        line_items: [lineItem],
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

      let session: Stripe.Checkout.Session;
      try {
        session = await stripe.checkout.sessions.create(buildCheckoutParams(customerId));
      } catch (sessionErr: any) {
        // Recover cleanly if stored stripeCustomerId belongs to another Stripe mode/account
        if (sessionErr?.code === 'resource_missing' && sessionErr?.param === 'customer') {
          customerId = await ensureFreshCustomer();
          session = await stripe.checkout.sessions.create(buildCheckoutParams(customerId));
        } else {
          throw sessionErr;
        }
      }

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
      const portalSession = await stripe.billingPortal.sessions.create({
        customer: customerId,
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
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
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
