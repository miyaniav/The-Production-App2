import React, { useState, useEffect, useRef } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Header } from './components/Header';
import { SideNav } from './components/SideNav';
import { Dashboard } from './components/Dashboard';
import { InventoryManager } from './components/InventoryManager';
import { MaintenanceManager } from './components/MaintenanceManager';
import { StaffScheduler } from './components/StaffScheduler';
import { QuotesManager } from './components/QuotesManager';
import { InvoicesManager } from './components/InvoicesManager';
import { ClientsManager } from './components/ClientsManager';
import { WarehousePullSheet } from './components/WarehousePullSheet';
import { TeamManager } from './components/TeamManager';
import { AuditLogViewer } from './components/AuditLogViewer';
import { QuotePrintView } from './components/QuotePrintView';
import { InvoicePrintView } from './components/InvoicePrintView';
import { SettingsModal } from './components/SettingsModal';
import { GeminiChat } from './components/GeminiChat';
import { DecisionsTriagePanel } from './components/DecisionsTriagePanel';
import { DocumentAnalyzerPanel } from './components/DocumentAnalyzerPanel';
import { DrawioStudio } from './components/DrawioStudio';
import { HomePage } from './components/HomePage';
import { LoginPage } from './components/LoginPage';
import { TechPortalPage } from './components/TechPortalPage';
import { AdminConsolePage } from './components/AdminConsolePage';
import { ClientPortalPage } from './components/ClientPortalPage';
import { ClientApprovalPage } from './components/ClientApprovalPage';
import { OnboardingPage } from './components/OnboardingPage';
import { DocsHubPage } from './components/DocsHubPage';
import { Client } from './types';
import {
  APP_ROUTES,
  AppRouteKey,
  extractInviteParamsFromLocation,
  getRouteEventName,
  navigateToPath,
  parseAppRoute,
} from './utils/router';
import { Shield, Sparkles } from 'lucide-react';

const IS_PROD = import.meta.env.PROD;

interface DashboardWorkspaceProps {
  onOpenSettings: () => void;
  onOpenBilling: () => void;
}

const DashboardWorkspace: React.FC<DashboardWorkspaceProps> = ({
  onOpenSettings,
  onOpenBilling,
}) => {
  const {
    activeTab,
    setActiveTab,
    userHasPermission,
    activeRole,
    setSimulatedRole,
  } = useApp();

  const [isQuoteBuilderOpen, setIsQuoteBuilderOpen] = useState(false);
  const [isChatDrawerOpen, setIsChatDrawerOpen] = useState(false);
  const [preselectedClient, setPreselectedClient] = useState<Client | null>(null);
  const [shiftDispatchPrefill, setShiftDispatchPrefill] = useState<{
    date?: string;
    eventName?: string;
    openModal?: boolean;
  } | null>(null);

  const isTabRestricted =
    (activeTab === 'invoices' && !userHasPermission('canAccessInvoices')) ||
    (activeTab === 'quotes' && !userHasPermission('canAccessQuotes')) ||
    (activeTab === 'clients' && !userHasPermission('canAccessClients')) ||
    (activeTab === 'pullsheet' && !userHasPermission('canAccessPullSheets')) ||
    (activeTab === 'maintenance' && !userHasPermission('canAccessMaintenance')) ||
    (activeTab === 'audit' && !userHasPermission('canAccessAuditLogs'));

  const handleOpenNewQuote = () => {
    setPreselectedClient(null);
    setIsQuoteBuilderOpen(true);
    setActiveTab('quotes');
  };

  const handleOpenQuoteWithClient = (client: Client) => {
    if (client && typeof client === 'object' && 'name' in client) {
      setPreselectedClient(client);
    } else {
      setPreselectedClient(null);
    }
    setIsQuoteBuilderOpen(true);
    setActiveTab('quotes');
  };

  const handleOpenNewShift = (initialDate?: string, eventName?: string) => {
    const validDate = typeof initialDate === 'string' ? initialDate : undefined;
    const validEventName = typeof eventName === 'string' ? eventName : undefined;
    if (validDate || validEventName) {
      setShiftDispatchPrefill({ date: validDate, eventName: validEventName, openModal: true });
    } else {
      setShiftDispatchPrefill({ openModal: true });
    }
    setActiveTab('staff');
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col font-sans selection:bg-[#ff4d00]/25 selection:text-orange-200">
      {/* Top Bar Contract Navigation */}
      <Header
        onOpenNewQuote={handleOpenNewQuote}
        onOpenSettings={onOpenSettings}
        onOpenBilling={onOpenBilling}
      />

      {/* Workspace Shell: Left Navigation Side Panel + Main Content */}
      <div className="flex-1 flex min-w-0">
        <SideNav onOpenBilling={onOpenBilling} />

        {/* Main Content Area */}
        <main className="flex-1 min-w-0 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {isTabRestricted ? (
            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-8 max-w-md mx-auto text-center space-y-4 my-16 shadow-2xl">
              <div className="w-12 h-12 rounded-2xl bg-amber-400/10 border border-amber-400/20 text-amber-400 flex items-center justify-center mx-auto">
                <Shield className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">Access Restricted by Role</h2>
                <p className="text-xs text-neutral-400 mt-1.5 leading-relaxed">
                  The <span className="font-semibold text-white capitalize">{activeTab}</span> module is restricted for the <span className="text-amber-400 font-mono font-bold">{activeRole}</span> role under least privilege security policies.
                </p>
              </div>
              <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2">
                <button
                  onClick={() => setActiveTab('dashboard')}
                  className="w-full sm:w-auto px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                >
                  Return to Overview
                </button>
                {!IS_PROD && (
                  <button
                    onClick={() => setSimulatedRole('Admin')}
                    className="w-full sm:w-auto px-4 py-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                  >
                    Switch to Admin View
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <Dashboard
                  onOpenNewQuote={handleOpenNewQuote}
                  onOpenNewShift={handleOpenNewShift}
                />
              )}

              {activeTab === 'inventory' && <InventoryManager />}

              {activeTab === 'maintenance' && <MaintenanceManager />}

              {activeTab === 'staff' && (
                <StaffScheduler
                  initialPrefill={shiftDispatchPrefill}
                  onClearPrefill={() => setShiftDispatchPrefill(null)}
                />
              )}

              {activeTab === 'quotes' && (
                <QuotesManager
                  isCreateModalOpen={isQuoteBuilderOpen}
                  setIsCreateModalOpen={setIsQuoteBuilderOpen}
                  preselectedClient={preselectedClient}
                  onClearPreselectedClient={() => setPreselectedClient(null)}
                />
              )}

              {activeTab === 'diagrams' && <DrawioStudio />}

              {activeTab === 'chat' && <GeminiChat />}

              {activeTab === 'decisions' && <DecisionsTriagePanel />}

              {activeTab === 'doc-analyzer' && <DocumentAnalyzerPanel />}

              {activeTab === 'invoices' && <InvoicesManager />}

              {activeTab === 'clients' && (
                <ClientsManager onOpenQuoteWithClient={handleOpenQuoteWithClient} />
              )}

              {activeTab === 'pullsheet' && <WarehousePullSheet />}

              {activeTab === 'team' && <TeamManager />}
              {activeTab === 'audit' && <AuditLogViewer />}
            </>
          )}
        </main>
      </div>

      {/* Floating Gemini AI Quick Assistant Trigger Button (Bottom-Right) */}
      {activeTab !== 'chat' && (
        <div className="fixed bottom-5 right-5 z-40">
          <button
            onClick={() => setIsChatDrawerOpen(!isChatDrawerOpen)}
            className="flex items-center gap-2 px-3.5 py-2.5 bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-neutral-950 font-bold rounded-full shadow-xl shadow-amber-500/20 hover:scale-105 active:scale-95 transition-all cursor-pointer group border border-amber-300"
            title="Open Gemini AI Production Assistant"
          >
            <div className="w-5 h-5 rounded-full bg-neutral-950/20 flex items-center justify-center">
              <Sparkles className="w-3.5 h-3.5 fill-neutral-950" />
            </div>
            <span className="text-xs font-bold tracking-tight">Gemini AI</span>
          </button>
        </div>
      )}

      {/* Floating Gemini AI Quick Drawer */}
      {isChatDrawerOpen && activeTab !== 'chat' && (
        <div className="fixed inset-y-0 right-0 z-50 w-full sm:w-[500px] md:w-[560px] p-2 sm:p-4 flex flex-col">
          <div className="fixed inset-0 bg-neutral-950/60 backdrop-blur-xs -z-10" onClick={() => setIsChatDrawerOpen(false)} />
          <div className="flex-1 rounded-2xl overflow-hidden shadow-2xl border border-neutral-700/80 bg-neutral-950">
            <GeminiChat isDrawer={true} onCloseDrawer={() => setIsChatDrawerOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
};

const PROTECTED_ROUTES: AppRouteKey[] = [
  'dashboard',
  'techs',
  'admin',
  'admin-applications',
  'admin-proposals',
  'admin-inventory',
  'admin-invoices',
  'admin-roster',
];

const AppRouter: React.FC = () => {
  const {
    activeQuoteForPrint,
    activeInvoiceForPrint,
    currentUser,
    authLoading,
    activeOrgId,
    orgsLoading,
    refreshBillingStatus,
  } = useApp();
  const [currentRoute, setCurrentRoute] = useState<AppRouteKey>(() =>
    parseAppRoute(window.location.pathname)
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'company' | 'billing'>('company');

  const openCompanySettings = () => {
    setSettingsTab('company');
    setIsSettingsOpen(true);
  };

  const openBillingSettings = () => {
    setSettingsTab('billing');
    setIsSettingsOpen(true);
  };

  const reconciledCheckoutSessionRef = useRef<string | null>(null);

  useEffect(() => {
    const syncRoute = () => {
      setCurrentRoute(parseAppRoute(window.location.pathname));
      const { tab, checkout } = extractInviteParamsFromLocation();
      const pathname = window.location.pathname.toLowerCase();
      if (tab === 'billing' || checkout === 'success' || checkout === 'canceled') {
        setSettingsTab('billing');
        setIsSettingsOpen(true);
      } else if (pathname === '/settings') {
        setSettingsTab('company');
        setIsSettingsOpen(true);
      }
    };

    syncRoute();
    const routeEvent = getRouteEventName();
    window.addEventListener('popstate', syncRoute);
    window.addEventListener(routeEvent, syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener(routeEvent, syncRoute);
    };
  }, []);

  // Reconcile Stripe Checkout session once authentication and workspace have resolved
  useEffect(() => {
    if (authLoading || orgsLoading || !currentUser || !activeOrgId) return;
    const { checkout, sessionId } = extractInviteParamsFromLocation();
    if (checkout !== 'success') return;
    const key = `${activeOrgId}:${sessionId || 'success'}`;
    if (reconciledCheckoutSessionRef.current === key) return;
    reconciledCheckoutSessionRef.current = key;

    void refreshBillingStatus(sessionId || undefined).then(() => {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('session_id');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      } catch {
        // ignore URL cleanup error
      }
    });
  }, [authLoading, orgsLoading, currentUser, activeOrgId, refreshBillingStatus]);

  // SaaS Route Auth & Tenant Workspace Gating
  useEffect(() => {
    if (authLoading || orgsLoading) return;
    if (!PROTECTED_ROUTES.includes(currentRoute)) return;

    if (!currentUser) {
      navigateToPath(
        currentRoute.startsWith('admin') ? APP_ROUTES.loginadmin : APP_ROUTES.login,
        true
      );
      return;
    }

    if (currentUser && !activeOrgId) {
      navigateToPath(APP_ROUTES.onboarding, true);
    }
  }, [authLoading, orgsLoading, currentRoute, currentUser, activeOrgId]);

  const isWaitingForAuthGate =
    PROTECTED_ROUTES.includes(currentRoute) &&
    (authLoading ||
      (Boolean(currentUser) && orgsLoading) ||
      !currentUser ||
      (Boolean(currentUser) && !activeOrgId));

  return (
    <>
      {currentRoute === 'home' && <HomePage />}
      {currentRoute === 'login' && <LoginPage variant="crew" />}
      {currentRoute === 'loginadmin' && <LoginPage variant="admin" />}
      {currentRoute === 'onboarding' && <OnboardingPage />}
      {currentRoute === 'techs' && !isWaitingForAuthGate && <TechPortalPage />}
      {currentRoute === 'client-portal' && <ClientPortalPage />}
      {currentRoute === 'client-approval' && <ClientApprovalPage />}
      {(currentRoute === 'docs' ||
        currentRoute === 'docs-user-guide' ||
        currentRoute === 'docs-api') && (
        <DocsHubPage initialMode={currentRoute === 'docs-api' ? 'api' : 'guide'} />
      )}
      {(currentRoute === 'admin' ||
        currentRoute === 'admin-applications' ||
        currentRoute === 'admin-proposals' ||
        currentRoute === 'admin-inventory' ||
        currentRoute === 'admin-invoices' ||
        currentRoute === 'admin-roster') &&
        !isWaitingForAuthGate && (
          <AdminConsolePage
            route={currentRoute}
            onOpenSettings={openCompanySettings}
            onOpenBilling={openBillingSettings}
          />
        )}
      {currentRoute === 'dashboard' && !isWaitingForAuthGate && (
        <DashboardWorkspace
          onOpenSettings={openCompanySettings}
          onOpenBilling={openBillingSettings}
        />
      )}
      {isWaitingForAuthGate && (
        <div className="min-h-screen bg-neutral-950 text-neutral-300 flex items-center justify-center p-6">
          <div className="text-center space-y-2">
            <div className="w-8 h-8 border-2 border-amber-400 border-t-transparent rounded-full animate-spin mx-auto" />
            <div className="text-xs font-mono uppercase tracking-wider text-neutral-400">
              Loading Workspace...
            </div>
          </div>
        </div>
      )}

      {/* Global Overlays & Modals available across all routes */}
      {activeQuoteForPrint && <QuotePrintView />}
      {activeInvoiceForPrint && <InvoicePrintView />}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        initialTab={settingsTab}
      />
    </>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppRouter />
    </AppProvider>
  );
}
