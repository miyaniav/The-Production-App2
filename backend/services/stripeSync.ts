import Stripe from 'stripe';
import {
  BillingInterval,
  isValidBillingInterval,
  isValidPlanTier,
  PlanTier,
  SAAS_PLANS,
  SubscriptionStatus,
} from '../../src/config/plans.ts';
import { ServerOrgRecord, upsertOrganizationRecord } from './billingStore.ts';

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

export function getStripePriceId(tier: PlanTier, interval: BillingInterval): string | null {
  const envKey = `STRIPE_PRICE_${tier.toUpperCase()}_${interval.toUpperCase()}`;
  const value = process.env[envKey]?.trim();
  if (!value || !/^price_[A-Za-z0-9]+$/.test(value)) {
    return null;
  }
  return value;
}

export function mapStripeStatus(rawStatus: string | undefined | null): SubscriptionStatus {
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

export function extractSubscriptionPeriodEnd(sub: Stripe.Subscription): string | null {
  const firstItemEnd = sub.items?.data?.[0]?.current_period_end;
  const rawEnd = firstItemEnd || (sub as any).current_period_end || sub.trial_end;
  if (typeof rawEnd === 'number' && rawEnd > 0) {
    return new Date(rawEnd * 1000).toISOString();
  }
  return null;
}

export function inferTierFromSubscription(sub: Stripe.Subscription, fallback: PlanTier): PlanTier {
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

export function inferIntervalFromSubscription(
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

export function buildUpdatedRecordFromSubscription(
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
  const nextCancelAtPeriodEnd =
    nextStatus === 'canceled' ? false : Boolean(sub.cancel_at_period_end);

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

export async function applySubscriptionToOrg(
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
