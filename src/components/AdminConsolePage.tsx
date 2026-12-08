import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import {
  CrewRole,
  StaffMember,
  TechnicianApplication,
  TechnicianApplicationStatus,
} from '../types';
import { QuotesManager } from './QuotesManager';
import { InventoryManager } from './InventoryManager';
import { InvoicesManager } from './InvoicesManager';
import { TeamManager } from './TeamManager';
import { AuditLogViewer } from './AuditLogViewer';
import { StripeWebhookHealthWidget } from './StripeWebhookHealthWidget';
import { exportToCSV, getCsvDateStamp } from '../utils/csvExport';
import { APP_ROUTES, AppRouteKey, navigateToPath } from '../utils/router';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Crown,
  DollarSign,
  Download,
  Edit2,
  FileText,
  History,
  KeyRound,
  Layers,
  LayoutDashboard,
  Package,
  Plus,
  Search,
  Settings,
  Shield,
  Trash2,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';

interface AdminConsolePageProps {
  route: Extract<
    AppRouteKey,
    | 'admin'
    | 'admin-applications'
    | 'admin-proposals'
    | 'admin-inventory'
    | 'admin-invoices'
    | 'admin-roster'
  >;
  onOpenSettings: () => void;
  onOpenBilling?: () => void;
}

const IS_PROD = import.meta.env.PROD;

const CREW_ROLES: CrewRole[] = [
  'A1 Audio Lead',
  'A2 Audio Assistant',
  'V1 Video Lead / Switcher',
  'V2 Video Tech / Projection',
  'L1 Lighting Designer / Board Op',
  'L2 Lighting Tech',
  'Rigging Lead',
  'Stage Manager',
  'General AV Tech',
  'Production Manager',
  'Logistics & Truck Driver',
];

export const AdminConsolePage: React.FC<AdminConsolePageProps> = ({
  route,
  onOpenSettings,
  onOpenBilling,
}) => {
  const {
    currentUser,
    activeRole,
    setSimulatedRole,
    applications,
    addApplication,
    updateApplication,
    deleteApplication,
    approveApplicationToRoster,
    staff,
    addStaffMember,
    updateStaffMember,
    deleteStaffMember,
    shifts,
    quotes,
    inventory,
    invoices,
    maintenanceRecords,
    setActiveTab,
    clearAllData,
    isClearingData,
    settings,
    activeOrg,
  } = useApp();

  const workspaceName = settings.companyName || activeOrg?.name || 'StageGrid AV';
  const workspaceInitials =
    workspaceName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 3)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || 'SG';

  const isAuthorizedAdmin =
    Boolean(currentUser) &&
    ['Admin', 'Production Manager', 'Finance & Billing'].includes(activeRole);

  // Admin Overview sub-view (/admin)
  const [overviewSubView, setOverviewSubView] = useState<'summary' | 'team' | 'audit'>('summary');
  const [isQuoteCreateModalOpen, setIsQuoteCreateModalOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // Applications view state (/admin/applications)
  const [appSearch, setAppSearch] = useState('');
  const [appStatusFilter, setAppStatusFilter] = useState<string>('All');
  const [appRoleFilter, setAppRoleFilter] = useState<string>('All');
  const [selectedAppId, setSelectedAppId] = useState<string | null>(
    applications[0]?.id || null
  );
  const [reviewerNoteDraft, setReviewerNoteDraft] = useState('');
  const [isNewAppModalOpen, setIsNewAppModalOpen] = useState(false);
  const [newAppForm, setNewAppForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    cityState: 'San Francisco, CA',
    primaryRole: 'A1 Audio Lead' as CrewRole,
    yearsExperience: 5,
    requestedDayRate: 650,
    certifications: 'Dante Level 2, OSHA 10',
    availabilityNotes: 'Full week availability',
    portfolioOrResumeSummary: '',
  });

  // Roster view state (/admin/roster)
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterRoleFilter, setRosterRoleFilter] = useState<string>('All');
  const [rosterStatusFilter, setRosterStatusFilter] = useState<string>('All');
  const [isStaffModalOpen, setIsStaffModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [staffForm, setStaffForm] = useState({
    name: '',
    role: 'General AV Tech' as CrewRole,
    email: '',
    phone: '',
    dayRate: 550,
    hourlyRate: 55,
    skillsText: '',
    status: 'Available' as StaffMember['status'],
    notes: '',
  });

  const notify = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  // Summary metrics
  const pendingApps = applications.filter(
    (a) => a.status === 'Pending Review' || a.status === 'Interview Scheduled'
  );
  const openReceivables = invoices
    .filter((i) => i.paymentStatus !== 'paid')
    .reduce((sum, i) => sum + i.balanceDue, 0);
  const activeMaintenance = maintenanceRecords.filter(
    (m) => m.status === 'In Progress' || m.status === 'Scheduled'
  ).length;

  // Filtered applications
  const filteredApplications = useMemo(() => {
    const q = appSearch.toLowerCase().trim();
    return applications.filter((a) => {
      if (appStatusFilter !== 'All' && a.status !== appStatusFilter) return false;
      if (appRoleFilter !== 'All' && a.primaryRole !== appRoleFilter) return false;
      if (!q) return true;
      return (
        a.fullName.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.primaryRole.toLowerCase().includes(q) ||
        a.cityState.toLowerCase().includes(q) ||
        a.certifications.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [applications, appSearch, appStatusFilter, appRoleFilter]);

  const activeApplication = useMemo(() => {
    return (
      filteredApplications.find((a) => a.id === selectedAppId) ||
      filteredApplications[0] ||
      null
    );
  }, [filteredApplications, selectedAppId]);

  // Filtered roster
  const filteredRoster = useMemo(() => {
    const q = rosterSearch.toLowerCase().trim();
    return staff.filter((m) => {
      if (rosterRoleFilter !== 'All' && m.role !== rosterRoleFilter) return false;
      if (rosterStatusFilter !== 'All' && m.status !== rosterStatusFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.role.toLowerCase().includes(q) ||
        m.skills.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [staff, rosterSearch, rosterRoleFilter, rosterStatusFilter]);

  const shiftCountByStaff = useMemo(() => {
    const map: Record<string, number> = {};
    shifts.forEach((s) => {
      map[s.staffId] = (map[s.staffId] || 0) + 1;
    });
    return map;
  }, [shifts]);

  const routeMeta: Record<
    AdminConsolePageProps['route'],
    { title: string; breadcrumb: string; subtitle: string }
  > = {
    admin: {
      title: 'Executive Admin Console',
      breadcrumb: '/admin',
      subtitle: 'Central governance for crew onboarding, receivables, accounts, and compliance.',
    },
    'admin-applications': {
      title: 'Technician Onboarding Applications',
      breadcrumb: '/admin/applications',
      subtitle: 'Screen candidate credentials, schedule interviews, and onboard verified crew directly to the active roster.',
    },
    'admin-proposals': {
      title: 'Proposals & Client Quotes',
      breadcrumb: '/admin/proposals',
      subtitle: 'Build AV rental proposals, adjust gear and labor manifests, send Gmail quotes, and convert approved shows to jobs.',
    },
    'admin-inventory': {
      title: 'Master Fleet Inventory & ADI Sourcing',
      breadcrumb: '/admin/inventory',
      subtitle: 'Manage warehouse stock counts, QR asset tags, daily rates, CSV valuation reports, and ADI Global procurement.',
    },
    'admin-invoices': {
      title: 'Admin Invoicing & Receivables',
      breadcrumb: '/admin/invoices',
      subtitle: 'Review billing ledgers, log settlement payments, and issue statements across all productions.',
    },
    'admin-roster': {
      title: 'Master Crew Roster',
      breadcrumb: '/admin/roster',
      subtitle: 'Manage rostered AV technicians, labor day rates, skill certifications, and availability.',
    },
  };

  // Gate non-admin roles cleanly
  if (!isAuthorizedAdmin) {
    return (
      <div className="min-h-screen bg-neutral-950 text-neutral-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-neutral-900 border border-neutral-800 rounded-xl p-7 text-center space-y-4">
          <div className="w-11 h-11 rounded-xl bg-amber-400/15 border border-amber-400/30 text-amber-400 flex items-center justify-center mx-auto">
            <Shield className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <div className="text-[11px] font-mono uppercase tracking-wider text-amber-400">
              {routeMeta[route].breadcrumb}
            </div>
            <h1 className="text-lg font-bold text-white">Admin Authorization Required</h1>
            <p className="text-xs text-neutral-400 leading-relaxed">
              {currentUser
                ? `Current role (${activeRole}) does not permit access to ${routeMeta[route].breadcrumb}. Sign in via /loginadmin or activate Admin view.`
                : 'Sign in with an Admin, Production Manager, or Finance account to enter the Admin Console.'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.loginadmin)}
              className="flex-1 px-4 py-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-lg transition-colors cursor-pointer"
            >
              Go to /loginadmin
            </button>
            {currentUser && !IS_PROD && (
              <button
                type="button"
                onClick={() => setSimulatedRole('Admin')}
                className="flex-1 px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Switch to Admin Role
              </button>
            )}
          </div>
          <div className="flex items-center justify-center gap-4 pt-1 text-xs text-neutral-400">
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.techs)}
              className="hover:text-white cursor-pointer"
            >
              Tech Call Portal (/techs)
            </button>
            <span>·</span>
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.home)}
              className="hover:text-white cursor-pointer"
            >
              Home (/)
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleApproveApplication = async (app: TechnicianApplication) => {
    const member = await approveApplicationToRoster(
      app.id,
      reviewerNoteDraft.trim() || app.reviewerNotes
    );
    setReviewerNoteDraft('');
    notify(
      member
        ? `Approved ${app.fullName} and onboarded to /admin/roster.`
        : `Marked ${app.fullName} as Approved.`
    );
  };

  const handleExportApplicationsCsv = () => {
    const headers = [
      'Application ID',
      'Full Name',
      'Email',
      'Phone',
      'Location',
      'Primary Role',
      'Years Exp',
      'Requested Day Rate ($)',
      'Requested Hourly Rate ($)',
      'Certifications',
      'Status',
      'Submitted At',
      'Onboarded Staff ID',
    ];
    const rows = filteredApplications.map((a) => [
      a.id,
      a.fullName,
      a.email,
      a.phone,
      a.cityState,
      a.primaryRole,
      a.yearsExperience,
      a.requestedDayRate,
      a.requestedHourlyRate,
      a.certifications.join('; '),
      a.status,
      a.submittedAt,
      a.onboardedStaffId || '',
    ]);
    const file = exportToCSV(`stagegrid-applications-${getCsvDateStamp()}`, headers, rows);
    notify(`Exported ${rows.length} applications to ${file}`);
  };

  const handleExportRosterCsv = () => {
    const headers = [
      'Staff ID',
      'Name',
      'Role',
      'Status',
      'Email',
      'Phone',
      'Day Rate ($)',
      'Hourly Rate ($)',
      'Assigned Shifts',
      'Skills',
    ];
    const rows = filteredRoster.map((m) => [
      m.id,
      m.name,
      m.role,
      m.status,
      m.email,
      m.phone,
      m.dayRate,
      m.hourlyRate,
      shiftCountByStaff[m.id] || 0,
      m.skills.join('; '),
    ]);
    const file = exportToCSV(`stagegrid-crew-roster-${getCsvDateStamp()}`, headers, rows);
    notify(`Exported ${rows.length} crew records to ${file}`);
  };

  const handleCreateApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAppForm.fullName.trim() || !newAppForm.email.trim()) return;
    const created = await addApplication({
      fullName: newAppForm.fullName.trim(),
      email: newAppForm.email.trim(),
      phone: newAppForm.phone.trim() || '(415) 555-0192',
      cityState: newAppForm.cityState.trim() || 'San Francisco, CA',
      primaryRole: newAppForm.primaryRole,
      yearsExperience: Number(newAppForm.yearsExperience) || 1,
      requestedDayRate: Number(newAppForm.requestedDayRate) || 550,
      requestedHourlyRate: Math.round((Number(newAppForm.requestedDayRate) || 550) / 10),
      certifications: newAppForm.certifications
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
      availabilityNotes: newAppForm.availabilityNotes.trim(),
      portfolioOrResumeSummary:
        newAppForm.portfolioOrResumeSummary.trim() || 'Added directly via Admin Console.',
    });
    setSelectedAppId(created.id);
    setIsNewAppModalOpen(false);
    setNewAppForm({
      fullName: '',
      email: '',
      phone: '',
      cityState: 'San Francisco, CA',
      primaryRole: 'A1 Audio Lead',
      yearsExperience: 5,
      requestedDayRate: 650,
      certifications: 'Dante Level 2, OSHA 10',
      availabilityNotes: 'Full week availability',
      portfolioOrResumeSummary: '',
    });
    notify(`Added application for ${created.fullName}.`);
  };

  const openAddStaffModal = () => {
    setEditingStaff(null);
    setStaffForm({
      name: '',
      role: 'General AV Tech',
      email: '',
      phone: '',
      dayRate: 550,
      hourlyRate: 55,
      skillsText: '',
      status: 'Available',
      notes: '',
    });
    setIsStaffModalOpen(true);
  };

  const openEditStaffModal = (member: StaffMember) => {
    setEditingStaff(member);
    setStaffForm({
      name: member.name,
      role: member.role,
      email: member.email,
      phone: member.phone,
      dayRate: member.dayRate,
      hourlyRate: member.hourlyRate,
      skillsText: member.skills.join(', '),
      status: member.status,
      notes: member.notes || '',
    });
    setIsStaffModalOpen(true);
  };

  const handleSaveStaffModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffForm.name.trim() || !staffForm.email.trim()) return;
    const payload = {
      name: staffForm.name.trim(),
      role: staffForm.role,
      email: staffForm.email.trim(),
      phone: staffForm.phone.trim() || '(415) 555-0100',
      dayRate: Number(staffForm.dayRate) || 500,
      hourlyRate: Number(staffForm.hourlyRate) || Math.round((Number(staffForm.dayRate) || 500) / 10),
      skills: staffForm.skillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      avatarUrl: editingStaff?.avatarUrl || '',
      status: staffForm.status,
      notes: staffForm.notes.trim(),
    };

    if (editingStaff) {
      await updateStaffMember(editingStaff.id, payload);
      notify(`Updated roster record for ${payload.name}.`);
    } else {
      await addStaffMember(payload);
      notify(`Added ${payload.name} to master crew roster.`);
    }
    setIsStaffModalOpen(false);
  };

  const sidebarItems: {
    key: AdminConsolePageProps['route'];
    label: string;
    path: string;
    icon: React.ReactNode;
    count?: number;
  }[] = [
    {
      key: 'admin',
      label: 'Command Overview',
      path: APP_ROUTES.admin,
      icon: <Crown className="w-4 h-4" />,
    },
    {
      key: 'admin-applications',
      label: 'Applications',
      path: APP_ROUTES['admin-applications'],
      icon: <ClipboardCheck className="w-4 h-4" />,
      count: pendingApps.length,
    },
    {
      key: 'admin-proposals',
      label: 'Proposals & Quotes',
      path: APP_ROUTES['admin-proposals'],
      icon: <FileText className="w-4 h-4" />,
      count: quotes.length,
    },
    {
      key: 'admin-inventory',
      label: 'Inventory & ADI',
      path: APP_ROUTES['admin-inventory'],
      icon: <Package className="w-4 h-4" />,
      count: inventory.length,
    },
    {
      key: 'admin-invoices',
      label: 'Invoices & AR',
      path: APP_ROUTES['admin-invoices'],
      icon: <DollarSign className="w-4 h-4" />,
      count: invoices.filter((i) => i.paymentStatus !== 'paid').length,
    },
    {
      key: 'admin-roster',
      label: 'Crew Roster',
      path: APP_ROUTES['admin-roster'],
      icon: <Users className="w-4 h-4" />,
      count: staff.length,
    },
  ];

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex font-sans selection:bg-amber-500/20 selection:text-amber-200">
      {/* Persistent Left Admin Sidebar (240px on desktop) */}
      <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-neutral-800 bg-neutral-900/70">
        <div className="h-16 px-4 border-b border-neutral-800 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigateToPath(APP_ROUTES.home)}
            className="flex items-center gap-2 text-left cursor-pointer group"
          >
            <div className="w-7 h-7 rounded-[4px] bg-amber-400 text-neutral-950 font-display font-semibold text-xs flex items-center justify-center shrink-0">
              {workspaceInitials}
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-semibold uppercase text-white group-hover:text-amber-400 transition-colors truncate max-w-[150px]">
                {workspaceName}
              </div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">Admin Console</div>
            </div>
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {sidebarItems.map((item) => {
            const active = route === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => navigateToPath(item.path)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-neutral-800 text-amber-400 border border-neutral-700'
                    : 'text-neutral-300 hover:bg-neutral-800/50 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {typeof item.count === 'number' && (
                  <span className="text-[11px] font-mono text-neutral-400 tabular-nums">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-neutral-800 space-y-1">
            <div className="px-3 pb-1 text-[10px] font-mono uppercase tracking-wider text-neutral-500">
              Cross-Navigation
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveTab('dashboard');
                navigateToPath(APP_ROUTES.dashboard);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-neutral-300 hover:bg-neutral-800/50 hover:text-white cursor-pointer"
            >
              <LayoutDashboard className="w-4 h-4 text-neutral-400" />
              <span>Ops Dashboard (/dashboard)</span>
            </button>
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.techs)}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-neutral-300 hover:bg-neutral-800/50 hover:text-white cursor-pointer"
            >
              <Wrench className="w-4 h-4 text-neutral-400" />
              <span>Tech Portal (/techs)</span>
            </button>
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.loginadmin)}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-neutral-300 hover:bg-neutral-800/50 hover:text-white cursor-pointer"
            >
              <KeyRound className="w-4 h-4 text-neutral-400" />
              <span>Admin Sign-In</span>
            </button>
          </div>
        </nav>

        <div className="p-4 border-t border-neutral-800 space-y-2">
          <div className="text-xs font-semibold text-white truncate">
            {currentUser?.displayName || currentUser?.email || 'Workspace Admin'}
          </div>
          <div className="text-[11px] font-mono text-neutral-400 truncate">
            {activeRole} · {currentUser?.email || 'Not signed in'}
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-xs text-neutral-300 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Company Settings</span>
          </button>
          {onOpenBilling && (
            <button
              type="button"
              onClick={onOpenBilling}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 bg-amber-400/10 hover:bg-amber-400/20 border border-amber-400/30 rounded-lg text-xs font-semibold text-amber-300 cursor-pointer"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Billing &amp; Plan</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Console Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-neutral-950/90 backdrop-blur-md border-b border-neutral-800 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[11px] font-mono uppercase tracking-wider text-amber-400 truncate">
              Admin · {routeMeta[route].breadcrumb}
            </div>
            <h1 className="font-display text-lg sm:text-xl font-semibold uppercase tracking-tight text-white truncate">
              {routeMeta[route].title}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.docs)}
              className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-xs text-neutral-300 hover:text-white cursor-pointer"
            >
              Docs
            </button>
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.home)}
              className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-xs text-neutral-300 cursor-pointer"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('dashboard');
                navigateToPath(APP_ROUTES.dashboard);
              }}
              className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-lg cursor-pointer flex items-center gap-1.5"
            >
              <span>Ops Dashboard</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Mobile Route Switcher Strip */}
        <div className="lg:hidden flex items-center gap-1 overflow-x-auto px-4 py-2 border-b border-neutral-800 bg-neutral-900">
          {sidebarItems.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => navigateToPath(item.path)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                route === item.key
                  ? 'bg-neutral-800 text-amber-400 border border-neutral-700'
                  : 'text-neutral-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Toast Banner */}
        {toastMsg && (
          <div className="mx-4 sm:mx-8 mt-4 px-4 py-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-xs text-emerald-300 flex items-center justify-between">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toastMsg}</span>
            </span>
            <button
              type="button"
              onClick={() => setToastMsg(null)}
              className="text-emerald-300 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-6">
          {/* ==================== ROUTE: /admin ==================== */}
          {route === 'admin' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-neutral-400">{routeMeta.admin.subtitle}</p>
                <div className="inline-flex rounded-lg bg-neutral-900 p-1 border border-neutral-800 text-xs self-start">
                  <button
                    type="button"
                    onClick={() => setOverviewSubView('summary')}
                    className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
                      overviewSubView === 'summary'
                        ? 'bg-neutral-800 text-white'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    Command Summary
                  </button>
                  <button
                    type="button"
                    onClick={() => setOverviewSubView('team')}
                    className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
                      overviewSubView === 'team'
                        ? 'bg-neutral-800 text-white'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    Team RBAC
                  </button>
                  <button
                    type="button"
                    onClick={() => setOverviewSubView('audit')}
                    className={`px-3 py-1.5 rounded-md font-medium cursor-pointer flex items-center gap-1 ${
                      overviewSubView === 'audit'
                        ? 'bg-neutral-800 text-white'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>Audit Log</span>
                  </button>
                </div>
              </div>

              {overviewSubView === 'summary' && (
                <>
                  {/* KPI Strip */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <button
                      type="button"
                      onClick={() => navigateToPath(APP_ROUTES['admin-applications'])}
                      className="bg-neutral-900 border border-neutral-800 hover:border-amber-400/50 rounded-xl p-5 text-left cursor-pointer transition-colors"
                    >
                      <div className="text-[11px] font-mono uppercase text-neutral-400">
                        Pending Applicants
                      </div>
                      <div className="mt-1 text-2xl font-bold text-amber-400 tabular-nums">
                        {pendingApps.length}
                      </div>
                      <div className="mt-1 text-xs text-neutral-400">
                        Open /admin/applications →
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => navigateToPath(APP_ROUTES['admin-roster'])}
                      className="bg-neutral-900 border border-neutral-800 hover:border-amber-400/50 rounded-xl p-5 text-left cursor-pointer transition-colors"
                    >
                      <div className="text-[11px] font-mono uppercase text-neutral-400">
                        Rostered Technicians
                      </div>
                      <div className="mt-1 text-2xl font-bold text-white tabular-nums">
                        {staff.length}
                      </div>
                      <div className="mt-1 text-xs text-neutral-400">
                        Open /admin/roster →
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => navigateToPath(APP_ROUTES['admin-invoices'])}
                      className="bg-neutral-900 border border-neutral-800 hover:border-amber-400/50 rounded-xl p-5 text-left cursor-pointer transition-colors"
                    >
                      <div className="text-[11px] font-mono uppercase text-neutral-400">
                        Open Receivables
                      </div>
                      <div className="mt-1 text-2xl font-bold text-white tabular-nums">
                        ${openReceivables.toLocaleString()}
                      </div>
                      <div className="mt-1 text-xs text-neutral-400">
                        Open /admin/invoices →
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('maintenance');
                        navigateToPath(APP_ROUTES.dashboard);
                      }}
                      className="bg-neutral-900 border border-neutral-800 hover:border-amber-400/50 rounded-xl p-5 text-left cursor-pointer transition-colors"
                    >
                      <div className="text-[11px] font-mono uppercase text-neutral-400">
                        Shop Service Queue
                      </div>
                      <div className="mt-1 text-2xl font-bold text-white tabular-nums">
                        {activeMaintenance}
                      </div>
                      <div className="mt-1 text-xs text-neutral-400">
                        Scheduled / in repair →
                      </div>
                    </button>
                  </div>

                  {/* Real-time Stripe Webhook Health Monitor (24h) */}
                  <StripeWebhookHealthWidget onOpenBilling={onOpenBilling} />

                  {/* Quick Candidate Queue & Quick Actions */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-7 bg-neutral-900 border border-neutral-800 rounded-xl p-5 space-y-4">
                      <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
                        <h2 className="text-sm font-bold text-white">
                          Recent Crew Onboarding Queue
                        </h2>
                        <button
                          type="button"
                          onClick={() => navigateToPath(APP_ROUTES['admin-applications'])}
                          className="text-xs text-amber-400 hover:underline cursor-pointer"
                        >
                          View All ({applications.length}) →
                        </button>
                      </div>
                      <div className="divide-y divide-neutral-800">
                        {applications.length === 0 ? (
                          <div className="py-8 text-center text-xs text-neutral-400">
                            No technician onboarding applications on file.
                          </div>
                        ) : (
                          applications.slice(0, 4).map((app) => (
                            <div
                              key={app.id}
                              className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                            >
                              <div>
                                <div className="text-xs font-bold text-white">{app.fullName}</div>
                                <div className="text-[11px] font-mono text-neutral-400">
                                  {app.primaryRole} · ${app.requestedDayRate}/day · {app.cityState}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <span
                                  className={`text-[11px] font-mono ${
                                    app.status === 'Approved'
                                      ? 'text-emerald-400'
                                      : app.status === 'Interview Scheduled'
                                      ? 'text-sky-400'
                                      : app.status === 'Declined'
                                      ? 'text-rose-400'
                                      : 'text-amber-400'
                                  }`}
                                >
                                  {app.status}
                                </span>
                                {app.status !== 'Approved' && (
                                  <button
                                    type="button"
                                    onClick={() => handleApproveApplication(app)}
                                    className="px-2.5 py-1 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-[11px] font-bold rounded cursor-pointer"
                                  >
                                    Approve &amp; Onboard
                                  </button>
                                )}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="lg:col-span-5 bg-neutral-900 border border-neutral-800 rounded-xl p-5 space-y-3">
                      <h2 className="text-sm font-bold text-white border-b border-neutral-800 pb-3">
                        Admin Quick Jumps
                      </h2>
                      <button
                        type="button"
                        onClick={() => navigateToPath(APP_ROUTES['admin-applications'])}
                        className="w-full p-3 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-left flex items-center justify-between cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-semibold text-white">
                            Review Applications
                          </div>
                          <div className="text-[11px] text-neutral-400">/admin/applications</div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-amber-400" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateToPath(APP_ROUTES['admin-proposals'])}
                        className="w-full p-3 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-left flex items-center justify-between cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-semibold text-white">
                            Proposals &amp; Client Quotes
                          </div>
                          <div className="text-[11px] text-neutral-400">/admin/proposals</div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-amber-400" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateToPath(APP_ROUTES['admin-inventory'])}
                        className="w-full p-3 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-left flex items-center justify-between cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-semibold text-white">
                            Warehouse Inventory &amp; ADI API
                          </div>
                          <div className="text-[11px] text-neutral-400">/admin/inventory</div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-amber-400" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateToPath(APP_ROUTES['admin-invoices'])}
                        className="w-full p-3 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-left flex items-center justify-between cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-semibold text-white">
                            Manage Client Invoices
                          </div>
                          <div className="text-[11px] text-neutral-400">/admin/invoices</div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-amber-400" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateToPath(APP_ROUTES['admin-roster'])}
                        className="w-full p-3 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-left flex items-center justify-between cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-semibold text-white">
                            Edit Master Crew Roster
                          </div>
                          <div className="text-[11px] text-neutral-400">/admin/roster</div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-amber-400" />
                      </button>
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="w-full p-3 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-left flex items-center justify-between cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-semibold text-white">
                            Company Tax &amp; Terms Settings
                          </div>
                          <div className="text-[11px] text-neutral-400">Opens Company Settings</div>
                        </div>
                        <Settings className="w-4 h-4 text-neutral-400" />
                      </button>

                      {onOpenBilling && (
                        <button
                          type="button"
                          onClick={onOpenBilling}
                          className="w-full p-3 bg-amber-400/10 hover:bg-amber-400/20 border border-amber-400/30 rounded-lg text-left flex items-center justify-between cursor-pointer"
                        >
                          <div>
                            <div className="text-xs font-semibold text-amber-300">
                              Subscription &amp; Billing Portal
                            </div>
                            <div className="text-[11px] text-neutral-400">
                              Manage plan, seats, and Stripe invoices
                            </div>
                          </div>
                          <CreditCard className="w-4 h-4 text-amber-400" />
                        </button>
                      )}

                      <div className="pt-2 border-t border-neutral-800">
                        {!confirmClearAll ? (
                          <button
                            type="button"
                            onClick={() => setConfirmClearAll(true)}
                            disabled={isClearingData}
                            className="w-full p-3 bg-rose-950/30 hover:bg-rose-950/50 border border-rose-900/60 rounded-lg text-left flex items-center justify-between cursor-pointer disabled:opacity-50"
                          >
                            <div>
                              <div className="text-xs font-semibold text-rose-300">
                                Clear All App Data
                              </div>
                              <div className="text-[11px] text-neutral-400">
                                Wipe local &amp; Firestore records
                              </div>
                            </div>
                            <Trash2 className="w-4 h-4 text-rose-400" />
                          </button>
                        ) : (
                          <div className="p-3 bg-rose-950/40 border border-rose-800/70 rounded-lg space-y-2.5">
                            <div className="text-[11px] text-rose-200 leading-relaxed">
                              Permanently delete all inventory, quotes, invoices, shifts, clients, staff, applications, diagrams, and logs?
                            </div>
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmClearAll(false)}
                                disabled={isClearingData}
                                className="px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-[11px] rounded cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await clearAllData({ includeTeamAccounts: true });
                                  setConfirmClearAll(false);
                                  notify('All operational app data cleared from local storage and Cloud Firestore.');
                                }}
                                disabled={isClearingData}
                                className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold rounded cursor-pointer disabled:opacity-50"
                              >
                                {isClearingData ? 'Clearing...' : 'Confirm Clear All'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {overviewSubView === 'team' && <TeamManager />}
              {overviewSubView === 'audit' && <AuditLogViewer />}
            </div>
          )}

          {/* ==================== ROUTE: /admin/applications ==================== */}
          {route === 'admin-applications' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p className="text-xs text-neutral-400">{routeMeta['admin-applications'].subtitle}</p>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleExportApplicationsCsv}
                    className="px-3 py-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-xs font-semibold text-neutral-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-amber-400" />
                    <span>Export CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsNewAppModalOpen(true)}
                    className="px-3.5 py-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Applicant</span>
                  </button>
                </div>
              </div>

              {/* Filter Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 bg-neutral-900 border border-neutral-800 rounded-xl p-4">
                <div className="sm:col-span-6 relative">
                  <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={appSearch}
                    onChange={(e) => setAppSearch(e.target.value)}
                    placeholder="Search applicant name, certification, city..."
                    className="w-full pl-9 pr-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div className="sm:col-span-3">
                  <select
                    value={appStatusFilter}
                    onChange={(e) => setAppStatusFilter(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value="All">All Statuses</option>
                    <option value="Pending Review">Pending Review</option>
                    <option value="Interview Scheduled">Interview Scheduled</option>
                    <option value="Approved">Approved</option>
                    <option value="Declined">Declined</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <select
                    value={appRoleFilter}
                    onChange={(e) => setAppRoleFilter(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value="All">All Roles</option>
                    {CREW_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Split List + Detail Inspector */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-7 bg-neutral-900 border border-neutral-800 rounded-xl divide-y divide-neutral-800 overflow-hidden">
                  {filteredApplications.length === 0 ? (
                    <div className="p-8 text-center text-xs text-neutral-400">
                      No technician applications match the current filters.
                    </div>
                  ) : (
                    filteredApplications.map((app) => {
                      const isSelected = activeApplication?.id === app.id;
                      return (
                        <button
                          key={app.id}
                          type="button"
                          onClick={() => {
                            setSelectedAppId(app.id);
                            setReviewerNoteDraft(app.reviewerNotes || '');
                          }}
                          className={`w-full p-4 text-left transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                            isSelected ? 'bg-neutral-800/70' : 'hover:bg-neutral-800/30'
                          }`}
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-white truncate">
                                {app.fullName}
                              </span>
                              <span className="text-[11px] font-mono text-neutral-400">
                                {app.yearsExperience}y exp
                              </span>
                            </div>
                            <div className="text-xs text-neutral-300">
                              {app.primaryRole} · {app.cityState}
                            </div>
                            <div className="text-[11px] font-mono text-neutral-400 truncate">
                              {app.certifications.join(' · ')}
                            </div>
                          </div>
                          <div className="text-right shrink-0 space-y-1">
                            <div
                              className={`text-[11px] font-mono font-semibold ${
                                app.status === 'Approved'
                                  ? 'text-emerald-400'
                                  : app.status === 'Interview Scheduled'
                                  ? 'text-sky-400'
                                  : app.status === 'Declined'
                                  ? 'text-rose-400'
                                  : 'text-amber-400'
                              }`}
                            >
                              {app.status}
                            </div>
                            <div className="text-xs font-mono text-white tabular-nums">
                              ${app.requestedDayRate}/day
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                <div className="lg:col-span-5 bg-neutral-900 border border-neutral-800 rounded-xl p-5">
                  {activeApplication ? (
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-3 border-b border-neutral-800 pb-3">
                        <div>
                          <div className="text-[11px] font-mono text-amber-400">
                            {activeApplication.id} · Submitted{' '}
                            {activeApplication.submittedAt.split('T')[0]}
                          </div>
                          <h2 className="text-lg font-bold text-white mt-0.5">
                            {activeApplication.fullName}
                          </h2>
                          <div className="text-xs text-neutral-400">
                            {activeApplication.primaryRole} · {activeApplication.cityState}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteApplication(activeApplication.id);
                            notify(`Deleted application for ${activeApplication.fullName}.`);
                          }}
                          title="Delete application"
                          className="p-1.5 text-neutral-400 hover:text-rose-400 hover:bg-neutral-800 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className="p-2.5 bg-neutral-950 border border-neutral-800 rounded-lg">
                          <div className="text-[10px] font-mono text-neutral-500">Email</div>
                          <div className="text-neutral-200 truncate">{activeApplication.email}</div>
                        </div>
                        <div className="p-2.5 bg-neutral-950 border border-neutral-800 rounded-lg">
                          <div className="text-[10px] font-mono text-neutral-500">Phone</div>
                          <div className="text-neutral-200">{activeApplication.phone}</div>
                        </div>
                        <div className="p-2.5 bg-neutral-950 border border-neutral-800 rounded-lg">
                          <div className="text-[10px] font-mono text-neutral-500">Day Rate</div>
                          <div className="text-white font-bold tabular-nums">
                            ${activeApplication.requestedDayRate}/day
                          </div>
                        </div>
                        <div className="p-2.5 bg-neutral-950 border border-neutral-800 rounded-lg">
                          <div className="text-[10px] font-mono text-neutral-500">Experience</div>
                          <div className="text-white font-bold tabular-nums">
                            {activeApplication.yearsExperience} years
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] font-mono uppercase text-neutral-400">
                          Show Credits &amp; Credentials
                        </div>
                        <p className="text-xs text-neutral-300 leading-relaxed bg-neutral-950 border border-neutral-800 rounded-lg p-3">
                          {activeApplication.portfolioOrResumeSummary}
                        </p>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] font-mono uppercase text-neutral-400">
                          Availability
                        </div>
                        <p className="text-xs text-neutral-300">
                          {activeApplication.availabilityNotes}
                        </p>
                      </div>

                      <div>
                        <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1">
                          Reviewer Notes
                        </label>
                        <textarea
                          rows={2}
                          value={
                            reviewerNoteDraft || activeApplication.reviewerNotes || ''
                          }
                          onChange={(e) => setReviewerNoteDraft(e.target.value)}
                          placeholder="Add interview schedule or technical vetting notes..."
                          className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
                        />
                      </div>

                      <div className="flex flex-wrap gap-2 pt-2 border-t border-neutral-800">
                        {activeApplication.status !== 'Approved' ? (
                          <button
                            type="button"
                            onClick={() => handleApproveApplication(activeApplication)}
                            className="flex-1 px-3.5 py-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-lg transition-colors cursor-pointer"
                          >
                            Approve &amp; Onboard to Roster
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => navigateToPath(APP_ROUTES['admin-roster'])}
                            className="flex-1 px-3.5 py-2 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-bold rounded-lg cursor-pointer"
                          >
                            View on Master Roster →
                          </button>
                        )}

                        {activeApplication.status !== 'Interview Scheduled' &&
                          activeApplication.status !== 'Approved' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await updateApplication(activeApplication.id, {
                                  status: 'Interview Scheduled',
                                  reviewerNotes:
                                    reviewerNoteDraft || activeApplication.reviewerNotes,
                                });
                                notify(`Scheduled interview for ${activeApplication.fullName}.`);
                              }}
                              className="px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-sky-300 text-xs font-semibold rounded-lg cursor-pointer"
                            >
                              Schedule Interview
                            </button>
                          )}

                        {activeApplication.status !== 'Declined' &&
                          activeApplication.status !== 'Approved' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await updateApplication(activeApplication.id, {
                                  status: 'Declined',
                                  reviewerNotes:
                                    reviewerNoteDraft || activeApplication.reviewerNotes,
                                });
                                notify(`Declined application for ${activeApplication.fullName}.`);
                              }}
                              className="px-3 py-2 bg-neutral-950 hover:bg-rose-950/50 border border-neutral-800 text-rose-300 text-xs font-semibold rounded-lg cursor-pointer"
                            >
                              Decline
                            </button>
                          )}
                      </div>
                    </div>
                  ) : (
                    <div className="p-6 text-center text-xs text-neutral-400">
                      Select an application on the left to inspect candidate details.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ==================== ROUTE: /admin/proposals ==================== */}
          {route === 'admin-proposals' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-neutral-800">
                <p className="text-xs text-neutral-400">
                  Build production quotes, source &amp; price integration equipment via ADI Global, auto-generate Gemini PDF rental agreements, and send proposals for client e-signature approval.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigateToPath(APP_ROUTES['client-portal'])}
                    className="text-xs text-emerald-400 hover:underline cursor-pointer flex items-center gap-1 font-semibold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Client Proposal Approval Portal →</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToPath(APP_ROUTES['admin-inventory'])}
                    className="text-xs text-neutral-300 hover:text-amber-400 cursor-pointer flex items-center gap-1"
                  >
                    <Package className="w-3.5 h-3.5" />
                    <span>Warehouse Inventory →</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToPath(APP_ROUTES['admin-invoices'])}
                    className="text-xs text-amber-400 hover:underline cursor-pointer flex items-center gap-1"
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                    <span>Admin Invoices →</span>
                  </button>
                </div>
              </div>
              <QuotesManager
                isCreateModalOpen={isQuoteCreateModalOpen}
                setIsCreateModalOpen={setIsQuoteCreateModalOpen}
              />
            </div>
          )}

          {/* ==================== ROUTE: /admin/inventory ==================== */}
          {route === 'admin-inventory' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-neutral-800">
                <p className="text-xs text-neutral-400">{routeMeta['admin-inventory'].subtitle}</p>
                <button
                  type="button"
                  onClick={() => navigateToPath(APP_ROUTES['admin-proposals'])}
                  className="text-xs text-amber-400 hover:underline cursor-pointer flex items-center gap-1"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Proposals &amp; Quotes →</span>
                </button>
              </div>
              <InventoryManager />
            </div>
          )}

          {/* ==================== ROUTE: /admin/invoices ==================== */}
          {route === 'admin-invoices' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-neutral-800">
                <p className="text-xs text-neutral-400">{routeMeta['admin-invoices'].subtitle}</p>
                <button
                  type="button"
                  onClick={() => navigateToPath(APP_ROUTES['admin-proposals'])}
                  className="text-xs text-amber-400 hover:underline cursor-pointer flex items-center gap-1"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Open Proposals &amp; Quotes →</span>
                </button>
              </div>
              <InvoicesManager />
            </div>
          )}

          {/* ==================== ROUTE: /admin/roster ==================== */}
          {route === 'admin-roster' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p className="text-xs text-neutral-400">{routeMeta['admin-roster'].subtitle}</p>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleExportRosterCsv}
                    className="px-3 py-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-xs font-semibold text-neutral-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-amber-400" />
                    <span>Export Roster CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={openAddStaffModal}
                    className="px-3.5 py-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Technician</span>
                  </button>
                </div>
              </div>

              {/* Filter Row */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 bg-neutral-900 border border-neutral-800 rounded-xl p-4">
                <div className="sm:col-span-6 relative">
                  <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    placeholder="Search crew name, email, certification..."
                    className="w-full pl-9 pr-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div className="sm:col-span-3">
                  <select
                    value={rosterRoleFilter}
                    onChange={(e) => setRosterRoleFilter(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value="All">All Roles</option>
                    {CREW_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <select
                    value={rosterStatusFilter}
                    onChange={(e) => setRosterStatusFilter(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value="All">All Availability</option>
                    <option value="Available">Available</option>
                    <option value="On Job">On Job</option>
                    <option value="Off Duty">Off Duty</option>
                  </select>
                </div>
              </div>

              {/* Roster Table */}
              <div className="bg-neutral-900 border border-neutral-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-neutral-800 text-[11px] font-mono uppercase text-neutral-400">
                      <th className="py-3 px-4">Technician</th>
                      <th className="py-3 px-4">Role &amp; Skills</th>
                      <th className="py-3 px-4">Rates</th>
                      <th className="py-3 px-4">Calls</th>
                      <th className="py-3 px-4">Availability</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800">
                    {filteredRoster.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-neutral-400">
                          No crew members match the selected filters.
                        </td>
                      </tr>
                    ) : (
                      filteredRoster.map((member) => (
                        <tr key={member.id} className="hover:bg-neutral-800/30 transition-colors">
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-white">{member.name}</div>
                            <div className="text-[11px] text-neutral-400">
                              {member.email} · {member.phone}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-medium text-neutral-200">{member.role}</div>
                            <div className="text-[11px] font-mono text-neutral-400 max-w-xs truncate">
                              {member.skills.join(' · ')}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums">
                            <div className="text-white font-semibold">${member.dayRate}/day</div>
                            <div className="text-[11px] text-neutral-400">${member.hourlyRate}/hr</div>
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums text-neutral-300">
                            {shiftCountByStaff[member.id] || 0}
                          </td>
                          <td className="py-3.5 px-4">
                            <select
                              value={member.status}
                              onChange={(e) =>
                                updateStaffMember(member.id, {
                                  status: e.target.value as StaffMember['status'],
                                })
                              }
                              className="px-2 py-1 bg-neutral-950 border border-neutral-800 rounded text-xs text-white focus:outline-none focus:border-amber-400"
                            >
                              <option value="Available">Available</option>
                              <option value="On Job">On Job</option>
                              <option value="Off Duty">Off Duty</option>
                            </select>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTab('staff');
                                  navigateToPath(APP_ROUTES.dashboard);
                                }}
                                className="px-2.5 py-1 bg-neutral-950 hover:bg-neutral-800 border border-neutral-700 rounded text-[11px] font-medium text-amber-300 cursor-pointer"
                              >
                                Dispatch →
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditStaffModal(member)}
                                title="Edit technician"
                                className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteStaffMember(member.id);
                                  notify(`Removed ${member.name} from roster.`);
                                }}
                                title="Delete technician"
                                className="p-1.5 text-neutral-400 hover:text-rose-400 hover:bg-neutral-800 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Add Applicant Modal */}
      {isNewAppModalOpen && (
        <div className="fixed inset-0 z-50 bg-neutral-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateApplication}
            className="bg-neutral-900 border border-neutral-800 rounded-xl max-w-lg w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <h3 className="text-sm font-bold text-white">Add Technician Application</h3>
              <button
                type="button"
                onClick={() => setIsNewAppModalOpen(false)}
                className="text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input
                type="text"
                required
                placeholder="Full Name *"
                value={newAppForm.fullName}
                onChange={(e) => setNewAppForm({ ...newAppForm, fullName: e.target.value })}
                className="px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white"
              />
              <input
                type="email"
                required
                placeholder="Email *"
                value={newAppForm.email}
                onChange={(e) => setNewAppForm({ ...newAppForm, email: e.target.value })}
                className="px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white"
              />
              <input
                type="tel"
                placeholder="Phone"
                value={newAppForm.phone}
                onChange={(e) => setNewAppForm({ ...newAppForm, phone: e.target.value })}
                className="px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white"
              />
              <input
                type="text"
                placeholder="City, State"
                value={newAppForm.cityState}
                onChange={(e) => setNewAppForm({ ...newAppForm, cityState: e.target.value })}
                className="px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white"
              />
              <select
                value={newAppForm.primaryRole}
                onChange={(e) =>
                  setNewAppForm({ ...newAppForm, primaryRole: e.target.value as CrewRole })
                }
                className="px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white"
              >
                {CREW_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={150}
                step={25}
                placeholder="Day Rate ($)"
                value={newAppForm.requestedDayRate}
                onChange={(e) =>
                  setNewAppForm({ ...newAppForm, requestedDayRate: Number(e.target.value) })
                }
                className="px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white tabular-nums"
              />
            </div>
            <input
              type="text"
              placeholder="Certifications (comma-separated)"
              value={newAppForm.certifications}
              onChange={(e) => setNewAppForm({ ...newAppForm, certifications: e.target.value })}
              className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white"
            />
            <textarea
              rows={3}
              placeholder="Summary of live production credits..."
              value={newAppForm.portfolioOrResumeSummary}
              onChange={(e) =>
                setNewAppForm({ ...newAppForm, portfolioOrResumeSummary: e.target.value })
              }
              className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsNewAppModalOpen(false)}
                className="px-3.5 py-2 bg-neutral-800 text-neutral-200 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-amber-400 text-neutral-950 text-xs font-bold rounded-lg cursor-pointer"
              >
                Save Application
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Roster Staff Modal */}
      {isStaffModalOpen && (
        <div className="fixed inset-0 z-50 bg-neutral-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveStaffModal}
            className="bg-neutral-900 border border-neutral-800 rounded-xl max-w-lg w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <h3 className="text-sm font-bold text-white">
                {editingStaff ? `Edit ${editingStaff.name}` : 'Add Technician to Master Roster'}
              </h3>
              <button
                type="button"
                onClick={() => setIsStaffModalOpen(false)}
                className="text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input
                type="text"
                required
                placeholder="Full Name *"
                value={staffForm.name}
                onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                className="px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white"
              />
              <input
                type="email"
                required
                placeholder="Email *"
                value={staffForm.email}
                onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                className="px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white"
              />
              <input
                type="tel"
                placeholder="Phone"
                value={staffForm.phone}
                onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                className="px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white"
              />
              <select
                value={staffForm.role}
                onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value as CrewRole })}
                className="px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white"
              >
                {CREW_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={150}
                step={25}
                placeholder="Day Rate ($)"
                value={staffForm.dayRate}
                onChange={(e) => setStaffForm({ ...staffForm, dayRate: Number(e.target.value) })}
                className="px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white tabular-nums"
              />
              <input
                type="number"
                min={15}
                step={5}
                placeholder="Hourly Rate ($)"
                value={staffForm.hourlyRate}
                onChange={(e) => setStaffForm({ ...staffForm, hourlyRate: Number(e.target.value) })}
                className="px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white tabular-nums"
              />
            </div>
            <input
              type="text"
              placeholder="Skills & Certifications (comma-separated)"
              value={staffForm.skillsText}
              onChange={(e) => setStaffForm({ ...staffForm, skillsText: e.target.value })}
              className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white"
            />
            <textarea
              rows={2}
              placeholder="Notes..."
              value={staffForm.notes}
              onChange={(e) => setStaffForm({ ...staffForm, notes: e.target.value })}
              className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsStaffModalOpen(false)}
                className="px-3.5 py-2 bg-neutral-800 text-neutral-200 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-amber-400 text-neutral-950 text-xs font-bold rounded-lg cursor-pointer"
              >
                {editingStaff ? 'Save Changes' : 'Add to Roster'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
