import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { BillingInterval, SAAS_PLAN_LIST, TRIAL_PERIOD_DAYS } from '../config/plans';
import { APP_ROUTES, navigateToPath } from '../utils/router';
import {
  ArrowRight,
  BarChart3,
  CalendarClock,
  Check,
  FileSignature,
  Layers,
  QrCode,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

export const HomePage: React.FC = () => {
  const { currentUser, activeOrgId, activeOrg } = useApp();
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('monthly');

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const capabilities = [
    {
      index: '01',
      title: 'Multi-Tenant Dispatch & Pull Sheets',
      description:
        'Organize show builds, warehouse staging, and barcode-ready pull sheets in isolated company workspaces.',
      icon: Layers,
    },
    {
      index: '02',
      title: 'QR Gear Fleet & Forecasting',
      description:
        'Track serialized audio, video, and lighting inventory with conflict detection and utilization forecasts.',
      icon: QrCode,
    },
    {
      index: '03',
      title: 'AI RFP Proposals & E-Signatures',
      description:
        'Draft itemized event quotes from PDF RFPs and share time-limited, e-signable client approval links.',
      icon: FileSignature,
    },
    {
      index: '04',
      title: 'Draw.io Stage Plots & Diagrams',
      description:
        'Design and embed editable signal flow plots, room layouts, and rigging schematics directly per project.',
      icon: Sparkles,
    },
    {
      index: '05',
      title: 'Crew Scheduling & Payroll Burden',
      description:
        'Dispatch call times, verify overtime tiers, and calculate jurisdictional payroll tax and workers’ comp.',
      icon: CalendarClock,
    },
    {
      index: '06',
      title: 'Invoicing, RBAC & Audit Ledgers',
      description:
        'Convert signed proposals into invoices, enforce 6-tier team roles, and export audit-ready CSV ledgers.',
      icon: BarChart3,
    },
  ];

  return (
    <div className="min-h-screen bg-[#111113] text-white flex flex-col font-sans selection:bg-[#ff4d00]/25 selection:text-orange-200">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] px-4 sm:px-8 lg:px-12 py-4 flex items-center justify-between gap-4 bg-[#111113]/95 backdrop-blur-sm">
        <button
          type="button"
          onClick={() => navigateToPath(APP_ROUTES.home)}
          className="font-display text-xl sm:text-2xl font-semibold tracking-tight uppercase text-white hover:text-[#ff4d00] transition-colors cursor-pointer whitespace-nowrap"
        >
          STAGEGRID AV
        </button>

        <nav className="hidden md:flex items-center gap-6 lg:gap-8">
          <button
            type="button"
            onClick={() => scrollToSection('features')}
            className="text-xs font-semibold uppercase tracking-wider text-white/60 hover:text-white transition-colors cursor-pointer"
          >
            Capabilities
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('pricing')}
            className="text-xs font-semibold uppercase tracking-wider text-white/60 hover:text-white transition-colors cursor-pointer"
          >
            Pricing
          </button>
          <button
            type="button"
            onClick={() => navigateToPath(APP_ROUTES['client-portal'])}
            className="text-xs font-semibold uppercase tracking-wider text-white/60 hover:text-white transition-colors cursor-pointer"
          >
            Client Portal
          </button>
          <button
            type="button"
            onClick={() => navigateToPath(APP_ROUTES.techs)}
            className="text-xs font-semibold uppercase tracking-wider text-white/60 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            Tech Portal
          </button>
          <button
            type="button"
            onClick={() => navigateToPath(APP_ROUTES.docs)}
            className="text-xs font-semibold uppercase tracking-wider text-white/60 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            Docs
          </button>
        </nav>

        <div className="flex items-center gap-2.5">
          {currentUser && activeOrgId ? (
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.dashboard)}
              className="px-4 py-2 bg-[#ff4d00] hover:bg-[#ff621f] text-white text-xs font-bold uppercase tracking-wider rounded-[4px] transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <span>Open {activeOrg?.name || 'Workspace'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => navigateToPath(APP_ROUTES.login)}
                className="px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-white/80 hover:text-white border border-white/[0.12] rounded-[4px] transition-colors cursor-pointer"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => navigateToPath(APP_ROUTES.onboarding)}
                className="px-4 py-2 bg-[#ff4d00] hover:bg-[#ff621f] text-white text-xs font-bold uppercase tracking-wider rounded-[4px] transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <span>Start {TRIAL_PERIOD_DAYS}-Day Trial</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </header>

      {/* Hero Section */}
      <section className="border-b border-white/[0.08] px-4 sm:px-8 lg:px-12 py-14 sm:py-20 lg:py-24">
        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-8 space-y-6">
            <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#ff4d00]">
              <ShieldCheck className="w-4 h-4" />
              <span>Multi-Tenant AV Rental &amp; Production SaaS</span>
            </div>

            <h1
              className="font-display font-semibold uppercase text-white tracking-[-0.03em] leading-[0.9] text-balance"
              style={{ fontSize: 'clamp(2.5rem, 5.5vw, 4.75rem)' }}
            >
              Run Your AV Fleet, Crew &amp; Billing In One Command Ledger
            </h1>

            <p className="text-base sm:text-lg text-white/65 max-w-2xl leading-relaxed">
              StageGrid AV equips rental houses and live event production teams with isolated workspaces for QR gear dispatch, crew labor scheduling, Draw.io stage plots, AI RFP quoting, and client e-sign approvals.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() =>
                  navigateToPath(
                    currentUser && activeOrgId ? APP_ROUTES.dashboard : APP_ROUTES.onboarding
                  )
                }
                className="px-6 py-3.5 bg-[#ff4d00] hover:bg-[#ff621f] text-white font-display font-semibold uppercase tracking-[0.08em] text-sm rounded-[4px] transition-colors cursor-pointer flex items-center gap-2"
              >
                <span>
                  {currentUser && activeOrgId
                    ? 'Enter Operations Dashboard'
                    : `Start ${TRIAL_PERIOD_DAYS}-Day Free Trial`}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => navigateToPath(APP_ROUTES.login)}
                className="px-5 py-3.5 bg-[#18181b] hover:bg-neutral-800 border border-white/[0.12] text-white font-mono text-xs uppercase tracking-wider rounded-[4px] transition-colors cursor-pointer"
              >
                Member Sign In
              </button>

              <button
                type="button"
                onClick={() => navigateToPath(APP_ROUTES['client-portal'])}
                className="px-5 py-3.5 bg-transparent hover:bg-white/[0.04] border border-white/[0.08] text-white/75 hover:text-white font-mono text-xs uppercase tracking-wider rounded-[4px] transition-colors cursor-pointer"
              >
                Client Quote Portal →
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 bg-[#18181b] border border-white/[0.08] rounded-[4px] p-6 space-y-4">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#ff4d00]">
              Built For Production Houses
            </div>
            <div className="space-y-3 text-xs text-white/75">
              <div className="flex items-start gap-2.5 pb-3 border-b border-white/[0.06]">
                <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-white">Tenant-Isolated Cloud Storage</div>
                  <div className="text-white/55">Each company operates on strict per-workspace Firestore rules and RBAC roles.</div>
                </div>
              </div>
              <div className="flex items-start gap-2.5 pb-3 border-b border-white/[0.06]">
                <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-white">White-Label Client Portals</div>
                  <div className="text-white/55">Send branded proposals, printable invoices, and token-verified approval links.</div>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-white">Stripe Subscription Billing</div>
                  <div className="text-white/55">Self-serve plan upgrades, annual savings, and Stripe Customer Portal management.</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities Grid */}
      <section id="features" className="border-b border-white/[0.08] px-4 sm:px-8 lg:px-12 py-14 sm:py-18">
        <div className="max-w-6xl mx-auto space-y-8">
          <div className="space-y-2">
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#ff4d00]">
              Core Architecture
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold uppercase tracking-tight text-white">
              Everything Required From Pull Sheet To Settlement
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {capabilities.map((cap) => {
              const Icon = cap.icon;
              return (
                <div
                  key={cap.index}
                  className="border border-white/[0.08] bg-[#18181b]/70 rounded-[4px] p-6 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#ff4d00]">
                      {cap.index} · Module
                    </span>
                    <Icon className="w-4 h-4 text-white/50" />
                  </div>
                  <h3 className="font-display text-lg font-semibold uppercase text-white tracking-tight">
                    {cap.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-white/60 leading-relaxed">
                    {cap.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SaaS Pricing Section */}
      <section id="pricing" className="px-4 sm:px-8 lg:px-12 py-14 sm:py-20 flex-1">
        <div className="max-w-6xl mx-auto space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2">
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#ff4d00]">
                Transparent SaaS Plans
              </div>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold uppercase tracking-tight text-white">
                Start With A {TRIAL_PERIOD_DAYS}-Day Free Trial
              </h2>
            </div>

            <div className="inline-flex bg-[#18181b] p-1 rounded-[4px] border border-white/[0.1] self-start">
              <button
                type="button"
                onClick={() => setBillingInterval('monthly')}
                className={`px-4 py-1.5 text-xs font-semibold rounded-[2px] transition-colors cursor-pointer ${
                  billingInterval === 'monthly'
                    ? 'bg-neutral-800 text-white'
                    : 'text-white/55 hover:text-white'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingInterval('annual')}
                className={`px-4 py-1.5 text-xs font-semibold rounded-[2px] transition-colors cursor-pointer flex items-center gap-1.5 ${
                  billingInterval === 'annual'
                    ? 'bg-neutral-800 text-white'
                    : 'text-white/55 hover:text-white'
                }`}
              >
                <span>Annual</span>
                <span className="font-mono text-[10px] text-emerald-400">Save ~17%</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {SAAS_PLAN_LIST.map((plan) => {
              const displayPrice =
                billingInterval === 'annual'
                  ? plan.annualMonthlyEquivalentUsd
                  : plan.monthlyPriceUsd;
              return (
                <div
                  key={plan.tier}
                  className={`rounded-[4px] border p-6 flex flex-col justify-between space-y-6 ${
                    plan.highlighted
                      ? 'bg-[#18181b] border-[#ff4d00]'
                      : 'bg-[#18181b]/60 border-white/[0.08]'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-2xl font-semibold uppercase text-white">
                        {plan.name}
                      </h3>
                      {plan.highlighted && (
                        <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded bg-[#ff4d00]/15 text-[#ff4d00] border border-[#ff4d00]/35">
                          Most Popular
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-white/60 leading-relaxed min-h-[2.5rem]">
                      {plan.tagline}
                    </p>
                    <div>
                      <div className="flex items-baseline gap-1">
                        <span className="font-mono text-4xl font-bold text-white">
                          ${displayPrice}
                        </span>
                        <span className="text-xs text-white/55">/month</span>
                      </div>
                      <div className="font-mono text-[11px] text-white/45 mt-1">
                        {billingInterval === 'annual'
                          ? `Billed $${plan.annualTotalUsd} annually`
                          : 'Billed monthly · Cancel anytime'}
                      </div>
                    </div>

                    <ul className="space-y-2 pt-4 border-t border-white/[0.08]">
                      {plan.capabilities.map((cap) => (
                        <li key={cap} className="flex items-start gap-2 text-xs text-white/80">
                          <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          <span>{cap}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      navigateToPath(
                        `${APP_ROUTES.onboarding}?plan=${plan.tier}&interval=${billingInterval}`
                      )
                    }
                    className={`w-full py-3 px-4 rounded-[4px] font-display font-semibold uppercase tracking-wider text-xs transition-colors cursor-pointer flex items-center justify-center gap-2 ${
                      plan.highlighted
                        ? 'bg-[#ff4d00] hover:bg-[#ff621f] text-white'
                        : 'bg-neutral-800 hover:bg-neutral-700 text-white'
                    }`}
                  >
                    <span>{plan.ctaLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/[0.08] bg-[#111113] px-4 sm:px-8 lg:px-12 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 font-mono text-[10px] uppercase tracking-[0.1em] text-white/50">
        <div className="flex flex-wrap items-center gap-2">
          <span>STAGEGRID AV</span>
          <span className="text-white/25">·</span>
          <a
            href="https://stagegrid.shop"
            target="_blank"
            rel="noopener noreferrer"
            className="text-white/75 hover:text-[#ff4d00] transition-colors"
          >
            stagegrid.shop
          </a>
          <span className="text-white/25">·</span>
          <span>MULTI-TENANT PRODUCTION OPERATIONS SAAS</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
          {[
            { label: 'Start Trial (/onboarding)', path: APP_ROUTES.onboarding },
            { label: 'Crew Login (/log in)', path: APP_ROUTES.login },
            { label: 'Admin Login (/loginadmin)', path: APP_ROUTES.loginadmin },
            { label: 'Client Portal (/portal)', path: APP_ROUTES['client-portal'] },
            { label: 'Tech Portal (/techs)', path: APP_ROUTES.techs },
            { label: 'User & API Docs (/docs)', path: APP_ROUTES.docs },
          ].map((r) => (
            <button
              key={r.path}
              type="button"
              onClick={() => navigateToPath(r.path)}
              className="hover:text-[#ff4d00] transition-colors cursor-pointer"
            >
              {r.label}
            </button>
          ))}
        </div>
      </footer>
    </div>
  );
};
