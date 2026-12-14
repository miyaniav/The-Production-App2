import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  BillingInterval,
  PlanTier,
  SAAS_PLAN_LIST,
  TRIAL_PERIOD_DAYS,
  isValidBillingInterval,
  isValidPlanTier,
} from '../config/plans';
import {
  APP_ROUTES,
  extractInviteParamsFromLocation,
  navigateToPath,
} from '../utils/router';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Layers,
  Loader2,
  Lock,
  Mail,
  Sparkles,
  User,
  UserPlus,
} from 'lucide-react';

export const OnboardingPage: React.FC = () => {
  const {
    currentUser,
    isFirebaseAuthenticated,
    organizations,
    orgsLoading,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    logout,
    createWorkspace,
    acceptOrgInvite,
    switchOrganization,
    startStripeCheckout,
  } = useApp();

  const [inviteOrgId, setInviteOrgId] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [skipInvite, setSkipInvite] = useState(false);

  // Auth sub-form state
  const [authMode, setAuthMode] = useState<'signup' | 'signin'>('signup');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Workspace creation state
  const [workspaceName, setWorkspaceName] = useState('');
  const [companyEmail, setCompanyEmail] = useState('');
  const [selectedPlan, setSelectedPlan] = useState<PlanTier>('starter');
  const [selectedInterval, setSelectedInterval] = useState<BillingInterval>('monthly');

  const [submittingAction, setSubmittingAction] = useState<'auth' | 'invite' | 'stripe' | 'trial' | null>(null);
  const submitting = submittingAction !== null;
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [stripeCheckoutUrl, setStripeCheckoutUrl] = useState<string | null>(null);
  const [provisionedOrgId, setProvisionedOrgId] = useState<string | null>(null);
  const workspaceInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const inviteParams = extractInviteParamsFromLocation();
    if (inviteParams.orgId) {
      setInviteOrgId(inviteParams.orgId);
      setInviteCode(inviteParams.inviteId);
    }
    if (isValidPlanTier(inviteParams.plan)) {
      setSelectedPlan(inviteParams.plan);
    }
    if (typeof window !== 'undefined') {
      const qs = new URLSearchParams(window.location.search);
      const rawInterval = qs.get('interval');
      if (isValidBillingInterval(rawInterval)) {
        setSelectedInterval(rawInterval);
      }
    }
  }, []);

  useEffect(() => {
    if (isFirebaseAuthenticated && currentUser?.email && !companyEmail) {
      setCompanyEmail(currentUser.email);
    }
    if (!isFirebaseAuthenticated) {
      setProvisionedOrgId(null);
      setStripeCheckoutUrl(null);
    }
  }, [isFirebaseAuthenticated, currentUser, companyEmail]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmittingAction('auth');
    try {
      if (authMode === 'signup') {
        if (password.length < 6) {
          setErrorMsg('Password must be at least 6 characters.');
          setSubmittingAction(null);
          return;
        }
        await signUpWithEmail(email, password, displayName || undefined);
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setSubmittingAction(null);
    }
  };

  const handleGoogleAuth = async () => {
    setErrorMsg(null);
    setSubmittingAction('auth');
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Google sign-in could not complete.');
    } finally {
      setSubmittingAction(null);
    }
  };

  const handleAcceptInvite = async () => {
    if (!inviteOrgId) return;
    setErrorMsg(null);
    setSubmittingAction('invite');
    try {
      await acceptOrgInvite(inviteOrgId, inviteCode || undefined);
      setSuccessMsg('Workspace invitation accepted. Redirecting to operations...');
      navigateToPath(APP_ROUTES.dashboard);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not accept invitation. Verify the invite link or sign in with the invited email.');
    } finally {
      setSubmittingAction(null);
    }
  };

  const handleCreateWorkspace = async (goToStripe: boolean) => {
    if (!isFirebaseAuthenticated) {
      setErrorMsg('Please sign in or create an account before creating a workspace.');
      return;
    }
    const trimmedName = workspaceName.trim();
    if (!trimmedName && !provisionedOrgId) {
      setErrorMsg('Please enter your company or production workspace name.');
      workspaceInputRef.current?.focus();
      return;
    }
    setErrorMsg(null);
    setStripeCheckoutUrl(null);
    setSubmittingAction(goToStripe ? 'stripe' : 'trial');
    try {
      const targetOrgId =
        provisionedOrgId ||
        (
          await createWorkspace({
            name: trimmedName,
            companyEmail: (companyEmail || currentUser?.email || '').trim(),
            planTier: selectedPlan,
            billingInterval: selectedInterval,
          })
        ).id;
      setProvisionedOrgId(targetOrgId);
      if (goToStripe) {
        const result = await startStripeCheckout(selectedPlan, selectedInterval, targetOrgId);
        if (!result.redirected && result.url) {
          setStripeCheckoutUrl(result.url);
          setSuccessMsg('Workspace provisioned. Click "Continue to Stripe Checkout" to complete payment.');
          setSubmittingAction(null);
        }
      } else {
        navigateToPath(APP_ROUTES.dashboard);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to create workspace.');
      setSubmittingAction(null);
    }
  };

  const handleEnterExisting = async (orgId: string) => {
    setErrorMsg(null);
    setSubmittingAction('trial');
    try {
      await switchOrganization(orgId);
      navigateToPath(APP_ROUTES.dashboard);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to switch workspace.');
      setSubmittingAction(null);
    }
  };

  const showInviteCard = Boolean(isFirebaseAuthenticated && inviteOrgId && !skipInvite);

  return (
    <div className="min-h-screen bg-[#111113] text-neutral-100 flex flex-col font-sans selection:bg-[#ff4d00]/25 selection:text-orange-200">
      <header className="h-16 border-b border-white/[0.08] bg-[#111113]/95 px-4 sm:px-8 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => navigateToPath(APP_ROUTES.home)}
            className="flex items-center gap-2 text-xs font-medium text-neutral-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-[#ff4d00]" />
            <span>Home</span>
          </button>
          <span className="text-neutral-700">|</span>
          <span className="font-display text-lg font-semibold uppercase tracking-tight text-white">
            StageGrid AV
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs">
          {isFirebaseAuthenticated && currentUser ? (
            <>
              <span className="hidden sm:inline font-mono text-neutral-400">
                {currentUser.email}
              </span>
              <button
                type="button"
                onClick={logout}
                className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-neutral-200 cursor-pointer"
              >
                Sign Out
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.login)}
              className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-neutral-200 cursor-pointer"
            >
              Existing Member Sign In
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 py-8 sm:py-12 space-y-6">
        {errorMsg && (
          <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
            {stripeCheckoutUrl && (
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={stripeCheckoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold rounded-lg transition-colors"
                >
                  <span>Continue to Stripe Checkout</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => navigateToPath(APP_ROUTES.dashboard)}
                  className="px-3 py-2 bg-neutral-900 hover:bg-neutral-800 border border-white/15 text-neutral-200 font-semibold rounded-lg cursor-pointer"
                >
                  Enter Workspace
                </button>
              </div>
            )}
          </div>
        )}

        {/* Step 1: Authentication Required */}
        {!isFirebaseAuthenticated && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-[#18181b] border border-white/[0.08] rounded-xl p-6 space-y-4">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#ff4d00]">
                {inviteOrgId ? 'Workspace Invitation' : `${TRIAL_PERIOD_DAYS}-Day Free Trial`}
              </div>
              <h1 className="font-display text-3xl font-semibold uppercase text-white leading-tight">
                {inviteOrgId
                  ? 'Join Your Production Team'
                  : 'Launch Your AV Operations Workspace'}
              </h1>
              <p className="text-xs text-neutral-300 leading-relaxed">
                {inviteOrgId
                  ? 'Sign in or create an account with the email address associated with your workspace invite to access fleet inventory, schedules, and quotes.'
                  : 'Create an account to provision an isolated multi-tenant workspace with QR inventory, crew dispatch, AI RFP estimation, and Stripe subscription billing.'}
              </p>

              <div className="pt-2 space-y-2 border-t border-white/[0.08] text-xs text-neutral-300">
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Full {TRIAL_PERIOD_DAYS}-day trial on Starter or Studio</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Isolated tenant security rules & RBAC</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Manage or cancel anytime in Stripe Portal</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 bg-[#18181b] border border-white/[0.08] rounded-xl p-6 sm:p-8 space-y-5">
              <div className="flex rounded-lg bg-[#111113] p-1 border border-white/[0.08] text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signup');
                    setErrorMsg(null);
                  }}
                  className={`flex-1 py-2 font-semibold rounded-md transition-colors cursor-pointer ${
                    authMode === 'signup'
                      ? 'bg-neutral-800 text-white'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  Create Account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signin');
                    setErrorMsg(null);
                  }}
                  className={`flex-1 py-2 font-semibold rounded-md transition-colors cursor-pointer ${
                    authMode === 'signin'
                      ? 'bg-neutral-800 text-white'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  Sign In
                </button>
              </div>

              <form onSubmit={handleAuthSubmit} className="space-y-4 text-xs">
                {authMode === 'signup' && (
                  <div>
                    <label className="block text-neutral-300 font-medium mb-1">Full Name *</label>
                    <div className="relative">
                      <User className="w-4 h-4 text-neutral-500 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Alex Rivera"
                        className="w-full pl-9 pr-3 py-2 bg-[#111113] border border-white/[0.1] rounded-lg text-white focus:outline-none focus:border-[#ff4d00]"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-neutral-300 font-medium mb-1">Work Email *</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-neutral-500 absolute left-3 top-2.5" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="ops@company.com"
                      className="w-full pl-9 pr-3 py-2 bg-[#111113] border border-white/[0.1] rounded-lg text-white font-mono focus:outline-none focus:border-[#ff4d00]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-neutral-300 font-medium mb-1">Password *</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-neutral-500 absolute left-3 top-2.5" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full pl-9 pr-3 py-2 bg-[#111113] border border-white/[0.1] rounded-lg text-white font-mono focus:outline-none focus:border-[#ff4d00]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-[#ff4d00] hover:bg-[#ff621f] text-white font-bold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <span>
                    {submitting
                      ? 'Authenticating...'
                      : authMode === 'signup'
                      ? 'Continue to Workspace Setup'
                      : 'Sign In & Continue'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="space-y-3">
                <div className="relative flex items-center">
                  <div className="flex-grow border-t border-white/[0.08]" />
                  <span className="mx-3 text-[10px] font-mono uppercase text-neutral-500">
                    or Google SSO
                  </span>
                  <div className="flex-grow border-t border-white/[0.08]" />
                </div>

                <button
                  type="button"
                  onClick={handleGoogleAuth}
                  disabled={submitting}
                  className="w-full py-2.5 bg-[#111113] hover:bg-neutral-800 border border-white/[0.1] rounded-lg text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
                >
                  Continue with Google Account
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Accept Invitation Flow */}
        {showInviteCard && (
          <div className="max-w-xl mx-auto bg-[#18181b] border border-amber-400/30 rounded-xl p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-400">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase tracking-wider text-amber-400">
                  Team Invitation Detected
                </div>
                <h1 className="text-lg font-bold text-white">Accept Workspace Invitation</h1>
              </div>
            </div>

            <div className="p-3.5 bg-[#111113] border border-white/[0.08] rounded-lg space-y-1 text-xs font-mono">
              <div className="text-neutral-400">
                Workspace ID: <span className="text-white">{inviteOrgId}</span>
              </div>
              {inviteCode && (
                <div className="text-neutral-400">
                  Invite Reference: <span className="text-amber-300">{inviteCode}</span>
                </div>
              )}
              <div className="text-neutral-400">
                Signed in as: <span className="text-emerald-300">{currentUser?.email}</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={handleAcceptInvite}
                disabled={submitting}
                className="flex-1 py-2.5 px-4 bg-[#ff4d00] hover:bg-[#ff621f] text-white font-bold text-xs rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <span>{submitting ? 'Joining Workspace...' : 'Accept & Join Workspace'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSkipInvite(true)}
                className="py-2.5 px-4 bg-[#111113] hover:bg-neutral-800 border border-white/[0.1] text-neutral-300 text-xs rounded-lg cursor-pointer"
              >
                Create My Own Workspace Instead
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Workspace Creation & Existing Workspaces */}
        {isFirebaseAuthenticated && !showInviteCard && (
          <div className="space-y-6">
            {!orgsLoading && organizations.length > 0 && (
              <div className="bg-[#18181b] border border-white/[0.08] rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    <Layers className="w-4 h-4 text-amber-400" />
                    <span>Your Existing Workspaces</span>
                  </div>
                  <span className="text-[11px] font-mono text-neutral-400">
                    {organizations.length} active
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {organizations.map((org) => (
                    <button
                      key={org.id}
                      type="button"
                      onClick={() => handleEnterExisting(org.id)}
                      disabled={submitting}
                      className="flex items-center justify-between gap-3 p-3 bg-[#111113] hover:bg-neutral-800 border border-white/[0.08] hover:border-amber-400/50 rounded-lg text-left transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{org.name}</div>
                        <div className="text-[10px] font-mono text-neutral-400 uppercase">
                          {org.planTier} · {org.subscriptionStatus}
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-amber-400 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-[#18181b] border border-white/[0.08] rounded-xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#ff4d00]">
                    Workspace Provisioning
                  </div>
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold uppercase text-white mt-1">
                    Create Your Production Workspace
                  </h1>
                </div>

                <div className="inline-flex bg-[#111113] p-1 rounded-lg border border-white/[0.08] self-start">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedInterval('monthly');
                      setStripeCheckoutUrl(null);
                    }}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                      selectedInterval === 'monthly'
                        ? 'bg-neutral-800 text-white'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedInterval('annual');
                      setStripeCheckoutUrl(null);
                    }}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer flex items-center gap-1 ${
                      selectedInterval === 'annual'
                        ? 'bg-neutral-800 text-white'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    <span>Annual</span>
                    <span className="text-[10px] font-mono text-emerald-400">-17%</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-neutral-300 font-medium mb-1">
                    Company / Workspace Name *
                  </label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-neutral-500 absolute left-3 top-2.5" />
                    <input
                      ref={workspaceInputRef}
                      type="text"
                      required
                      value={workspaceName}
                      onChange={(e) => {
                        setWorkspaceName(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder="e.g. Apex Live Production Rentals"
                      className={`w-full pl-9 pr-3 py-2.5 bg-[#111113] border rounded-lg text-white focus:outline-none focus:border-[#ff4d00] ${
                        errorMsg && !workspaceName.trim() && !provisionedOrgId
                          ? 'border-rose-500/80 ring-1 ring-rose-500/40'
                          : 'border-white/[0.1]'
                      }`}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-neutral-300 font-medium mb-1">
                    Billing &amp; Dispatch Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-neutral-500 absolute left-3 top-2.5" />
                    <input
                      type="email"
                      value={companyEmail}
                      onChange={(e) => setCompanyEmail(e.target.value)}
                      placeholder="dispatch@company.com"
                      className="w-full pl-9 pr-3 py-2.5 bg-[#111113] border border-white/[0.1] rounded-lg text-white font-mono focus:outline-none focus:border-[#ff4d00]"
                    />
                  </div>
                </div>
              </div>

              {/* Plan Tier Selector */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {SAAS_PLAN_LIST.map((plan) => {
                  const isSelected = selectedPlan === plan.tier;
                  const price =
                    selectedInterval === 'annual'
                      ? plan.annualMonthlyEquivalentUsd
                      : plan.monthlyPriceUsd;

                  return (
                    <button
                      key={plan.tier}
                      type="button"
                      onClick={() => {
                        setSelectedPlan(plan.tier);
                        setStripeCheckoutUrl(null);
                      }}
                      className={`text-left rounded-xl border p-4 flex flex-col justify-between space-y-4 transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#111113] border-[#ff4d00] ring-1 ring-[#ff4d00]/40'
                          : 'bg-[#111113]/60 border-white/[0.08] hover:border-white/25'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm text-white">{plan.name}</span>
                          {plan.highlighted && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30 flex items-center gap-1">
                              <Sparkles className="w-2.5 h-2.5" />
                              Recommended
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-neutral-400 leading-relaxed">
                          {plan.tagline}
                        </p>
                        <div>
                          <span className="text-2xl font-bold font-mono text-white">${price}</span>
                          <span className="text-xs text-neutral-400">/mo</span>
                        </div>
                        <ul className="space-y-1.5 pt-2 border-t border-white/[0.08]">
                          {plan.capabilities.map((cap) => (
                            <li key={cap} className="flex items-start gap-1.5 text-[11px] text-neutral-300">
                              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                              <span>{cap}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-4 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => handleCreateWorkspace(true)}
                  disabled={submitting}
                  className="px-4 py-2.5 bg-[#111113] hover:bg-neutral-800 border border-amber-400/50 hover:border-amber-400 text-amber-300 hover:text-amber-200 text-xs font-semibold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  {submittingAction === 'stripe' ? (
                    <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                  ) : (
                    <CreditCard className="w-4 h-4 text-amber-400" />
                  )}
                  <span>
                    {submittingAction === 'stripe'
                      ? 'Preparing Stripe Checkout...'
                      : stripeCheckoutUrl
                      ? 'Refresh Stripe Checkout'
                      : provisionedOrgId
                      ? 'Subscribe Now via Stripe'
                      : 'Create & Subscribe Now via Stripe'}
                  </span>
                </button>
                {stripeCheckoutUrl && (
                  <a
                    href={stripeCheckoutUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-5 py-2.5 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-lg transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <span>Open Stripe Checkout</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => handleCreateWorkspace(false)}
                  disabled={submitting}
                  className="px-6 py-2.5 bg-[#ff4d00] hover:bg-[#ff621f] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span>
                    {submittingAction === 'trial'
                      ? 'Provisioning Workspace...'
                      : `Start ${TRIAL_PERIOD_DAYS}-Day Free Trial`}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
