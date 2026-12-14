import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  BillingInterval,
  PlanTier,
  SAAS_PLAN_LIST,
  getPlanDefinition,
} from '../config/plans';
import type { StripeSyncReport } from '../types';
import { extractInviteParamsFromLocation } from '../utils/router';
import {
  CreditCard,
  Check,
  Sparkles,
  ExternalLink,
  AlertCircle,
  CheckCircle2,
  Shield,
  Users,
  FileText,
  Clock,
  Loader2,
  RefreshCw,
  Database,
} from 'lucide-react';

export const BillingPanel: React.FC = () => {
  const {
    organizations,
    activeOrg,
    activeOrgId,
    billingStatus,
    billingLoading,
    teamUsers,
    quotes,
    refreshBillingStatus,
    startStripeCheckout,
    openStripePortal,
    syncBillingWithStripe,
    userHasPermission,
    activeRole,
  } = useApp();

  const [interval, setInterval] = useState<BillingInterval>(
    billingStatus?.billingInterval || activeOrg?.billingInterval || 'monthly'
  );
  const [submittingTier, setSubmittingTier] = useState<PlanTier | null>(null);
  const [openingPortal, setOpeningPortal] = useState(false);
  const [isSyncingStripe, setIsSyncingStripe] = useState(false);
  const [syncScope, setSyncScope] = useState<'current' | 'all'>('current');
  const [syncReport, setSyncReport] = useState<StripeSyncReport | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [stripeActionLink, setStripeActionLink] = useState<{
    url: string;
    label: string;
  } | null>(null);
  const [checkoutBanner, setCheckoutBanner] = useState<'success' | 'canceled' | null>(null);

  const canManageBilling = userHasPermission('canManageCompanySettings');

  const reconciledSessionRef = useRef<string | null>(null);

  useEffect(() => {
    const params = extractInviteParamsFromLocation();
    if (params.checkout === 'success') {
      setCheckoutBanner('success');
      if (activeOrgId) {
        const key = `${activeOrgId}:${params.sessionId || 'success'}`;
        if (reconciledSessionRef.current !== key) {
          reconciledSessionRef.current = key;
          refreshBillingStatus(params.sessionId || undefined).catch(() => {});
        }
      }
    } else if (params.checkout === 'canceled') {
      setCheckoutBanner('canceled');
    }
  }, [activeOrgId, refreshBillingStatus]);

  useEffect(() => {
    const nextInterval = billingStatus?.billingInterval || activeOrg?.billingInterval;
    if (nextInterval === 'monthly' || nextInterval === 'annual') {
      setInterval(nextInterval);
    }
  }, [billingStatus?.billingInterval, activeOrg?.billingInterval]);

  const activeTier: PlanTier =
    billingStatus?.planTier || activeOrg?.planTier || 'starter';
  const planDef = getPlanDefinition(activeTier);
  const status =
    billingStatus?.subscriptionStatus || activeOrg?.subscriptionStatus || 'trialing';

  const seatLimit =
    billingStatus?.seatLimit !== undefined ? billingStatus.seatLimit : planDef.seatLimit;
  const quoteLimit =
    billingStatus?.activeQuotesLimit !== undefined
      ? billingStatus.activeQuotesLimit
      : planDef.activeQuotesLimit;

  const occupiedSeats = teamUsers.filter((u) => u.status !== 'Suspended').length;
  const quoteCount = quotes.length;

  const seatPercent =
    seatLimit && seatLimit > 0 ? Math.min(100, Math.round((occupiedSeats / seatLimit) * 100)) : 0;
  const quotePercent =
    quoteLimit && quoteLimit > 0 ? Math.min(100, Math.round((quoteCount / quoteLimit) * 100)) : 0;

  const formatDate = (iso?: string | null) => {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const trialEndLabel = formatDate(billingStatus?.trialEndsAt || activeOrg?.trialEndsAt);
  const periodEndLabel = formatDate(
    billingStatus?.currentPeriodEnd || activeOrg?.currentPeriodEnd
  );

  const handleCheckout = async (tier: PlanTier) => {
    if (!canManageBilling) return;
    setErrorMsg(null);
    setStripeActionLink(null);
    setSubmittingTier(tier);
    try {
      const result = await startStripeCheckout(tier, interval);
      if (!result.redirected && result.url) {
        setStripeActionLink({
          url: result.url,
          label: `Continue to Stripe Checkout (${getPlanDefinition(tier).name})`,
        });
        setSubmittingTier(null);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to start Stripe checkout session.');
      setSubmittingTier(null);
    }
  };

  const handleOpenPortal = async () => {
    if (!canManageBilling) return;
    setErrorMsg(null);
    setStripeActionLink(null);
    setOpeningPortal(true);
    try {
      const result = await openStripePortal();
      if (!result.redirected && result.url) {
        setStripeActionLink({
          url: result.url,
          label: 'Open Stripe Customer Billing Portal',
        });
        setOpeningPortal(false);
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          'Stripe customer portal is available once a subscription checkout has been completed.'
      );
      setOpeningPortal(false);
    }
  };

  const handleManualStripeSync = async () => {
    if (!canManageBilling || isSyncingStripe || !activeOrgId) return;
    setErrorMsg(null);
    setIsSyncingStripe(true);
    try {
      const report = await syncBillingWithStripe(syncScope);
      setSyncReport(report);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to synchronize subscription status from Stripe.');
    } finally {
      setIsSyncingStripe(false);
    }
  };

  const statusBadgeClasses: Record<string, string> = {
    active: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    trialing: 'bg-amber-400/15 text-amber-300 border-amber-400/30',
    past_due: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    canceled: 'bg-neutral-800 text-neutral-400 border-neutral-700',
  };

  return (
    <div className="space-y-5 text-xs">
      {!activeOrgId && (
        <div className="p-3 bg-amber-400/10 border border-amber-400/20 rounded-xl text-amber-300">
          Select or create a workspace to manage plan subscriptions and Stripe billing.
        </div>
      )}

      {!canManageBilling && (
        <div className="p-3 bg-amber-400/10 border border-amber-400/20 rounded-xl text-amber-300">
          View-only mode: subscription and billing changes require Administrator permissions (active role: <strong>{activeRole}</strong>).
        </div>
      )}

      {checkoutBanner === 'success' && (
        <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Stripe subscription updated. Your workspace plan limits are now active.</span>
        </div>
      )}

      {checkoutBanner === 'canceled' && (
        <div className="p-3 bg-neutral-800 border border-neutral-700 rounded-xl text-neutral-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>Checkout canceled. Your existing workspace plan remains unchanged.</span>
        </div>
      )}

      {billingStatus?.stripeConfigError && (
        <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>{billingStatus.stripeConfigError}</span>
        </div>
      )}

      {stripeActionLink && (
        <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-emerald-200">
            Stripe session is ready. Embedded previews cannot host Stripe pages directly—open the secure session in a new tab:
          </div>
          <a
            href={stripeActionLink.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold rounded-lg transition-colors shrink-0"
          >
            <span>{stripeActionLink.label}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Active Subscription Summary */}
      <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400">
                {activeOrg?.name || 'Workspace Plan'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full border text-[10px] font-mono uppercase ${
                  statusBadgeClasses[status] || statusBadgeClasses.trialing
                }`}
              >
                {status.replace('_', ' ')}
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <h3 className="text-base font-bold text-white">{planDef.name} Plan</h3>
              <span className="text-neutral-400 font-mono">
                $
                {(billingStatus?.billingInterval || activeOrg?.billingInterval) === 'annual'
                  ? planDef.annualMonthlyEquivalentUsd
                  : planDef.monthlyPriceUsd}
                /mo
              </span>
              {billingLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />}
            </div>
            {(trialEndLabel || periodEndLabel) && (
              <div className="flex items-center gap-1.5 text-[11px] text-neutral-400">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  {status === 'trialing' && trialEndLabel
                    ? `Trial ends on ${trialEndLabel}`
                    : periodEndLabel
                    ? `Current billing period ends ${periodEndLabel}`
                    : ''}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleOpenPortal}
            disabled={!canManageBilling || openingPortal || !activeOrgId}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-white font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
          >
            <CreditCard className="w-3.5 h-3.5 text-amber-400" />
            <span>{openingPortal ? 'Opening Portal...' : 'Manage Billing & Invoices'}</span>
            <ExternalLink className="w-3 h-3 text-neutral-400" />
          </button>
        </div>

        {/* Usage Meters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-neutral-800/80">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 text-neutral-300 font-medium">
                <Users className="w-3.5 h-3.5 text-amber-400" />
                <span>Team Seats</span>
              </span>
              <span className="font-mono text-white">
                {occupiedSeats} / {seatLimit === null ? 'Unlimited' : seatLimit}
              </span>
            </div>
            {seatLimit !== null && (
              <div className="h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    seatPercent >= 100 ? 'bg-rose-500' : 'bg-amber-400'
                  }`}
                  style={{ width: `${seatPercent}%` }}
                />
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 text-neutral-300 font-medium">
                <FileText className="w-3.5 h-3.5 text-amber-400" />
                <span>Active Quotes</span>
              </span>
              <span className="font-mono text-white">
                {quoteCount} / {quoteLimit === null ? 'Unlimited' : quoteLimit}
              </span>
            </div>
            {quoteLimit !== null && (
              <div className="h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    quotePercent >= 100 ? 'bg-rose-500' : 'bg-emerald-400'
                  }`}
                  style={{ width: `${quotePercent}%` }}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Billing Interval Toggle */}
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-white">Upgrade or Switch Plan</span>
        <div className="inline-flex bg-neutral-950 p-1 rounded-lg border border-neutral-800">
          <button
            type="button"
            onClick={() => setInterval('monthly')}
            className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
              interval === 'monthly'
                ? 'bg-neutral-800 text-white'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setInterval('annual')}
            className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
              interval === 'annual'
                ? 'bg-neutral-800 text-white'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <span>Annual</span>
            <span className="text-[10px] text-emerald-400 font-mono">Save ~17%</span>
          </button>
        </div>
      </div>

      {/* 3-Tier Plan Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {SAAS_PLAN_LIST.map((plan) => {
          const isCurrent =
            plan.tier === activeTier &&
            (status === 'active' || status === 'trialing') &&
            (billingStatus?.billingInterval || activeOrg?.billingInterval || 'monthly') === interval;
          const displayPrice =
            interval === 'annual'
              ? plan.annualMonthlyEquivalentUsd
              : plan.monthlyPriceUsd;

          return (
            <div
              key={plan.tier}
              className={`rounded-xl border p-4 flex flex-col justify-between space-y-4 ${
                plan.highlighted
                  ? 'bg-neutral-950 border-amber-400/50'
                  : 'bg-neutral-950/70 border-neutral-800'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-sm text-white">{plan.name}</span>
                  {plan.tier === activeTier ? (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      Current
                    </span>
                  ) : plan.highlighted ? (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30 flex items-center gap-1">
                      <Sparkles className="w-2.5 h-2.5" />
                      Popular
                    </span>
                  ) : null}
                </div>

                <div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-bold text-white font-mono">${displayPrice}</span>
                    <span className="text-neutral-400 text-[11px]">/mo</span>
                  </div>
                  {interval === 'annual' && (
                    <div className="text-[10px] text-neutral-500 font-mono">
                      Billed ${plan.annualTotalUsd}/yr
                    </div>
                  )}
                </div>

                <ul className="space-y-1.5 pt-2 border-t border-neutral-800/80">
                  {plan.capabilities.slice(0, 4).map((cap) => (
                    <li key={cap} className="flex items-start gap-1.5 text-[11px] text-neutral-300">
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{cap}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => handleCheckout(plan.tier)}
                disabled={
                  !canManageBilling ||
                  !activeOrgId ||
                  submittingTier !== null ||
                  (isCurrent && status === 'active')
                }
                className={`w-full py-2 px-3 rounded-lg font-bold text-[11px] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  plan.highlighted
                    ? 'bg-amber-400 hover:bg-amber-300 text-neutral-950'
                    : 'bg-neutral-800 hover:bg-neutral-700 text-white'
                }`}
              >
                {submittingTier === plan.tier
                  ? 'Redirecting to Stripe...'
                  : isCurrent && status === 'active'
                  ? 'Active Subscription'
                  : plan.tier === activeTier && status === 'trialing'
                  ? `Activate ${plan.name}`
                  : `Select ${plan.name}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Administrative Stripe Reconciliation Utility */}
      {canManageBilling && (
        <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Database className="w-3.5 h-3.5 text-amber-400" />
                <span className="font-semibold text-white">Stripe Database Sync</span>
                <span className="px-1.5 py-0.5 rounded bg-amber-400/10 border border-amber-400/30 text-[10px] font-mono uppercase text-amber-300">
                  Admin Utility
                </span>
              </div>
              <p className="text-[11px] text-neutral-400 leading-relaxed">
                Reconciles local database subscription statuses, plan tiers, and billing periods directly against live Stripe API records.
              </p>
            </div>

            <button
              type="button"
              onClick={handleManualStripeSync}
              disabled={!activeOrgId || isSyncingStripe}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-neutral-900 hover:bg-neutral-800 border border-amber-400/40 text-amber-300 font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingStripe ? 'animate-spin' : ''}`} />
              <span>{isSyncingStripe ? 'Syncing Stripe...' : 'Sync with Stripe API'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-800/80">
            <span className="text-[11px] text-neutral-400">Sync Scope</span>
            <div className="inline-flex bg-neutral-900 p-1 rounded-lg border border-neutral-800">
              <button
                type="button"
                onClick={() => setSyncScope('current')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                  syncScope === 'current'
                    ? 'bg-neutral-800 text-white'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                Active Workspace
              </button>
              <button
                type="button"
                onClick={() => setSyncScope('all')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                  syncScope === 'all'
                    ? 'bg-neutral-800 text-white'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                All Admin Workspaces ({organizations.length || 1})
              </button>
            </div>
          </div>

          {syncReport && (
            <div className="space-y-2.5 pt-2 border-t border-neutral-800/80">
              <div className="flex items-center justify-between text-[10px] font-mono text-neutral-400">
                <span>
                  SYNCED {new Date(syncReport.syncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
                <span>
                  {syncReport.summary.total} CHECKED · {syncReport.summary.updated} UPDATED · {syncReport.summary.unchanged} IN SYNC
                </span>
              </div>

              <div className="space-y-1.5">
                {syncReport.results.map((item) => {
                  const outcomeStyle: Record<string, string> = {
                    updated: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
                    unchanged: 'bg-neutral-800 text-neutral-300 border-neutral-700',
                    no_stripe_record: 'bg-amber-400/10 text-amber-300 border-amber-400/30',
                    error: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
                  };
                  const outcomeLabel: Record<string, string> = {
                    updated: 'Updated',
                    unchanged: 'In Sync',
                    no_stripe_record: 'No Stripe Record',
                    error: 'Error',
                  };

                  return (
                    <div
                      key={item.orgId}
                      className="p-2.5 bg-neutral-900/70 border border-neutral-800 rounded-lg space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white">{item.orgName}</span>
                          <span className="font-mono text-[10px] text-neutral-400">
                            {item.previousStatus !== item.currentStatus
                              ? `${item.previousStatus} → ${item.currentStatus}`
                              : item.currentStatus}
                            {item.previousPlanTier !== item.currentPlanTier
                              ? ` · ${item.previousPlanTier} → ${item.currentPlanTier}`
                              : ` · ${item.currentPlanTier}`}
                          </span>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${
                            outcomeStyle[item.outcome] || outcomeStyle.unchanged
                          }`}
                        >
                          {outcomeLabel[item.outcome] || item.outcome}
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-400">{item.message}</div>
                      {(item.stripeCustomerId || item.stripeSubscriptionId) && (
                        <div className="text-[10px] font-mono text-neutral-500 flex flex-wrap gap-3">
                          {item.stripeCustomerId && <span>Customer: {item.stripeCustomerId}</span>}
                          {item.stripeSubscriptionId && (
                            <span>Subscription: {item.stripeSubscriptionId}</span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex items-center justify-between text-[10px] font-mono text-neutral-500 pt-1">
        <span className="flex items-center gap-1">
          <Shield className="w-3 h-3 text-emerald-400" />
          <span>Payments & invoices processed securely by Stripe</span>
        </span>
        <span>Org ID: {activeOrgId || '—'}</span>
      </div>
    </div>
  );
};
