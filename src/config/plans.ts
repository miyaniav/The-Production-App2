export type PlanTier = 'starter' | 'studio' | 'enterprise';
export type BillingInterval = 'monthly' | 'annual';
export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'canceled';

export interface SaaSPlanDefinition {
  tier: PlanTier;
  name: string;
  tagline: string;
  monthlyPriceUsd: number;
  annualMonthlyEquivalentUsd: number;
  annualTotalUsd: number;
  seatLimit: number | null; // null = unlimited
  activeQuotesLimit: number | null; // null = unlimited
  storageLimitGb: number;
  aiAssistantIncluded: boolean;
  googleWorkspaceSyncIncluded: boolean;
  customWhiteLabelBranding: boolean;
  clientApprovalPortals: boolean;
  payrollTaxEngine: boolean;
  highlighted?: boolean;
  ctaLabel: string;
  capabilities: string[];
}

export const TRIAL_PERIOD_DAYS = 14;

export const SAAS_PLANS: Record<PlanTier, SaaSPlanDefinition> = {
  starter: {
    tier: 'starter',
    name: 'Starter',
    tagline: 'For boutique AV rental shops & solo production leads',
    monthlyPriceUsd: 79,
    annualMonthlyEquivalentUsd: 64,
    annualTotalUsd: 768,
    seatLimit: 3,
    activeQuotesLimit: 25,
    storageLimitGb: 10,
    aiAssistantIncluded: false,
    googleWorkspaceSyncIncluded: false,
    customWhiteLabelBranding: true,
    clientApprovalPortals: true,
    payrollTaxEngine: true,
    ctaLabel: 'Start 14-Day Trial',
    capabilities: [
      'Up to 3 team seats with 6-tier RBAC',
      'Up to 25 active quotes & production jobs',
      'QR inventory tracking & warehouse pull sheets',
      'White-label PDF quotes, invoices & client portals',
      'Crew shift scheduling & labor cost estimation',
    ],
  },
  studio: {
    tier: 'studio',
    name: 'Studio',
    tagline: 'For growing regional AV houses running multi-room shows',
    monthlyPriceUsd: 199,
    annualMonthlyEquivalentUsd: 165,
    annualTotalUsd: 1980,
    seatLimit: 15,
    activeQuotesLimit: null,
    storageLimitGb: 100,
    aiAssistantIncluded: true,
    googleWorkspaceSyncIncluded: true,
    customWhiteLabelBranding: true,
    clientApprovalPortals: true,
    payrollTaxEngine: true,
    highlighted: true,
    ctaLabel: 'Start 14-Day Trial',
    capabilities: [
      'Up to 15 team seats across ops, shop & finance',
      'Unlimited quotes, proposals & invoiced events',
      'AI RFP proposal builder & rental contract writer',
      'Google Workspace Hub (Calendar, Gmail, Sheets, Forms)',
      'Draw.io stage plots & ADI Global wholesale sourcing',
    ],
  },
  enterprise: {
    tier: 'enterprise',
    name: 'Enterprise',
    tagline: 'For multi-branch staging companies & touring outfits',
    monthlyPriceUsd: 449,
    annualMonthlyEquivalentUsd: 374,
    annualTotalUsd: 4488,
    seatLimit: null,
    activeQuotesLimit: null,
    storageLimitGb: 1000,
    aiAssistantIncluded: true,
    googleWorkspaceSyncIncluded: true,
    customWhiteLabelBranding: true,
    clientApprovalPortals: true,
    payrollTaxEngine: true,
    ctaLabel: 'Subscribe Enterprise',
    capabilities: [
      'Unlimited team seats & multi-workspace switching',
      'Unlimited quotes, crew calls & client approval links',
      'Full AI estimation, jurisdictional tax & payroll burden engine',
      'Immutable audit logs & CSV ledger exports',
      'Dedicated Docker / Cloud Run deployment support',
    ],
  },
};

export const SAAS_PLAN_LIST: SaaSPlanDefinition[] = [
  SAAS_PLANS.starter,
  SAAS_PLANS.studio,
  SAAS_PLANS.enterprise,
];

export function isValidPlanTier(value: unknown): value is PlanTier {
  return value === 'starter' || value === 'studio' || value === 'enterprise';
}

export function isValidBillingInterval(value: unknown): value is BillingInterval {
  return value === 'monthly' || value === 'annual';
}

export function getPlanDefinition(tier: PlanTier | undefined | null): SaaSPlanDefinition {
  if (tier && tier in SAAS_PLANS) {
    return SAAS_PLANS[tier];
  }
  return SAAS_PLANS.starter;
}

export function canAddSeatForPlan(
  tier: PlanTier | undefined | null,
  currentSeatCount: number,
  seatLimitOverride?: number | null
): boolean {
  const plan = getPlanDefinition(tier);
  const effectiveLimit = seatLimitOverride !== undefined ? seatLimitOverride : plan.seatLimit;
  if (effectiveLimit === null) return true;
  return currentSeatCount < effectiveLimit;
}

export function canCreateQuoteForPlan(
  tier: PlanTier | undefined | null,
  currentQuoteCount: number,
  quoteLimitOverride?: number | null
): boolean {
  const plan = getPlanDefinition(tier);
  const effectiveLimit =
    quoteLimitOverride !== undefined ? quoteLimitOverride : plan.activeQuotesLimit;
  if (effectiveLimit === null) return true;
  return currentQuoteCount < effectiveLimit;
}
