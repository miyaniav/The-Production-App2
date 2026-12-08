import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  GoogleAuthProvider,
} from 'firebase/auth';
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  getDocs,
  getDoc,
  getDocFromServer,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleAuthProvider,
  googleProvider,
  OperationType,
  handleFirestoreError,
  testConnection,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  uploadFileToStorage,
  getCachedAccessToken,
  setCachedAccessToken,
} from '../firebase';
import {
  ClientQuote,
  ClientLineApprovalStatus,
  ContractSignatureRecord,
  QuoteEquipmentItem,
  QuoteLaborItem,
  InventoryItem,
  StaffMember,
  LaborShift,
  Invoice,
  Client,
  MaintenanceRecord,
  CompanySettings,
  ActiveTab,
  QuoteStatus,
  ItemStatus,
  PaymentRecord,
  AppUser,
  UserRole,
  RolePermissions,
  USER_ROLE_DEFINITIONS,
  AuditLogEntry,
  AuditLogActor,
  GeminiModelType,
  GroundingSource,
  ChatMessageItem,
  ChatSession,
  DrawioDiagramRecord,
  TechnicianApplication,
  AdiProcurementRequest,
  CrewNotification,
  CrewNotificationChannel,
  ClientApprovalLinkRecord,
  ClientApprovalLinkSummary,
  OrganizationSummary,
  OrgMembership,
  OrgBillingStatus,
  StripeSyncReport,
  PublicApprovalRecord,
} from '../types';
import {
  BillingInterval,
  PlanTier,
  canAddSeatForPlan,
  canCreateQuoteForPlan,
  getPlanDefinition,
} from '../config/plans';
import { authFetch } from '../utils/apiClient';
import {
  sendGmailMessage,
  generateShiftStatusChangeEmailHtml,
} from '../services/gmailService';
import {
  buildShiftStatusNotificationContent,
  dispatchBrowserPushNotification,
} from '../utils/crewNotifications';
import {
  generateRandomProjectCode,
  deriveFallbackProjectCode,
  computeContractDigest,
} from '../utils/projectCode';
import {
  buildClientApprovalAbsoluteUrl,
  hashApprovalToken,
} from '../utils/approvalToken';
import {
  initialCompanySettings,
  initialTeamUsers,
} from '../data/mockData';
import { mergePayrollTaxConfig } from '../utils/payrollTax';
import {
  computeEntityDiff,
} from '../utils/auditLogger';
import { CHAT_ROLE_PRESETS } from '../utils/geminiPresets';

const IS_PROD = import.meta.env.PROD;

interface AppContextType {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;

  // Firebase Auth & Cloud Storage
  currentUser: AppUser | null;
  authLoading: boolean;
  isCloudSynced: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  uploadFile: (path: string, file: File | Blob) => Promise<string>;

  // Multi-Tenant Workspaces & Billing
  organizations: OrganizationSummary[];
  memberships: OrgMembership[];
  activeOrgId: string | null;
  activeOrg: OrganizationSummary | null;
  orgsLoading: boolean;
  billingStatus: OrgBillingStatus | null;
  billingLoading: boolean;
  createWorkspace: (options: {
    name: string;
    companyEmail?: string;
    planTier?: PlanTier;
    billingInterval?: BillingInterval;
  }) => Promise<OrganizationSummary>;
  switchOrganization: (orgId: string) => Promise<void>;
  acceptOrgInvite: (orgId: string, inviteCode?: string) => Promise<OrganizationSummary>;
  refreshBillingStatus: (sessionId?: string) => Promise<OrgBillingStatus | null>;
  startStripeCheckout: (
    planTier: PlanTier,
    interval: BillingInterval,
    orgIdOverride?: string
  ) => Promise<{ url: string; redirected: boolean }>;
  openStripePortal: (
    orgIdOverride?: string
  ) => Promise<{ url: string; redirected: boolean }>;
  syncBillingWithStripe: (scope?: 'current' | 'all') => Promise<StripeSyncReport>;

  // User Roles & RBAC
  simulatedRole: UserRole | null;
  setSimulatedRole: (role: UserRole | null) => void;
  activeRole: UserRole;
  userHasPermission: (perm: keyof RolePermissions) => boolean;
  teamUsers: AppUser[];
  updateUserRole: (userId: string, newRole: UserRole) => Promise<void>;
  updateTeamUser: (userId: string, updates: Partial<AppUser>) => Promise<void>;
  addTeamUser: (user: Omit<AppUser, 'uid'>) => Promise<void>;
  inviteTeamMember: (member: {
    email: string;
    displayName: string;
    role: UserRole;
    department?: string;
    phone?: string;
  }) => Promise<{ inviteCode: string; inviteUrl: string; user: AppUser }>;
  deleteTeamUser: (userId: string) => Promise<void>;
  switchActiveUser: (user: AppUser) => void;

  // Google Calendar Integration
  googleCalendarToken: string | null;
  connectGoogleCalendar: () => Promise<string>;
  disconnectGoogleCalendar: () => void;

  // Inventory
  inventory: InventoryItem[];
  addInventoryItem: (item: Omit<InventoryItem, 'id'>) => Promise<void>;
  updateInventoryItem: (id: string, updates: Partial<InventoryItem>) => Promise<void>;
  deleteInventoryItem: (id: string) => Promise<void>;
  setItemMaintenanceStatus: (id: string, status: ItemStatus, inRepairCount?: number) => Promise<void>;

  // Staff & Scheduling
  staff: StaffMember[];
  addStaffMember: (member: Omit<StaffMember, 'id'>) => Promise<void>;
  updateStaffMember: (id: string, updates: Partial<StaffMember>) => Promise<void>;
  deleteStaffMember: (id: string) => Promise<void>;

  shifts: LaborShift[];
  addShift: (shift: Omit<LaborShift, 'id'>) => Promise<void>;
  updateShift: (id: string, updates: Partial<LaborShift>) => Promise<void>;
  deleteShift: (id: string) => Promise<void>;

  // Quotes & Client Portal
  quotes: ClientQuote[];
  addQuote: (quote: Omit<ClientQuote, 'id' | 'quoteNumber'>) => string;
  updateQuote: (id: string, updates: Partial<ClientQuote>) => Promise<void>;
  deleteQuote: (id: string) => Promise<void>;
  updateQuoteStatus: (id: string, status: QuoteStatus) => Promise<void>;
  convertQuoteToActiveJob: (id: string) => Promise<void>;
  updatePulledGearCount: (quoteId: string, inventoryId: string, count: number) => Promise<void>;
  updateClientLineApprovals: (
    quoteId: string,
    payload: {
      equipmentItems: QuoteEquipmentItem[];
      laborItems: QuoteLaborItem[];
      clientPortalNotes?: string;
    }
  ) => Promise<void>;
  signQuoteContract: (
    quoteId: string,
    payload: {
      signerName: string;
      signerTitle?: string;
      signerEmail: string;
      signerCompany?: string;
      signatureMode: 'drawn' | 'typed';
      signatureDataUrl?: string;
      typedSignature?: string;
      agreementAccepted: boolean;
      equipmentItems: QuoteEquipmentItem[];
      laborItems: QuoteLaborItem[];
      clientPortalNotes?: string;
      approvedTotalAmount: number;
    }
  ) => Promise<ContractSignatureRecord>;
  regenerateQuoteProjectCode: (quoteId: string) => Promise<string>;

  // Time-Limited Read-Only Client Approval Links
  approvalLinks: ClientApprovalLinkRecord[];
  createClientApprovalLink: (
    quoteId: string,
    options: { ttlHours: number; recipientEmail: string; revokePrevious?: boolean }
  ) => Promise<{ link: ClientApprovalLinkRecord; url: string; token: string }>;
  revokeClientApprovalLink: (linkId: string) => Promise<void>;
  markApprovalLinkSigned: (
    linkId: string,
    signerName: string,
    signerEmail: string
  ) => Promise<void>;

  // Invoices & Payments
  invoices: Invoice[];
  createInvoiceFromQuote: (quoteId: string) => string;
  addInvoice: (invoice: Omit<Invoice, 'id' | 'invoiceNumber'>) => string;
  updateInvoice: (id: string, updates: Partial<Invoice>) => Promise<void>;
  deleteInvoice: (id: string) => Promise<void>;
  recordPayment: (invoiceId: string, payment: Omit<PaymentRecord, 'id'>) => Promise<void>;

  // Clients CRM
  clients: Client[];
  addClient: (client: Omit<Client, 'id' | 'createdAt'>) => string;
  updateClient: (id: string, updates: Partial<Client>) => Promise<void>;
  deleteClient: (id: string) => Promise<void>;
  selectedClientForDetail: Client | null;
  setSelectedClientForDetail: (client: Client | null) => void;

  // Maintenance
  maintenanceRecords: MaintenanceRecord[];
  addMaintenanceRecord: (record: Omit<MaintenanceRecord, 'id' | 'dateLogged'>) => Promise<void>;
  updateMaintenanceRecord: (id: string, updates: Partial<MaintenanceRecord>) => Promise<void>;
  completeMaintenanceRecord: (id: string, resolutionNotes: string, cost?: number) => Promise<void>;
  deleteMaintenanceRecord: (id: string) => Promise<void>;

  // Settings
  settings: CompanySettings;
  updateSettings: (newSettings: Partial<CompanySettings>) => Promise<void>;
  resetAllData: () => Promise<void>;
  clearAllData: (options?: { includeTeamAccounts?: boolean }) => Promise<void>;
  isClearingData: boolean;

  // View / Print States
  activeQuoteForPrint: ClientQuote | null;
  setActiveQuoteForPrint: (quote: ClientQuote | null) => void;
  activeInvoiceForPrint: Invoice | null;
  setActiveInvoiceForPrint: (invoice: Invoice | null) => void;
  selectedQuoteForPull: ClientQuote | null;
  setSelectedQuoteForPull: (quote: ClientQuote | null) => void;

  // Lightweight Audit Logging
  auditLogs: AuditLogEntry[];
  recordAuditLog: (entry: Omit<AuditLogEntry, 'id' | 'timestamp' | 'actor'> & { actor?: AuditLogActor }) => Promise<void>;
  clearAuditLogs: () => Promise<void>;

  // Gemini Multi-Turn AI Chatbot
  chatSessions: ChatSession[];
  activeChatSessionId: string | null;
  setActiveChatSessionId: (id: string | null) => void;
  createChatSession: (options?: {
    model?: GeminiModelType;
    rolePreset?: string;
    systemInstruction?: string;
    title?: string;
  }) => Promise<ChatSession>;
  updateChatSession: (id: string, updates: Partial<ChatSession>) => Promise<void>;
  deleteChatSession: (id: string) => Promise<void>;
  sendMessageToGemini: (
    sessionId: string,
    text: string,
    options?: {
      onToken?: (accumulated: string) => void;
      useSearchGrounding?: boolean;
      session?: ChatSession;
    }
  ) => Promise<string>;
  isGeminiGenerating: boolean;

  // Draw.io Diagrams Studio
  diagrams: DrawioDiagramRecord[];
  addDiagram: (diagram: Omit<DrawioDiagramRecord, 'id' | 'createdAt' | 'updatedAt'>) => Promise<DrawioDiagramRecord>;
  updateDiagram: (id: string, updates: Partial<DrawioDiagramRecord>) => Promise<void>;
  deleteDiagram: (id: string) => Promise<void>;

  // Technician Onboarding Applications
  applications: TechnicianApplication[];
  addApplication: (
    application: Omit<TechnicianApplication, 'id' | 'status' | 'submittedAt'>
  ) => Promise<TechnicianApplication>;
  updateApplication: (id: string, updates: Partial<TechnicianApplication>) => Promise<void>;
  deleteApplication: (id: string) => Promise<void>;
  approveApplicationToRoster: (applicationId: string, reviewerNotes?: string) => Promise<StaffMember | null>;

  // ADI Global Distribution Procurement
  procurementRequests: AdiProcurementRequest[];
  addProcurementRequest: (
    request: Omit<AdiProcurementRequest, 'id' | 'createdAt' | 'requestedBy'> & { requestedBy?: string }
  ) => Promise<AdiProcurementRequest>;
  updateProcurementRequest: (id: string, updates: Partial<AdiProcurementRequest>) => Promise<void>;
  deleteProcurementRequest: (id: string) => Promise<void>;
  receiveProcurementToInventory: (requestId: string) => Promise<InventoryItem | null>;

  // Crew Shift Status Notifications (Email + Push + Portal Feed)
  crewNotifications: CrewNotification[];
  notifyCrewForShifts: (options: {
    targetShifts: LaborShift[];
    channel: CrewNotificationChannel;
    previousStatusMap?: Record<string, string>;
    customNote?: string;
  }) => Promise<{
    notifications: CrewNotification[];
    emailsSent: number;
    pushAlertsSent: number;
    browserPushesFired: number;
    emailRequiresOAuthCount: number;
    errors: string[];
  }>;
  acknowledgeCrewNotification: (id: string) => Promise<void>;
  clearCrewNotifications: () => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const STORAGE_PREFIX = 'inthewind_av_';
const DATA_CLEARED_STORAGE_KEY = `${STORAGE_PREFIX}data_cleared_v1`;
const ACTIVE_ORG_STORAGE_KEY = `${STORAGE_PREFIX}active_org_id`;

const CLEARABLE_LOCAL_STORAGE_KEYS = [
  'inventory',
  'staff',
  'applications',
  'shifts',
  'quotes',
  'invoices',
  'clients',
  'maintenance',
  'settings',
  'audit_logs',
  'chat_sessions',
  'active_chat_session_id',
  'diagrams',
  'procurement_requests',
  'crew_notifications',
  'approval_links',
  'team_users',
];

function clearOperationalLocalStorage() {
  CLEARABLE_LOCAL_STORAGE_KEYS.forEach((key) => {
    localStorage.removeItem(`${STORAGE_PREFIX}${key}`);
  });
}

function slugifyWorkspaceName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'av-workspace';
}

// Clear previously cached mock/seed data on first load of the clean-slate build
if (typeof window !== 'undefined' && localStorage.getItem(DATA_CLEARED_STORAGE_KEY) !== 'true') {
  clearOperationalLocalStorage();
  localStorage.setItem(DATA_CLEARED_STORAGE_KEY, 'true');
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [isClearingData, setIsClearingData] = useState<boolean>(false);

  // Firebase Auth State (Strict in production: require real Firebase sign-in)
  const [currentUser, setCurrentUser] = useState<AppUser | null>(() => {
    if (IS_PROD) return null;
    const isLoggedOut = localStorage.getItem(`${STORAGE_PREFIX}logged_out`) === 'true';
    if (isLoggedOut) return null;
    const saved = localStorage.getItem(`${STORAGE_PREFIX}current_user`);
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        // ignore
      }
    }
    return initialTeamUsers[0];
  });
  const [authLoading, setAuthLoading] = useState<boolean>(IS_PROD);
  const [isCloudSynced, setIsCloudSynced] = useState<boolean>(false);

  // Multi-Tenant Workspace & Stripe Billing State
  const [memberships, setMemberships] = useState<OrgMembership[]>([]);
  const [organizations, setOrganizations] = useState<OrganizationSummary[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(ACTIVE_ORG_STORAGE_KEY) || null;
  });
  const [orgsLoading, setOrgsLoading] = useState<boolean>(true);
  const [billingStatus, setBillingStatus] = useState<OrgBillingStatus | null>(null);
  const [billingLoading, setBillingLoading] = useState<boolean>(false);

  const activeOrg: OrganizationSummary | null =
    organizations.find((o) => o.id === activeOrgId) || null;

  // Google Calendar Access Token State (In-Memory Cache)
  const [googleCalendarToken, setGoogleCalendarToken] = useState<string | null>(() => getCachedAccessToken());

  // User Roles & Access Control State (Role simulation disabled in production builds)
  const [simulatedRole, setSimulatedRoleState] = useState<UserRole | null>(() => {
    if (IS_PROD) return null;
    const saved = localStorage.getItem(`${STORAGE_PREFIX}simulated_role`);
    return (saved as UserRole) || null;
  });

  const [teamUsers, setTeamUsers] = useState<AppUser[]>(() => {
    if (IS_PROD) return [];
    const saved = localStorage.getItem(`${STORAGE_PREFIX}team_users`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // ignore
      }
    }
    return [];
  });

  const activeMembership = memberships.find((m) => m.orgId === activeOrgId) || null;
  const activeRole: UserRole =
    (!IS_PROD && simulatedRole) ||
    (activeMembership?.role as UserRole) ||
    (currentUser?.role as UserRole) ||
    'Technician';

  const userHasPermission = (perm: keyof RolePermissions): boolean => {
    const roleDef = USER_ROLE_DEFINITIONS[activeRole];
    return roleDef ? !!roleDef.permissions[perm] : false;
  };

  const setSimulatedRole = (role: UserRole | null) => {
    if (IS_PROD) {
      setSimulatedRoleState(null);
      localStorage.removeItem(`${STORAGE_PREFIX}simulated_role`);
      return;
    }
    setSimulatedRoleState(role);
    if (role) {
      localStorage.setItem(`${STORAGE_PREFIX}simulated_role`, role);
    } else {
      localStorage.removeItem(`${STORAGE_PREFIX}simulated_role`);
    }
  };

  const updateUserRole = async (userId: string, newRole: UserRole) => {
    const updated = teamUsers.map((u) => (u.uid === userId ? { ...u, role: newRole } : u));
    setTeamUsers(updated);
    localStorage.setItem(`${STORAGE_PREFIX}team_users`, JSON.stringify(updated));

    if (currentUser && currentUser.uid === userId) {
      setCurrentUser((prev) => (prev ? { ...prev, role: newRole } : null));
    }

    if (!activeOrgId || !auth.currentUser) return;
    try {
      await setDoc(
        doc(db, 'organizations', activeOrgId, 'members', userId),
        { role: newRole },
        { merge: true }
      );
    } catch (err) {
      console.warn('User role update to Firestore (non-fatal):', err);
    }
  };

  const addTeamUser = async (user: Omit<AppUser, 'uid'>) => {
    const occupiedSeats = teamUsers.filter((u) => u.status !== 'Suspended').length;
    const planTier = billingStatus?.planTier || activeOrg?.planTier || 'starter';
    const seatLimit =
      billingStatus?.seatLimit !== undefined ? billingStatus.seatLimit : activeOrg?.seatLimit;

    if (!canAddSeatForPlan(planTier, occupiedSeats, seatLimit)) {
      throw new Error(
        `Seat limit reached (${seatLimit} seats on ${getPlanDefinition(planTier).name} plan). Upgrade your workspace subscription in Settings > Billing.`
      );
    }

    const newUid = `user-${Date.now().toString(36)}`;
    const fullUser: AppUser = { ...user, uid: newUid };
    const updated = [fullUser, ...teamUsers];
    setTeamUsers(updated);
    localStorage.setItem(`${STORAGE_PREFIX}team_users`, JSON.stringify(updated));

    if (!activeOrgId || !auth.currentUser) return;
    try {
      await setDoc(
        doc(db, 'organizations', activeOrgId, 'members', newUid),
        cleanForFirestore({
          ...fullUser,
          orgId: activeOrgId,
          email: (fullUser.email || '').toLowerCase(),
          status: fullUser.status || 'Active',
        })
      );
    } catch (err) {
      console.warn('Firestore add team user:', err);
    }
  };

  const inviteTeamMember = async (member: {
    email: string;
    displayName: string;
    role: UserRole;
    department?: string;
    phone?: string;
  }): Promise<{ inviteCode: string; inviteUrl: string; user: AppUser }> => {
    if (!activeOrgId || !auth.currentUser) {
      throw new Error('Sign in and select an active workspace before inviting team members.');
    }

    const cleanEmail = member.email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Enter a valid email address for the team member.');
    }

    const occupiedSeats = teamUsers.filter((u) => u.status !== 'Suspended').length;
    const planTier = billingStatus?.planTier || activeOrg?.planTier || 'starter';
    const seatLimit =
      billingStatus?.seatLimit !== undefined ? billingStatus.seatLimit : activeOrg?.seatLimit;
    const existingByEmail = teamUsers.find(
      (u) => (u.email || '').toLowerCase().trim() === cleanEmail
    );

    if (!existingByEmail && !canAddSeatForPlan(planTier, occupiedSeats, seatLimit)) {
      throw new Error(
        `Seat limit reached (${seatLimit} seats on ${getPlanDefinition(planTier).name} plan). Upgrade in Settings > Billing to add more team members.`
      );
    }

    let inviteCode = `inv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

    try {
      const resp = await authFetch(`/api/orgs/${encodeURIComponent(activeOrgId)}/members`, {
        method: 'POST',
        body: JSON.stringify({
          email: cleanEmail,
          displayName: member.displayName.trim(),
          role: member.role,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        if (resp.status !== 404) {
          throw new Error(data?.error || 'Unable to create workspace invitation.');
        }
      } else if (data?.inviteCode) {
        inviteCode = data.inviteCode;
      }
    } catch (err: any) {
      if (err?.message && !err.message.toLowerCase().includes('fetch')) {
        throw err;
      }
    }

    const nowIso = new Date().toISOString();
    // Persist Firestore invite document so invitee can accept via Firestore rules too
    try {
      await setDoc(doc(db, 'organizations', activeOrgId, 'invites', inviteCode), {
        id: inviteCode,
        orgId: activeOrgId,
        orgName: activeOrg?.name || settings.companyName || 'Workspace',
        email: cleanEmail,
        displayName: member.displayName.trim() || cleanEmail.split('@')[0],
        role: member.role,
        status: 'Invited',
        invitedByUid: auth.currentUser.uid,
        createdAt: nowIso,
      });
    } catch (err) {
      console.warn('Firestore invite doc write (non-fatal):', err);
    }

    const invitedUser: AppUser = existingByEmail
      ? {
          ...existingByEmail,
          displayName: member.displayName.trim() || existingByEmail.displayName,
          role: member.role,
          department: member.department ?? existingByEmail.department,
          phone: member.phone ?? existingByEmail.phone,
        }
      : {
          uid: `invite-${inviteCode}`,
          email: cleanEmail,
          displayName: member.displayName.trim() || cleanEmail.split('@')[0],
          photoURL: '',
          role: member.role,
          department: member.department || 'Event Production Crew',
          phone: member.phone || '',
          status: 'Invited',
          createdAt: nowIso,
        };

    setTeamUsers((prev) => {
      const filtered = prev.filter((u) => u.uid !== invitedUser.uid);
      const next = [invitedUser, ...filtered];
      localStorage.setItem(`${STORAGE_PREFIX}team_users`, JSON.stringify(next));
      return next;
    });

    const inviteUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/onboarding?org=${encodeURIComponent(activeOrgId)}&invite=${encodeURIComponent(inviteCode)}`;
    return { inviteCode, inviteUrl, user: invitedUser };
  };

  const updateTeamUser = async (userId: string, updates: Partial<AppUser>) => {
    const updated = teamUsers.map((u) => (u.uid === userId ? { ...u, ...updates } : u));
    setTeamUsers(updated);
    localStorage.setItem(`${STORAGE_PREFIX}team_users`, JSON.stringify(updated));

    if (currentUser && currentUser.uid === userId) {
      setCurrentUser((prev) => (prev ? { ...prev, ...updates } : null));
    }

    if (!activeOrgId || !auth.currentUser) return;
    try {
      await setDoc(
        doc(db, 'organizations', activeOrgId, 'members', userId),
        cleanForFirestore(updates),
        { merge: true }
      );
    } catch (err) {
      console.warn('Firestore update team user:', err);
    }
  };

  const switchActiveUser = (user: AppUser) => {
    if (IS_PROD) return;
    setCurrentUser(user);
    setSimulatedRole(user.role);
    localStorage.setItem(`${STORAGE_PREFIX}current_user`, JSON.stringify(user));
  };

  const deleteTeamUser = async (userId: string) => {
    const updated = teamUsers.filter((u) => u.uid !== userId);
    setTeamUsers(updated);
    localStorage.setItem(`${STORAGE_PREFIX}team_users`, JSON.stringify(updated));

    if (!activeOrgId || !auth.currentUser) return;
    try {
      await deleteDoc(doc(db, 'organizations', activeOrgId, 'members', userId));
    } catch (err) {
      console.warn('Firestore delete team user:', err);
    }
  };

  const formatGooglePopupError = (err: any, contextLabel: string): Error => {
    const code = err?.code || '';
    if (code === 'auth/popup-blocked') {
      return new Error(
        `${contextLabel} popup was blocked by your browser. Please allow popups or use 1-Click Crew Login / Email sign-in.`
      );
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return new Error(`${contextLabel} popup was closed before completing.`);
    }
    if (code === 'auth/unauthorized-domain') {
      return new Error(
        'This domain is not authorized for Google OAuth. Use Email Sign-In or 1-Click Crew Login instead.'
      );
    }
    if (code === 'auth/internal-error') {
      return new Error(
        'Google popup sign-in was blocked by browser third-party storage/iframe restrictions (auth/internal-error). Use 1-Click Crew Login, Email Sign-In, or open the app in a dedicated browser tab.'
      );
    }
    return err instanceof Error ? err : new Error(`${contextLabel} could not complete.`);
  };

  const connectGoogleCalendar = async (): Promise<string> => {
    try {
      setAuthLoading(true);
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        setCachedAccessToken(credential.accessToken);
        setGoogleCalendarToken(credential.accessToken);
        setAuthLoading(false);
        return credential.accessToken;
      }
      setAuthLoading(false);
      throw new Error('Google did not return an access token for Google Workspace.');
    } catch (err: any) {
      console.warn('Google Workspace OAuth interrupted:', err?.code || err?.message);
      setAuthLoading(false);
      throw formatGooglePopupError(err, 'Google Workspace');
    }
  };

  const disconnectGoogleCalendar = () => {
    setCachedAccessToken(null);
    setGoogleCalendarToken(null);
  };

  // Helper to strip undefined values for Firestore compatibility
  const cleanForFirestore = <T extends Record<string, any>>(obj: T): T =>
    JSON.parse(JSON.stringify(obj));

  // Entities State - Loaded live from Firestore database (empty by default, no auto-seeded mock records)
  const [inventory, setInventory] = useState<InventoryItem[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_PREFIX}inventory`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // ignore
      }
    }
    return [];
  });

  const [staff, setStaff] = useState<StaffMember[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_PREFIX}staff`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // ignore
      }
    }
    return [];
  });

  const [applications, setApplications] = useState<TechnicianApplication[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_PREFIX}applications`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // ignore
      }
    }
    return [];
  });

  const [shifts, setShifts] = useState<LaborShift[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_PREFIX}shifts`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // ignore
      }
    }
    return [];
  });

  const [quotes, setQuotes] = useState<ClientQuote[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_PREFIX}quotes`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.map((q: ClientQuote) => ({
            ...q,
            projectCode: q.projectCode || deriveFallbackProjectCode(q),
          }));
        }
      } catch {
        // ignore
      }
    }
    return [];
  });

  const [invoices, setInvoices] = useState<Invoice[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_PREFIX}invoices`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // ignore
      }
    }
    return [];
  });

  const [clients, setClients] = useState<Client[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_PREFIX}clients`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // ignore
      }
    }
    return [];
  });

  const [maintenanceRecords, setMaintenanceRecords] = useState<MaintenanceRecord[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_PREFIX}maintenance`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // ignore
      }
    }
    return [];
  });

  const [settings, setSettings] = useState<CompanySettings>(() => {
    const saved = localStorage.getItem(`${STORAGE_PREFIX}settings`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as CompanySettings;
        return {
          ...initialCompanySettings,
          ...parsed,
          payrollTaxConfig: mergePayrollTaxConfig(parsed.payrollTaxConfig),
        };
      } catch {
        // ignore
      }
    }
    return initialCompanySettings;
  });

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_PREFIX}audit_logs`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // ignore
      }
    }
    return [];
  });

  const [procurementRequests, setProcurementRequests] = useState<AdiProcurementRequest[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_PREFIX}procurement_requests`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // ignore
      }
    }
    return [];
  });

  const [crewNotifications, setCrewNotifications] = useState<CrewNotification[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_PREFIX}crew_notifications`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // ignore
      }
    }
    return [];
  });

  const [approvalLinks, setApprovalLinks] = useState<ClientApprovalLinkRecord[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_PREFIX}approval_links`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // ignore
      }
    }
    return [];
  });

  const [activeQuoteForPrint, setActiveQuoteForPrint] = useState<ClientQuote | null>(null);
  const [activeInvoiceForPrint, setActiveInvoiceForPrint] = useState<Invoice | null>(null);
  const [selectedQuoteForPull, setSelectedQuoteForPull] = useState<ClientQuote | null>(null);
  const [selectedClientForDetail, setSelectedClientForDetail] = useState<Client | null>(null);

  const [diagrams, setDiagrams] = useState<DrawioDiagramRecord[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_PREFIX}diagrams`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // ignore
      }
    }
    return [];
  });

  const [chatSessions, setChatSessions] = useState<ChatSession[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_PREFIX}chat_sessions`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {
        // ignore
      }
    }
    return [];
  });

  const [activeChatSessionId, setActiveChatSessionId] = useState<string | null>(() => {
    const saved = localStorage.getItem(`${STORAGE_PREFIX}active_chat_session_id`);
    return saved || null;
  });

  const chatSessionsRef = useRef<ChatSession[]>(chatSessions);
  useEffect(() => {
    chatSessionsRef.current = chatSessions;
  }, [chatSessions]);

  const [isGeminiGenerating, setIsGeminiGenerating] = useState<boolean>(false);

  // Reset in-memory operational state safely (e.g., on workspace switch or sign-out)
  const resetLocalWorkspaceState = () => {
    setInventory([]);
    setStaff([]);
    setApplications([]);
    setShifts([]);
    setQuotes([]);
    setInvoices([]);
    setClients([]);
    setMaintenanceRecords([]);
    setAuditLogs([]);
    chatSessionsRef.current = [];
    setChatSessions([]);
    setActiveChatSessionId(null);
    setDiagrams([]);
    setProcurementRequests([]);
    setCrewNotifications([]);
    setApprovalLinks([]);
    setTeamUsers([]);
    setSettings(initialCompanySettings);
    setIsCloudSynced(false);
  };

  // Verify Firestore health connection once on mount
  useEffect(() => {
    testConnection();
  }, []);

  // Listen to Firebase Auth state & resolve user memberships
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        localStorage.removeItem(`${STORAGE_PREFIX}logged_out`);
        const baseUser: AppUser = {
          uid: fbUser.uid,
          email: fbUser.email,
          displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'Workspace Member',
          photoURL: fbUser.photoURL,
          role: 'Admin',
        };
        setCurrentUser(baseUser);
        if (!IS_PROD) {
          localStorage.setItem(`${STORAGE_PREFIX}current_user`, JSON.stringify(baseUser));
        }
        setAuthLoading(false);

        // Sync private user profile document in /users/{uid} (strictly allowed by firestore.rules)
        try {
          const userRef = doc(db, 'users', fbUser.uid);
          const snap = await getDoc(userRef);
          const existingData = snap.exists() ? snap.data() : null;
          if (existingData?.activeOrgId && typeof existingData.activeOrgId === 'string') {
            setActiveOrgId((prev) => prev || existingData.activeOrgId);
            localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, existingData.activeOrgId);
          }
          await setDoc(
            userRef,
            {
              uid: fbUser.uid,
              email: fbUser.email || '',
              displayName: baseUser.displayName || '',
              photoURL: fbUser.photoURL || '',
              createdAt: existingData?.createdAt || new Date().toISOString(),
            },
            { merge: true }
          );
        } catch (err) {
          console.warn('User profile sync skipped/non-fatal:', err);
        }
      } else {
        setMemberships([]);
        setOrganizations([]);
        setBillingStatus(null);
        setOrgsLoading(false);

        if (IS_PROD) {
          setCurrentUser(null);
          setActiveOrgId(null);
          localStorage.removeItem(`${STORAGE_PREFIX}current_user`);
          localStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
          clearOperationalLocalStorage();
          resetLocalWorkspaceState();
        } else {
          const isLoggedOut = localStorage.getItem(`${STORAGE_PREFIX}logged_out`) === 'true';
          if (isLoggedOut) {
            setCurrentUser(null);
          } else {
            const saved = localStorage.getItem(`${STORAGE_PREFIX}current_user`);
            if (saved) {
              try {
                setCurrentUser(JSON.parse(saved));
              } catch {
                setCurrentUser(initialTeamUsers[0]);
              }
            } else {
              setCurrentUser(initialTeamUsers[0]);
            }
          }
        }
        setAuthLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  // Subscribe to current Firebase user's workspace memberships (/users/{uid}/memberships)
  useEffect(() => {
    const fbUid = auth.currentUser?.uid;
    if (!fbUid) {
      setOrgsLoading(false);
      return;
    }

    setOrgsLoading(true);
    const unsub = onSnapshot(
      collection(db, 'users', fbUid, 'memberships'),
      async (snap) => {
        const list: OrgMembership[] = [];
        snap.forEach((d) => list.push(d.data() as OrgMembership));
        list.sort((a, b) => new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime());
        setMemberships(list);

        const orgSummaries: OrganizationSummary[] = [];
        for (const m of list) {
          try {
            const orgSnap = await getDoc(doc(db, 'organizations', m.orgId));
            if (orgSnap.exists()) {
              orgSummaries.push(orgSnap.data() as OrganizationSummary);
            } else {
              orgSummaries.push({
                id: m.orgId,
                name: m.orgName,
                slug: m.slug || slugifyWorkspaceName(m.orgName),
                ownerUid: fbUid,
                planTier: 'starter',
                billingInterval: 'monthly',
                subscriptionStatus: 'trialing',
                seatLimit: 3,
                activeQuotesLimit: 25,
                trialEndsAt: null,
                currentPeriodEnd: null,
                createdAt: m.joinedAt,
              });
            }
          } catch {
            // non-fatal
          }
        }
        setOrganizations(orgSummaries);

        if (list.length > 0) {
          setActiveOrgId((prev) => {
            if (prev && list.some((m) => m.orgId === prev)) return prev;
            const nextId = list[0].orgId;
            localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, nextId);
            return nextId;
          });
        } else {
          setActiveOrgId(null);
          localStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
        }
        setOrgsLoading(false);
      },
      (err) => {
        console.warn('Memberships listener error:', err);
        setOrgsLoading(false);
      }
    );

    return () => unsub();
  }, [currentUser?.uid]);

  // Keep active organization root & server billing state synced
  const refreshBillingStatus = async (sessionId?: string): Promise<OrgBillingStatus | null> => {
    if (!activeOrgId || !auth.currentUser) return null;
    setBillingLoading(true);
    try {
      const qs = new URLSearchParams({ orgId: activeOrgId });
      if (sessionId) qs.set('session_id', sessionId);
      let resp = await authFetch(`/api/billing/status?${qs.toString()}`);

      if (resp.status === 404) {
        const bodyErr = await resp.json().catch(() => ({}));
        if (bodyErr?.code === 'ORG_NOT_PROVISIONED') {
          const fallbackName = activeOrg?.name || settings.companyName || 'Production Workspace';
          await authFetch('/api/orgs/provision', {
            method: 'POST',
            body: JSON.stringify({
              orgId: activeOrgId,
              name: fallbackName,
              slug: activeOrg?.slug || slugifyWorkspaceName(fallbackName),
              planTier: activeOrg?.planTier || 'starter',
              billingInterval: activeOrg?.billingInterval || 'monthly',
            }),
          });
          resp = await authFetch(`/api/billing/status?${qs.toString()}`);
        }
      }

      if (!resp.ok) {
        setBillingLoading(false);
        return null;
      }

      const data = await resp.json();
      const org = data?.organization;
      if (!org) {
        setBillingLoading(false);
        return null;
      }

      const mapped: OrgBillingStatus = {
        orgId: org.id,
        name: org.name,
        slug: org.slug,
        ownerUid: activeOrg?.ownerUid || auth.currentUser.uid,
        planTier: org.planTier,
        billingInterval: org.billingInterval,
        subscriptionStatus: org.subscriptionStatus,
        seatLimit: org.seatLimit ?? null,
        activeQuotesLimit: org.activeQuotesLimit ?? null,
        trialEndsAt: org.trialEndsAt || null,
        currentPeriodEnd: org.currentPeriodEnd || null,
        cancelAtPeriodEnd: Boolean(org.cancelAtPeriodEnd),
        stripeConfigured: Boolean(data?.stripeConfigured),
        stripeConfigError: data?.stripeConfigError || null,
        hasStripeCustomer: Boolean(org.hasStripeCustomer),
        activeMemberCount: teamUsers.filter((u) => u.status !== 'Suspended').length || 1,
      };
      setBillingStatus(mapped);
      setOrganizations((prev) =>
        prev.map((o) =>
          o.id === org.id
            ? {
                ...o,
                name: org.name,
                slug: org.slug,
                planTier: org.planTier,
                billingInterval: org.billingInterval,
                subscriptionStatus: org.subscriptionStatus,
                seatLimit: org.seatLimit ?? null,
                activeQuotesLimit: org.activeQuotesLimit ?? null,
                trialEndsAt: org.trialEndsAt || null,
                currentPeriodEnd: org.currentPeriodEnd || null,
                cancelAtPeriodEnd: Boolean(org.cancelAtPeriodEnd),
              }
            : o
        )
      );
      setBillingLoading(false);
      return mapped;
    } catch (err) {
      console.warn('Billing status fetch failed:', err);
      setBillingLoading(false);
      return null;
    }
  };

  useEffect(() => {
    if (!activeOrgId || !auth.currentUser) {
      setBillingStatus(null);
      return;
    }
    void refreshBillingStatus();

    const orgDocUnsub = onSnapshot(
      doc(db, 'organizations', activeOrgId),
      (snap) => {
        if (snap.exists()) {
          const updatedOrg = snap.data() as OrganizationSummary;
          setOrganizations((prev) => {
            const exists = prev.some((o) => o.id === updatedOrg.id);
            return exists
              ? prev.map((o) => (o.id === updatedOrg.id ? updatedOrg : o))
              : [updatedOrg, ...prev];
          });
        }
      },
      (err) => console.warn('Organization doc listener:', err)
    );

    return () => orgDocUnsub();
  }, [activeOrgId, currentUser?.uid]);

  // Tenant-scoped Firestore real-time listeners: /organizations/{activeOrgId}/...
  useEffect(() => {
    if (!activeOrgId || !auth.currentUser) {
      return;
    }

    const unsubscribers: (() => void)[] = [];

    // 1. Inventory Listener
    unsubscribers.push(
      onSnapshot(
        collection(db, 'organizations', activeOrgId, 'inventory'),
        (snap) => {
          const items: InventoryItem[] = [];
          snap.forEach((d) => items.push(d.data() as InventoryItem));
          setInventory(items);
          localStorage.setItem(`${STORAGE_PREFIX}inventory`, JSON.stringify(items));
          setIsCloudSynced(true);
        },
        (error) => console.warn('Inventory live listener:', error)
      )
    );

    // 2. Staff Listener
    unsubscribers.push(
      onSnapshot(
        collection(db, 'organizations', activeOrgId, 'staff'),
        (snap) => {
          const items: StaffMember[] = [];
          snap.forEach((d) => items.push(d.data() as StaffMember));
          setStaff(items);
          localStorage.setItem(`${STORAGE_PREFIX}staff`, JSON.stringify(items));
        },
        (error) => console.warn('Staff live listener:', error)
      )
    );

    // 2b. Technician Applications Listener
    unsubscribers.push(
      onSnapshot(
        collection(db, 'organizations', activeOrgId, 'applications'),
        (snap) => {
          const items: TechnicianApplication[] = [];
          snap.forEach((d) => items.push(d.data() as TechnicianApplication));
          items.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
          setApplications(items);
          localStorage.setItem(`${STORAGE_PREFIX}applications`, JSON.stringify(items));
        },
        (error) => console.warn('Applications live listener:', error)
      )
    );

    // 3. Shifts Listener
    unsubscribers.push(
      onSnapshot(
        collection(db, 'organizations', activeOrgId, 'shifts'),
        (snap) => {
          const items: LaborShift[] = [];
          snap.forEach((d) => items.push(d.data() as LaborShift));
          setShifts(items);
          localStorage.setItem(`${STORAGE_PREFIX}shifts`, JSON.stringify(items));
        },
        (error) => console.warn('Shifts live listener:', error)
      )
    );

    // 4. Quotes Listener
    unsubscribers.push(
      onSnapshot(
        collection(db, 'organizations', activeOrgId, 'quotes'),
        (snap) => {
          const items: ClientQuote[] = [];
          snap.forEach((d) => {
            const data = d.data() as ClientQuote;
            items.push({
              ...data,
              projectCode: data.projectCode || deriveFallbackProjectCode(data),
            });
          });
          setQuotes(items);
          localStorage.setItem(`${STORAGE_PREFIX}quotes`, JSON.stringify(items));
        },
        (error) => console.warn('Quotes live listener:', error)
      )
    );

    // 5. Invoices Listener
    unsubscribers.push(
      onSnapshot(
        collection(db, 'organizations', activeOrgId, 'invoices'),
        (snap) => {
          const items: Invoice[] = [];
          snap.forEach((d) => items.push(d.data() as Invoice));
          setInvoices(items);
          localStorage.setItem(`${STORAGE_PREFIX}invoices`, JSON.stringify(items));
        },
        (error) => console.warn('Invoices live listener:', error)
      )
    );

    // 6. Clients Listener
    unsubscribers.push(
      onSnapshot(
        collection(db, 'organizations', activeOrgId, 'clients'),
        (snap) => {
          const items: Client[] = [];
          snap.forEach((d) => items.push(d.data() as Client));
          setClients(items);
          localStorage.setItem(`${STORAGE_PREFIX}clients`, JSON.stringify(items));
        },
        (error) => console.warn('Clients live listener:', error)
      )
    );

    // 7. Maintenance Listener
    unsubscribers.push(
      onSnapshot(
        collection(db, 'organizations', activeOrgId, 'maintenance'),
        (snap) => {
          const items: MaintenanceRecord[] = [];
          snap.forEach((d) => items.push(d.data() as MaintenanceRecord));
          setMaintenanceRecords(items);
          localStorage.setItem(`${STORAGE_PREFIX}maintenance`, JSON.stringify(items));
        },
        (error) => console.warn('Maintenance live listener:', error)
      )
    );

    // 8. Company Settings Listener
    unsubscribers.push(
      onSnapshot(
        doc(db, 'organizations', activeOrgId, 'settings', 'company'),
        (snap) => {
          if (snap.exists()) {
            const loaded = snap.data() as CompanySettings;
            const normalized: CompanySettings = {
              ...initialCompanySettings,
              ...loaded,
              payrollTaxConfig: mergePayrollTaxConfig(loaded.payrollTaxConfig),
            };
            setSettings(normalized);
            localStorage.setItem(`${STORAGE_PREFIX}settings`, JSON.stringify(normalized));
          }
        },
        (error) => console.warn('Settings live listener:', error)
      )
    );

    // 9. Tenant Team Members Listener
    unsubscribers.push(
      onSnapshot(
        collection(db, 'organizations', activeOrgId, 'members'),
        (snap) => {
          const loaded: AppUser[] = [];
          snap.forEach((d) => loaded.push(d.data() as AppUser));
          setTeamUsers(loaded);
          localStorage.setItem(`${STORAGE_PREFIX}team_users`, JSON.stringify(loaded));
        },
        (error) => console.warn('Members live listener:', error)
      )
    );

    // 10. Audit Logs Live Listener
    unsubscribers.push(
      onSnapshot(
        collection(db, 'organizations', activeOrgId, 'audit_logs'),
        (snap) => {
          const loaded: AuditLogEntry[] = [];
          snap.forEach((d) => loaded.push(d.data() as AuditLogEntry));
          loaded.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
          setAuditLogs(loaded);
          localStorage.setItem(`${STORAGE_PREFIX}audit_logs`, JSON.stringify(loaded));
        },
        (error) => console.warn('Audit logs live listener:', error)
      )
    );

    // 11. Gemini Chat Sessions Live Listener
    unsubscribers.push(
      onSnapshot(
        collection(db, 'organizations', activeOrgId, 'chat_sessions'),
        (snap) => {
          const loaded: ChatSession[] = [];
          snap.forEach((d) => loaded.push(d.data() as ChatSession));
          loaded.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
          setChatSessions(loaded);
          localStorage.setItem(`${STORAGE_PREFIX}chat_sessions`, JSON.stringify(loaded));
        },
        (error) => console.warn('Chat sessions live listener:', error)
      )
    );

    // 12. Draw.io Diagrams Live Listener
    unsubscribers.push(
      onSnapshot(
        collection(db, 'organizations', activeOrgId, 'diagrams'),
        (snap) => {
          const loaded: DrawioDiagramRecord[] = [];
          snap.forEach((d) => loaded.push(d.data() as DrawioDiagramRecord));
          loaded.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
          setDiagrams(loaded);
          localStorage.setItem(`${STORAGE_PREFIX}diagrams`, JSON.stringify(loaded));
        },
        (error) => console.warn('Diagrams live listener:', error)
      )
    );

    // 13. ADI Global Procurement Requests Live Listener
    unsubscribers.push(
      onSnapshot(
        collection(db, 'organizations', activeOrgId, 'procurement_requests'),
        (snap) => {
          const loaded: AdiProcurementRequest[] = [];
          snap.forEach((d) => loaded.push(d.data() as AdiProcurementRequest));
          loaded.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          setProcurementRequests(loaded);
          localStorage.setItem(`${STORAGE_PREFIX}procurement_requests`, JSON.stringify(loaded));
        },
        (error) => console.warn('Procurement requests live listener:', error)
      )
    );

    // 14. Crew Shift Notifications Live Listener
    unsubscribers.push(
      onSnapshot(
        collection(db, 'organizations', activeOrgId, 'crew_notifications'),
        (snap) => {
          const loaded: CrewNotification[] = [];
          snap.forEach((d) => loaded.push(d.data() as CrewNotification));
          loaded.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          setCrewNotifications(loaded);
          localStorage.setItem(`${STORAGE_PREFIX}crew_notifications`, JSON.stringify(loaded));
        },
        (error) => console.warn('Crew notifications live listener:', error)
      )
    );

    // 15. Client Approval Links Live Listener + Reconcile External Signatures
    unsubscribers.push(
      onSnapshot(
        collection(db, 'organizations', activeOrgId, 'client_approval_links'),
        async (snap) => {
          const loaded: ClientApprovalLinkRecord[] = [];
          snap.forEach((d) => loaded.push(d.data() as ClientApprovalLinkRecord));
          loaded.sort((a, b) => new Date(b.issuedAt).getTime() - new Date(a.issuedAt).getTime());
          setApprovalLinks(loaded);
          localStorage.setItem(`${STORAGE_PREFIX}approval_links`, JSON.stringify(loaded));

          // Reconcile any external client signatures recorded in /public_approvals/{tokenHash}
          for (const link of loaded) {
            if (link.revoked || link.signedAt) continue;
            try {
              const pubSnap = await getDoc(doc(db, 'public_approvals', link.tokenHash));
              if (pubSnap.exists()) {
                const pubData = pubSnap.data() as PublicApprovalRecord;
                if (pubData.signedAt && pubData.contractSignature) {
                  await updateDoc(doc(db, 'organizations', activeOrgId, 'client_approval_links', link.id), {
                    signedAt: pubData.signedAt,
                    signedByName: pubData.contractSignature.signerName,
                    signedByEmail: pubData.contractSignature.signerEmail,
                  });
                  await updateDoc(doc(db, 'organizations', activeOrgId, 'quotes', link.quoteId), {
                    status: 'Approved',
                    termsAccepted: true,
                    contractSignature: cleanForFirestore(pubData.contractSignature),
                    clientLineApprovalsUpdatedAt: pubData.signedAt,
                  });
                }
              }
            } catch {
              // non-fatal
            }
          }
        },
        (error) => console.warn('Approval links live listener:', error)
      )
    );

    return () => {
      unsubscribers.forEach((fn) => fn());
    };
  }, [activeOrgId, currentUser?.uid]);

  // Sync to localStorage as offline fallback cache
  useEffect(() => {
    localStorage.setItem(`${STORAGE_PREFIX}inventory`, JSON.stringify(inventory));
  }, [inventory]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_PREFIX}staff`, JSON.stringify(staff));
  }, [staff]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_PREFIX}applications`, JSON.stringify(applications));
  }, [applications]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_PREFIX}shifts`, JSON.stringify(shifts));
  }, [shifts]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_PREFIX}quotes`, JSON.stringify(quotes));
  }, [quotes]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_PREFIX}invoices`, JSON.stringify(invoices));
  }, [invoices]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_PREFIX}clients`, JSON.stringify(clients));
  }, [clients]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_PREFIX}maintenance`, JSON.stringify(maintenanceRecords));
  }, [maintenanceRecords]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_PREFIX}settings`, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_PREFIX}audit_logs`, JSON.stringify(auditLogs));
  }, [auditLogs]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_PREFIX}chat_sessions`, JSON.stringify(chatSessions));
  }, [chatSessions]);

  useEffect(() => {
    if (activeChatSessionId) {
      localStorage.setItem(`${STORAGE_PREFIX}active_chat_session_id`, activeChatSessionId);
    }
  }, [activeChatSessionId]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_PREFIX}diagrams`, JSON.stringify(diagrams));
  }, [diagrams]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_PREFIX}procurement_requests`, JSON.stringify(procurementRequests));
  }, [procurementRequests]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_PREFIX}crew_notifications`, JSON.stringify(crewNotifications));
  }, [crewNotifications]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_PREFIX}approval_links`, JSON.stringify(approvalLinks));
  }, [approvalLinks]);

  const addDiagram = async (
    diagram: Omit<DrawioDiagramRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<DrawioDiagramRecord> => {
    const id = `diag-${Date.now().toString(36)}`;
    const now = new Date().toISOString();
    const fullRecord: DrawioDiagramRecord = {
      ...diagram,
      id,
      createdAt: now,
      updatedAt: now,
      createdBy: diagram.createdBy || currentUser?.displayName || 'Production Crew',
    };
    setDiagrams((prev) => [fullRecord, ...prev]);

    if (activeOrgId && auth.currentUser) {
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'diagrams', id), cleanForFirestore(fullRecord));
      } catch (err) {
        console.warn('Firestore add diagram (local cache kept):', err);
      }
    }
    return fullRecord;
  };

  const updateDiagram = async (id: string, updates: Partial<DrawioDiagramRecord>) => {
    const now = new Date().toISOString();
    setDiagrams((prev) =>
      prev.map((d) => (d.id === id ? { ...d, ...updates, updatedAt: now } : d))
    );

    if (activeOrgId && auth.currentUser) {
      try {
        const existing = diagrams.find((d) => d.id === id);
        const merged = existing
          ? { ...existing, ...updates, updatedAt: now }
          : { id, ...updates, updatedAt: now };
        await setDoc(doc(db, 'organizations', activeOrgId, 'diagrams', id), cleanForFirestore(merged), { merge: true });
      } catch (err) {
        console.warn('Firestore update diagram (local cache kept):', err);
      }
    }
  };

  const deleteDiagram = async (id: string) => {
    setDiagrams((prev) => prev.filter((d) => d.id !== id));

    if (activeOrgId && auth.currentUser) {
      try {
        await deleteDoc(doc(db, 'organizations', activeOrgId, 'diagrams', id));
      } catch (err) {
        console.warn('Firestore delete diagram (local cache updated):', err);
      }
    }
  };

  // Multi-Tenant Workspace & Stripe Billing Actions
  const createWorkspace = async (options: {
    name: string;
    companyEmail?: string;
    planTier?: PlanTier;
    billingInterval?: BillingInterval;
  }): Promise<OrganizationSummary> => {
    const fbUser = auth.currentUser;
    if (!fbUser) {
      throw new Error('Please sign in or create an account before creating a workspace.');
    }

    const cleanName = options.name.trim().slice(0, 128);
    if (cleanName.length < 2) {
      throw new Error('Workspace name must be at least 2 characters.');
    }

    const orgId = `org-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const slug = slugifyWorkspaceName(cleanName);
    const nowIso = new Date().toISOString();
    const trialEndsIso = new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString();

    const initialOrgDoc: OrganizationSummary = {
      id: orgId,
      name: cleanName,
      slug,
      ownerUid: fbUser.uid,
      planTier: 'starter',
      billingInterval: 'monthly',
      subscriptionStatus: 'trialing',
      seatLimit: 3,
      activeQuotesLimit: 25,
      trialEndsAt: trialEndsIso,
      currentPeriodEnd: trialEndsIso,
      cancelAtPeriodEnd: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    // 1. Create root organization doc (client rule enforces starter/trialing; Stripe webhook/checkout upgrades it)
    await setDoc(doc(db, 'organizations', orgId), cleanForFirestore(initialOrgDoc));

    // 2. Add owner as active Admin member + user membership index
    const ownerEmail = (fbUser.email || options.companyEmail || `${fbUser.uid}@workspace.local`).toLowerCase();
    const ownerDisplay = (fbUser.displayName || ownerEmail.split('@')[0] || 'Workspace Owner').slice(0, 128);
    await setDoc(doc(db, 'organizations', orgId, 'members', fbUser.uid), {
      uid: fbUser.uid,
      orgId,
      email: ownerEmail,
      displayName: ownerDisplay,
      photoURL: fbUser.photoURL || '',
      role: 'Admin',
      status: 'Active',
      createdAt: nowIso,
    });

    await setDoc(doc(db, 'users', fbUser.uid, 'memberships', orgId), {
      orgId,
      orgName: cleanName,
      slug,
      role: 'Admin',
      joinedAt: nowIso,
    });

    await setDoc(
      doc(db, 'users', fbUser.uid),
      {
        uid: fbUser.uid,
        email: ownerEmail,
        displayName: ownerDisplay,
        photoURL: fbUser.photoURL || '',
        activeOrgId: orgId,
      },
      { merge: true }
    );

    // 3. Seed clean company settings for this new tenant
    const tenantSettings: CompanySettings = {
      ...initialCompanySettings,
      companyName: cleanName,
      email: options.companyEmail?.trim() || ownerEmail,
    };
    await setDoc(
      doc(db, 'organizations', orgId, 'settings', 'company'),
      cleanForFirestore(tenantSettings)
    );

    // 4. Provision on server billingStore
    try {
      await authFetch('/api/orgs/provision', {
        method: 'POST',
        body: JSON.stringify({
          orgId,
          name: cleanName,
          slug,
          planTier: options.planTier || 'starter',
          billingInterval: options.billingInterval || 'monthly',
        }),
      });
    } catch (err) {
      console.warn('Server org provision sync non-fatal:', err);
    }

    resetLocalWorkspaceState();
    clearOperationalLocalStorage();
    setSettings(tenantSettings);
    setActiveOrgId(orgId);
    localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, orgId);
    setOrganizations((prev) => [initialOrgDoc, ...prev.filter((o) => o.id !== orgId)]);
    return initialOrgDoc;
  };

  const switchOrganization = async (orgId: string) => {
    if (!orgId || orgId === activeOrgId) return;
    resetLocalWorkspaceState();
    clearOperationalLocalStorage();
    setActiveOrgId(orgId);
    localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, orgId);
    if (auth.currentUser) {
      try {
        await setDoc(
          doc(db, 'users', auth.currentUser.uid),
          {
            uid: auth.currentUser.uid,
            email: auth.currentUser.email || '',
            activeOrgId: orgId,
          },
          { merge: true }
        );
      } catch {
        // non-fatal
      }
    }
  };

  const acceptOrgInvite = async (orgId: string, inviteCode?: string): Promise<OrganizationSummary> => {
    const fbUser = auth.currentUser;
    if (!fbUser) {
      throw new Error('Sign in first to accept a workspace invitation.');
    }

    const resp = await authFetch(`/api/orgs/${encodeURIComponent(orgId)}/accept-invite`, {
      method: 'POST',
      body: JSON.stringify({ inviteCode: inviteCode?.trim() || '' }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok && resp.status !== 404) {
      throw new Error(data?.error || 'Could not validate workspace invitation.');
    }

    const nowIso = new Date().toISOString();
    let roleToAssign: UserRole = (data?.member?.role as UserRole) || 'Technician';
    let orgName = data?.organization?.name || 'Production Workspace';
    let orgSlug = data?.organization?.slug || slugifyWorkspaceName(orgName);

    if (inviteCode) {
      try {
        const invRef = doc(db, 'organizations', orgId, 'invites', inviteCode);
        const invSnap = await getDoc(invRef);
        if (invSnap.exists()) {
          const invData = invSnap.data();
          roleToAssign = (invData.role as UserRole) || roleToAssign;
          orgName = invData.orgName || orgName;
          if (invData.status === 'Invited') {
            await updateDoc(invRef, {
              status: 'Accepted',
              acceptedByUid: fbUser.uid,
              acceptedAt: nowIso,
            });
          }
        }
      } catch (err) {
        console.warn('Invite doc update non-fatal:', err);
      }
    }

    await setDoc(doc(db, 'organizations', orgId, 'members', fbUser.uid), {
      uid: fbUser.uid,
      orgId,
      email: (fbUser.email || '').toLowerCase(),
      displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'Crew Member',
      photoURL: fbUser.photoURL || '',
      role: roleToAssign,
      status: 'Active',
      ...(inviteCode ? { inviteId: inviteCode } : {}),
      createdAt: nowIso,
    });

    await setDoc(doc(db, 'users', fbUser.uid, 'memberships', orgId), {
      orgId,
      orgName,
      slug: orgSlug,
      role: roleToAssign,
      joinedAt: nowIso,
    });

    await switchOrganization(orgId);

    const summary: OrganizationSummary = data?.organization || {
      id: orgId,
      name: orgName,
      slug: orgSlug,
      ownerUid: '',
      planTier: 'starter',
      billingInterval: 'monthly',
      subscriptionStatus: 'trialing',
      seatLimit: 3,
      activeQuotesLimit: 25,
      trialEndsAt: null,
      currentPeriodEnd: null,
      createdAt: nowIso,
    };
    return summary;
  };

  const navigateOrReturnExternalUrl = (url: string): { url: string; redirected: boolean } => {
    const isEmbedded = typeof window !== 'undefined' && window.self !== window.top;
    if (!isEmbedded && typeof window !== 'undefined') {
      window.location.assign(url);
      return { url, redirected: true };
    }
    return { url, redirected: false };
  };

  const ensureOrgProvisionedOnServer = async (
    targetOrgId: string,
    planTier?: PlanTier,
    interval?: BillingInterval
  ) => {
    const matchingOrg =
      organizations.find((o) => o.id === targetOrgId) ||
      (activeOrg?.id === targetOrgId ? activeOrg : null);
    const name = matchingOrg?.name || settings.companyName || 'Production Workspace';
    await authFetch('/api/orgs/provision', {
      method: 'POST',
      body: JSON.stringify({
        orgId: targetOrgId,
        name,
        slug: matchingOrg?.slug || slugifyWorkspaceName(name),
        planTier: planTier || matchingOrg?.planTier || 'starter',
        billingInterval: interval || matchingOrg?.billingInterval || 'monthly',
      }),
    });
  };

  const startStripeCheckout = async (
    planTier: PlanTier,
    interval: BillingInterval,
    orgIdOverride?: string
  ): Promise<{ url: string; redirected: boolean }> => {
    const targetOrgId = orgIdOverride || activeOrgId;
    if (!targetOrgId || !auth.currentUser) {
      throw new Error('Sign in and select a workspace before starting checkout.');
    }

    const doRequest = () =>
      authFetch('/api/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ orgId: targetOrgId, planTier, interval }),
      });

    let resp = await doRequest();
    if (resp.status === 404) {
      await ensureOrgProvisionedOnServer(targetOrgId, planTier, interval);
      resp = await doRequest();
    }

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.url) {
      throw new Error(data?.error || 'Unable to start Stripe Checkout.');
    }
    return navigateOrReturnExternalUrl(data.url);
  };

  const openStripePortal = async (
    orgIdOverride?: string
  ): Promise<{ url: string; redirected: boolean }> => {
    const targetOrgId = orgIdOverride || activeOrgId;
    if (!targetOrgId || !auth.currentUser) {
      throw new Error('Sign in and select a workspace before opening the billing portal.');
    }
    const doRequest = () =>
      authFetch('/api/billing/portal', {
        method: 'POST',
        body: JSON.stringify({ orgId: targetOrgId }),
      });

    let resp = await doRequest();
    if (resp.status === 404) {
      await ensureOrgProvisionedOnServer(targetOrgId);
      resp = await doRequest();
    }

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.url) {
      throw new Error(data?.error || 'Unable to open Stripe Customer Portal.');
    }
    return navigateOrReturnExternalUrl(data.url);
  };

  const syncBillingWithStripe = async (
    scope: 'current' | 'all' = 'current'
  ): Promise<StripeSyncReport> => {
    if (!activeOrgId || !auth.currentUser) {
      throw new Error('Sign in and select a workspace before syncing with Stripe.');
    }

    const doRequest = () =>
      authFetch('/api/billing/sync', {
        method: 'POST',
        body: JSON.stringify({ orgId: activeOrgId, scope }),
      });

    let resp = await doRequest();
    if (resp.status === 404) {
      await ensureOrgProvisionedOnServer(activeOrgId);
      resp = await doRequest();
    }

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.error || 'Unable to synchronize subscription status from Stripe.');
    }

    const org = data?.organization;
    if (org) {
      setBillingStatus({
        orgId: org.id,
        name: org.name,
        slug: org.slug,
        ownerUid: activeOrg?.ownerUid || auth.currentUser.uid,
        planTier: org.planTier,
        billingInterval: org.billingInterval,
        subscriptionStatus: org.subscriptionStatus,
        seatLimit: org.seatLimit ?? null,
        activeQuotesLimit: org.activeQuotesLimit ?? null,
        trialEndsAt: org.trialEndsAt || null,
        currentPeriodEnd: org.currentPeriodEnd || null,
        cancelAtPeriodEnd: Boolean(org.cancelAtPeriodEnd),
        stripeConfigured: Boolean(data?.stripeConfigured),
        stripeConfigError: data?.stripeConfigError || null,
        hasStripeCustomer: Boolean(org.hasStripeCustomer),
        activeMemberCount: teamUsers.filter((u) => u.status !== 'Suspended').length || 1,
      });
    }

    const resultMap = new Map<string, any>(
      Array.isArray(data?.results) ? data.results.map((r: any) => [r.orgId, r]) : []
    );

    setOrganizations((prev) =>
      prev.map((o) => {
        if (org && o.id === org.id) {
          return {
            ...o,
            name: org.name,
            slug: org.slug,
            planTier: org.planTier,
            billingInterval: org.billingInterval,
            subscriptionStatus: org.subscriptionStatus,
            seatLimit: org.seatLimit ?? null,
            activeQuotesLimit: org.activeQuotesLimit ?? null,
            trialEndsAt: org.trialEndsAt || null,
            currentPeriodEnd: org.currentPeriodEnd || null,
            cancelAtPeriodEnd: Boolean(org.cancelAtPeriodEnd),
          };
        }
        const synced = resultMap.get(o.id);
        if (synced && synced.outcome === 'updated') {
          const planDef = getPlanDefinition(synced.currentPlanTier);
          return {
            ...o,
            planTier: synced.currentPlanTier,
            billingInterval: synced.billingInterval,
            subscriptionStatus: synced.currentStatus,
            seatLimit: planDef.seatLimit,
            activeQuotesLimit: planDef.activeQuotesLimit,
          };
        }
        return o;
      })
    );

    return {
      syncedAt: String(data?.syncedAt || new Date().toISOString()),
      scope: data?.scope === 'all' ? 'all' : 'current',
      summary: data?.summary || {
        total: 0,
        updated: 0,
        unchanged: 0,
        noStripeRecord: 0,
        errors: 0,
      },
      results: Array.isArray(data?.results) ? data.results : [],
    };
  };

  // Google Sign-in with Popup (basic identity provider, no restricted Workspace scopes)
  const signInWithGoogle = async () => {
    try {
      setAuthLoading(true);
      const result = await signInWithPopup(auth, googleAuthProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        setCachedAccessToken(credential.accessToken);
      }
      localStorage.removeItem(`${STORAGE_PREFIX}logged_out`);
      setAuthLoading(false);
    } catch (err: any) {
      console.warn('Google sign-in interrupted:', err?.code || err?.message);
      setAuthLoading(false);
      throw formatGooglePopupError(err, 'Google Sign-In');
    }
  };

  // Email & Password Sign-in (Strict in production)
  const signInWithEmail = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    try {
      setAuthLoading(true);
      await signInWithEmailAndPassword(auth, cleanEmail, password);
      localStorage.removeItem(`${STORAGE_PREFIX}logged_out`);
      setAuthLoading(false);
    } catch (err: any) {
      if (!IS_PROD) {
        const matched =
          teamUsers.find((u) => u.email?.toLowerCase().trim() === cleanEmail) ||
          initialTeamUsers.find((u) => u.email?.toLowerCase().trim() === cleanEmail);

        if (matched) {
          switchActiveUser(matched);
          localStorage.removeItem(`${STORAGE_PREFIX}logged_out`);
          setAuthLoading(false);
          return;
        }
      }

      setAuthLoading(false);
      throw err;
    }
  };

  // Email & Password Sign-up (Strict in production)
  const signUpWithEmail = async (email: string, password: string, displayName?: string) => {
    const cleanEmail = email.trim();
    try {
      setAuthLoading(true);
      const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      localStorage.removeItem(`${STORAGE_PREFIX}logged_out`);
      if (userCredential.user) {
        const effectiveDisplay = displayName?.trim() || cleanEmail.split('@')[0] || 'Workspace User';
        if (displayName?.trim()) {
          await updateProfile(userCredential.user, { displayName: displayName.trim() });
        }
        const newUser: AppUser = {
          uid: userCredential.user.uid,
          email: userCredential.user.email || cleanEmail,
          displayName: effectiveDisplay,
          photoURL: '',
          role: 'Admin',
          status: 'Active',
          createdAt: new Date().toISOString(),
        };
        setCurrentUser(newUser);
        if (!IS_PROD) {
          localStorage.setItem(`${STORAGE_PREFIX}current_user`, JSON.stringify(newUser));
        }
        try {
          await setDoc(
            doc(db, 'users', userCredential.user.uid),
            cleanForFirestore({
              uid: userCredential.user.uid,
              email: newUser.email || '',
              displayName: effectiveDisplay,
              photoURL: '',
              createdAt: newUser.createdAt,
            }),
            { merge: true }
          );
        } catch (e) {
          console.warn('Profile write:', e);
        }
      }
      setAuthLoading(false);
    } catch (err: any) {
      if (!IS_PROD && err?.code === 'auth/operation-not-allowed') {
        const fallbackUid = `user-${Date.now().toString(36)}`;
        const fallbackUser: AppUser = {
          uid: fallbackUid,
          email: cleanEmail,
          displayName: displayName || cleanEmail.split('@')[0] || 'AV Crew Member',
          photoURL: '',
          role: 'Lead Engineer',
          status: 'Active',
          createdAt: new Date().toISOString(),
        };
        switchActiveUser(fallbackUser);
        localStorage.removeItem(`${STORAGE_PREFIX}logged_out`);
        setAuthLoading(false);
        return;
      }
      setAuthLoading(false);
      throw err;
    }
  };

  // Password Reset Email
  const resetPassword = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  // Sign out & purge cached tenant data
  const logout = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.warn('Sign-out error:', err);
    }
    setCachedAccessToken(null);
    setGoogleCalendarToken(null);
    setCurrentUser(null);
    setActiveOrgId(null);
    setMemberships([]);
    setOrganizations([]);
    setBillingStatus(null);
    localStorage.setItem(`${STORAGE_PREFIX}logged_out`, 'true');
    localStorage.removeItem(`${STORAGE_PREFIX}current_user`);
    localStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
    clearOperationalLocalStorage();
    resetLocalWorkspaceState();
  };

  // Cloud Storage File Upload
  const uploadFile = async (path: string, file: File | Blob): Promise<string> => {
    return await uploadFileToStorage(path, file);
  };

  // --------------------------------------------------------------------------
  // Audit Logging actions & helper
  // --------------------------------------------------------------------------
  const getEffectiveActor = (): AuditLogActor => ({
    uid: currentUser?.uid || 'user-system',
    name: currentUser?.displayName || (currentUser?.email ? currentUser.email.split('@')[0] : 'Workspace Admin'),
    email: currentUser?.email || settings.email || 'ops@stagegridav.com',
    role: activeRole,
  });

  const recordAuditLog = async (
    entry: Omit<AuditLogEntry, 'id' | 'timestamp' | 'actor'> & { actor?: AuditLogActor }
  ) => {
    const id = `audit-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
    const fullEntry: AuditLogEntry = {
      id,
      timestamp: new Date().toISOString(),
      actor: entry.actor || getEffectiveActor(),
      ...entry,
    };

    setAuditLogs((prev) => [fullEntry, ...prev]);

    if (activeOrgId && auth.currentUser) {
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'audit_logs', id), cleanForFirestore(fullEntry));
      } catch (err) {
        console.warn('Firestore record audit log (offline fallback):', err);
      }
    }
  };

  const clearAuditLogs = async () => {
    setAuditLogs([]);
    localStorage.removeItem(`${STORAGE_PREFIX}audit_logs`);
    if (!activeOrgId || !auth.currentUser) return;
    try {
      const snap = await getDocs(collection(db, 'organizations', activeOrgId, 'audit_logs'));
      const docs = snap.docs;
      for (let i = 0; i < docs.length; i += 400) {
        const batch = writeBatch(db);
        docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    } catch (error) {
      console.warn('Firestore clear audit logs (non-fatal):', error);
    }
  };

  // --------------------------------------------------------------------------
  // Gemini Multi-Turn AI Chatbot actions
  // --------------------------------------------------------------------------
  const createChatSession = async (options?: {
    model?: GeminiModelType;
    rolePreset?: string;
    systemInstruction?: string;
    title?: string;
  }): Promise<ChatSession> => {
    const selectedPreset = CHAT_ROLE_PRESETS.find((p) => p.name === options?.rolePreset) || CHAT_ROLE_PRESETS[0];
    const newSessionId = `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const newSession: ChatSession = {
      id: newSessionId,
      userId: currentUser?.uid || 'user-guest',
      title: options?.title || `${options?.rolePreset || selectedPreset.name} Discussion`,
      model: options?.model || selectedPreset.recommendedModel,
      rolePreset: options?.rolePreset || selectedPreset.name,
      systemInstruction: options?.systemInstruction || selectedPreset.systemInstruction,
      messages: [
        {
          id: `msg-${Date.now().toString(36)}`,
          role: 'model',
          content: `Hello! I'm ready to assist as **${options?.rolePreset || selectedPreset.name}** using **${options?.model || selectedPreset.recommendedModel}**. What AV challenges or questions can we tackle?`,
          timestamp: new Date().toISOString(),
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const updated = [newSession, ...chatSessionsRef.current];
    chatSessionsRef.current = updated;
    setChatSessions(updated);
    setActiveChatSessionId(newSessionId);
    localStorage.setItem(`${STORAGE_PREFIX}chat_sessions`, JSON.stringify(updated));
    localStorage.setItem(`${STORAGE_PREFIX}active_chat_session_id`, newSessionId);

    if (activeOrgId && auth.currentUser) {
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'chat_sessions', newSessionId), cleanForFirestore(newSession));
      } catch (err) {
        console.warn('Firestore chat session write (offline fallback):', err);
      }
    }

    return newSession;
  };

  const updateChatSession = async (id: string, updates: Partial<ChatSession>) => {
    const updated = chatSessionsRef.current.map((s) =>
      s.id === id ? { ...s, ...updates, updatedAt: new Date().toISOString() } : s
    );
    chatSessionsRef.current = updated;
    setChatSessions(updated);
    localStorage.setItem(`${STORAGE_PREFIX}chat_sessions`, JSON.stringify(updated));

    if (activeOrgId && auth.currentUser) {
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'chat_sessions', id), cleanForFirestore(updates), { merge: true });
      } catch (err) {
        console.warn('Firestore chat update (non-fatal):', err);
      }
    }
  };

  const deleteChatSession = async (id: string) => {
    const updated = chatSessionsRef.current.filter((s) => s.id !== id);
    chatSessionsRef.current = updated;
    setChatSessions(updated);
    localStorage.setItem(`${STORAGE_PREFIX}chat_sessions`, JSON.stringify(updated));

    if (activeChatSessionId === id) {
      setActiveChatSessionId(updated.length > 0 ? updated[0].id : null);
    }

    if (activeOrgId && auth.currentUser) {
      try {
        await deleteDoc(doc(db, 'organizations', activeOrgId, 'chat_sessions', id));
      } catch (err) {
        console.warn('Firestore chat delete (non-fatal):', err);
      }
    }
  };

  const sendMessageToGemini = async (
    sessionId: string,
    userText: string,
    options?: {
      onToken?: (accumulated: string) => void;
      useSearchGrounding?: boolean;
      session?: ChatSession;
    }
  ): Promise<string> => {
    const trimmed = userText.trim();
    if (!trimmed) return '';

    const session =
      options?.session || chatSessionsRef.current.find((s) => s.id === sessionId);
    if (!session) {
      throw new Error('Chat session not found');
    }

    const userMsg: ChatMessageItem = {
      id: `msg-${Date.now().toString(36)}-u`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };

    const modelMsgId = `msg-${Date.now().toString(36)}-m`;
    const pendingModelMsg: ChatMessageItem = {
      id: modelMsgId,
      role: 'model',
      content: '',
      timestamp: new Date().toISOString(),
    };

    // Auto title from first user query
    let newTitle = session.title;
    if (session.messages.filter((m) => m.role === 'user').length === 0) {
      newTitle = trimmed.slice(0, 40) + (trimmed.length > 40 ? '...' : '');
    }

    const messagesWithUser = [...session.messages, userMsg];
    const messagesWithPending = [...messagesWithUser, pendingModelMsg];

    // Optimistically update session in UI
    setChatSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, title: newTitle, messages: messagesWithPending } : s))
    );
    setIsGeminiGenerating(true);

    let accumulatedText = '';
    let collectedSources: GroundingSource[] = [];

    try {
      const requestedModel = options?.useSearchGrounding
        ? 'gemini-4-hydrogen'
        : session.model || 'gemini-4-hydrogen';
      const targetEndpoint =
        !options?.useSearchGrounding && requestedModel.includes('/')
          ? '/api/openrouter/chat'
          : '/api/gemini/chat';

      const response = await authFetch(targetEndpoint, {
        method: 'POST',
        body: JSON.stringify({
          orgId: activeOrgId,
          messages: messagesWithUser.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          model: requestedModel,
          systemInstruction: session.systemInstruction,
          useSearchGrounding: Boolean(options?.useSearchGrounding),
          stream: true,
        }),
      });

      if (!response.ok) {
        let errorMsg = `Server error ${response.status}`;
        try {
          const errData = await response.json();
          if (errData?.error) errorMsg = errData.error;
        } catch {
          // ignore
        }
        throw new Error(errorMsg);
      }

      if (response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmedLine = line.trim();
            if (!trimmedLine.startsWith('data: ')) continue;
            const dataStr = trimmedLine.slice(6);
            if (dataStr === '[DONE]') continue;

            try {
              const parsed = JSON.parse(dataStr);
              if (parsed.text) {
                accumulatedText += parsed.text;
                options?.onToken?.(accumulatedText);
                setChatSessions((prev) =>
                  prev.map((s) =>
                    s.id === sessionId
                      ? {
                          ...s,
                          messages: s.messages.map((m) =>
                            m.id === modelMsgId ? { ...m, content: accumulatedText } : m
                          ),
                        }
                      : s
                  )
                );
              } else if (Array.isArray(parsed.sources)) {
                collectedSources = parsed.sources;
              } else if (parsed.error) {
                throw new Error(parsed.error);
              }
            } catch (pErr: any) {
              if (pErr?.message && !pErr.message.includes('JSON')) {
                throw pErr;
              }
            }
          }
        }
      }

      if (!accumulatedText) {
        accumulatedText = 'I received your request but received an empty response. Please try again.';
      }

      const finalMessages = messagesWithUser.map((m) => m);
      finalMessages.push({
        id: modelMsgId,
        role: 'model',
        content: accumulatedText,
        timestamp: new Date().toISOString(),
        ...(collectedSources.length > 0 ? { groundingSources: collectedSources } : {}),
      });

      const updatedSession: ChatSession = {
        ...session,
        title: newTitle,
        messages: finalMessages,
        updatedAt: new Date().toISOString(),
      };

      setChatSessions((prev) => prev.map((s) => (s.id === sessionId ? updatedSession : s)));

      if (activeOrgId && auth.currentUser) {
        try {
          await setDoc(doc(db, 'organizations', activeOrgId, 'chat_sessions', sessionId), cleanForFirestore(updatedSession), { merge: true });
        } catch (err) {
          console.warn('Firestore chat session update (non-fatal):', err);
        }
      }

      return accumulatedText;
    } catch (err: any) {
      const rawMessage = String(err?.message || '').trim();
      const msgLower = rawMessage.toLowerCase();
      console.warn('Gemini request could not complete:', rawMessage);

      const isKeyError =
        msgLower.includes('api_key') ||
        msgLower.includes('apikey') ||
        msgLower.includes('api key') ||
        msgLower.includes('unauthenticated') ||
        msgLower.includes('access_token_type_unsupported');

      const isBillingOrQuotaError =
        msgLower.includes('prepayment credits') ||
        msgLower.includes('resource_exhausted') ||
        msgLower.includes('billing') ||
        msgLower.includes('quota') ||
        msgLower.includes('402') ||
        msgLower.includes('429');

      const fallbackErr = isKeyError
        ? '⚠️ **Gemini API Key Missing or Invalid**\nPlease check your `GEMINI_API_KEY` in the **Settings > Secrets** panel and ensure it is a valid Gemini API key (`AIza...`).'
        : isBillingOrQuotaError
        ? `⚠️ **Gemini API Billing / Quota Exhausted**\n${rawMessage || 'Your project credits or quota have been exhausted. Manage billing at AI Studio (https://ai.studio/projects) or select another key in **Settings > Secrets**.'}`
        : `⚠️ **Gemini Generation Error**: ${rawMessage || 'Could not complete request.'}`;

      const errorMessages = [
        ...messagesWithUser,
        {
          id: modelMsgId,
          role: 'model' as const,
          content: fallbackErr,
          timestamp: new Date().toISOString(),
        },
      ];

      setChatSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? { ...s, messages: errorMessages } : s))
      );

      return fallbackErr;
    } finally {
      setIsGeminiGenerating(false);
    }
  };

  // --------------------------------------------------------------------------
  // Inventory actions
  // --------------------------------------------------------------------------
  const addInventoryItem = async (item: Omit<InventoryItem, 'id'>) => {
    const id = `inv-${Date.now().toString(36)}`;
    const newItem: InventoryItem = { ...item, id };
    setInventory((prev) => [newItem, ...prev]);

    recordAuditLog({
      entityType: 'inventory',
      entityId: id,
      entityName: `${newItem.name} [SKU: ${newItem.sku}]`,
      action: 'create',
      summary: `Created inventory asset "${newItem.name}" (${newItem.category}) with initial count of ${newItem.totalQuantity}`,
      changes: [
        { field: 'sku', fieldLabel: 'Item SKU', oldValue: 'None', newValue: newItem.sku },
        { field: 'totalQuantity', fieldLabel: 'Total Fleet Count', oldValue: 0, newValue: newItem.totalQuantity },
        { field: 'dayRate', fieldLabel: 'Standard Day Rate ($)', oldValue: 0, newValue: `$${newItem.dayRate}` },
        { field: 'locationBin', fieldLabel: 'Warehouse Location Bin', oldValue: 'None', newValue: newItem.locationBin || 'Unassigned' },
      ],
    });

    if (activeOrgId && auth.currentUser) {
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'inventory', id), cleanForFirestore(newItem));
      } catch (error) {
        console.warn('Firestore add inventory:', error);
      }
    }
  };

  const updateInventoryItem = async (id: string, updates: Partial<InventoryItem>) => {
    const target = inventory.find((i) => i.id === id);
    const diffs = target ? computeEntityDiff(target, updates) : [];

    setInventory((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
    );

    if (target && diffs.length > 0) {
      recordAuditLog({
        entityType: 'inventory',
        entityId: id,
        entityName: `${target.name} [SKU: ${target.sku}]`,
        action: updates.status && updates.status !== target.status ? 'status_change' : 'update',
        summary: `Updated inventory asset "${target.name}": changed ${diffs.map((d) => d.fieldLabel).join(', ')}`,
        changes: diffs,
      });
    }

    if (activeOrgId && auth.currentUser) {
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'inventory', id), cleanForFirestore(updates));
      } catch (error) {
        console.warn('Firestore update inventory:', error);
      }
    }
  };

  const deleteInventoryItem = async (id: string) => {
    const target = inventory.find((item) => item.id === id);
    setInventory((prev) => prev.filter((item) => item.id !== id));

    if (target) {
      recordAuditLog({
        entityType: 'inventory',
        entityId: id,
        entityName: `${target.name} [SKU: ${target.sku}]`,
        action: 'delete',
        summary: `Deleted inventory asset "${target.name}" [SKU: ${target.sku}] from fleet catalog`,
      });
    }

    if (activeOrgId && auth.currentUser) {
      try {
        await deleteDoc(doc(db, 'organizations', activeOrgId, 'inventory', id));
      } catch (error) {
        console.warn('Firestore delete inventory:', error);
      }
    }
  };

  const setItemMaintenanceStatus = async (
    id: string,
    status: ItemStatus,
    inRepairCount?: number
  ) => {
    const target = inventory.find((i) => i.id === id);
    if (!target) return;

    const newRepairQty =
      inRepairCount !== undefined
        ? inRepairCount
        : status === 'In Maintenance'
        ? Math.max(1, target.inRepairQuantity || 1)
        : 0;

    const newAvail = Math.max(0, target.totalQuantity - target.onRentQuantity - newRepairQty);

    const updates = {
      status,
      inRepairQuantity: newRepairQty,
      availableQuantity: newAvail,
    };

    recordAuditLog({
      entityType: 'inventory',
      entityId: id,
      entityName: `${target.name} [SKU: ${target.sku}]`,
      action: 'maintenance',
      summary: `Transferred asset to maintenance status "${status}" (${newRepairQty} unit(s) in shop)`,
      changes: [
        { field: 'status', fieldLabel: 'Status', oldValue: target.status, newValue: status },
        { field: 'inRepairQuantity', fieldLabel: 'In Repair / Shop', oldValue: target.inRepairQuantity, newValue: newRepairQty },
        { field: 'availableQuantity', fieldLabel: 'Available in Warehouse', oldValue: target.availableQuantity, newValue: newAvail },
      ],
    });

    await updateInventoryItem(id, updates);
  };

  // --------------------------------------------------------------------------
  // Staff & Scheduling actions
  // --------------------------------------------------------------------------
  const addStaffMember = async (member: Omit<StaffMember, 'id'>) => {
    const id = `staff-${Date.now().toString(36)}`;
    const newMember: StaffMember = { ...member, id };
    setStaff((prev) => [newMember, ...prev]);

    if (activeOrgId && auth.currentUser) {
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'staff', id), cleanForFirestore(newMember));
      } catch (error) {
        console.warn('Firestore add staff:', error);
      }
    }
  };

  const updateStaffMember = async (id: string, updates: Partial<StaffMember>) => {
    setStaff((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
    );

    if (activeOrgId && auth.currentUser) {
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'staff', id), cleanForFirestore(updates));
      } catch (error) {
        console.warn('Firestore update staff:', error);
      }
    }
  };

  const deleteStaffMember = async (id: string) => {
    setStaff((prev) => prev.filter((item) => item.id !== id));

    if (activeOrgId && auth.currentUser) {
      try {
        await deleteDoc(doc(db, 'organizations', activeOrgId, 'staff', id));
      } catch (error) {
        console.warn('Firestore delete staff:', error);
      }
    }
  };

  // --------------------------------------------------------------------------
  // Technician Onboarding Applications actions
  // --------------------------------------------------------------------------
  const addApplication = async (
    application: Omit<TechnicianApplication, 'id' | 'status' | 'submittedAt'>
  ): Promise<TechnicianApplication> => {
    const id = `app-${Date.now().toString(36)}`;
    const newApp: TechnicianApplication = {
      ...application,
      id,
      status: 'Pending Review',
      submittedAt: new Date().toISOString(),
    };
    setApplications((prev) => [newApp, ...prev]);

    recordAuditLog({
      entityType: 'schedule',
      entityId: id,
      entityName: `${newApp.fullName} (${newApp.primaryRole})`,
      action: 'create',
      summary: `New technician onboarding application submitted by ${newApp.fullName} for ${newApp.primaryRole} ($${newApp.requestedDayRate}/day)`,
    });

    if (activeOrgId && auth.currentUser) {
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'applications', id), cleanForFirestore(newApp));
      } catch (error) {
        console.warn('Firestore add application:', error);
      }
    }
    return newApp;
  };

  const updateApplication = async (id: string, updates: Partial<TechnicianApplication>) => {
    const target = applications.find((a) => a.id === id);
    const enrichedUpdates: Partial<TechnicianApplication> = {
      ...updates,
      reviewedAt: updates.reviewedAt || new Date().toISOString(),
      reviewedBy: updates.reviewedBy || currentUser?.displayName || 'Admin Operations',
    };

    setApplications((prev) =>
      prev.map((app) => (app.id === id ? { ...app, ...enrichedUpdates } : app))
    );

    if (target && updates.status && updates.status !== target.status) {
      recordAuditLog({
        entityType: 'schedule',
        entityId: id,
        entityName: `${target.fullName} (${target.primaryRole})`,
        action: 'status_change',
        summary: `Updated technician application status for ${target.fullName} from ${target.status} to ${updates.status}`,
        changes: [
          { field: 'status', fieldLabel: 'Application Status', oldValue: target.status, newValue: updates.status },
        ],
      });
    }

    if (activeOrgId && auth.currentUser) {
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'applications', id), cleanForFirestore(enrichedUpdates));
      } catch (error) {
        console.warn('Firestore update application:', error);
      }
    }
  };

  const deleteApplication = async (id: string) => {
    const target = applications.find((a) => a.id === id);
    setApplications((prev) => prev.filter((app) => app.id !== id));

    if (target) {
      recordAuditLog({
        entityType: 'schedule',
        entityId: id,
        entityName: `${target.fullName} (${target.primaryRole})`,
        action: 'delete',
        summary: `Removed technician application for ${target.fullName} (${target.primaryRole})`,
      });
    }

    if (activeOrgId && auth.currentUser) {
      try {
        await deleteDoc(doc(db, 'organizations', activeOrgId, 'applications', id));
      } catch (error) {
        console.warn('Firestore delete application:', error);
      }
    }
  };

  const approveApplicationToRoster = async (
    applicationId: string,
    reviewerNotes?: string
  ): Promise<StaffMember | null> => {
    const target = applications.find((a) => a.id === applicationId);
    if (!target) return null;

    let createdMember: StaffMember | null = null;
    const nowIso = new Date().toISOString();
    const reviewer = currentUser?.displayName || 'Workspace Admin';

    let linkedStaffId = target.onboardedStaffId;
    if (!linkedStaffId) {
      // Check if an existing staff member already shares this email
      const existingStaff = staff.find(
        (s) => s.email.toLowerCase().trim() === target.email.toLowerCase().trim()
      );
      if (existingStaff) {
        linkedStaffId = existingStaff.id;
        createdMember = existingStaff;
      } else {
        linkedStaffId = `staff-${Date.now().toString(36)}`;
        createdMember = {
          id: linkedStaffId,
          name: target.fullName,
          role: target.primaryRole,
          email: target.email,
          phone: target.phone,
          dayRate: target.requestedDayRate,
          hourlyRate: target.requestedHourlyRate || Math.round(target.requestedDayRate / 10),
          skills: target.certifications.length > 0 ? target.certifications : [target.primaryRole],
          avatarUrl: '',
          status: 'Available',
          notes: `Onboarded from application (${target.cityState}, ${target.yearsExperience} yrs exp). ${target.portfolioOrResumeSummary}`,
        };

        setStaff((prev) => [createdMember!, ...prev]);
        if (activeOrgId && auth.currentUser) {
          try {
            await setDoc(doc(db, 'organizations', activeOrgId, 'staff', linkedStaffId), cleanForFirestore(createdMember));
          } catch (error) {
            console.warn('Firestore onboard staff member:', error);
          }
        }
      }
    }

    const appUpdates: Partial<TechnicianApplication> = {
      status: 'Approved',
      reviewedAt: nowIso,
      reviewedBy: reviewer,
      onboardedStaffId: linkedStaffId,
      ...(reviewerNotes !== undefined ? { reviewerNotes } : {}),
    };

    setApplications((prev) =>
      prev.map((app) => (app.id === applicationId ? { ...app, ...appUpdates } : app))
    );

    recordAuditLog({
      entityType: 'schedule',
      entityId: applicationId,
      entityName: `${target.fullName} (${target.primaryRole})`,
      action: 'status_change',
      summary: `Approved ${target.fullName} and onboarded to active crew roster as ${target.primaryRole} ($${target.requestedDayRate}/day)`,
      changes: [
        { field: 'status', fieldLabel: 'Application Status', oldValue: target.status, newValue: 'Approved' },
        { field: 'onboardedStaffId', fieldLabel: 'Crew Roster ID', oldValue: 'None', newValue: linkedStaffId },
      ],
    });

    if (activeOrgId && auth.currentUser) {
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'applications', applicationId), cleanForFirestore(appUpdates));
      } catch (error) {
        console.warn('Firestore approve application:', error);
      }
    }

    return createdMember;
  };

  const addShift = async (shift: Omit<LaborShift, 'id'>) => {
    const id = `shift-${Date.now().toString(36)}`;
    const newShift: LaborShift = { ...shift, id };
    setShifts((prev) => [newShift, ...prev]);

    recordAuditLog({
      entityType: 'schedule',
      entityId: id,
      entityName: `${newShift.eventName}: ${newShift.staffName} (${newShift.role})`,
      action: 'create',
      summary: `Dispatched crew shift call for ${newShift.staffName} as ${newShift.role} on "${newShift.eventName}" (${newShift.date} ${newShift.startTime}-${newShift.endTime})`,
      changes: [
        { field: 'staffName', fieldLabel: 'Assigned Crew Member', oldValue: 'Unassigned', newValue: newShift.staffName },
        { field: 'role', fieldLabel: 'Production Crew Role', oldValue: 'None', newValue: newShift.role },
        { field: 'date', fieldLabel: 'Call Date', oldValue: 'None', newValue: newShift.date },
        { field: 'startTime', fieldLabel: 'Call Time (Start)', oldValue: 'None', newValue: newShift.startTime },
        { field: 'endTime', fieldLabel: 'Wrap Time (End)', oldValue: 'None', newValue: newShift.endTime },
        { field: 'rate', fieldLabel: 'Labor Pay Rate ($)', oldValue: '$0', newValue: `$${newShift.rate}/${newShift.rateType === 'Hourly' ? 'hr' : 'day'}` },
      ],
    });

    if (activeOrgId && auth.currentUser) {
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'shifts', id), cleanForFirestore(newShift));
      } catch (error) {
        console.warn('Firestore add shift:', error);
      }
    }
  };

  const updateShift = async (id: string, updates: Partial<LaborShift>) => {
    const target = shifts.find((s) => s.id === id);
    const diffs = target ? computeEntityDiff(target, updates) : [];

    setShifts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
    );

    if (target && diffs.length > 0) {
      recordAuditLog({
        entityType: 'schedule',
        entityId: id,
        entityName: `${target.eventName}: ${target.staffName} (${target.role})`,
        action: updates.status && updates.status !== target.status ? 'status_change' : 'update',
        summary: `Updated shift schedule for ${target.staffName}: changed ${diffs.map((d) => d.fieldLabel).join(', ')}`,
        changes: diffs,
      });
    }

    if (activeOrgId && auth.currentUser) {
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'shifts', id), cleanForFirestore(updates));
      } catch (error) {
        console.warn('Firestore update shift:', error);
      }
    }
  };

  const deleteShift = async (id: string) => {
    const target = shifts.find((item) => item.id === id);
    setShifts((prev) => prev.filter((item) => item.id !== id));

    if (target) {
      recordAuditLog({
        entityType: 'schedule',
        entityId: id,
        entityName: `${target.eventName}: ${target.staffName} (${target.role})`,
        action: 'delete',
        summary: `Cancelled / deleted shift call for ${target.staffName} (${target.role}) on "${target.eventName}" (${target.date})`,
      });
    }

    if (activeOrgId && auth.currentUser) {
      try {
        await deleteDoc(doc(db, 'organizations', activeOrgId, 'shifts', id));
      } catch (error) {
        console.warn('Firestore delete shift:', error);
      }
    }
  };

  // --------------------------------------------------------------------------
  // Quotes actions
  // --------------------------------------------------------------------------
  const addQuote = (quote: Omit<ClientQuote, 'id' | 'quoteNumber'>): string => {
    const planTier = billingStatus?.planTier || activeOrg?.planTier || 'starter';
    const quoteLimit =
      billingStatus?.activeQuotesLimit !== undefined
        ? billingStatus.activeQuotesLimit
        : activeOrg?.activeQuotesLimit;

    if (!canCreateQuoteForPlan(planTier, quotes.length, quoteLimit)) {
      throw new Error(
        `Active quote limit reached (${quoteLimit} quotes on ${getPlanDefinition(planTier).name} plan). Upgrade your workspace subscription in Settings > Billing.`
      );
    }

    const seq = quotes.length + 1;
    const quoteNumber = `SG-2026-${String(seq).padStart(3, '0')}`;
    const id = `quote-${Date.now().toString(36)}`;
    const projectCode = (quote.projectCode || generateRandomProjectCode(quoteNumber)).slice(0, 64);
    const newQuote: ClientQuote = {
      ...quote,
      id,
      quoteNumber,
      projectCode,
    };
    setQuotes((prev) => [newQuote, ...prev]);

    recordAuditLog({
      entityType: 'quote',
      entityId: id,
      entityName: `${quoteNumber} (${newQuote.eventName})`,
      action: 'create',
      summary: `Created quote proposal ${quoteNumber} (Portal Code: ${projectCode}) for "${newQuote.eventName}" (${newQuote.clientCompany || newQuote.clientName}) - Value: $${newQuote.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}`,
      changes: [
        { field: 'totalAmount', fieldLabel: 'Total Amount ($)', oldValue: '$0.00', newValue: `$${newQuote.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}` },
        { field: 'status', fieldLabel: 'Status', oldValue: 'None', newValue: newQuote.status },
        { field: 'projectCode', fieldLabel: 'Client Portal Code', oldValue: 'None', newValue: projectCode },
        { field: 'venueName', fieldLabel: 'Venue Name', oldValue: 'None', newValue: newQuote.venueName },
        { field: 'showStartDate', fieldLabel: 'Show Start Date', oldValue: 'None', newValue: newQuote.showStartDate },
        { field: 'equipmentItems', fieldLabel: 'Equipment Items Manifest', oldValue: '0 items', newValue: `${newQuote.equipmentItems.length} items` },
        { field: 'laborItems', fieldLabel: 'Crew Labor Call List', oldValue: '0 shifts', newValue: `${newQuote.laborItems.length} shifts` },
      ],
    });

    if (activeOrgId && auth.currentUser) {
      try {
        setDoc(doc(db, 'organizations', activeOrgId, 'quotes', id), cleanForFirestore(newQuote));
      } catch (error) {
        console.warn('Firestore add quote:', error);
      }
    }

    return id;
  };

  const updateQuote = async (id: string, updates: Partial<ClientQuote>) => {
    const target = quotes.find((q) => q.id === id);
    const diffs = target ? computeEntityDiff(target, updates) : [];

    setQuotes((prev) =>
      prev.map((quote) => (quote.id === id ? { ...quote, ...updates } : quote))
    );

    if (target && diffs.length > 0) {
      recordAuditLog({
        entityType: 'quote',
        entityId: id,
        entityName: `${target.quoteNumber} (${target.eventName})`,
        action: updates.status && updates.status !== target.status ? 'status_change' : 'update',
        summary: `Updated quote ${target.quoteNumber}: changed ${diffs.map((d) => d.fieldLabel).join(', ')}`,
        changes: diffs,
      });
    }

    if (activeOrgId && auth.currentUser) {
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'quotes', id), cleanForFirestore(updates));
      } catch (error) {
        console.warn('Firestore update quote:', error);
      }
    }
  };

  const deleteQuote = async (id: string) => {
    const target = quotes.find((item) => item.id === id);
    setQuotes((prev) => prev.filter((item) => item.id !== id));

    if (target) {
      recordAuditLog({
        entityType: 'quote',
        entityId: id,
        entityName: `${target.quoteNumber} (${target.eventName})`,
        action: 'delete',
        summary: `Deleted quote proposal ${target.quoteNumber} ("${target.eventName}")`,
      });
    }

    if (activeOrgId && auth.currentUser) {
      try {
        await deleteDoc(doc(db, 'organizations', activeOrgId, 'quotes', id));
      } catch (error) {
        console.warn('Firestore delete quote:', error);
      }
    }
  };

  const updateQuoteStatus = async (id: string, status: QuoteStatus) => {
    await updateQuote(id, { status });
  };

  const convertQuoteToActiveJob = async (id: string) => {
    const quote = quotes.find((q) => q.id === id);
    if (!quote) return;

    recordAuditLog({
      entityType: 'quote',
      entityId: id,
      entityName: `${quote.quoteNumber} (${quote.eventName})`,
      action: 'gear_hold',
      summary: `Approved quote ${quote.quoteNumber} ("${quote.eventName}") and placed ${quote.equipmentItems.length} equipment manifest(s) on warehouse rental hold`,
      changes: [
        { field: 'status', fieldLabel: 'Status', oldValue: quote.status, newValue: 'Approved' },
        { field: 'termsAccepted', fieldLabel: 'Terms & Conditions Accepted', oldValue: 'No', newValue: 'Yes' },
      ],
    });

    await updateQuote(id, { status: 'Approved', termsAccepted: true });

    // Deduct available gear & record on-rent
    for (const item of quote.equipmentItems) {
      const inv = inventory.find((i) => i.id === item.inventoryId);
      if (inv) {
        const newOnRent = inv.onRentQuantity + item.quantity;
        const newAvail = Math.max(0, inv.totalQuantity - newOnRent - inv.inRepairQuantity);
        await updateInventoryItem(inv.id, {
          onRentQuantity: newOnRent,
          availableQuantity: newAvail,
        });
      }
    }
  };

  const updatePulledGearCount = async (
    quoteId: string,
    inventoryId: string,
    count: number
  ) => {
    const quote = quotes.find((q) => q.id === quoteId);
    if (!quote) return;
    const inv = inventory.find((i) => i.id === inventoryId);

    const currentMap = quote.pulledGearStatus || {};
    const previousCount = currentMap[inventoryId] || 0;
    const updatedStatus = {
      ...currentMap,
      [inventoryId]: count,
    };

    recordAuditLog({
      entityType: 'quote',
      entityId: quoteId,
      entityName: `${quote.quoteNumber} (${quote.eventName})`,
      action: 'update',
      summary: `Pull sheet fulfillment scan: updated ${inv?.name || inventoryId} count from ${previousCount} to ${count}`,
      changes: [
        { field: 'pulledGearStatus', fieldLabel: `${inv?.name || 'Gear Item'} Staged Count`, oldValue: previousCount, newValue: count },
      ],
    });

    await updateQuote(quoteId, { pulledGearStatus: updatedStatus });
  };

  const updateClientLineApprovals = async (
    quoteId: string,
    payload: {
      equipmentItems: QuoteEquipmentItem[];
      laborItems: QuoteLaborItem[];
      clientPortalNotes?: string;
    }
  ) => {
    const quote = quotes.find((q) => q.id === quoteId);
    if (!quote) return;

    const nowIso = new Date().toISOString().slice(0, 64);
    const boundedNotes =
      payload.clientPortalNotes !== undefined
        ? payload.clientPortalNotes.trim().slice(0, 2000)
        : quote.clientPortalNotes;

    const approvedEqCount = payload.equipmentItems.filter(
      (i) => i.clientApprovalStatus === 'Approved'
    ).length;
    const changeReqEqCount = payload.equipmentItems.filter(
      (i) => i.clientApprovalStatus === 'Changes Requested'
    ).length;
    const approvedLaborCount = payload.laborItems.filter(
      (i) => i.clientApprovalStatus === 'Approved'
    ).length;

    const updates: Partial<ClientQuote> = {
      equipmentItems: payload.equipmentItems,
      laborItems: payload.laborItems,
      clientLineApprovalsUpdatedAt: nowIso,
      ...(boundedNotes !== undefined ? { clientPortalNotes: boundedNotes } : {}),
    };

    setQuotes((prev) =>
      prev.map((q) => (q.id === quoteId ? { ...q, ...updates } : q))
    );

    recordAuditLog({
      entityType: 'quote',
      entityId: quoteId,
      entityName: `${quote.quoteNumber} (${quote.eventName})`,
      action: 'update',
      actor: {
        uid: 'client-portal',
        name: quote.clientName || 'Client Representative',
        email: quote.clientEmail || 'client@portal',
        role: 'Client Portal',
      },
      summary: `Client line-item review saved for ${quote.quoteNumber}: ${approvedEqCount}/${payload.equipmentItems.length} equipment & ${approvedLaborCount}/${payload.laborItems.length} crew approved (${changeReqEqCount} change requested)`,
    });

    if (activeOrgId && auth.currentUser) {
      try {
        const mergedQuote = { ...quote, ...updates };
        await setDoc(
          doc(db, 'organizations', activeOrgId, 'quotes', quoteId),
          cleanForFirestore(mergedQuote),
          { merge: true }
        );
        if (quote.activeApprovalLink?.tokenHash && !quote.activeApprovalLink.revoked) {
          await updateDoc(doc(db, 'public_approvals', quote.activeApprovalLink.tokenHash), {
            quoteSnapshot: cleanForFirestore(mergedQuote),
            clientLineApprovalsUpdatedAt: nowIso,
            ...(boundedNotes !== undefined ? { clientPortalNotes: boundedNotes } : {}),
          });
        }
      } catch (error) {
        console.warn('Firestore updateClientLineApprovals:', error);
      }
    }
  };

  const signQuoteContract = async (
    quoteId: string,
    payload: {
      signerName: string;
      signerTitle?: string;
      signerEmail: string;
      signerCompany?: string;
      signatureMode: 'drawn' | 'typed';
      signatureDataUrl?: string;
      typedSignature?: string;
      agreementAccepted: boolean;
      equipmentItems: QuoteEquipmentItem[];
      laborItems: QuoteLaborItem[];
      clientPortalNotes?: string;
      approvedTotalAmount: number;
    }
  ): Promise<ContractSignatureRecord> => {
    const quote = quotes.find((q) => q.id === quoteId);
    if (!quote) {
      throw new Error('Quote record not found.');
    }
    if (!payload.agreementAccepted) {
      throw new Error('Contract Terms & Conditions must be accepted prior to signing.');
    }

    const signedAt = new Date().toISOString().slice(0, 64);
    const signerName = payload.signerName.trim().slice(0, 128);
    const signerEmail = payload.signerEmail.trim().slice(0, 256);
    const signerTitle = (payload.signerTitle || '').trim().slice(0, 128);
    const signerCompany = (payload.signerCompany || quote.clientCompany || '').trim().slice(0, 128);

    const normalizedEquipment = payload.equipmentItems.map((item) => ({
      ...item,
      clientApprovalStatus: (
        item.clientApprovalStatus === 'Changes Requested' ? 'Changes Requested' : 'Approved'
      ) as ClientLineApprovalStatus,
    }));
    const normalizedLabor = payload.laborItems.map((item) => ({
      ...item,
      clientApprovalStatus: (
        item.clientApprovalStatus === 'Changes Requested' ? 'Changes Requested' : 'Approved'
      ) as ClientLineApprovalStatus,
    }));

    const approvedEquipmentIds = normalizedEquipment
      .filter((i) => i.clientApprovalStatus === 'Approved')
      .map((i) => i.id);
    const approvedLaborIds = normalizedLabor
      .filter((i) => i.clientApprovalStatus === 'Approved')
      .map((i) => i.id);

    const contractHash = await computeContractDigest({
      quoteId,
      quoteNumber: quote.quoteNumber,
      projectCode: quote.projectCode || deriveFallbackProjectCode(quote),
      signerName,
      signerEmail,
      signedAt,
      approvedEquipmentIds,
      approvedLaborIds,
      approvedTotalAmount: payload.approvedTotalAmount,
    });

    const contractSignature: ContractSignatureRecord = {
      signerName,
      ...(signerTitle ? { signerTitle } : {}),
      signerEmail,
      ...(signerCompany ? { signerCompany } : {}),
      signatureMode: payload.signatureMode,
      ...(payload.signatureDataUrl
        ? { signatureDataUrl: payload.signatureDataUrl.slice(0, 240000) }
        : {}),
      ...(payload.typedSignature
        ? { typedSignature: payload.typedSignature.trim().slice(0, 128) }
        : {}),
      signedAt,
      agreementAccepted: true,
      contractHash,
      approvedEquipmentIds,
      approvedLaborIds,
      approvedTotalAmount: Number(payload.approvedTotalAmount.toFixed(2)),
    };

    const nextStatus: QuoteStatus = quote.status === 'Completed' ? 'Completed' : 'Approved';
    const wasAlreadyApproved = quote.status === 'Approved' || quote.status === 'Completed';
    const boundedNotes =
      payload.clientPortalNotes !== undefined
        ? payload.clientPortalNotes.trim().slice(0, 2000)
        : quote.clientPortalNotes;

    const updates: Partial<ClientQuote> = {
      status: nextStatus,
      termsAccepted: true,
      equipmentItems: normalizedEquipment,
      laborItems: normalizedLabor,
      clientLineApprovalsUpdatedAt: signedAt,
      contractSignature,
      ...(boundedNotes !== undefined ? { clientPortalNotes: boundedNotes } : {}),
    };

    const mergedQuote: ClientQuote = {
      ...quote,
      ...updates,
      projectCode: quote.projectCode || deriveFallbackProjectCode(quote),
    };

    setQuotes((prev) => prev.map((q) => (q.id === quoteId ? mergedQuote : q)));

    recordAuditLog({
      entityType: 'quote',
      entityId: quoteId,
      entityName: `${quote.quoteNumber} (${quote.eventName})`,
      action: 'status_change',
      actor: {
        uid: 'client-portal',
        name: signerName,
        email: signerEmail,
        role: 'Client Signatory',
      },
      summary: `Client digitally signed contract for ${quote.quoteNumber} (${contractHash}) — Approved Scope: $${contractSignature.approvedTotalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}`,
      changes: [
        { field: 'status', fieldLabel: 'Quote Status', oldValue: quote.status, newValue: nextStatus },
        { field: 'termsAccepted', fieldLabel: 'Contract Executed', oldValue: quote.termsAccepted ? 'Yes' : 'No', newValue: 'Yes (Digitally Signed)' },
        { field: 'contractHash', fieldLabel: 'Verification Digest', oldValue: 'Unsigned', newValue: contractHash },
      ],
    });

    if (activeOrgId && auth.currentUser) {
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'quotes', quoteId), cleanForFirestore(mergedQuote), { merge: true });
      } catch (error) {
        console.warn('Firestore signQuoteContract:', error);
      }
    }

    if (quote.activeApprovalLink?.tokenHash && !quote.activeApprovalLink.revoked) {
      try {
        await updateDoc(doc(db, 'public_approvals', quote.activeApprovalLink.tokenHash), {
          quoteSnapshot: cleanForFirestore(mergedQuote),
          signedAt,
          contractSignature: cleanForFirestore(contractSignature),
          clientLineApprovalsUpdatedAt: signedAt,
          ...(boundedNotes !== undefined ? { clientPortalNotes: boundedNotes } : {}),
        });
      } catch (error) {
        console.warn('Firestore signQuoteContract public approval sync:', error);
      }
    }

    // Place warehouse gear on rental hold if transitioning from unapproved state
    if (!wasAlreadyApproved) {
      for (const item of normalizedEquipment.filter((i) => i.clientApprovalStatus === 'Approved')) {
        const inv = inventory.find((i) => i.id === item.inventoryId);
        if (inv) {
          const newOnRent = inv.onRentQuantity + item.quantity;
          const newAvail = Math.max(0, inv.totalQuantity - newOnRent - inv.inRepairQuantity);
          await updateInventoryItem(inv.id, {
            onRentQuantity: newOnRent,
            availableQuantity: newAvail,
          });
        }
      }
    }

    return contractSignature;
  };

  const regenerateQuoteProjectCode = async (quoteId: string): Promise<string> => {
    const quote = quotes.find((q) => q.id === quoteId);
    if (!quote) return '';
    const nextCode = generateRandomProjectCode(quote.quoteNumber);
    const updatedQuote: ClientQuote = { ...quote, projectCode: nextCode };
    setQuotes((prev) => prev.map((q) => (q.id === quoteId ? updatedQuote : q)));

    recordAuditLog({
      entityType: 'quote',
      entityId: quoteId,
      entityName: `${quote.quoteNumber} (${quote.eventName})`,
      action: 'update',
      summary: `Rotated Client Portal project code for ${quote.quoteNumber} to ${nextCode}`,
      changes: [
        { field: 'projectCode', fieldLabel: 'Client Portal Code', oldValue: quote.projectCode || 'None', newValue: nextCode },
      ],
    });

    if (activeOrgId && auth.currentUser) {
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'quotes', quoteId), cleanForFirestore(updatedQuote), { merge: true });
      } catch (error) {
        console.warn('Firestore regenerateQuoteProjectCode:', error);
      }
    }
    return nextCode;
  };

  // --------------------------------------------------------------------------
  // Time-Limited Read-Only Client Approval Links
  // --------------------------------------------------------------------------
  const createClientApprovalLink = async (
    quoteId: string,
    options: { ttlHours: number; recipientEmail: string; revokePrevious?: boolean }
  ): Promise<{ link: ClientApprovalLinkRecord; url: string; token: string }> => {
    const quote = quotes.find((q) => q.id === quoteId);
    if (!quote) {
      throw new Error('Quote record not found.');
    }

    const boundedTtl = Math.min(720, Math.max(1, Math.round(options.ttlHours || 168)));
    const recipientEmail = (options.recipientEmail || quote.clientEmail || '').trim().slice(0, 256);
    const shouldRevokePrev = options.revokePrevious !== false;

    let token = '';
    let tokenHash = '';
    let tokenHint = '';
    let issuedAt = new Date().toISOString();
    let expiresAt = new Date(Date.now() + boundedTtl * 3600 * 1000).toISOString();

    try {
      const resp = await authFetch('/api/approval-links/generate', {
        method: 'POST',
        body: JSON.stringify({
          orgId: activeOrgId,
          quoteId,
          ttlHours: boundedTtl,
          recipientEmail,
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data?.token && data?.tokenHash) {
          token = data.token;
          tokenHash = data.tokenHash;
          tokenHint = data.tokenHint || `itw1_...${token.slice(-6)}`;
          issuedAt = data.issuedAt || issuedAt;
          expiresAt = data.expiresAt || expiresAt;
        }
      }
    } catch {
      // Fall back to WebCrypto token generation if server route is temporarily unreachable
    }

    if (!token || !tokenHash) {
      const bytes = new Uint8Array(18);
      if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
        window.crypto.getRandomValues(bytes);
      } else {
        for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
      }
      const jti = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      const expMs = new Date(expiresAt).getTime();
      const payloadJson = JSON.stringify({ v: 1, jti, q: quoteId, exp: expMs, ro: 1 });
      const payloadB64 = btoa(payloadJson).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const nonceBytes = new Uint8Array(16);
      if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
        window.crypto.getRandomValues(nonceBytes);
      }
      const sigB64 = Array.from(nonceBytes, (b) => b.toString(16).padStart(2, '0')).join('');
      token = `itw1.${payloadB64}.${sigB64}`;
      tokenHash = await hashApprovalToken(token);
      tokenHint = `itw1_...${token.slice(-6)}`;
    }

    const nowRevokeIso = new Date().toISOString().slice(0, 64);
    if (shouldRevokePrev) {
      const priorActive = approvalLinks.filter(
        (l) => l.quoteId === quoteId && !l.revoked && !l.signedAt
      );
      if (priorActive.length > 0) {
        const priorIds = new Set(priorActive.map((l) => l.id));
        setApprovalLinks((prev) =>
          prev.map((l) =>
            priorIds.has(l.id) ? { ...l, revoked: true, revokedAt: nowRevokeIso } : l
          )
        );
        if (activeOrgId && auth.currentUser) {
          for (const prior of priorActive) {
            try {
              await updateDoc(doc(db, 'organizations', activeOrgId, 'client_approval_links', prior.id), {
                revoked: true,
                revokedAt: nowRevokeIso,
              });
              if (prior.tokenHash) {
                await updateDoc(doc(db, 'public_approvals', prior.tokenHash), {
                  revoked: true,
                });
              }
            } catch (err) {
              console.warn('Firestore revoke prior approval link:', err);
            }
          }
        }
      }
    }

    const linkId = `apr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const linkRecord: ClientApprovalLinkRecord = {
      id: linkId,
      quoteId: quote.id,
      quoteNumber: quote.quoteNumber.slice(0, 64),
      eventName: (quote.eventName || '').slice(0, 256),
      clientCompany: (quote.clientCompany || quote.clientName || '').slice(0, 128),
      recipientEmail,
      tokenHash,
      tokenHint: tokenHint.slice(0, 32),
      issuedAt: issuedAt.slice(0, 64),
      expiresAt: expiresAt.slice(0, 64),
      ttlHours: boundedTtl,
      readOnly: true,
      revoked: false,
      createdBy: (currentUser?.displayName || currentUser?.email || 'Admin Operations').slice(0, 128),
    };

    const summary: ClientApprovalLinkSummary = {
      linkId,
      tokenHash,
      tokenHint: linkRecord.tokenHint,
      issuedAt: linkRecord.issuedAt,
      expiresAt: linkRecord.expiresAt,
      ttlHours: boundedTtl,
      readOnly: true,
      revoked: false,
      recipientEmail,
    };

    setApprovalLinks((prev) => [linkRecord, ...prev]);
    setQuotes((prev) =>
      prev.map((q) => (q.id === quote.id ? { ...q, activeApprovalLink: summary } : q))
    );

    recordAuditLog({
      entityType: 'quote',
      entityId: quote.id,
      entityName: `${quote.quoteNumber} (${quote.eventName})`,
      action: 'create',
      summary: `Generated time-limited read-only client approval link (${boundedTtl}h TTL, expires ${expiresAt.split('T')[0]}) for ${recipientEmail || quote.clientName}`,
      changes: [
        { field: 'approvalLinkHint', fieldLabel: 'Approval Token Ref', oldValue: quote.activeApprovalLink?.tokenHint || 'None', newValue: linkRecord.tokenHint },
        { field: 'approvalExpiresAt', fieldLabel: 'Link Expiration', oldValue: 'None', newValue: linkRecord.expiresAt },
      ],
    });

    if (activeOrgId && auth.currentUser) {
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'client_approval_links', linkId), cleanForFirestore(linkRecord));
      } catch (err) {
        console.warn('Firestore save approval link:', err);
      }

      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'quotes', quote.id), {
          activeApprovalLink: cleanForFirestore(summary),
        });
      } catch (err) {
        console.warn('Firestore update quote activeApprovalLink:', err);
      }

      try {
        const publicApproval: PublicApprovalRecord = {
          tokenHash,
          orgId: activeOrgId,
          quoteId: quote.id,
          expiresAt: linkRecord.expiresAt,
          revoked: false,
          companyName: (settings.companyName || activeOrg?.name || 'StageGrid AV').slice(0, 128),
          companyEmail: (settings.email || '').slice(0, 256),
          companyPhone: (settings.phone || '').slice(0, 64),
          quoteSnapshot: cleanForFirestore({ ...quote, activeApprovalLink: summary }),
        };
        await setDoc(doc(db, 'public_approvals', tokenHash), cleanForFirestore(publicApproval));
      } catch (err) {
        console.warn('Firestore save public approval snapshot:', err);
      }
    }

    return {
      link: linkRecord,
      url: buildClientApprovalAbsoluteUrl(token),
      token,
    };
  };

  const revokeClientApprovalLink = async (linkId: string) => {
    const target = approvalLinks.find((l) => l.id === linkId);
    const revokedAt = new Date().toISOString().slice(0, 64);

    setApprovalLinks((prev) =>
      prev.map((l) => (l.id === linkId ? { ...l, revoked: true, revokedAt } : l))
    );

    if (target) {
      const parentQuote = quotes.find((q) => q.id === target.quoteId);
      if (parentQuote?.activeApprovalLink?.linkId === linkId) {
        const updatedSummary: ClientApprovalLinkSummary = {
          ...parentQuote.activeApprovalLink,
          revoked: true,
        };
        setQuotes((prev) =>
          prev.map((q) =>
            q.id === target.quoteId ? { ...q, activeApprovalLink: updatedSummary } : q
          )
        );
        if (activeOrgId && auth.currentUser) {
          try {
            await updateDoc(doc(db, 'organizations', activeOrgId, 'quotes', target.quoteId), {
              activeApprovalLink: cleanForFirestore(updatedSummary),
            });
          } catch (err) {
            console.warn('Firestore revoke quote summary:', err);
          }
        }
      }

      recordAuditLog({
        entityType: 'quote',
        entityId: target.quoteId,
        entityName: `${target.quoteNumber} (${target.eventName})`,
        action: 'update',
        summary: `Revoked client approval link (${target.tokenHint}) prior to expiration`,
      });
    }

    if (activeOrgId && auth.currentUser) {
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'client_approval_links', linkId), {
          revoked: true,
          revokedAt,
        });
        if (target?.tokenHash) {
          await updateDoc(doc(db, 'public_approvals', target.tokenHash), {
            revoked: true,
          });
        }
      } catch (err) {
        console.warn('Firestore revoke approval link:', err);
      }
    }
  };

  const markApprovalLinkSigned = async (
    linkId: string,
    signerName: string,
    signerEmail: string
  ) => {
    const signedAt = new Date().toISOString().slice(0, 64);
    const cleanName = signerName.trim().slice(0, 128);
    const cleanEmail = signerEmail.trim().slice(0, 256);

    setApprovalLinks((prev) =>
      prev.map((l) =>
        l.id === linkId
          ? { ...l, signedAt, signedByName: cleanName, signedByEmail: cleanEmail }
          : l
      )
    );

    if (activeOrgId && auth.currentUser) {
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'client_approval_links', linkId), {
          signedAt,
          signedByName: cleanName,
          signedByEmail: cleanEmail,
        });
      } catch (err) {
        console.warn('Firestore mark approval link signed:', err);
      }
    }
  };

  // --------------------------------------------------------------------------
  // Invoices actions
  // --------------------------------------------------------------------------
  const createInvoiceFromQuote = (quoteId: string): string => {
    const quote = quotes.find((q) => q.id === quoteId);
    if (!quote) return '';

    const seq = invoices.length + 92;
    const invoiceNumber = `INV-2026-${String(seq).padStart(3, '0')}`;
    const id = `inv-${Date.now().toString(36)}`;

    const issueDate = new Date().toISOString().split('T')[0];
    const dueDateObj = new Date();
    dueDateObj.setDate(dueDateObj.getDate() + 30);
    const dueDate = dueDateObj.toISOString().split('T')[0];

    const newInvoice: Invoice = {
      id,
      invoiceNumber,
      quoteId: quote.id,
      quoteNumber: quote.quoteNumber,
      clientId: quote.clientId,
      clientName: quote.clientName,
      clientCompany: quote.clientCompany,
      clientEmail: quote.clientEmail,
      clientPhone: quote.clientPhone,
      eventName: quote.eventName,
      venueName: quote.venueName,
      issueDate,
      dueDate,
      equipmentSubtotal: quote.equipmentSubtotal,
      laborSubtotal: quote.laborSubtotal,
      logisticsFee: quote.logisticsFee,
      damageWaiverAmount: quote.damageWaiverAmount,
      taxAmount: quote.taxAmount,
      totalAmount: quote.totalAmount,
      paidAmount: 0,
      balanceDue: quote.totalAmount,
      paymentStatus: 'pending',
      paymentTerms: 'Net 30',
      payments: [],
      notes: `Generated from accepted quote ${quote.quoteNumber}. Remittance via ACH / Wire Transfer.`,
      createdAt: issueDate,
    };

    setInvoices((prev) => [newInvoice, ...prev]);
    updateQuote(quote.id, { convertedToInvoiceId: id });

    if (activeOrgId && auth.currentUser) {
      const path = `organizations/${activeOrgId}/invoices/${id}`;
      setDoc(doc(db, 'organizations', activeOrgId, 'invoices', id), newInvoice).catch((error) => {
        handleFirestoreError(error, OperationType.CREATE, path);
      });
    }

    return id;
  };

  const addInvoice = (invoice: Omit<Invoice, 'id' | 'invoiceNumber'>): string => {
    const seq = invoices.length + 1;
    const invoiceNumber = `INV-2026-${String(seq).padStart(3, '0')}`;
    const id = `inv-${Date.now().toString(36)}`;
    const newInvoice: Invoice = {
      ...invoice,
      id,
      invoiceNumber,
    };
    setInvoices((prev) => [newInvoice, ...prev]);

    if (activeOrgId && auth.currentUser) {
      const path = `organizations/${activeOrgId}/invoices/${id}`;
      setDoc(doc(db, 'organizations', activeOrgId, 'invoices', id), newInvoice).catch((error) => {
        handleFirestoreError(error, OperationType.CREATE, path);
      });
    }

    return id;
  };

  const updateInvoice = async (id: string, updates: Partial<Invoice>) => {
    setInvoices((prev) =>
      prev.map((inv) => (inv.id === id ? { ...inv, ...updates } : inv))
    );

    if (activeOrgId && auth.currentUser) {
      const path = `organizations/${activeOrgId}/invoices/${id}`;
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'invoices', id), updates);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  };

  const deleteInvoice = async (id: string) => {
    setInvoices((prev) => prev.filter((item) => item.id !== id));

    if (activeOrgId && auth.currentUser) {
      const path = `organizations/${activeOrgId}/invoices/${id}`;
      try {
        await deleteDoc(doc(db, 'organizations', activeOrgId, 'invoices', id));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    }
  };

  const recordPayment = async (
    invoiceId: string,
    payment: Omit<PaymentRecord, 'id'>
  ) => {
    const invoice = invoices.find((i) => i.id === invoiceId);
    if (!invoice) return;

    const newPaymentRecord: PaymentRecord = {
      ...payment,
      id: `pay-${Date.now().toString(36)}`,
    };

    const newPaidAmount = Number((invoice.paidAmount + payment.amount).toFixed(2));
    const newBalanceDue = Math.max(0, Number((invoice.totalAmount - newPaidAmount).toFixed(2)));

    let newStatus: Invoice['paymentStatus'] = invoice.paymentStatus;
    if (newBalanceDue === 0) {
      newStatus = 'paid';
    } else if (newPaidAmount > 0) {
      newStatus = 'partial';
    }

    const updates: Partial<Invoice> = {
      paidAmount: newPaidAmount,
      balanceDue: newBalanceDue,
      paymentStatus: newStatus,
      payments: [...(invoice.payments || []), newPaymentRecord],
    };

    await updateInvoice(invoiceId, updates);
  };

  // --------------------------------------------------------------------------
  // Clients CRM actions
  // --------------------------------------------------------------------------
  const addClient = (client: Omit<Client, 'id' | 'createdAt'>): string => {
    const id = `cli-${Date.now().toString(36)}`;
    const newClient: Client = {
      ...client,
      id,
      createdAt: new Date().toISOString().split('T')[0],
    };
    setClients((prev) => [newClient, ...prev]);

    if (activeOrgId && auth.currentUser) {
      const path = `organizations/${activeOrgId}/clients/${id}`;
      setDoc(doc(db, 'organizations', activeOrgId, 'clients', id), newClient).catch((error) => {
        handleFirestoreError(error, OperationType.CREATE, path);
      });
    }

    return id;
  };

  const updateClient = async (id: string, updates: Partial<Client>) => {
    setClients((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...updates } : c))
    );

    if (activeOrgId && auth.currentUser) {
      const path = `organizations/${activeOrgId}/clients/${id}`;
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'clients', id), updates);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  };

  const deleteClient = async (id: string) => {
    setClients((prev) => prev.filter((c) => c.id !== id));

    if (activeOrgId && auth.currentUser) {
      const path = `organizations/${activeOrgId}/clients/${id}`;
      try {
        await deleteDoc(doc(db, 'organizations', activeOrgId, 'clients', id));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    }
  };

  // --------------------------------------------------------------------------
  // Maintenance actions
  // --------------------------------------------------------------------------
  const addMaintenanceRecord = async (
    record: Omit<MaintenanceRecord, 'id' | 'dateLogged'>
  ) => {
    const id = `maint-${Date.now().toString(36)}`;
    const newRecord: MaintenanceRecord = {
      ...record,
      id,
      dateLogged: new Date().toISOString().split('T')[0],
    };
    setMaintenanceRecords((prev) => [newRecord, ...prev]);

    if (activeOrgId && auth.currentUser) {
      const path = `organizations/${activeOrgId}/maintenance/${id}`;
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'maintenance', id), newRecord);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    }

    if (newRecord.status === 'In Progress') {
      await setItemMaintenanceStatus(newRecord.inventoryItemId, 'In Maintenance');
    }
  };

  const updateMaintenanceRecord = async (
    id: string,
    updates: Partial<MaintenanceRecord>
  ) => {
    setMaintenanceRecords((prev) =>
      prev.map((rec) => (rec.id === id ? { ...rec, ...updates } : rec))
    );

    if (activeOrgId && auth.currentUser) {
      const path = `organizations/${activeOrgId}/maintenance/${id}`;
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'maintenance', id), updates);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  };

  const completeMaintenanceRecord = async (
    id: string,
    resolutionNotes: string,
    cost?: number
  ) => {
    const record = maintenanceRecords.find((r) => r.id === id);
    if (!record) return;

    const updates: Partial<MaintenanceRecord> = {
      status: 'Completed',
      completedDate: new Date().toISOString().split('T')[0],
      resolutionNotes,
      cost: cost !== undefined ? cost : record.cost,
    };

    await updateMaintenanceRecord(id, updates);
    await setItemMaintenanceStatus(record.inventoryItemId, 'Available', 0);
  };

  const deleteMaintenanceRecord = async (id: string) => {
    setMaintenanceRecords((prev) => prev.filter((r) => r.id !== id));

    if (activeOrgId && auth.currentUser) {
      const path = `organizations/${activeOrgId}/maintenance/${id}`;
      try {
        await deleteDoc(doc(db, 'organizations', activeOrgId, 'maintenance', id));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    }
  };

  // --------------------------------------------------------------------------
  // Settings actions
  // --------------------------------------------------------------------------
  const updateSettings = async (newSettings: Partial<CompanySettings>) => {
    const updated = { ...settings, ...newSettings };
    setSettings(updated);

    if (activeOrgId && auth.currentUser) {
      const path = `organizations/${activeOrgId}/settings/company`;
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'settings', 'company'), updated);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  };

  const deleteCollectionDocuments = async (
    collectionName: string,
    preserveDocIds: string[] = []
  ) => {
    if (!activeOrgId || !auth.currentUser) return;
    const snap = await getDocs(collection(db, 'organizations', activeOrgId, collectionName));
    const targetDocs = snap.docs.filter((d) => !preserveDocIds.includes(d.id));
    for (let i = 0; i < targetDocs.length; i += 400) {
      const batch = writeBatch(db);
      targetDocs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  };

  const resetAllData = async () => {
    clearOperationalLocalStorage();
    setAuditLogs([]);

    if (!activeOrgId || !auth.currentUser) return;

    // Reload live collections from active tenant workspace
    try {
      const orgCol = (name: string) => collection(db, 'organizations', activeOrgId, name);

      const invSnap = await getDocs(orgCol('inventory'));
      const invItems: InventoryItem[] = [];
      invSnap.forEach((d) => invItems.push(d.data() as InventoryItem));
      setInventory(invItems);

      const staffSnap = await getDocs(orgCol('staff'));
      const staffItems: StaffMember[] = [];
      staffSnap.forEach((d) => staffItems.push(d.data() as StaffMember));
      setStaff(staffItems);

      const appsSnap = await getDocs(orgCol('applications'));
      const appItems: TechnicianApplication[] = [];
      appsSnap.forEach((d) => appItems.push(d.data() as TechnicianApplication));
      setApplications(appItems);

      const shiftsSnap = await getDocs(orgCol('shifts'));
      const shiftItems: LaborShift[] = [];
      shiftsSnap.forEach((d) => shiftItems.push(d.data() as LaborShift));
      setShifts(shiftItems);

      const quotesSnap = await getDocs(orgCol('quotes'));
      const quoteItems: ClientQuote[] = [];
      quotesSnap.forEach((d) => quoteItems.push(d.data() as ClientQuote));
      setQuotes(quoteItems);

      const invoicesSnap = await getDocs(orgCol('invoices'));
      const invoiceItems: Invoice[] = [];
      invoicesSnap.forEach((d) => invoiceItems.push(d.data() as Invoice));
      setInvoices(invoiceItems);

      const clientsSnap = await getDocs(orgCol('clients'));
      const clientItems: Client[] = [];
      clientsSnap.forEach((d) => clientItems.push(d.data() as Client));
      setClients(clientItems);

      const maintSnap = await getDocs(orgCol('maintenance'));
      const maintItems: MaintenanceRecord[] = [];
      maintSnap.forEach((d) => maintItems.push(d.data() as MaintenanceRecord));
      setMaintenanceRecords(maintItems);

      const procSnap = await getDocs(orgCol('procurement_requests'));
      const procItems: AdiProcurementRequest[] = [];
      procSnap.forEach((d) => procItems.push(d.data() as AdiProcurementRequest));
      setProcurementRequests(procItems);

      const auditSnap = await getDocs(orgCol('audit_logs'));
      const auditItems: AuditLogEntry[] = [];
      auditSnap.forEach((d) => auditItems.push(d.data() as AuditLogEntry));
      setAuditLogs(auditItems);

      const diagSnap = await getDocs(orgCol('diagrams'));
      const diagItems: DrawioDiagramRecord[] = [];
      diagSnap.forEach((d) => diagItems.push(d.data() as DrawioDiagramRecord));
      setDiagrams(diagItems);

      const chatSnap = await getDocs(orgCol('chat_sessions'));
      const chatItems: ChatSession[] = [];
      chatSnap.forEach((d) => chatItems.push(d.data() as ChatSession));
      setChatSessions(chatItems);

      const setSnap = await getDoc(doc(db, 'organizations', activeOrgId, 'settings', 'company'));
      if (setSnap.exists()) {
        setSettings(setSnap.data() as CompanySettings);
      }
    } catch (error) {
      console.warn('Reload live data from Firestore error:', error);
    }
  };

  const clearAllData = async (options?: { includeTeamAccounts?: boolean }) => {
    const includeTeamAccounts = options?.includeTeamAccounts ?? false;
    setIsClearingData(true);

    try {
      clearOperationalLocalStorage();

      // Clear local state immediately
      setInventory([]);
      setStaff([]);
      setApplications([]);
      setShifts([]);
      setQuotes([]);
      setInvoices([]);
      setClients([]);
      setMaintenanceRecords([]);
      setAuditLogs([]);
      setChatSessions([]);
      setActiveChatSessionId(null);
      setDiagrams([]);
      setProcurementRequests([]);
      setCrewNotifications([]);
      setApprovalLinks([]);
      setActiveQuoteForPrint(null);
      setActiveInvoiceForPrint(null);
      setSelectedQuoteForPull(null);
      setSelectedClientForDetail(null);

      const collectionsToWipe = [
        'inventory',
        'staff',
        'applications',
        'shifts',
        'quotes',
        'invoices',
        'clients',
        'maintenance',
        'audit_logs',
        'chat_sessions',
        'diagrams',
        'procurement_requests',
        'crew_notifications',
        'client_approval_links',
      ];

      if (activeOrgId && auth.currentUser) {
        for (const colName of collectionsToWipe) {
          try {
            await deleteCollectionDocuments(colName);
          } catch (err) {
            console.warn(`Failed clearing Firestore collection "${colName}":`, err);
          }
        }

        if (includeTeamAccounts) {
          try {
            const preserveUids = auth.currentUser?.uid ? [auth.currentUser.uid] : [];
            await deleteCollectionDocuments('members', preserveUids);
            setTeamUsers((prev) => prev.filter((u) => preserveUids.includes(u.uid)));
          } catch (err) {
            console.warn('Failed clearing workspace members:', err);
          }
        }
      }

      localStorage.setItem(DATA_CLEARED_STORAGE_KEY, 'true');
    } finally {
      setIsClearingData(false);
    }
  };

  // --------------------------------------------------------------------------
  // ADI Global Distribution Procurement Actions
  // --------------------------------------------------------------------------
  const addProcurementRequest = async (
    request: Omit<AdiProcurementRequest, 'id' | 'createdAt' | 'requestedBy'> & { requestedBy?: string }
  ): Promise<AdiProcurementRequest> => {
    const id = `adi-req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const nowIso = new Date().toISOString();
    const record: AdiProcurementRequest = {
      ...request,
      id,
      requestedBy: request.requestedBy || currentUser?.displayName || 'Workspace Admin',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setProcurementRequests((prev) => [record, ...prev]);

    recordAuditLog({
      entityType: 'inventory',
      entityId: id,
      entityName: `${record.productName} [ADI: ${record.adiPartNumber}]`,
      action: 'create',
      summary: `Created ADI Global procurement requisition for ${record.quantity}x "${record.productName}" ($${record.estimatedTotal.toLocaleString()})`,
      changes: [
        { field: 'adiPartNumber', fieldLabel: 'ADI Part #', oldValue: 'None', newValue: record.adiPartNumber },
        { field: 'quantity', fieldLabel: 'Order Qty', oldValue: 0, newValue: record.quantity },
        { field: 'status', fieldLabel: 'Status', oldValue: 'None', newValue: record.status },
      ],
    });

    if (activeOrgId && auth.currentUser) {
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'procurement_requests', id), cleanForFirestore(record));
      } catch (error) {
        console.warn('Firestore add procurement request:', error);
      }
    }

    return record;
  };

  const updateProcurementRequest = async (
    id: string,
    updates: Partial<AdiProcurementRequest>
  ) => {
    const nowIso = new Date().toISOString();
    const target = procurementRequests.find((r) => r.id === id);
    const mergedUpdates = { ...updates, updatedAt: nowIso };

    setProcurementRequests((prev) =>
      prev.map((r) => (r.id === id ? { ...r, ...mergedUpdates } : r))
    );

    if (target && updates.status && updates.status !== target.status) {
      recordAuditLog({
        entityType: 'inventory',
        entityId: id,
        entityName: `${target.productName} [ADI: ${target.adiPartNumber}]`,
        action: 'status_change',
        summary: `Updated ADI requisition for "${target.productName}" status from ${target.status} to ${updates.status}`,
        changes: [
          { field: 'status', fieldLabel: 'Procurement Status', oldValue: target.status, newValue: updates.status },
        ],
      });
    }

    if (activeOrgId && auth.currentUser) {
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'procurement_requests', id), cleanForFirestore(mergedUpdates), { merge: true });
      } catch (error) {
        console.warn('Firestore update procurement request:', error);
      }
    }
  };

  const deleteProcurementRequest = async (id: string) => {
    const target = procurementRequests.find((r) => r.id === id);
    setProcurementRequests((prev) => prev.filter((r) => r.id !== id));

    if (target) {
      recordAuditLog({
        entityType: 'inventory',
        entityId: id,
        entityName: `${target.productName} [ADI: ${target.adiPartNumber}]`,
        action: 'delete',
        summary: `Deleted ADI procurement requisition for ${target.quantity}x "${target.productName}"`,
      });
    }

    if (activeOrgId && auth.currentUser) {
      try {
        await deleteDoc(doc(db, 'organizations', activeOrgId, 'procurement_requests', id));
      } catch (error) {
        console.warn('Firestore delete procurement request:', error);
      }
    }
  };

  const receiveProcurementToInventory = async (requestId: string): Promise<InventoryItem | null> => {
    const reqItem = procurementRequests.find((r) => r.id === requestId);
    if (!reqItem) return null;
    if (reqItem.status === 'Received') {
      return inventory.find((i) => i.id === reqItem.linkedInventoryId) || null;
    }

    const matchKey = (reqItem.manufacturerSku || reqItem.adiPartNumber || '').trim().toLowerCase();
    const existing = inventory.find(
      (i) =>
        (reqItem.linkedInventoryId && i.id === reqItem.linkedInventoryId) ||
        (matchKey && i.sku.trim().toLowerCase() === matchKey) ||
        (reqItem.adiPartNumber && i.sku.trim().toLowerCase() === reqItem.adiPartNumber.trim().toLowerCase())
    );

    let resultingItem: InventoryItem;

    if (existing) {
      const nextTotal = existing.totalQuantity + reqItem.quantity;
      const nextAvail = existing.availableQuantity + reqItem.quantity;
      const updates: Partial<InventoryItem> = {
        totalQuantity: nextTotal,
        availableQuantity: nextAvail,
        ...(reqItem.unitCost > 0 ? { replacementCost: reqItem.unitCost } : {}),
      };
      await updateInventoryItem(existing.id, updates);
      resultingItem = { ...existing, ...updates };
    } else {
      const newId = `inv-${Date.now().toString(36)}`;
      const baseCost = reqItem.unitCost || 0;
      const dayRate = Math.max(15, Math.round((baseCost || 300) * 0.08));
      resultingItem = {
        id: newId,
        sku: reqItem.manufacturerSku || reqItem.adiPartNumber || `ADI-${Date.now().toString().slice(-5)}`,
        name: reqItem.productName,
        category: reqItem.category,
        subcategory: 'ADI Distribution',
        model: reqItem.manufacturerSku || reqItem.adiPartNumber,
        status: 'Available',
        totalQuantity: reqItem.quantity,
        availableQuantity: reqItem.quantity,
        onRentQuantity: 0,
        inRepairQuantity: 0,
        dayRate,
        weekRate: dayRate * 3,
        replacementCost: baseCost,
        locationBin: 'Receiving Dock',
        barcode: `SG-${Math.floor(10000 + Math.random() * 90000)}`,
        notes: `Sourced via ADI Global (${reqItem.adiPartNumber}) · Branch ${reqItem.branchLocation}. ${reqItem.notes || ''}`.trim(),
      };

      setInventory((prev) => [resultingItem, ...prev]);
      recordAuditLog({
        entityType: 'inventory',
        entityId: newId,
        entityName: `${resultingItem.name} [SKU: ${resultingItem.sku}]`,
        action: 'create',
        summary: `Received ${reqItem.quantity}x "${resultingItem.name}" from ADI Global requisition into fleet inventory`,
        changes: [
          { field: 'totalQuantity', fieldLabel: 'Received Qty', oldValue: 0, newValue: reqItem.quantity },
          { field: 'replacementCost', fieldLabel: 'Unit Cost ($)', oldValue: 0, newValue: `$${baseCost}` },
        ],
      });

      if (activeOrgId && auth.currentUser) {
        try {
          await setDoc(doc(db, 'organizations', activeOrgId, 'inventory', newId), cleanForFirestore(resultingItem));
        } catch (error) {
          console.warn('Firestore add received ADI inventory:', error);
        }
      }
    }

    await updateProcurementRequest(requestId, {
      status: 'Received',
      linkedInventoryId: resultingItem.id,
    });

    return resultingItem;
  };

  // --------------------------------------------------------------------------
  // Crew Shift Status Notification Dispatch (Email via Gmail API + Web Push + Portal Feed)
  // --------------------------------------------------------------------------
  const notifyCrewForShifts = async (options: {
    targetShifts: LaborShift[];
    channel: CrewNotificationChannel;
    previousStatusMap?: Record<string, string>;
    customNote?: string;
  }) => {
    const { targetShifts, channel, previousStatusMap = {}, customNote } = options;
    const notifications: CrewNotification[] = [];
    const errors: string[] = [];
    let emailsSent = 0;
    let pushAlertsSent = 0;
    let browserPushesFired = 0;
    let emailRequiresOAuthCount = 0;

    const triggeredBy = (currentUser?.displayName || currentUser?.email || 'Workspace Admin').slice(0, 128);

    for (const shift of targetShifts) {
      const assignedMember = staff.find((s) => s.id === shift.staffId);
      const staffEmail = (assignedMember?.email || '').trim().slice(0, 256);
      const staffName = (assignedMember?.name || shift.staffName || 'Crew Member').slice(0, 128);
      const previousStatus = previousStatusMap[shift.id] || shift.lastNotifiedStatus || '';

      const { title, message, subject } = buildShiftStatusNotificationContent({
        shift,
        staffMember: assignedMember,
        previousStatus,
        customNote,
      });

      const wantsEmail = channel === 'email' || channel === 'both';
      const wantsPush = channel === 'push' || channel === 'both';

      let emailSent = false;
      let gmailMessageId: string | undefined;
      let pushDispatched = false;

      // 1. Real Web Browser Push + Portal Push Alert
      if (wantsPush) {
        const nativePushOk = dispatchBrowserPushNotification({
          title,
          body: message,
          tag: `shift-${shift.id}-${shift.status}`,
        });
        if (nativePushOk) {
          browserPushesFired += 1;
        }
        pushDispatched = true;
        pushAlertsSent += 1;
      }

      // 2. Automated Email Dispatch via Connected Gmail API
      if (wantsEmail) {
        if (!staffEmail) {
          errors.push(`No email address on file for ${staffName}.`);
        } else if (!googleCalendarToken) {
          emailRequiresOAuthCount += 1;
        } else {
          try {
            const bodyHtml = generateShiftStatusChangeEmailHtml({
              staffName,
              role: shift.role,
              eventName: shift.eventName,
              venue: shift.venue,
              date: shift.date,
              startTime: shift.startTime,
              endTime: shift.endTime,
              previousStatus,
              newStatus: shift.status,
              customNote,
              gearCount: (shift.assignedEquipment || []).reduce((sum, eq) => sum + (eq.quantity || 0), 0),
              companyName: settings.companyName || activeOrg?.name || 'StageGrid AV',
            });
            const sent = await sendGmailMessage(
              {
                to: staffEmail,
                subject,
                bodyHtml,
              },
              googleCalendarToken
            );
            emailSent = true;
            gmailMessageId = sent.id;
            emailsSent += 1;
          } catch (err: any) {
            const errMsg = err instanceof Error ? err.message : String(err);
            if (errMsg.toLowerCase().includes('401') || errMsg.toLowerCase().includes('invalid credentials')) {
              emailRequiresOAuthCount += 1;
            }
            errors.push(`Email to ${staffName} (${staffEmail}) failed: ${errMsg}`);
          }
        }
      }

      const notifId = `notif-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      const status: CrewNotification['status'] = emailSent
        ? 'Email Sent'
        : pushDispatched
        ? 'Delivered'
        : 'Failed';

      const record: CrewNotification = {
        id: notifId,
        shiftId: shift.id.slice(0, 128),
        staffId: (shift.staffId || 'unassigned').slice(0, 128),
        staffName,
        staffEmail,
        eventName: (shift.eventName || 'Production Shift').slice(0, 256),
        venue: (shift.venue || 'TBD').slice(0, 256),
        shiftDate: (shift.date || '').slice(0, 64),
        startTime: (shift.startTime || '').slice(0, 32),
        endTime: (shift.endTime || '').slice(0, 32),
        role: shift.role,
        ...(previousStatus ? { previousStatus: previousStatus.slice(0, 32) } : {}),
        newStatus: shift.status,
        channel,
        status,
        emailSent,
        pushDispatched,
        ...(gmailMessageId ? { gmailMessageId: gmailMessageId.slice(0, 128) } : {}),
        title: title.slice(0, 256),
        message: message.slice(0, 2048),
        triggeredBy,
        createdAt: nowIso.slice(0, 64),
      };

      notifications.push(record);
      setCrewNotifications((prev) => [record, ...prev]);

      if (activeOrgId && auth.currentUser) {
        try {
          await setDoc(doc(db, 'organizations', activeOrgId, 'crew_notifications', notifId), cleanForFirestore(record));
        } catch (err) {
          console.warn('Firestore add crew notification:', err);
        }
      }

      // Stamp lastNotifiedStatus on shift
      setShifts((prev) =>
        prev.map((s) =>
          s.id === shift.id
            ? { ...s, lastNotifiedStatus: shift.status, lastNotifiedAt: nowIso }
            : s
        )
      );
      if (activeOrgId && auth.currentUser) {
        try {
          await updateDoc(doc(db, 'organizations', activeOrgId, 'shifts', shift.id), {
            lastNotifiedStatus: shift.status,
            lastNotifiedAt: nowIso,
          });
        } catch (err) {
          console.warn('Firestore stamp shift notification:', err);
        }
      }
    }

    if (notifications.length > 0) {
      recordAuditLog({
        entityType: 'schedule',
        entityId: notifications[0].shiftId,
        entityName:
          notifications.length === 1
            ? `${notifications[0].eventName}: ${notifications[0].staffName}`
            : `Batch Crew Dispatch (${notifications.length} shifts)`,
        action: 'update',
        summary: `Dispatched ${channel.toUpperCase()} notifications to ${notifications.length} crew ${notifications.length === 1 ? 'member' : 'members'} (${emailsSent} emailed via Gmail, ${pushAlertsSent} push alerts)`,
      });
    }

    return {
      notifications,
      emailsSent,
      pushAlertsSent,
      browserPushesFired,
      emailRequiresOAuthCount,
      errors,
    };
  };

  const acknowledgeCrewNotification = async (id: string) => {
    const nowIso = new Date().toISOString();
    const target = crewNotifications.find((n) => n.id === id);
    if (!target) return;

    const updated: CrewNotification = {
      ...target,
      status: 'Acknowledged',
      acknowledgedAt: nowIso,
    };

    setCrewNotifications((prev) => prev.map((n) => (n.id === id ? updated : n)));
    if (activeOrgId && auth.currentUser) {
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'crew_notifications', id), cleanForFirestore(updated));
      } catch (err) {
        console.warn('Firestore acknowledge crew notification:', err);
      }
    }
  };

  const clearCrewNotifications = async () => {
    const snapshotIds = crewNotifications.map((n) => n.id);
    setCrewNotifications([]);
    if (activeOrgId && auth.currentUser) {
      for (const id of snapshotIds) {
        try {
          await deleteDoc(doc(db, 'organizations', activeOrgId, 'crew_notifications', id));
        } catch {
          // non-fatal
        }
      }
    }
  };

  return (
    <AppContext.Provider
      value={{
        activeTab,
        setActiveTab,

        currentUser,
        authLoading,
        isCloudSynced,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        resetPassword,
        logout,
        uploadFile,

        // Multi-Tenant Workspaces & Billing
        organizations,
        memberships,
        activeOrgId,
        activeOrg,
        orgsLoading,
        billingStatus,
        billingLoading,
        createWorkspace,
        switchOrganization,
        acceptOrgInvite,
        refreshBillingStatus,
        startStripeCheckout,
        openStripePortal,
        syncBillingWithStripe,

        // User Roles & RBAC
        simulatedRole,
        setSimulatedRole,
        activeRole,
        userHasPermission,
        teamUsers,
        updateUserRole,
        updateTeamUser,
        addTeamUser,
        inviteTeamMember,
        deleteTeamUser,
        switchActiveUser,

        // Google Calendar Integration
        googleCalendarToken,
        connectGoogleCalendar,
        disconnectGoogleCalendar,

        inventory,
        addInventoryItem,
        updateInventoryItem,
        deleteInventoryItem,
        setItemMaintenanceStatus,

        staff,
        addStaffMember,
        updateStaffMember,
        deleteStaffMember,

        shifts,
        addShift,
        updateShift,
        deleteShift,

        quotes,
        addQuote,
        updateQuote,
        deleteQuote,
        updateQuoteStatus,
        convertQuoteToActiveJob,
        updatePulledGearCount,
        updateClientLineApprovals,
        signQuoteContract,
        regenerateQuoteProjectCode,

        approvalLinks,
        createClientApprovalLink,
        revokeClientApprovalLink,
        markApprovalLinkSigned,

        invoices,
        createInvoiceFromQuote,
        addInvoice,
        updateInvoice,
        deleteInvoice,
        recordPayment,

        clients,
        addClient,
        updateClient,
        deleteClient,
        selectedClientForDetail,
        setSelectedClientForDetail,

        maintenanceRecords,
        addMaintenanceRecord,
        updateMaintenanceRecord,
        completeMaintenanceRecord,
        deleteMaintenanceRecord,

        settings,
        updateSettings,
        resetAllData,
        clearAllData,
        isClearingData,

        activeQuoteForPrint,
        setActiveQuoteForPrint,
        activeInvoiceForPrint,
        setActiveInvoiceForPrint,
        selectedQuoteForPull,
        setSelectedQuoteForPull,

        // Audit Logging
        auditLogs,
        recordAuditLog,
        clearAuditLogs,

        // Gemini AI Chatbot
        chatSessions,
        activeChatSessionId,
        setActiveChatSessionId,
        createChatSession,
        updateChatSession,
        deleteChatSession,
        sendMessageToGemini,
        isGeminiGenerating,

        // Draw.io Diagrams Studio
        diagrams,
        addDiagram,
        updateDiagram,
        deleteDiagram,

        // Technician Onboarding Applications
        applications,
        addApplication,
        updateApplication,
        deleteApplication,
        approveApplicationToRoster,

        // ADI Global Distribution Procurement
        procurementRequests,
        addProcurementRequest,
        updateProcurementRequest,
        deleteProcurementRequest,
        receiveProcurementToInventory,

        // Crew Shift Status Notifications
        crewNotifications,
        notifyCrewForShifts,
        acknowledgeCrewNotification,
        clearCrewNotifications,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
