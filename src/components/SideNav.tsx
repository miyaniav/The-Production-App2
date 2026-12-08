import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { ActiveTab } from '../types';
import {
  LayoutDashboard,
  Package,
  Wrench,
  Users,
  FileText,
  DollarSign,
  Contact,
  ClipboardCheck,
  Shield,
  Sparkles,
  History,
  Workflow,
  PanelLeftClose,
  PanelLeftOpen,
  CreditCard,
  ListChecks,
  FileSearch,
} from 'lucide-react';

export interface NavItemConfig {
  id: ActiveTab;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

export function useDashboardNavItems(): NavItemConfig[] {
  const {
    quotes,
    invoices,
    maintenanceRecords,
    userHasPermission,
    teamUsers,
    auditLogs,
    diagrams,
  } = useApp();

  const pendingQuotesCount = quotes.filter((q) => q.status === 'Sent' || q.status === 'Draft').length;
  const overdueInvoicesCount = invoices.filter((i) => i.paymentStatus === 'overdue').length;
  const activeMaintenanceCount = maintenanceRecords.filter((m) => m.status === 'In Progress').length;

  return [
    { id: 'dashboard', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
    { id: 'chat' as ActiveTab, label: 'Gemini AI', icon: <Sparkles className="w-4 h-4 shrink-0 text-amber-400" /> },
    { id: 'decisions' as ActiveTab, label: 'Sort, Score & Decide', icon: <ListChecks className="w-4 h-4 shrink-0 text-amber-400" /> },
    { id: 'doc-analyzer' as ActiveTab, label: 'Analyze Docs & Files', icon: <FileSearch className="w-4 h-4 shrink-0 text-amber-400" /> },
    { id: 'inventory', label: 'Inventory', icon: <Package className="w-4 h-4 shrink-0" /> },
    { id: 'maintenance', label: 'Maintenance', icon: <Wrench className="w-4 h-4 shrink-0" />, badge: activeMaintenanceCount },
    { id: 'staff', label: 'Crew & Shifts', icon: <Users className="w-4 h-4 shrink-0" /> },
    { id: 'quotes', label: 'Quotes', icon: <FileText className="w-4 h-4 shrink-0" />, badge: pendingQuotesCount },
    { id: 'diagrams', label: 'Diagrams', icon: <Workflow className="w-4 h-4 shrink-0" />, badge: diagrams.length },
    { id: 'invoices', label: 'Invoices', icon: <DollarSign className="w-4 h-4 shrink-0" />, badge: overdueInvoicesCount },
    { id: 'clients', label: 'Clients CRM', icon: <Contact className="w-4 h-4 shrink-0" /> },
    { id: 'pullsheet', label: 'Pull Sheet', icon: <ClipboardCheck className="w-4 h-4 shrink-0" /> },
    { id: 'team', label: 'Team Accounts', icon: <Shield className="w-4 h-4 shrink-0" />, badge: teamUsers.length },
    ...(userHasPermission('canAccessAuditLogs')
      ? [{ id: 'audit' as ActiveTab, label: 'Audit Log', icon: <History className="w-4 h-4 shrink-0" />, badge: auditLogs.length }]
      : []),
  ];
}

interface SideNavProps {
  onOpenBilling?: () => void;
}

export const SideNav: React.FC<SideNavProps> = ({ onOpenBilling }) => {
  const { activeTab, setActiveTab, currentUser, activeOrg, billingStatus, settings } = useApp();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const navItems = useDashboardNavItems();

  const stickyTopClass = currentUser
    ? 'lg:top-16 lg:h-[calc(100vh-4rem)]'
    : 'lg:top-[93px] lg:h-[calc(100vh-93px)]';

  return (
    <aside
      aria-label="Workspace Navigation"
      className={`hidden lg:flex shrink-0 flex-col border-r border-neutral-800 bg-neutral-900/70 sticky self-start transition-all duration-200 ${stickyTopClass} ${
        isCollapsed ? 'w-16' : 'w-60'
      }`}
    >
      <div className={`px-3 pt-3 pb-2 flex items-center border-b border-neutral-800/80 ${isCollapsed ? 'justify-center' : 'justify-between'}`}>
        {!isCollapsed && (
          <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-500 font-semibold px-1">
            Operations
          </span>
        )}
        <button
          type="button"
          onClick={() => setIsCollapsed((prev) => !prev)}
          title={isCollapsed ? 'Expand side panel' : 'Collapse side panel'}
          className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-md transition-colors cursor-pointer"
        >
          {isCollapsed ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <PanelLeftClose className="w-4 h-4" />
          )}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto p-2.5 space-y-1">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              title={isCollapsed ? item.label : undefined}
              className={`w-full flex items-center rounded-lg text-xs font-medium transition-all cursor-pointer ${
                isCollapsed ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2'
              } ${
                isActive
                  ? 'bg-neutral-800 text-amber-400 shadow-xs border border-neutral-700/70'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/50 border border-transparent'
              }`}
            >
              <span className={`flex items-center min-w-0 ${isCollapsed ? '' : 'gap-2.5'}`}>
                {item.icon}
                {!isCollapsed && <span className="truncate">{item.label}</span>}
              </span>
              {!isCollapsed && item.badge && item.badge > 0 ? (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0 tabular-nums">
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {!isCollapsed && currentUser && (
        <div className="p-3 border-t border-neutral-800/80 space-y-2">
          <div className="bg-neutral-950/70 border border-neutral-800 rounded-lg p-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 truncate">
                {activeOrg?.name || settings.companyName || 'Workspace'}
              </span>
              <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30 shrink-0">
                {billingStatus?.planTier || activeOrg?.planTier || 'starter'}
              </span>
            </div>
            {onOpenBilling && (
              <button
                type="button"
                onClick={onOpenBilling}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded text-[11px] font-medium text-neutral-300 hover:text-amber-300 transition-colors cursor-pointer"
              >
                <CreditCard className="w-3 h-3 text-amber-400" />
                <span>Manage Plan &amp; Billing</span>
              </button>
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
