import React, { useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../utils/apiClient';
import { canCreateQuoteForPlan, getPlanDefinition } from '../config/plans';
import {
  ClientQuote,
  QuoteStatus,
  QuoteEquipmentItem,
  QuoteLaborItem,
  InventoryItem,
  CrewRole,
  Client,
  ConferenceSessionItem,
  TermsAndCancellationPolicy,
  LaborBillingMode,
} from '../types';
import {
  buildDefaultConferenceSessions,
  buildDefaultTermsAndCancellationPolicy,
  deriveEventDaysRange,
  formatEquipmentScheduleSummary,
} from '../utils/conferenceSchedule';
import {
  extractZipFromText,
  lookupJurisdictionalTaxByZip,
  normalizeZipInput,
  POPULAR_CONVENTION_ZIP_PRESETS,
  TaxJurisdictionResult,
} from '../utils/jurisdictionalTax';
import {
  calculateQuoteLaborPayrollAnalysis,
  getEffectiveQuoteLaborRate,
  mergePayrollTaxConfig,
} from '../utils/payrollTax';
import { MeetingDiagramEditor } from './MeetingDiagramEditor';
import {
  FileText,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  Printer,
  DollarSign,
  Calendar,
  Layers,
  Users,
  ArrowRight,
  Receipt,
  Trash2,
  Edit2,
  X,
  ExternalLink,
  ChevronDown,
  Image as ImageIcon,
  Sparkles,
  Maximize2,
  Eye,
  FileSpreadsheet,
  Mail,
  History,
  Globe,
  FileSignature,
  Scale,
  Clock,
  DoorOpen,
  Copy,
  ShieldAlert,
  FileCheck2,
  Calculator,
  MapPin,
  Loader2,
  Check,
  Link2,
  ShieldCheck,
} from 'lucide-react';
import { EventDetailModal } from './EventDetailModal';
import { GoogleSheetsModal } from './GoogleSheetsModal';
import { GmailComposeModal, GmailComposePrefill } from './GmailComposeModal';
import { EntityAuditHistoryModal } from './EntityAuditHistoryModal';
import { RfpProposalModal } from './RfpProposalModal';
import { AdiProposalEquipmentModal } from './AdiProposalEquipmentModal';
import { ClientProposalStudioModal } from './ClientProposalStudioModal';
import { ClientApprovalLinkModal } from './ClientApprovalLinkModal';
import { escapeHtml, formatApprovalCountdown } from '../utils/approvalToken';

interface QuotesManagerProps {
  isCreateModalOpen: boolean;
  setIsCreateModalOpen: (open: boolean) => void;
  preselectedClient?: Client | null;
  onClearPreselectedClient?: () => void;
}

export const QuotesManager: React.FC<QuotesManagerProps> = ({
  isCreateModalOpen,
  setIsCreateModalOpen,
  preselectedClient,
  onClearPreselectedClient,
}) => {
  const {
    quotes,
    approvalLinks,
    inventory,
    staff,
    clients,
    settings,
    billingStatus,
    activeOrg,
    addQuote,
    updateQuote,
    deleteQuote,
    updateQuoteStatus,
    convertQuoteToActiveJob,
    createInvoiceFromQuote,
    setActiveQuoteForPrint,
    setSelectedQuoteForPull,
    setActiveTab,
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<string>('All');
  const [selectedQuoteForDetail, setSelectedQuoteForDetail] = useState<ClientQuote | null>(null);
  const [quoteActionError, setQuoteActionError] = useState<string | null>(null);
  const [pendingDeleteQuoteId, setPendingDeleteQuoteId] = useState<string | null>(null);

  const planTier = billingStatus?.planTier || activeOrg?.planTier || 'starter';
  const activeQuotesLimit =
    billingStatus?.activeQuotesLimit !== undefined
      ? billingStatus.activeQuotesLimit
      : activeOrg?.activeQuotesLimit;
  const quoteQuotaReached = !canCreateQuoteForPlan(planTier, quotes.length, activeQuotesLimit);

  // Google Workspace direct action state
  const [isSheetsModalOpen, setIsSheetsModalOpen] = useState(false);
  const [sheetsPreselectedQuoteId, setSheetsPreselectedQuoteId] = useState<string | undefined>(undefined);
  const [isGmailModalOpen, setIsGmailModalOpen] = useState(false);
  const [gmailPrefill, setGmailPrefill] = useState<GmailComposePrefill | null>(null);
  const [auditModalQuote, setAuditModalQuote] = useState<ClientQuote | null>(null);
  const [isRfpModalOpen, setIsRfpModalOpen] = useState(false);
  const [activeRfpQuote, setActiveRfpQuote] = useState<ClientQuote | null>(null);

  // ADI Global Equipment Integration & Pricing Modal state
  const [isAdiModalOpen, setIsAdiModalOpen] = useState(false);
  const [adiTargetQuote, setAdiTargetQuote] = useState<ClientQuote | null>(null);
  const [isAdiForBuilderDraft, setIsAdiForBuilderDraft] = useState(false);

  // Client Proposal, Gemini Rental Agreement & Approval Studio Modal state
  const [activeClientProposalQuote, setActiveClientProposalQuote] = useState<ClientQuote | null>(null);

  // Time-Limited Read-Only Client Approval Link Generator Modal state
  const [approvalLinkModalQuoteId, setApprovalLinkModalQuoteId] = useState<string | null>(null);
  const [generatedApprovalUrlsByLinkId, setGeneratedApprovalUrlsByLinkId] = useState<
    Record<string, string>
  >({});

  const approvalLinkModalQuote = useMemo(
    () =>
      approvalLinkModalQuoteId
        ? quotes.find((q) => q.id === approvalLinkModalQuoteId) || null
        : null,
    [approvalLinkModalQuoteId, quotes]
  );

  // Interactive Quote Builder State
  const [builderEventName, setBuilderEventName] = useState('Apex Technology Showcase 2026');
  const [builderClientId, setBuilderClientId] = useState<string>(clients[0]?.id || '');
  const [builderClientName, setBuilderClientName] = useState(clients[0]?.name || 'Sarah Jenkins');
  const [builderClientCompany, setBuilderClientCompany] = useState(clients[0]?.company || 'Apex Global');
  const [builderClientEmail, setBuilderClientEmail] = useState(clients[0]?.email || 's.jenkins@apexglobal.com');
  const [builderClientPhone, setBuilderClientPhone] = useState(clients[0]?.phone || '(415) 555-0182');
  const [builderVenueName, setBuilderVenueName] = useState('Moscone Center - Hall A');
  const [builderVenueAddress, setBuilderVenueAddress] = useState('747 Howard St, San Francisco, CA 94103');
  const [builderEventZip, setBuilderEventZip] = useState('94103');
  const [builderTaxJurisdiction, setBuilderTaxJurisdiction] = useState<TaxJurisdictionResult | null>(
    () => lookupJurisdictionalTaxByZip('94103')
  );
  const [isTaxExemptOverride, setIsTaxExemptOverride] = useState<boolean>(
    Boolean(clients[0]?.taxExempt)
  );
  const [isTaxLookupLoading, setIsTaxLookupLoading] = useState<boolean>(false);
  const [taxLookupError, setTaxLookupError] = useState<string | null>(null);
  const [isTaxCalculatorOpen, setIsTaxCalculatorOpen] = useState<boolean>(true);
  const taxLookupTokenRef = useRef<number>(0);

  const [builderLoadInDate, setBuilderLoadInDate] = useState('2026-10-18');
  const [builderShowStartDate, setBuilderShowStartDate] = useState('2026-10-19');
  const [builderShowEndDate, setBuilderShowEndDate] = useState('2026-10-20');
  const [builderStrikeDate, setBuilderStrikeDate] = useState('2026-10-20');

  const [builderEquipment, setBuilderEquipment] = useState<QuoteEquipmentItem[]>([]);
  const [builderLabor, setBuilderLabor] = useState<QuoteLaborItem[]>([]);
  const [builderSessions, setBuilderSessions] = useState<ConferenceSessionItem[]>(() =>
    buildDefaultConferenceSessions('2026-10-19', '2026-10-20', 'Moscone Center - Hall A')
  );
  const [builderTermsPolicy, setBuilderTermsPolicy] = useState<TermsAndCancellationPolicy>(() =>
    buildDefaultTermsAndCancellationPolicy(settings, {
      loadInDate: '2026-10-18',
      damageWaiverPercent: 6.0,
    })
  );
  const [activeManifestDayFilter, setActiveManifestDayFilter] = useState<string>('ALL');
  const [activeManifestRoomFilter, setActiveManifestRoomFilter] = useState<string>('ALL');

  const [builderLogisticsFee, setBuilderLogisticsFee] = useState<number>(650);
  const [builderDamageWaiverPercent, setBuilderDamageWaiverPercent] = useState<number>(6.0);
  const [builderTaxPercent, setBuilderTaxPercent] = useState<number>(() =>
    clients[0]?.taxExempt ? 0 : lookupJurisdictionalTaxByZip('94103')?.combinedRate ?? 8.625
  );
  const [builderDiscountPercent, setBuilderDiscountPercent] = useState<number>(0);
  const [builderClientNotes, setBuilderClientNotes] = useState('');
  const [builderInternalNotes, setBuilderInternalNotes] = useState('');

  const payrollConfig = useMemo(
    () => mergePayrollTaxConfig(settings.payrollTaxConfig),
    [settings.payrollTaxConfig]
  );
  const [laborBillingOverride, setLaborBillingOverride] = useState<'auto' | LaborBillingMode>('auto');
  const [standaloneMarkupPercent, setStandaloneMarkupPercent] = useState<number>(
    () => payrollConfig.standaloneLaborMarkupPercent
  );
  const [isStandaloneLaborTaxableOverride, setIsStandaloneLaborTaxableOverride] =
    useState<boolean>(false);

  const effectiveLaborBillingMode: LaborBillingMode =
    laborBillingOverride === 'auto'
      ? builderEquipment.length === 0
        ? 'labor-only'
        : 'bundled-with-gear'
      : laborBillingOverride;

  const [activeDiagramModalQuote, setActiveDiagramModalQuote] = useState<ClientQuote | null>(null);

  // Equipment Picker Modal Helper
  const [isGearPickerOpen, setIsGearPickerOpen] = useState(false);
  const [gearSearch, setGearSearch] = useState('');
  const [gearCategory, setGearCategory] = useState<string>('All');
  const [pickerDefaultDay, setPickerDefaultDay] = useState<string>('All Event Days');
  const [pickerDefaultRoom, setPickerDefaultRoom] = useState<string>('');
  const [pickerDefaultSessionId, setPickerDefaultSessionId] = useState<string>('');

  // Derive multi-day schedule buckets from Show Start Date -> Strike Date
  const eventDaysList = useMemo(
    () => deriveEventDaysRange(builderShowStartDate, builderStrikeDate || builderShowEndDate),
    [builderShowStartDate, builderShowEndDate, builderStrikeDate]
  );

  // Unique room names from conference sessions + equipment lines
  const availableConferenceRooms = useMemo(() => {
    const rooms = new Set<string>();
    builderSessions.forEach((s) => {
      if (s.roomName.trim()) rooms.add(s.roomName.trim());
    });
    builderEquipment.forEach((e) => {
      if (e.roomName?.trim()) rooms.add(e.roomName.trim());
    });
    if (rooms.size === 0) {
      rooms.add(`${builderVenueName || 'Main Venue'} — General Session`);
      rooms.add('Breakout Room 201');
      rooms.add('Breakout Room 202');
    }
    return Array.from(rooms);
  }, [builderSessions, builderEquipment, builderVenueName]);

  // Lookup and automatically apply local sales tax rate by 5-digit Event ZIP Code
  const applyJurisdictionalTaxForZip = async (rawZip: string, forceExempt?: boolean) => {
    const cleanZip = normalizeZipInput(rawZip);
    setBuilderEventZip(cleanZip);
    const exemptActive = forceExempt !== undefined ? forceExempt : isTaxExemptOverride;

    if (cleanZip.length !== 5) {
      if (cleanZip.length === 0) {
        setTaxLookupError(null);
      }
      return;
    }

    const requestToken = ++taxLookupTokenRef.current;
    const instant = lookupJurisdictionalTaxByZip(cleanZip);
    if (instant) {
      setBuilderTaxJurisdiction({ ...instant, taxExemptOverride: exemptActive });
      setBuilderTaxPercent(exemptActive ? 0 : instant.combinedRate);
      setTaxLookupError(null);
    }

    setIsTaxLookupLoading(true);
    try {
      const resp = await authFetch(`/api/tax/lookup?zip=${encodeURIComponent(cleanZip)}`);
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        if (taxLookupTokenRef.current === requestToken && !instant) {
          setTaxLookupError(body?.error || `No tax jurisdiction found for ZIP ${cleanZip}.`);
        }
        return;
      }
      const data = await resp.json();
      const resolved: TaxJurisdictionResult | undefined = data?.jurisdiction;
      if (resolved && taxLookupTokenRef.current === requestToken) {
        setBuilderTaxJurisdiction({ ...resolved, taxExemptOverride: exemptActive });
        setBuilderTaxPercent(exemptActive ? 0 : resolved.combinedRate);
        setTaxLookupError(null);
      }
    } catch {
      // Offline / deterministic local table already applied immediately above
    } finally {
      if (taxLookupTokenRef.current === requestToken) {
        setIsTaxLookupLoading(false);
      }
    }
  };

  // React to preselectedClient from CRM
  React.useEffect(() => {
    if (preselectedClient) {
      setBuilderClientId(preselectedClient.id);
      setBuilderClientName(preselectedClient.name);
      setBuilderClientCompany(preselectedClient.company);
      setBuilderClientEmail(preselectedClient.email);
      setBuilderClientPhone(preselectedClient.phone);
      const nextAddress = preselectedClient.address || '';
      setBuilderVenueAddress(nextAddress);
      const exempt = Boolean(preselectedClient.taxExempt);
      setIsTaxExemptOverride(exempt);
      const detectedZip = extractZipFromText(nextAddress) || builderEventZip || '94103';
      void applyJurisdictionalTaxForZip(detectedZip, exempt);
      setIsCreateModalOpen(true);
    }
  }, [preselectedClient, setIsCreateModalOpen]);

  // When client dropdown changes in builder
  const handleClientChange = (clientId: string) => {
    const found = clients.find((c) => c.id === clientId);
    if (found) {
      setBuilderClientId(found.id);
      setBuilderClientName(found.name);
      setBuilderClientCompany(found.company);
      setBuilderClientEmail(found.email);
      setBuilderClientPhone(found.phone);
      const nextAddress = found.address || '';
      setBuilderVenueAddress(nextAddress);
      const exempt = Boolean(found.taxExempt);
      setIsTaxExemptOverride(exempt);
      const detectedZip = extractZipFromText(nextAddress) || builderEventZip || '94103';
      void applyJurisdictionalTaxForZip(detectedZip, exempt);
    }
  };

  // Add equipment to quote (supports assigning to a specific day, room, and timed conference session)
  const handleAddEquipmentLine = (item: InventoryItem) => {
    const linkedSession = builderSessions.find((s) => s.id === pickerDefaultSessionId);
    const chosenDayLabel =
      linkedSession?.dayLabel ||
      (pickerDefaultDay && pickerDefaultDay !== 'All Event Days'
        ? pickerDefaultDay
        : activeManifestDayFilter !== 'ALL'
        ? activeManifestDayFilter
        : 'All Event Days');

    const matchedDayObj = eventDaysList.find((d) => d.dayLabel === chosenDayLabel);
    const scheduledDate = linkedSession?.date || matchedDayObj?.date;
    const chosenRoom =
      linkedSession?.roomName ||
      pickerDefaultRoom ||
      (activeManifestRoomFilter !== 'ALL' ? activeManifestRoomFilter : availableConferenceRooms[0] || 'Main Ballroom');
    const rentalDaysCount = chosenDayLabel === 'All Event Days' ? Math.max(1, eventDaysList.length) : 1;

    const newLine: QuoteEquipmentItem = {
      id: `qe-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      inventoryId: item.id,
      name: item.name,
      category: item.category,
      quantity: 1,
      days: rentalDaysCount,
      dayRate: item.dayRate,
      discountPercent: 0,
      total: item.dayRate * rentalDaysCount,
      eventDayLabel: chosenDayLabel,
      scheduledDate,
      roomName: chosenRoom,
      sessionName: linkedSession?.sessionName,
      sessionStartTime: linkedSession?.startTime,
      sessionEndTime: linkedSession?.endTime,
    };
    setBuilderEquipment((prev) => [...prev, newLine]);
  };

  // Break an existing multi-day equipment line into individual Day 1, Day 2, ... lines
  const handleSplitEquipmentLineAcrossDays = (lineIndex: number) => {
    const target = builderEquipment[lineIndex];
    if (!target) return;
    const daysToSplit = eventDaysList.length > 1 ? eventDaysList : deriveEventDaysRange(builderShowStartDate, builderShowEndDate);

    const splitLines: QuoteEquipmentItem[] = daysToSplit.map((dayBucket, dIdx) => {
      // Find first session on this day/room if available
      const matchingSession = builderSessions.find(
        (s) =>
          s.dayLabel === dayBucket.dayLabel &&
          (!target.roomName || s.roomName === target.roomName)
      );
      const lineTotal = Number(
        (target.quantity * 1 * target.dayRate * (1 - (target.discountPercent || 0) / 100)).toFixed(2)
      );
      return {
        ...target,
        id: `qe-${Date.now()}-${dIdx}-${Math.random().toString(36).slice(2, 5)}`,
        days: 1,
        total: lineTotal,
        eventDayLabel: dayBucket.dayLabel,
        scheduledDate: dayBucket.date,
        roomName: target.roomName || matchingSession?.roomName || availableConferenceRooms[0] || 'Main Ballroom',
        sessionName: target.sessionName || matchingSession?.sessionName || `${dayBucket.dayLabel} Session`,
        sessionStartTime: target.sessionStartTime || matchingSession?.startTime || '08:30',
        sessionEndTime: target.sessionEndTime || matchingSession?.endTime || '17:00',
      };
    });

    setBuilderEquipment((prev) => [
      ...prev.slice(0, lineIndex),
      ...splitLines,
      ...prev.slice(lineIndex + 1),
    ]);
  };

  // Break ALL multi-day equipment lines into day-by-day rows
  const handleSplitAllEquipmentByDay = () => {
    const daysToSplit = eventDaysList;
    if (daysToSplit.length <= 1) return;
    const expanded: QuoteEquipmentItem[] = [];
    builderEquipment.forEach((item) => {
      if (!item.eventDayLabel || item.eventDayLabel === 'All Event Days') {
        daysToSplit.forEach((dayBucket, dIdx) => {
          const matchingSession = builderSessions.find(
            (s) =>
              s.dayLabel === dayBucket.dayLabel &&
              (!item.roomName || s.roomName === item.roomName)
          );
          const lineTotal = Number(
            (item.quantity * 1 * item.dayRate * (1 - (item.discountPercent || 0) / 100)).toFixed(2)
          );
          expanded.push({
            ...item,
            id: `qe-${Date.now()}-${dIdx}-${Math.random().toString(36).slice(2, 6)}`,
            days: 1,
            total: lineTotal,
            eventDayLabel: dayBucket.dayLabel,
            scheduledDate: dayBucket.date,
            roomName: item.roomName || matchingSession?.roomName || availableConferenceRooms[0] || 'Main Ballroom',
            sessionName: item.sessionName || matchingSession?.sessionName || `${dayBucket.dayLabel} General Session`,
            sessionStartTime: item.sessionStartTime || matchingSession?.startTime || '08:30',
            sessionEndTime: item.sessionEndTime || matchingSession?.endTime || '17:00',
          });
        });
      } else {
        expanded.push(item);
      }
    });
    setBuilderEquipment(expanded);
  };

  // Add a new conference room & timed session
  const handleAddConferenceSession = () => {
    const defaultDay = eventDaysList[0] || { dayLabel: 'Day 1', date: builderShowStartDate };
    const newSession: ConferenceSessionItem = {
      id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      dayLabel: defaultDay.dayLabel,
      date: defaultDay.date,
      roomName: `Breakout Room ${200 + builderSessions.length + 1}`,
      sessionName: `Conference Session ${builderSessions.length + 1}`,
      startTime: '09:00',
      endTime: '12:00',
      roomSetup: 'Theater / Classroom (150 pax)',
      avNotes: 'Projection / LED display, wireless podium + lavalier kit',
    };
    setBuilderSessions((prev) => [...prev, newSession]);
  };

  // Automatically synchronize labor line billing rates when switching between Standalone (Labor-Only) and Bundled With Gear
  React.useEffect(() => {
    setBuilderLabor((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next = prev.map((line) => {
        const matchedStaff = staff.find((m) => m.id === line.staffId);
        const base =
          line.baseRate ??
          (line.rateType === 'Hourly' ? matchedStaff?.hourlyRate : matchedStaff?.dayRate) ??
          line.rate;
        const targetRate = getEffectiveQuoteLaborRate(
          base,
          effectiveLaborBillingMode,
          standaloneMarkupPercent
        );
        const qty = Math.max(1, line.quantity || 1);
        const targetTotal = Math.round((targetRate * (line.daysOrHours || 0) * qty + Number.EPSILON) * 100) / 100;
        if (
          line.billingMode !== effectiveLaborBillingMode ||
          line.baseRate !== base ||
          Math.abs(line.rate - targetRate) > 0.01 ||
          Math.abs(line.total - targetTotal) > 0.01
        ) {
          changed = true;
          return {
            ...line,
            baseRate: base,
            billingMode: effectiveLaborBillingMode,
            rate: targetRate,
            total: targetTotal,
          };
        }
        return line;
      });
      return changed ? next : prev;
    });
  }, [effectiveLaborBillingMode, standaloneMarkupPercent, staff]);

  // Add labor line to quote
  const handleAddLaborLine = () => {
    const defaultStaff = staff[0];
    const baseRate = defaultStaff?.dayRate || 750;
    const daysOrHours = Math.max(1, eventDaysList.length);
    const effectiveRate = getEffectiveQuoteLaborRate(
      baseRate,
      effectiveLaborBillingMode,
      standaloneMarkupPercent
    );
    const newLine: QuoteLaborItem = {
      id: `ql-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      staffId: defaultStaff?.id,
      staffName: defaultStaff?.name,
      role: defaultStaff?.role || 'A1 Audio Lead',
      callType:
        effectiveLaborBillingMode === 'labor-only'
          ? 'Standalone Production Labor Call'
          : 'Load In + Show Operator',
      daysOrHours,
      rateType: 'Day Rate',
      baseRate,
      billingMode: effectiveLaborBillingMode,
      rate: effectiveRate,
      quantity: 1,
      total: Math.round((effectiveRate * daysOrHours + Number.EPSILON) * 100) / 100,
      eventDayLabel: 'All Event Days',
      roomName: availableConferenceRooms[0] || 'Main Ballroom',
    };
    setBuilderLabor([...builderLabor, newLine]);
  };

  // Financial & 2026 Payroll Tax calculations
  const equipmentSubtotal = builderEquipment.reduce((sum, item) => sum + item.total, 0);
  const laborSubtotal = builderLabor.reduce((sum, item) => sum + item.total, 0);
  const damageWaiverAmount = (equipmentSubtotal * builderDamageWaiverPercent) / 100;

  const laborPayrollAnalysis = useMemo(
    () =>
      calculateQuoteLaborPayrollAnalysis(
        builderLabor,
        staff,
        builderEquipment.length,
        effectiveLaborBillingMode,
        standaloneMarkupPercent,
        payrollConfig
      ),
    [
      builderLabor,
      staff,
      builderEquipment.length,
      effectiveLaborBillingMode,
      standaloneMarkupPercent,
      payrollConfig,
    ]
  );

  // Separately stated labor sold without gear is non-taxable for sales tax unless explicit taxable service override is set
  const taxableBasis =
    effectiveLaborBillingMode === 'labor-only' && equipmentSubtotal === 0
      ? isStandaloneLaborTaxableOverride
        ? laborSubtotal
        : 0
      : equipmentSubtotal +
        damageWaiverAmount +
        (isStandaloneLaborTaxableOverride ? laborSubtotal : 0);

  const taxAmount = isTaxExemptOverride ? 0 : (taxableBasis * builderTaxPercent) / 100;
  const totalAmount =
    equipmentSubtotal +
    laborSubtotal +
    builderLogisticsFee +
    damageWaiverAmount +
    taxAmount -
    (equipmentSubtotal * builderDiscountPercent) / 100;

  const estimatedLaborCost = laborPayrollAnalysis.totalBurdenedEmployerLaborCost;
  const estimatedGrossMargin =
    totalAmount > 0 ? Math.round(((totalAmount - estimatedLaborCost) / totalAmount) * 100) : 0;

  const handleSaveQuote = (status: QuoteStatus = 'Draft'): string => {
    setQuoteActionError(null);
    try {
      const newQuoteId = addQuote({
        clientId: builderClientId,
        clientName: builderClientName,
        clientCompany: builderClientCompany,
        clientEmail: builderClientEmail,
        clientPhone: builderClientPhone,
        eventName: builderEventName,
        venueName: builderVenueName,
        venueAddress: builderVenueAddress,
        eventZipCode: builderEventZip || undefined,
        taxJurisdiction: builderTaxJurisdiction
          ? { ...builderTaxJurisdiction, taxExemptOverride: isTaxExemptOverride }
          : undefined,
        loadInDate: builderLoadInDate,
        showStartDate: builderShowStartDate,
        showEndDate: builderShowEndDate,
        strikeDate: builderStrikeDate,
        equipmentItems: builderEquipment,
        laborItems: builderLabor,
        conferenceSessions: builderSessions,
        termsAndCancellationPolicy: builderTermsPolicy,
        logisticsFee: builderLogisticsFee,
        damageWaiverPercent: builderDamageWaiverPercent,
        taxPercent: builderTaxPercent,
        clientDiscountPercent: builderDiscountPercent,
        equipmentSubtotal,
        laborSubtotal,
        damageWaiverAmount,
        taxAmount,
        totalAmount,
        estimatedLaborCost,
        laborBillingMode: effectiveLaborBillingMode,
        standaloneLaborMarkupPercent: standaloneMarkupPercent,
        laborEmployerBurdenAmount: laborPayrollAnalysis.payrollSummary.totalEmployerPayrollLoad,
        laborEmployeeWithholdingAmount:
          laborPayrollAnalysis.payrollSummary.totalEmployeeWithholding,
        payrollTaxSnapshot: laborPayrollAnalysis.payrollSummary,
        status,
        termsAccepted: status === 'Approved',
        clientNotes: builderClientNotes,
        internalNotes: builderInternalNotes,
        createdAt: new Date().toISOString().split('T')[0],
        validUntil: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
      });

      setIsCreateModalOpen(false);
      if (onClearPreselectedClient) onClearPreselectedClient();
      return newQuoteId;
    } catch (err: any) {
      setQuoteActionError(err?.message || 'Unable to create quote.');
      return '';
    }
  };

  const filteredQuotes = quotes.filter((q) => {
    const matchesSearch =
      q.quoteNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      q.eventName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      q.clientCompany.toLowerCase().includes(searchQuery.toLowerCase()) ||
      q.clientName.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesStatus = selectedStatus === 'All' || q.status === selectedStatus;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Client Proposals & Production Quotes
            </h1>
            {activeQuotesLimit !== null && activeQuotesLimit !== undefined && (
              <span
                className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold border ${
                  quoteQuotaReached
                    ? 'bg-rose-950/70 border-rose-700 text-rose-300'
                    : 'bg-neutral-900 border-neutral-700 text-neutral-300'
                }`}
              >
                {getPlanDefinition(planTier).name}: {quotes.length} / {activeQuotesLimit} quotes
              </span>
            )}
          </div>
          <p className="text-xs text-neutral-400 mt-1">
            Build itemized multi-day proposals, check inventory availability, book crew, and convert to invoices
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            onClick={() => {
              setActiveRfpQuote(null);
              setIsRfpModalOpen(true);
            }}
            title="Upload an RFP PDF or scope and generate a 7-section Gemini AI proposal"
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-amber-300 bg-amber-400/10 hover:bg-amber-400/20 rounded-lg border border-amber-400/40 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>AI RFP Proposal</span>
          </button>
          <button
            onClick={() => {
              setSheetsPreselectedQuoteId(undefined);
              setIsSheetsModalOpen(true);
            }}
            title="Export Proposals to Google Sheets"
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-neutral-300 bg-neutral-800 hover:bg-neutral-700 hover:text-emerald-300 rounded-lg border border-neutral-700 transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span>Sync Sheets</span>
          </button>
          <button
            onClick={() => {
              setQuoteActionError(null);
              if (quoteQuotaReached) {
                setQuoteActionError(
                  `Active quote limit reached (${activeQuotesLimit} quotes on ${getPlanDefinition(planTier).name} plan). Upgrade in Settings > Billing to unlock unlimited proposals.`
                );
                return;
              }
              if (builderEquipment.length === 0 && inventory.length > 0) {
                handleAddEquipmentLine(inventory[0]);
                if (inventory[1]) handleAddEquipmentLine(inventory[1]);
                handleAddLaborLine();
              }
              setIsCreateModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Quote</span>
          </button>
        </div>
      </div>

      {quoteActionError && (
        <div className="p-3.5 bg-rose-950/60 border border-rose-800/80 rounded-xl flex items-center justify-between gap-3 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{quoteActionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setQuoteActionError(null)}
            className="text-rose-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-xl flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            placeholder="Search by quote #, event, client..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400 transition-colors"
          />
        </div>

        <div className="flex items-center gap-1 self-start sm:self-auto overflow-x-auto">
          {['All', 'Draft', 'Sent', 'Approved', 'Completed'].map((st) => (
            <button
              key={st}
              onClick={() => setSelectedStatus(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                selectedStatus === st
                  ? 'bg-neutral-800 text-amber-400 border border-neutral-700'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Master Quotes Table */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-950/70 border-b border-neutral-800 text-neutral-400 font-semibold uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Quote & Event</th>
                <th className="py-3 px-4">Client & Venue</th>
                <th className="py-3 px-4">Event Dates</th>
                <th className="py-3 px-4 text-center">Manifest</th>
                <th className="py-3 px-4 text-right">Total Value</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/70 text-neutral-200">
              {filteredQuotes.map((quote) => {
                const isApproved = quote.status === 'Approved';
                const isSent = quote.status === 'Sent';
                const hasInvoice = !!quote.convertedToInvoiceId;

                return (
                  <tr key={quote.id} className="hover:bg-neutral-800/30 transition-colors">
                    {/* Quote & Event */}
                    <td className="py-3.5 px-4 max-w-xs">
                      <div
                        onClick={() => setSelectedQuoteForDetail(quote)}
                        className="cursor-pointer group"
                        title="Click to view full event production details"
                      >
                        <div className="font-bold text-white flex items-center gap-1.5 group-hover:text-amber-400 transition-colors">
                          <span>{quote.quoteNumber}</span>
                          <span className="text-[10px] text-amber-400 opacity-0 group-hover:opacity-100 transition-opacity">Details →</span>
                        </div>
                        <div className="text-xs text-neutral-300 font-medium truncate mt-0.5 group-hover:text-amber-200 transition-colors">
                          {quote.eventName}
                        </div>
                      </div>
                      {(quote.meetingDiagram?.drawioXml || quote.meetingDiagram?.drawioSvgDataUrl || (quote.meetingDiagram?.elements?.length ?? 0) > 0) && (
                        <button
                          type="button"
                          onClick={() => setActiveDiagramModalQuote(quote)}
                          className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-950 border border-neutral-800 hover:border-amber-400 text-amber-400 mt-1 mr-1.5 cursor-pointer transition-colors"
                          title="Click to view/edit Draw.io stage layout diagram"
                        >
                          <ImageIcon className="w-3 h-3 text-amber-400" />
                          <span>
                            {quote.meetingDiagram?.drawioXml
                              ? quote.meetingDiagram.diagramTitle || 'Draw.io Stage Plot'
                              : `Diagram (${quote.meetingDiagram?.elements.length || 0} AV items)`}
                          </span>
                        </button>
                      )}
                      {quote.rfpProposal && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveRfpQuote(quote);
                            setIsRfpModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-950 border border-neutral-800 hover:border-amber-400 text-amber-300 mt-1 cursor-pointer transition-colors"
                          title="Open 7-Section AI RFP Proposal Studio"
                        >
                          <Sparkles className="w-3 h-3 text-amber-400" />
                          <span>RFP: {quote.rfpProposal.extractedRfp.rfpNumber}</span>
                        </button>
                      )}
                    </td>

                    {/* Client & Venue */}
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-semibold text-white">{quote.clientCompany || quote.clientName}</div>
                      <div className="text-[11px] text-neutral-400 truncate max-w-[200px]">
                        {quote.venueName}
                      </div>
                    </td>

                    {/* Event Dates */}
                    <td className="py-3.5 px-4 whitespace-nowrap font-mono text-[11px] text-neutral-300">
                      <div>Show: {quote.showStartDate}</div>
                      <div className="text-neutral-500">In: {quote.loadInDate}</div>
                    </td>

                    {/* Manifest */}
                    <td className="py-3.5 px-4 text-center whitespace-nowrap font-mono text-[11px] text-neutral-400">
                      {quote.equipmentItems.length} gear · {quote.laborItems.length} crew
                    </td>

                    {/* Total Value */}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap font-mono font-bold text-white tabular-nums">
                      ${quote.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>

                    {/* Status */}
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[11px] font-mono ${
                          isApproved
                            ? 'bg-emerald-950 text-emerald-400 border border-emerald-800/80'
                            : isSent
                            ? 'bg-amber-950 text-amber-300 border border-amber-800/80'
                            : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                        }`}
                      >
                        {quote.status}
                      </span>
                      {(() => {
                        const latestLink =
                          approvalLinks.find((l) => l.quoteId === quote.id) ||
                          (quote.activeApprovalLink
                            ? {
                                id: quote.activeApprovalLink.linkId,
                                expiresAt: quote.activeApprovalLink.expiresAt,
                                revoked: quote.activeApprovalLink.revoked,
                                signedAt: quote.contractSignature?.signedAt,
                              }
                            : null);
                        if (!latestLink) return null;
                        if (latestLink.signedAt || quote.contractSignature) {
                          return (
                            <div className="text-[10px] font-mono text-emerald-400 mt-1">
                              E-Signed
                            </div>
                          );
                        }
                        if (latestLink.revoked) {
                          return (
                            <div className="text-[10px] font-mono text-rose-400 mt-1">
                              Link revoked
                            </div>
                          );
                        }
                        const cd = formatApprovalCountdown(latestLink.expiresAt);
                        return (
                          <div
                            className={`text-[10px] font-mono tabular-nums mt-1 ${
                              cd.expired ? 'text-rose-400' : 'text-amber-300'
                            }`}
                          >
                            {cd.expired ? 'Link expired' : `Link · ${cd.label}`}
                          </div>
                        );
                      })()}
                    </td>

                    {/* Actions */}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* Client Approval Time-Limited Link Generator */}
                        <button
                          onClick={() => setApprovalLinkModalQuoteId(quote.id)}
                          title="Generate Time-Limited Read-Only Client Approval Link"
                          className={`px-2 py-1 rounded text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap border ${
                            quote.contractSignature
                              ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300 hover:bg-emerald-900/60'
                              : 'bg-neutral-800 hover:bg-neutral-700 border-neutral-700 text-amber-300'
                          }`}
                        >
                          <Link2 className="w-3 h-3" />
                          <span>Client Link</span>
                        </button>

                        {/* Event Details Comprehensive Modal */}
                        <button
                          onClick={() => setSelectedQuoteForDetail(quote)}
                          title="View Event & Production Details"
                          className="p-1.5 text-neutral-400 hover:text-amber-400 hover:bg-neutral-800 rounded transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        {/* Audit Trail & Change History */}
                        <button
                          onClick={() => setAuditModalQuote(quote)}
                          title="View Quote Audit Trail & Change History"
                          className="p-1.5 text-neutral-400 hover:text-amber-400 hover:bg-neutral-800 rounded transition-colors cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                        </button>

                        {/* Meeting Diagram & Stage Layout */}
                        <button
                          onClick={() => setActiveDiagramModalQuote(quote)}
                          title="View / Edit Meeting Diagram & Stage Layout"
                          className={`p-1.5 rounded transition-colors cursor-pointer ${
                            quote.meetingDiagram
                              ? 'text-amber-400 hover:text-amber-300 hover:bg-neutral-800'
                              : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
                          }`}
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                        </button>

                        {/* Proposal PDF View */}
                        <button
                          onClick={() => setActiveQuoteForPrint(quote)}
                          title="Print / Export Client Proposal"
                          className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition-colors cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>

                        {/* Export Quote to Google Sheets */}
                        <button
                          onClick={() => {
                            setSheetsPreselectedQuoteId(quote.id);
                            setIsSheetsModalOpen(true);
                          }}
                          title="Export Quote to Google Sheets"
                          className="p-1.5 text-neutral-400 hover:text-emerald-400 hover:bg-neutral-800 rounded transition-colors cursor-pointer"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                        </button>

                        {/* Email Proposal via Gmail */}
                        <button
                          onClick={() => {
                            setGmailPrefill({
                              templateType: 'quote',
                              quoteId: quote.id,
                              to: quote.clientEmail,
                            });
                            setIsGmailModalOpen(true);
                          }}
                          title="Email Proposal to Client via Gmail"
                          className="p-1.5 text-neutral-400 hover:text-red-400 hover:bg-neutral-800 rounded transition-colors cursor-pointer"
                        >
                          <Mail className="w-3.5 h-3.5" />
                        </button>

                        {/* Convert to Active Job (reserves gear & books crew) */}
                        {!isApproved && (
                          <button
                            onClick={() => convertQuoteToActiveJob(quote.id)}
                            title="Accept & Hold Fleet/Crew"
                            className="px-2 py-1 text-xs font-semibold bg-emerald-950 hover:bg-emerald-900 text-emerald-300 border border-emerald-800/80 rounded transition-colors cursor-pointer"
                          >
                            Approve
                          </button>
                        )}

                        {/* Convert to Invoice */}
                        {isApproved && !hasInvoice && (
                          <button
                            onClick={() => {
                              createInvoiceFromQuote(quote.id);
                              setActiveTab('invoices');
                            }}
                            title="Generate Formal Invoice"
                            className="px-2 py-1 text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-neutral-950 rounded transition-colors cursor-pointer"
                          >
                            Invoice
                          </button>
                        )}

                        {hasInvoice && (
                          <button
                            onClick={() => setActiveTab('invoices')}
                            className="text-[11px] text-amber-400 hover:underline font-mono"
                          >
                            Invoiced →
                          </button>
                        )}

                        {/* Pull Sheet */}
                        {isApproved && (
                          <button
                            onClick={() => {
                              setSelectedQuoteForPull(quote);
                              setActiveTab('pullsheet');
                            }}
                            title="Warehouse Pull Sheet"
                            className="p-1.5 text-neutral-400 hover:text-amber-400 hover:bg-neutral-800 rounded transition-colors cursor-pointer"
                          >
                            <Layers className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {/* Delete Quote */}
                        {pendingDeleteQuoteId === quote.id ? (
                          <div className="inline-flex items-center gap-1 bg-rose-950/70 border border-rose-800 rounded px-1.5 py-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                deleteQuote(quote.id);
                                setPendingDeleteQuoteId(null);
                              }}
                              className="text-[10px] font-bold text-rose-300 hover:text-white cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteQuoteId(null)}
                              className="text-[10px] text-neutral-400 hover:text-white cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setPendingDeleteQuoteId(quote.id)}
                            className="p-1.5 text-neutral-400 hover:text-rose-400 hover:bg-neutral-800 rounded transition-colors cursor-pointer"
                            title={`Delete quote ${quote.quoteNumber}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredQuotes.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-neutral-400">
                    <FileText className="w-8 h-8 mx-auto mb-2 text-neutral-600" />
                    <p className="text-sm font-medium">No quotes found</p>
                    <p className="text-xs text-neutral-500 mt-1">Build a new proposal using the button above</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* FULL QUOTE BUILDER MODAL */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-5xl w-full p-6 space-y-6 shadow-2xl my-auto">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-4">
              <div>
                <h2 className="text-lg font-bold text-white">Create Seamless Production Quote</h2>
                <p className="text-xs text-neutral-400">
                  Configure multi-day equipment manifests, conference room &amp; session breakdowns, crew leads, and cancellation policy terms
                </p>
              </div>
              <button
                onClick={() => {
                  setIsCreateModalOpen(false);
                  if (onClearPreselectedClient) onClearPreselectedClient();
                }}
                className="text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Step 1: Event & Client Specs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 bg-neutral-950/60 border border-neutral-800 rounded-xl text-xs">
              <div className="sm:col-span-2">
                <label className="block text-neutral-400 mb-1 font-medium">Production Title *</label>
                <input
                  type="text"
                  required
                  value={builderEventName}
                  onChange={(e) => setBuilderEventName(e.target.value)}
                  placeholder="e.g. Apex Global Tech Summit 2026"
                  className="w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-white font-semibold focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-neutral-400 mb-1 font-medium">Select Client (CRM) *</label>
                <select
                  value={builderClientId}
                  onChange={(e) => handleClientChange(e.target.value)}
                  className="w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-white focus:outline-none focus:border-amber-400"
                >
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.company} ({c.name})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-neutral-400 mb-1">Venue Name</label>
                <input
                  type="text"
                  value={builderVenueName}
                  onChange={(e) => setBuilderVenueName(e.target.value)}
                  placeholder="Moscone Center South Hall A"
                  className="w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-neutral-400 mb-1">Load-In Date</label>
                <input
                  type="date"
                  value={builderLoadInDate}
                  onChange={(e) => setBuilderLoadInDate(e.target.value)}
                  className="w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-white font-mono focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-neutral-400 mb-1">Show Start &amp; Strike ({eventDaysList.length} Days)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={builderShowStartDate}
                    onChange={(e) => setBuilderShowStartDate(e.target.value)}
                    className="w-full px-2 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-white font-mono focus:outline-none focus:border-amber-400"
                  />
                  <span className="text-neutral-500">to</span>
                  <input
                    type="date"
                    value={builderStrikeDate}
                    onChange={(e) => setBuilderStrikeDate(e.target.value)}
                    className="w-full px-2 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-white font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-neutral-400 mb-1">Venue Street Address</label>
                <input
                  type="text"
                  value={builderVenueAddress}
                  onChange={(e) => {
                    const addr = e.target.value;
                    setBuilderVenueAddress(addr);
                    const extractedZip = extractZipFromText(addr);
                    if (extractedZip && extractedZip !== builderEventZip) {
                      void applyJurisdictionalTaxForZip(extractedZip);
                    }
                  }}
                  placeholder="e.g. 747 Howard St, San Francisco, CA 94103"
                  className="w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-neutral-400 font-medium flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-amber-400" />
                    <span>Event ZIP Code (Auto-Tax)</span>
                  </label>
                  {builderTaxJurisdiction && (
                    <span className="font-mono text-[10px] text-amber-400 tabular-nums">
                      {builderTaxJurisdiction.city}, {builderTaxJurisdiction.stateCode} ·{' '}
                      {isTaxExemptOverride ? '0.000% (Exempt)' : `${builderTaxPercent}%`}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={5}
                    value={builderEventZip}
                    onChange={(e) => {
                      const nextZip = normalizeZipInput(e.target.value);
                      setBuilderEventZip(nextZip);
                      if (nextZip.length === 5) {
                        void applyJurisdictionalTaxForZip(nextZip);
                      }
                    }}
                    placeholder="94103"
                    className="w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-white font-mono tracking-wider focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setIsTaxCalculatorOpen(true);
                      if (builderEventZip.length === 5) {
                        void applyJurisdictionalTaxForZip(builderEventZip);
                      }
                    }}
                    title="Open Jurisdictional Sales Tax Calculator"
                    className="px-2.5 py-2 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-lg text-amber-400 cursor-pointer shrink-0 whitespace-nowrap flex items-center gap-1"
                  >
                    {isTaxLookupLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Calculator className="w-3.5 h-3.5" />
                    )}
                    <span className="text-[11px] font-semibold">Tax</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Step 2: Conference Rooms & Timed Sessions Schedule */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-emerald-400" />
                  <div>
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                      Conference Rooms &amp; Timed Sessions Breakdown ({builderSessions.length} sessions)
                    </h3>
                    <p className="text-[11px] text-neutral-400">
                      Break down plenary halls, breakout rooms, and timed sessions across conference days
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setBuilderSessions(
                        buildDefaultConferenceSessions(
                          builderShowStartDate,
                          builderStrikeDate,
                          builderVenueName
                        )
                      )
                    }
                    className="px-2.5 py-1 text-[11px] font-semibold bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg border border-neutral-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Load Conference Template
                  </button>
                  <button
                    type="button"
                    onClick={handleAddConferenceSession}
                    className="px-3 py-1 text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 rounded-lg border border-emerald-500/40 transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Room &amp; Timed Session</span>
                  </button>
                </div>
              </div>

              <div className="bg-neutral-950/70 border border-neutral-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-900/90 text-neutral-400 font-semibold border-b border-neutral-800">
                    <tr>
                      <th className="py-2.5 px-3">Day &amp; Date</th>
                      <th className="py-2.5 px-3">Room / Conference Space</th>
                      <th className="py-2.5 px-3">Session Title</th>
                      <th className="py-2.5 px-3">Start – End Time</th>
                      <th className="py-2.5 px-3">Room Setup &amp; AV Notes</th>
                      <th className="py-2.5 px-3 text-center">Del</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800/60 text-neutral-200">
                    {builderSessions.map((session, sIdx) => (
                      <tr key={session.id}>
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-1.5">
                            <select
                              value={session.dayLabel}
                              onChange={(e) => {
                                const nextDay = e.target.value;
                                const matchDate = eventDaysList.find((d) => d.dayLabel === nextDay);
                                const updated = [...builderSessions];
                                updated[sIdx] = {
                                  ...updated[sIdx],
                                  dayLabel: nextDay,
                                  date: matchDate ? matchDate.date : updated[sIdx].date,
                                };
                                setBuilderSessions(updated);
                              }}
                              className="h-8 px-2 bg-neutral-900 border border-neutral-700 rounded-md text-xs text-amber-300 font-mono focus:outline-none focus:border-amber-400"
                            >
                              {eventDaysList.map((d) => (
                                <option key={d.dayLabel} value={d.dayLabel}>
                                  {d.dayLabel}
                                </option>
                              ))}
                            </select>
                            <input
                              type="date"
                              value={session.date}
                              onChange={(e) => {
                                const updated = [...builderSessions];
                                updated[sIdx] = { ...updated[sIdx], date: e.target.value };
                                setBuilderSessions(updated);
                              }}
                              className="h-8 px-2 bg-neutral-900 border border-neutral-700 rounded-md text-[11px] text-white font-mono focus:outline-none focus:border-amber-400"
                            />
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={session.roomName}
                            onChange={(e) => {
                              const updated = [...builderSessions];
                              updated[sIdx] = { ...updated[sIdx], roomName: e.target.value };
                              setBuilderSessions(updated);
                            }}
                            placeholder="Grand Ballroom A"
                            className="w-full min-w-[140px] h-8 px-2.5 bg-neutral-900 border border-neutral-700 rounded-md text-xs text-white font-medium focus:outline-none focus:border-amber-400"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={session.sessionName}
                            onChange={(e) => {
                              const updated = [...builderSessions];
                              updated[sIdx] = { ...updated[sIdx], sessionName: e.target.value };
                              setBuilderSessions(updated);
                            }}
                            placeholder="Opening Keynote & Plenary"
                            className="w-full min-w-[160px] h-8 px-2.5 bg-neutral-900 border border-neutral-700 rounded-md text-xs text-white focus:outline-none focus:border-amber-400"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-1 font-mono">
                            <input
                              type="time"
                              value={session.startTime}
                              onChange={(e) => {
                                const updated = [...builderSessions];
                                updated[sIdx] = { ...updated[sIdx], startTime: e.target.value };
                                setBuilderSessions(updated);
                              }}
                              className="h-8 px-1.5 bg-neutral-900 border border-neutral-700 rounded-md text-[11px] text-white font-mono focus:outline-none focus:border-amber-400"
                            />
                            <span className="text-neutral-500">–</span>
                            <input
                              type="time"
                              value={session.endTime}
                              onChange={(e) => {
                                const updated = [...builderSessions];
                                updated[sIdx] = { ...updated[sIdx], endTime: e.target.value };
                                setBuilderSessions(updated);
                              }}
                              className="h-8 px-1.5 bg-neutral-900 border border-neutral-700 rounded-md text-[11px] text-white font-mono focus:outline-none focus:border-amber-400"
                            />
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-1.5">
                            <select
                              value={session.roomSetup || 'Theater'}
                              onChange={(e) => {
                                const updated = [...builderSessions];
                                updated[sIdx] = { ...updated[sIdx], roomSetup: e.target.value };
                                setBuilderSessions(updated);
                              }}
                              className="h-8 px-2 bg-neutral-900 border border-neutral-700 rounded-md text-[11px] text-neutral-300 focus:outline-none focus:border-amber-400"
                            >
                              <option value="Theater">Theater</option>
                              <option value="Classroom">Classroom</option>
                              <option value="Banquet Rounds">Banquet Rounds</option>
                              <option value="Boardroom">Boardroom</option>
                              <option value="Hollow Square">Hollow Square</option>
                              <option value="Arena / Plenary">Arena / Plenary</option>
                            </select>
                            <input
                              type="text"
                              value={session.avNotes || ''}
                              onChange={(e) => {
                                const updated = [...builderSessions];
                                updated[sIdx] = { ...updated[sIdx], avNotes: e.target.value };
                                setBuilderSessions(updated);
                              }}
                              placeholder="IMAG, 4 wireless lavs..."
                              className="w-full min-w-[130px] h-8 px-2 bg-neutral-900 border border-neutral-700 rounded-md text-[11px] text-neutral-300 focus:outline-none focus:border-amber-400"
                            />
                          </div>
                        </td>
                        <td className="py-2 px-3 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              setBuilderSessions(builderSessions.filter((_, i) => i !== sIdx))
                            }
                            className="p-1.5 text-neutral-500 hover:text-rose-400 cursor-pointer rounded hover:bg-neutral-800 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {builderSessions.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-5 text-center text-neutral-500">
                          No conference rooms or timed sessions added yet. Click &quot;Add Room &amp; Timed Session&quot; to build the conference schedule.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Step 3: Multi-Day & Room-Segmented Equipment Manifest */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-amber-400" />
                  <div>
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                      Multi-Day Equipment &amp; Integration Manifest ({builderEquipment.length} items)
                    </h3>
                    <p className="text-[11px] text-neutral-400">
                      Assign gear to specific conference days, rooms, and timed sessions—or break multi-day items into daily schedules
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSplitAllEquipmentByDay}
                    title="Break any multi-day equipment line item into separate Day 1, Day 2, Day 3 rows"
                    className="px-3 py-1 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-emerald-300 rounded-lg border border-emerald-500/30 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Clock className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Break Multi-Day Gear Into Daily Lines</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAdiForBuilderDraft(true);
                      setAdiTargetQuote(null);
                      setIsAdiModalOpen(true);
                    }}
                    className="px-3 py-1 text-xs font-bold bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 rounded-lg border border-amber-400/40 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Globe className="w-3.5 h-3.5 text-amber-400" />
                    <span>Add &amp; Price via ADI Global</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsGearPickerOpen(true)}
                    className="px-3 py-1 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-amber-400 rounded-lg border border-neutral-700 transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Equipment From Inventory</span>
                  </button>
                </div>
              </div>

              {/* Multi-Day & Room Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-neutral-950/60 border border-neutral-800 rounded-xl px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-mono uppercase text-neutral-400 mr-1">
                    Filter by Day:
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveManifestDayFilter('ALL')}
                    className={`px-2.5 py-1 rounded text-[11px] font-mono font-semibold cursor-pointer ${
                      activeManifestDayFilter === 'ALL'
                        ? 'bg-amber-400 text-neutral-950'
                        : 'bg-neutral-900 text-neutral-300 hover:text-white border border-neutral-800'
                    }`}
                  >
                    All Event Days ({builderEquipment.length})
                  </button>
                  {eventDaysList.map((d) => {
                    const countForDay = builderEquipment.filter(
                      (eq) => eq.eventDayLabel === d.dayLabel || eq.eventDayLabel === 'All Event Days'
                    ).length;
                    return (
                      <button
                        key={d.dayLabel}
                        type="button"
                        onClick={() => setActiveManifestDayFilter(d.dayLabel)}
                        className={`px-2.5 py-1 rounded text-[11px] font-mono font-semibold cursor-pointer ${
                          activeManifestDayFilter === d.dayLabel
                            ? 'bg-amber-400 text-neutral-950'
                            : 'bg-neutral-900 text-neutral-300 hover:text-white border border-neutral-800'
                        }`}
                      >
                        {d.dayLabel} · {d.date} ({countForDay})
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono uppercase text-neutral-400">Room:</span>
                  <select
                    value={activeManifestRoomFilter}
                    onChange={(e) => setActiveManifestRoomFilter(e.target.value)}
                    className="h-7 px-2 bg-neutral-900 border border-neutral-700 rounded text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value="ALL">All Rooms ({availableConferenceRooms.length})</option>
                    {availableConferenceRooms.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="bg-neutral-950/70 border border-neutral-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-900/90 text-neutral-400 font-semibold border-b border-neutral-800">
                    <tr>
                      <th className="py-2.5 px-3">Item Description</th>
                      <th className="py-2.5 px-3">Event Day</th>
                      <th className="py-2.5 px-3">Conference Room &amp; Timed Session</th>
                      <th className="py-2.5 px-2 text-center">Qty</th>
                      <th className="py-2.5 px-2 text-center">Days</th>
                      <th className="py-2.5 px-2 text-right">Rate</th>
                      <th className="py-2.5 px-2 text-right">Disc %</th>
                      <th className="py-2.5 px-3 text-right">Total</th>
                      <th className="py-2.5 px-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800/60 text-neutral-200">
                    {builderEquipment
                      .map((line, idx) => ({ line, idx }))
                      .filter(({ line }) => {
                        const matchDay =
                          activeManifestDayFilter === 'ALL' ||
                          line.eventDayLabel === activeManifestDayFilter ||
                          line.eventDayLabel === 'All Event Days';
                        const matchRoom =
                          activeManifestRoomFilter === 'ALL' ||
                          (line.roomName || 'Main Ballroom') === activeManifestRoomFilter;
                        return matchDay && matchRoom;
                      })
                      .map(({ line, idx }) => (
                        <tr key={line.id}>
                          <td className="py-2.5 px-3 font-medium text-white">
                            <div>{line.name}</div>
                            {line.adiPartNumber && (
                              <div className="text-[10px] font-mono text-amber-300 mt-0.5">
                                ADI Global #{line.adiPartNumber} ·{' '}
                                {line.pricingMode === 'integration'
                                  ? `Integration Sale (Cost $${line.adiUnitCost || 0})`
                                  : 'Daily Rental'}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <select
                              value={line.eventDayLabel || 'All Event Days'}
                              onChange={(e) => {
                                const val = e.target.value;
                                const matchDay = eventDaysList.find((d) => d.dayLabel === val);
                                const updated = [...builderEquipment];
                                updated[idx] = {
                                  ...updated[idx],
                                  eventDayLabel: val,
                                  scheduledDate: matchDay ? matchDay.date : builderShowStartDate,
                                  days: val === 'All Event Days' ? updated[idx].days : 1,
                                };
                                updated[idx].total =
                                  updated[idx].quantity *
                                  updated[idx].days *
                                  updated[idx].dayRate *
                                  (1 - updated[idx].discountPercent / 100);
                                setBuilderEquipment(updated);
                              }}
                              className="h-8 px-2 bg-neutral-900 border border-neutral-700 rounded-md text-xs text-amber-300 font-mono focus:outline-none focus:border-amber-400"
                            >
                              <option value="All Event Days">All Event Days</option>
                              {eventDaysList.map((d) => (
                                <option key={d.dayLabel} value={d.dayLabel}>
                                  {d.dayLabel} ({d.date})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  list="conference-rooms-datalist"
                                  value={line.roomName || ''}
                                  onChange={(e) => {
                                    const updated = [...builderEquipment];
                                    updated[idx] = { ...updated[idx], roomName: e.target.value };
                                    setBuilderEquipment(updated);
                                  }}
                                  placeholder="Room (e.g. Grand Ballroom)"
                                  className="w-36 h-7 px-2 bg-neutral-900 border border-neutral-700 rounded text-[11px] text-white focus:outline-none focus:border-amber-400"
                                />
                                <select
                                  value=""
                                  onChange={(e) => {
                                    const picked = builderSessions.find(
                                      (s) => s.id === e.target.value
                                    );
                                    if (!picked) return;
                                    const updated = [...builderEquipment];
                                    updated[idx] = {
                                      ...updated[idx],
                                      eventDayLabel: picked.dayLabel,
                                      scheduledDate: picked.date,
                                      roomName: picked.roomName,
                                      sessionName: picked.sessionName,
                                      sessionStartTime: picked.startTime,
                                      sessionEndTime: picked.endTime,
                                    };
                                    setBuilderEquipment(updated);
                                  }}
                                  className="h-7 px-1.5 bg-neutral-900 border border-neutral-700 rounded text-[10px] text-emerald-300 focus:outline-none focus:border-amber-400"
                                >
                                  <option value="">Link Session...</option>
                                  {builderSessions.map((s) => (
                                    <option key={s.id} value={s.id}>
                                      {s.dayLabel} · {s.roomName} · {s.sessionName} ({s.startTime}–{s.endTime})
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  value={line.sessionName || ''}
                                  onChange={(e) => {
                                    const updated = [...builderEquipment];
                                    updated[idx] = { ...updated[idx], sessionName: e.target.value };
                                    setBuilderEquipment(updated);
                                  }}
                                  placeholder="Session name"
                                  className="w-28 h-6 px-1.5 bg-neutral-900 border border-neutral-800 rounded text-[10px] text-neutral-300"
                                />
                                <input
                                  type="time"
                                  value={line.sessionStartTime || '08:00'}
                                  onChange={(e) => {
                                    const updated = [...builderEquipment];
                                    updated[idx] = {
                                      ...updated[idx],
                                      sessionStartTime: e.target.value,
                                    };
                                    setBuilderEquipment(updated);
                                  }}
                                  className="h-6 px-1 bg-neutral-900 border border-neutral-800 rounded text-[10px] font-mono text-neutral-300"
                                />
                                <span className="text-neutral-500 text-[10px]">–</span>
                                <input
                                  type="time"
                                  value={line.sessionEndTime || '17:00'}
                                  onChange={(e) => {
                                    const updated = [...builderEquipment];
                                    updated[idx] = {
                                      ...updated[idx],
                                      sessionEndTime: e.target.value,
                                    };
                                    setBuilderEquipment(updated);
                                  }}
                                  className="h-6 px-1 bg-neutral-900 border border-neutral-800 rounded text-[10px] font-mono text-neutral-300"
                                />
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <input
                              type="number"
                              min="1"
                              value={line.quantity}
                              onChange={(e) => {
                                const updated = [...builderEquipment];
                                updated[idx].quantity = Number(e.target.value);
                                updated[idx].total =
                                  updated[idx].quantity *
                                  updated[idx].days *
                                  updated[idx].dayRate *
                                  (1 - updated[idx].discountPercent / 100);
                                setBuilderEquipment(updated);
                              }}
                              className="w-14 h-8 px-1.5 py-1 bg-neutral-900 border border-neutral-700 rounded-md text-center text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                            />
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <input
                              type="number"
                              min="1"
                              value={line.days}
                              onChange={(e) => {
                                const updated = [...builderEquipment];
                                updated[idx].days = Number(e.target.value);
                                updated[idx].total =
                                  updated[idx].quantity *
                                  updated[idx].days *
                                  updated[idx].dayRate *
                                  (1 - updated[idx].discountPercent / 100);
                                setBuilderEquipment(updated);
                              }}
                              className="w-14 h-8 px-1.5 py-1 bg-neutral-900 border border-neutral-700 rounded-md text-center text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                            />
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-white">
                            ${line.dayRate}
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              value={line.discountPercent}
                              onChange={(e) => {
                                const updated = [...builderEquipment];
                                updated[idx].discountPercent = Number(e.target.value);
                                updated[idx].total =
                                  updated[idx].quantity *
                                  updated[idx].days *
                                  updated[idx].dayRate *
                                  (1 - updated[idx].discountPercent / 100);
                                setBuilderEquipment(updated);
                              }}
                              className="w-12 h-8 px-1.5 py-1 bg-neutral-900 border border-neutral-700 rounded-md text-right text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-white tabular-nums">
                            ${line.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <div className="flex items-center justify-center gap-1">
                              {(line.days > 1 || eventDaysList.length > 1) && (
                                <button
                                  type="button"
                                  onClick={() => handleSplitEquipmentLineAcrossDays(idx)}
                                  title="Break this item into individual daily lines (Day 1, Day 2...)"
                                  className="px-1.5 py-1 text-[10px] font-mono bg-neutral-800 hover:bg-neutral-700 text-amber-300 border border-neutral-700 rounded cursor-pointer whitespace-nowrap"
                                >
                                  Split Days
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setBuilderEquipment(builderEquipment.filter((_, i) => i !== idx))
                                }
                                className="p-1.5 text-neutral-500 hover:text-rose-400 cursor-pointer rounded hover:bg-neutral-800 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}

                    {builderEquipment.length === 0 && (
                      <tr>
                        <td colSpan={9} className="py-6 text-center text-neutral-500">
                          No equipment added yet. Click &quot;Add Equipment From Inventory&quot; to pick audio, video, lighting gear and assign by day, room, and session.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
                <datalist id="conference-rooms-datalist">
                  {availableConferenceRooms.map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
              </div>
            </div>

            {/* Step 4: Labor & Crew Manifest */}
            <div className="space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-sky-400" />
                  <div>
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                      Crew &amp; Labor Scheduling ({builderLabor.length} roles)
                    </h3>
                    <p className="text-[11px] text-neutral-400">
                      {effectiveLaborBillingMode === 'labor-only'
                        ? `Standalone Labor-Only Billing (+${standaloneMarkupPercent}% markup applied because no gear is billed)`
                        : 'Bundled Production Labor (paired with gear rental)'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Labor Billing Mode Switcher */}
                  <div className="flex items-center bg-neutral-950 p-1 rounded-lg border border-neutral-800 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setLaborBillingOverride('auto')}
                      className={`px-2 py-1 rounded font-medium cursor-pointer whitespace-nowrap ${
                        laborBillingOverride === 'auto'
                          ? 'bg-neutral-800 text-amber-300'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      Auto ({builderEquipment.length === 0 ? 'Labor-Only' : 'Bundled'})
                    </button>
                    <button
                      type="button"
                      onClick={() => setLaborBillingOverride('bundled-with-gear')}
                      className={`px-2 py-1 rounded font-medium cursor-pointer whitespace-nowrap ${
                        laborBillingOverride === 'bundled-with-gear'
                          ? 'bg-neutral-800 text-white'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      Bundled w/ Gear
                    </button>
                    <button
                      type="button"
                      onClick={() => setLaborBillingOverride('labor-only')}
                      className={`px-2 py-1 rounded font-medium cursor-pointer whitespace-nowrap ${
                        laborBillingOverride === 'labor-only'
                          ? 'bg-amber-400/20 text-amber-300'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      Labor-Only
                    </button>
                  </div>

                  {effectiveLaborBillingMode === 'labor-only' && (
                    <div className="flex items-center gap-1.5 bg-neutral-950 border border-amber-400/30 rounded-lg px-2 py-1 text-[11px]">
                      <span className="text-amber-300 font-medium whitespace-nowrap">Standalone +%:</span>
                      <input
                        type="number"
                        min="0"
                        max="200"
                        step="1"
                        value={standaloneMarkupPercent}
                        onChange={(e) => setStandaloneMarkupPercent(Number(e.target.value))}
                        className="w-12 bg-neutral-900 border border-neutral-700 rounded px-1 py-0.5 text-right font-mono text-white"
                      />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleAddLaborLine}
                    className="px-3 py-1.5 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-sky-400 rounded-lg border border-neutral-700 transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Crew Role</span>
                  </button>
                </div>
              </div>

              <div className="bg-neutral-950/70 border border-neutral-800 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-900/90 text-neutral-400 font-semibold border-b border-neutral-800">
                    <tr>
                      <th className="py-2.5 px-3">Role &amp; Assigned Crew</th>
                      <th className="py-2.5 px-3">Call Description</th>
                      <th className="py-2.5 px-3 text-center">Days / Calls</th>
                      <th className="py-2.5 px-3 text-right">Base Rate</th>
                      <th className="py-2.5 px-3 text-right">
                        {effectiveLaborBillingMode === 'labor-only'
                          ? `Standalone Bill Rate (+${standaloneMarkupPercent}%)`
                          : 'Bill Rate ($)'}
                      </th>
                      <th className="py-2.5 px-3 text-right">Total</th>
                      <th className="py-2.5 px-3 text-center">Del</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800/60 text-neutral-200">
                    {builderLabor.map((line, idx) => {
                      const base = line.baseRate ?? line.rate;
                      return (
                        <tr key={line.id}>
                          <td className="py-2.5 px-3">
                            <select
                              value={line.staffId || ''}
                              onChange={(e) => {
                                const s = staff.find((m) => m.id === e.target.value);
                                const updated = [...builderLabor];
                                if (s) {
                                  const nextBase = s.dayRate;
                                  const nextRate = getEffectiveQuoteLaborRate(
                                    nextBase,
                                    effectiveLaborBillingMode,
                                    standaloneMarkupPercent
                                  );
                                  updated[idx].staffId = s.id;
                                  updated[idx].staffName = s.name;
                                  updated[idx].role = s.role;
                                  updated[idx].baseRate = nextBase;
                                  updated[idx].billingMode = effectiveLaborBillingMode;
                                  updated[idx].rate = nextRate;
                                  updated[idx].total =
                                    Math.round(
                                      (nextRate * updated[idx].daysOrHours * Math.max(1, updated[idx].quantity || 1) +
                                        Number.EPSILON) *
                                        100
                                    ) / 100;
                                }
                                setBuilderLabor(updated);
                              }}
                              className="w-full max-w-xs h-8 px-2.5 py-1 bg-neutral-900 border border-neutral-700 rounded-md text-xs text-white focus:outline-none focus:border-amber-400"
                            >
                              {staff.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name} - {s.role} (Base ${s.dayRate})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="text"
                              value={line.callType}
                              onChange={(e) => {
                                const updated = [...builderLabor];
                                updated[idx].callType = e.target.value;
                                setBuilderLabor(updated);
                              }}
                              className="w-full h-8 px-2.5 py-1 bg-neutral-900 border border-neutral-700 rounded-md text-xs text-white focus:outline-none focus:border-amber-400"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <input
                              type="number"
                              min="1"
                              value={line.daysOrHours}
                              onChange={(e) => {
                                const updated = [...builderLabor];
                                updated[idx].daysOrHours = Number(e.target.value);
                                updated[idx].total =
                                  Math.round(
                                    (updated[idx].rate * updated[idx].daysOrHours * Math.max(1, updated[idx].quantity || 1) +
                                      Number.EPSILON) *
                                      100
                                  ) / 100;
                                setBuilderLabor(updated);
                              }}
                              className="w-16 h-8 px-2 py-1 bg-neutral-900 border border-neutral-700 rounded-md text-center text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-400">
                            ${base.toFixed(0)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-white">
                            <input
                              type="number"
                              value={line.rate}
                              onChange={(e) => {
                                const updated = [...builderLabor];
                                const nextRate = Number(e.target.value);
                                updated[idx].rate = nextRate;
                                updated[idx].baseRate =
                                  effectiveLaborBillingMode === 'labor-only'
                                    ? Math.round(
                                        (nextRate / (1 + Math.max(0, standaloneMarkupPercent) / 100) +
                                          Number.EPSILON) *
                                          100
                                      ) / 100
                                    : nextRate;
                                updated[idx].total =
                                  Math.round(
                                    (nextRate * updated[idx].daysOrHours * Math.max(1, updated[idx].quantity || 1) +
                                      Number.EPSILON) *
                                      100
                                  ) / 100;
                                setBuilderLabor(updated);
                              }}
                              className="w-24 h-8 px-2 py-1 bg-neutral-900 border border-neutral-700 rounded-md text-right text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-white tabular-nums">
                            ${line.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => setBuilderLabor(builderLabor.filter((_, i) => i !== idx))}
                              className="p-1.5 text-neutral-500 hover:text-rose-400 cursor-pointer rounded hover:bg-neutral-800 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {builderLabor.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-5 text-center text-neutral-500">
                          No crew roles added yet. Click &quot;Add Crew Role&quot; to schedule operators or standalone labor engagements.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>

                {builderLabor.length > 0 && (
                  <div className="px-4 py-3 bg-neutral-900/80 border-t border-neutral-800 grid grid-cols-2 sm:grid-cols-5 gap-3 text-[11px] font-mono">
                    <div>
                      <span className="font-sans text-[10px] uppercase text-neutral-400 block">
                        Crew Gross Wages
                      </span>
                      <span className="font-bold text-white tabular-nums">
                        ${laborPayrollAnalysis.baseCrewWages.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div>
                      <span className="font-sans text-[10px] uppercase text-neutral-400 block">
                        Employer Taxes (FICA/FUTA/SUTA/WC)
                      </span>
                      <span className="font-bold text-amber-400 tabular-nums">
                        ${laborPayrollAnalysis.payrollSummary.totalEmployerTaxes.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div>
                      <span className="font-sans text-[10px] uppercase text-neutral-400 block">
                        Employer Burdens (Health/401k/PTO/Adm)
                      </span>
                      <span className="font-bold text-emerald-400 tabular-nums">
                        ${laborPayrollAnalysis.payrollSummary.totalEmployerBurdens.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div>
                      <span className="font-sans text-[10px] uppercase text-neutral-400 block">
                        Employee Withholding (FICA + GA)
                      </span>
                      <span className="font-bold text-sky-400 tabular-nums">
                        ${laborPayrollAnalysis.payrollSummary.totalEmployeeWithholding.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div>
                      <span className="font-sans text-[10px] uppercase text-neutral-400 block">
                        Total Burdened Labor Cost
                      </span>
                      <span className="font-bold text-rose-300 tabular-nums">
                        ${laborPayrollAnalysis.totalBurdenedEmployerLaborCost.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Step 5: Terms & Cancellation Policy Section */}
            <div className="space-y-3 p-4 bg-neutral-950/70 border border-neutral-800 rounded-xl text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800 pb-3">
                <div className="flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-amber-400" />
                  <div>
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                      Terms &amp; Cancellation Policy Section
                    </h3>
                    <p className="text-[11px] text-neutral-400">
                      Configure deposit retainer, graduated cancellation fee schedule, crew overtime terms, and AV liability policy
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setBuilderTermsPolicy(buildDefaultTermsAndCancellationPolicy(settings))
                  }
                  className="px-2.5 py-1 text-[11px] font-semibold bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg border border-neutral-700 cursor-pointer whitespace-nowrap"
                >
                  Reset Standard AV Policy
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                    Deposit Retainer (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={builderTermsPolicy.depositPercent}
                    onChange={(e) =>
                      setBuilderTermsPolicy({
                        ...builderTermsPolicy,
                        depositPercent: Number(e.target.value),
                      })
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-white font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                    Cancel 30+ Days (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={builderTermsPolicy.tier30PlusDaysPercent}
                    onChange={(e) =>
                      setBuilderTermsPolicy({
                        ...builderTermsPolicy,
                        tier30PlusDaysPercent: Number(e.target.value),
                      })
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-amber-300 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                    Cancel 15–29 Days (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={builderTermsPolicy.tier15To29DaysPercent}
                    onChange={(e) =>
                      setBuilderTermsPolicy({
                        ...builderTermsPolicy,
                        tier15To29DaysPercent: Number(e.target.value),
                      })
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-amber-300 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                    Cancel &lt;14 Days (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={builderTermsPolicy.tierUnder14DaysPercent}
                    onChange={(e) =>
                      setBuilderTermsPolicy({
                        ...builderTermsPolicy,
                        tierUnder14DaysPercent: Number(e.target.value),
                      })
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-rose-300 font-mono tabular-nums"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                    Payment Terms
                  </label>
                  <input
                    type="text"
                    value={builderTermsPolicy.paymentTermsLabel}
                    onChange={(e) =>
                      setBuilderTermsPolicy({
                        ...builderTermsPolicy,
                        paymentTermsLabel: e.target.value,
                      })
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                    General Production &amp; Rental Terms
                  </label>
                  <textarea
                    rows={3}
                    value={builderTermsPolicy.termsText}
                    onChange={(e) =>
                      setBuilderTermsPolicy({
                        ...builderTermsPolicy,
                        termsText: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-xs text-neutral-200 focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                    Cancellation &amp; Postponement Policy
                  </label>
                  <textarea
                    rows={3}
                    value={builderTermsPolicy.cancellationPolicyText}
                    onChange={(e) =>
                      setBuilderTermsPolicy({
                        ...builderTermsPolicy,
                        cancellationPolicyText: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-xs text-neutral-200 focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>
            </div>

            {/* Jurisdictional Sales Tax Calculator Tool */}
            <div className="p-4 bg-neutral-950/75 border border-neutral-800 rounded-xl text-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-amber-400/10 border border-amber-400/30 text-amber-400">
                    <Calculator className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                      Jurisdictional Sales Tax Calculator
                    </h3>
                    <p className="text-[11px] text-neutral-400">
                      Automatically resolves State, County, Municipal &amp; Special District tax rates from the Event ZIP Code
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-[11px] text-neutral-300 cursor-pointer select-none px-2.5 py-1.5 bg-neutral-900 border border-neutral-800 rounded-lg">
                    <input
                      type="checkbox"
                      checked={isStandaloneLaborTaxableOverride}
                      onChange={(e) => setIsStandaloneLaborTaxableOverride(e.target.checked)}
                      className="accent-sky-400"
                    />
                    <span className="whitespace-nowrap">Tax Service Labor</span>
                  </label>

                  <label className="flex items-center gap-1.5 text-[11px] text-neutral-300 cursor-pointer select-none px-2.5 py-1.5 bg-neutral-900 border border-neutral-800 rounded-lg">
                    <input
                      type="checkbox"
                      checked={isTaxExemptOverride}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setIsTaxExemptOverride(checked);
                        if (builderTaxJurisdiction) {
                          setBuilderTaxJurisdiction({
                            ...builderTaxJurisdiction,
                            taxExemptOverride: checked,
                          });
                          setBuilderTaxPercent(checked ? 0 : builderTaxJurisdiction.combinedRate);
                        } else if (checked) {
                          setBuilderTaxPercent(0);
                        }
                      }}
                      className="accent-amber-400"
                    />
                    <span className="whitespace-nowrap">Tax-Exempt Client (0%)</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setIsTaxCalculatorOpen((prev) => !prev)}
                    className="px-2.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-lg text-[11px] font-semibold text-neutral-300 cursor-pointer whitespace-nowrap"
                  >
                    {isTaxCalculatorOpen ? 'Hide Breakdown' : 'Show Calculator'}
                  </button>
                </div>
              </div>

              {isTaxCalculatorOpen && (
                <div className="space-y-3">
                  {/* Lookup Controls & Popular Production Venue ZIP Presets */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <div className="relative">
                        <MapPin className="w-3.5 h-3.5 text-amber-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={5}
                          value={builderEventZip}
                          onChange={(e) => {
                            const nextZip = normalizeZipInput(e.target.value);
                            setBuilderEventZip(nextZip);
                            if (nextZip.length === 5) {
                              void applyJurisdictionalTaxForZip(nextZip);
                            }
                          }}
                          placeholder="5-digit ZIP"
                          className="w-36 pl-8 pr-3 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg font-mono text-white tracking-wider focus:outline-none focus:border-amber-400"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={builderEventZip.length !== 5 || isTaxLookupLoading}
                        onClick={() => void applyJurisdictionalTaxForZip(builderEventZip)}
                        className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-neutral-950 font-bold rounded-lg text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        {isTaxLookupLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        <span>Lookup &amp; Apply Rate</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-mono uppercase text-neutral-500 mr-1">
                        Hub Presets:
                      </span>
                      {POPULAR_CONVENTION_ZIP_PRESETS.slice(0, 6).map((preset) => {
                        const active = builderEventZip === preset.zip;
                        return (
                          <button
                            key={preset.zip}
                            type="button"
                            onClick={() => void applyJurisdictionalTaxForZip(preset.zip)}
                            className={`px-2 py-1 rounded text-[10px] font-mono border transition-colors cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-amber-400/15 border-amber-400/50 text-amber-300 font-bold'
                                : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white hover:border-neutral-700'
                            }`}
                          >
                            {preset.zip} · {preset.label.split(',')[0]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {taxLookupError && (
                    <div className="px-3 py-2 bg-rose-950/60 border border-rose-500/40 rounded-lg text-rose-200 text-[11px]">
                      {taxLookupError}
                    </div>
                  )}

                  {builderTaxJurisdiction && (
                    <div className="space-y-2.5">
                      {/* 5-Column Jurisdictional Rate Breakdown Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                        <div className="bg-neutral-900/90 border border-neutral-800 rounded-lg p-2.5">
                          <span className="text-[10px] font-mono uppercase text-neutral-400 block">
                            State Tax ({builderTaxJurisdiction.stateCode})
                          </span>
                          <span className="font-mono text-sm font-bold text-white tabular-nums">
                            {builderTaxJurisdiction.stateRate.toFixed(3)}%
                          </span>
                        </div>
                        <div className="bg-neutral-900/90 border border-neutral-800 rounded-lg p-2.5">
                          <span className="text-[10px] font-mono uppercase text-neutral-400 block">
                            County Rate
                          </span>
                          <span className="font-mono text-sm font-bold text-white tabular-nums">
                            {builderTaxJurisdiction.countyRate.toFixed(3)}%
                          </span>
                        </div>
                        <div className="bg-neutral-900/90 border border-neutral-800 rounded-lg p-2.5">
                          <span className="text-[10px] font-mono uppercase text-neutral-400 block">
                            Municipal / City
                          </span>
                          <span className="font-mono text-sm font-bold text-white tabular-nums">
                            {builderTaxJurisdiction.cityRate.toFixed(3)}%
                          </span>
                        </div>
                        <div className="bg-neutral-900/90 border border-neutral-800 rounded-lg p-2.5">
                          <span className="text-[10px] font-mono uppercase text-neutral-400 block">
                            Special / Transit
                          </span>
                          <span className="font-mono text-sm font-bold text-white tabular-nums">
                            {builderTaxJurisdiction.specialDistrictRate.toFixed(3)}%
                          </span>
                        </div>
                        <div className="bg-neutral-900 border border-amber-400/40 rounded-lg p-2.5 col-span-2 sm:col-span-1">
                          <span className="text-[10px] font-mono uppercase text-amber-400 block">
                            Applied Tax Rate
                          </span>
                          <span className="font-mono text-base font-black text-amber-400 tabular-nums">
                            {isTaxExemptOverride
                              ? '0.000%'
                              : `${builderTaxPercent.toFixed(3)}%`}
                          </span>
                        </div>
                      </div>

                      {/* Jurisdiction Details & Live Taxable Basis Ledger */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-neutral-900/70 border border-neutral-800 rounded-lg px-3 py-2 text-[11px]">
                        <div className="space-y-0.5">
                          <div className="text-neutral-200 font-semibold">
                            {builderTaxJurisdiction.city}, {builderTaxJurisdiction.county},{' '}
                            {builderTaxJurisdiction.stateName} ({builderTaxJurisdiction.zipCode})
                          </div>
                          <div className="text-neutral-400">
                            {builderTaxJurisdiction.taxabilityRule}
                            {builderTaxJurisdiction.notes ? ` · ${builderTaxJurisdiction.notes}` : ''}
                          </div>
                        </div>
                        <div className="font-mono text-right shrink-0 tabular-nums">
                          <div className="text-neutral-400">
                            Taxable Basis: ${taxableBasis.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </div>
                          <div className="text-amber-300 font-bold">
                            Calc Tax: ${taxAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Financial Summary & Bottom Actions */}
            <div className="p-4 bg-neutral-950/80 border border-neutral-800 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-neutral-400">Logistics &amp; Trucking Fee ($):</span>
                  <input
                    type="number"
                    value={builderLogisticsFee}
                    onChange={(e) => setBuilderLogisticsFee(Number(e.target.value))}
                    className="w-24 px-2 py-1 bg-neutral-900 border border-neutral-700 rounded text-right font-mono text-white"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-neutral-400">Damage Waiver (% of gear):</span>
                  <input
                    type="number"
                    step="0.5"
                    value={builderDamageWaiverPercent}
                    onChange={(e) => setBuilderDamageWaiverPercent(Number(e.target.value))}
                    className="w-20 px-2 py-1 bg-neutral-900 border border-neutral-700 rounded text-right font-mono text-white"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-neutral-400">Sales/Rental Tax (%):</span>
                    {builderTaxJurisdiction && (
                      <span className="block text-[10px] font-mono text-amber-400/90">
                        {isTaxExemptOverride
                          ? `Exempt (${builderTaxJurisdiction.city}, ${builderTaxJurisdiction.stateCode})`
                          : `ZIP ${builderTaxJurisdiction.zipCode} · ${builderTaxJurisdiction.city}, ${builderTaxJurisdiction.stateCode}`}
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    step="0.001"
                    value={builderTaxPercent}
                    onChange={(e) => setBuilderTaxPercent(Number(e.target.value))}
                    className="w-24 px-2 py-1 bg-neutral-900 border border-neutral-700 rounded text-right font-mono tabular-nums text-white"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-neutral-400">Client Volume Discount (%):</span>
                  <input
                    type="number"
                    value={builderDiscountPercent}
                    onChange={(e) => setBuilderDiscountPercent(Number(e.target.value))}
                    className="w-20 px-2 py-1 bg-neutral-900 border border-neutral-700 rounded text-right font-mono text-white"
                  />
                </div>
              </div>

              <div className="space-y-1.5 border-t sm:border-t-0 sm:border-l border-neutral-800 sm:pl-6">
                <div className="flex justify-between text-neutral-400">
                  <span>Equipment Subtotal:</span>
                  <span className="font-mono text-white tabular-nums">${equipmentSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                </div>
                <div className="flex justify-between text-neutral-400">
                  <span>
                    Labor Subtotal ({effectiveLaborBillingMode === 'labor-only' ? `Standalone +${standaloneMarkupPercent}%` : 'Bundled w/ Gear'}):
                  </span>
                  <span className="font-mono text-white tabular-nums">${laborSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                </div>
                <div className="flex justify-between text-neutral-400">
                  <span>Damage Waiver:</span>
                  <span className="font-mono text-white tabular-nums">${damageWaiverAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                </div>
                <div className="flex justify-between text-neutral-400">
                  <span>
                    Estimated Tax ({builderTaxPercent}%
                    {effectiveLaborBillingMode === 'labor-only' && equipmentSubtotal === 0 && !isStandaloneLaborTaxableOverride
                      ? ' · Standalone Labor Exempt'
                      : builderTaxJurisdiction
                      ? ` · ${builderTaxJurisdiction.zipCode}`
                      : ''}
                    ):
                  </span>
                  <span className="font-mono text-white tabular-nums">${taxAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                </div>
                <div className="pt-2 border-t border-neutral-800 flex justify-between items-baseline">
                  <span className="font-bold text-white text-sm">Quote Total:</span>
                  <span className="font-mono font-bold text-amber-400 text-lg tabular-nums">
                    ${totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="text-[11px] text-neutral-400 flex items-center justify-between pt-1">
                  <span>Burdened Employer Labor Cost (Wages + Tax/Burden):</span>
                  <span className="font-mono text-rose-300 tabular-nums">
                    ${estimatedLaborCost.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="text-[11px] text-emerald-400 flex items-center justify-between">
                  <span>Estimated Margin (After 2026 Payroll Burden):</span>
                  <span className="font-mono font-bold tabular-nums">{estimatedGrossMargin}% gross profit</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-neutral-800">
              <button
                type="button"
                onClick={() => {
                  setIsCreateModalOpen(false);
                  if (onClearPreselectedClient) onClearPreselectedClient();
                }}
                className="px-4 py-2 text-xs text-neutral-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSaveQuote('Draft')}
                  className="px-4 py-2 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  Save as Draft
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveQuote('Sent')}
                  className="px-4 py-2 text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  Mark Sent to Client
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const createdId = handleSaveQuote('Sent');
                    if (createdId) {
                      setApprovalLinkModalQuoteId(createdId);
                    }
                  }}
                  className="px-4 py-2 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 border border-amber-400/40 text-amber-300 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                  <span>Save &amp; Create Approval Link</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveQuote('Approved')}
                  className="px-5 py-2 text-xs font-bold bg-amber-400 hover:bg-amber-300 text-neutral-950 rounded-lg transition-colors shadow-sm cursor-pointer whitespace-nowrap"
                >
                  Approve &amp; Hold Gear
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Equipment Picker Sub-Modal */}
      {isGearPickerOpen && (
        <div className="fixed inset-0 z-60 bg-neutral-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-2xl w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white">Select Equipment from Fleet</h3>
                <p className="text-[11px] text-neutral-400">
                  Tag selected equipment directly to a conference day, room, and timed session
                </p>
              </div>
              <button onClick={() => setIsGearPickerOpen(false)} className="text-neutral-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Target Day / Room / Session Assignment Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-3 bg-neutral-950 border border-neutral-800 rounded-xl text-xs">
              <div>
                <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                  Target Event Day
                </label>
                <select
                  value={pickerDefaultDay}
                  onChange={(e) => setPickerDefaultDay(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-amber-300 font-mono text-xs"
                >
                  <option value="All Event Days">All Event Days</option>
                  {eventDaysList.map((d) => (
                    <option key={d.dayLabel} value={d.dayLabel}>
                      {d.dayLabel} ({d.date})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                  Target Room / Space
                </label>
                <input
                  type="text"
                  list="conference-rooms-datalist"
                  value={pickerDefaultRoom}
                  onChange={(e) => setPickerDefaultRoom(e.target.value)}
                  placeholder="Main Ballroom"
                  className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-white text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                  Link Conference Session
                </label>
                <select
                  value={pickerDefaultSessionId}
                  onChange={(e) => {
                    const sid = e.target.value;
                    setPickerDefaultSessionId(sid);
                    const found = builderSessions.find((s) => s.id === sid);
                    if (found) {
                      setPickerDefaultDay(found.dayLabel);
                      setPickerDefaultRoom(found.roomName);
                    }
                  }}
                  className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-emerald-300 text-xs"
                >
                  <option value="">General Room Schedule</option>
                  {builderSessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.dayLabel} · {s.roomName} · {s.sessionName} ({s.startTime}–{s.endTime})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Search gear by name, model, SKU..."
                value={gearSearch}
                onChange={(e) => setGearSearch(e.target.value)}
                className="flex-1 px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
              />
              <select
                value={gearCategory}
                onChange={(e) => setGearCategory(e.target.value)}
                className="px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white"
              >
                <option value="All">All Categories</option>
                <option value="Audio">Audio</option>
                <option value="Video">Video</option>
                <option value="Lighting">Lighting</option>
                <option value="Rigging & Power">Rigging & Power</option>
              </select>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-neutral-800/80">
              {inventory
                .filter((item) => {
                  const mSearch =
                    item.name.toLowerCase().includes(gearSearch.toLowerCase()) ||
                    item.sku.toLowerCase().includes(gearSearch.toLowerCase());
                  const mCat = gearCategory === 'All' || item.category === gearCategory;
                  return mSearch && mCat;
                })
                .map((item) => (
                  <div key={item.id} className="py-2.5 px-2 flex items-center justify-between text-xs hover:bg-neutral-800/40 rounded transition-colors">
                    <div>
                      <div className="font-semibold text-white">{item.name}</div>
                      <div className="text-[11px] text-neutral-400 font-mono">
                        {item.sku} · Available: {item.availableQuantity} / {item.totalQuantity}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-white font-bold">${item.dayRate}/day</span>
                      <button
                        type="button"
                        onClick={() => {
                          handleAddEquipmentLine(item);
                        }}
                        className="px-2.5 py-1 text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-neutral-950 rounded transition-colors cursor-pointer"
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                ))}
            </div>

            <div className="pt-2 border-t border-neutral-800 flex justify-end">
              <button
                type="button"
                onClick={() => setIsGearPickerOpen(false)}
                className="px-4 py-2 bg-neutral-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Done Adding
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Existing Proposal Meeting Diagram Editor Modal */}
      {activeDiagramModalQuote && (
        <div className="fixed inset-0 z-50 bg-neutral-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-5xl w-full p-5 sm:p-6 space-y-4 shadow-2xl my-auto">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-lg bg-amber-400/10 text-amber-400 border border-amber-400/20">
                  <ImageIcon className="w-5 h-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-white">
                    Proposal Meeting Diagram & Stage Layout: {activeDiagramModalQuote.eventName}
                  </h2>
                  <p className="text-xs text-neutral-400">
                    {activeDiagramModalQuote.quoteNumber} · {activeDiagramModalQuote.venueName} · Client: {activeDiagramModalQuote.clientCompany || activeDiagramModalQuote.clientName}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setActiveDiagramModalQuote(null)}
                className="p-1.5 text-neutral-400 hover:text-white rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <MeetingDiagramEditor
              diagramData={activeDiagramModalQuote.meetingDiagram}
              onChange={(updated) => {
                updateQuote(activeDiagramModalQuote.id, { meetingDiagram: updated });
                setActiveDiagramModalQuote({ ...activeDiagramModalQuote, meetingDiagram: updated });
              }}
              eventName={activeDiagramModalQuote.eventName}
              venueName={activeDiagramModalQuote.venueName}
              isModal
              onClose={() => setActiveDiagramModalQuote(null)}
            />

            <div className="flex items-center justify-between pt-3 border-t border-neutral-800">
              <span className="text-xs text-neutral-400 font-mono">
                Changes saved automatically to quote document in Firestore
              </span>
              <button
                onClick={() => setActiveDiagramModalQuote(null)}
                className="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-lg transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Comprehensive Event Details Modal */}
      {selectedQuoteForDetail && (
        <EventDetailModal
          quote={selectedQuoteForDetail}
          isOpen={!!selectedQuoteForDetail}
          onClose={() => setSelectedQuoteForDetail(null)}
          onOpenEditDiagram={(q) => {
            setSelectedQuoteForDetail(null);
            setActiveDiagramModalQuote(q);
          }}
        />
      )}

      {/* Google Sheets Modal */}
      <GoogleSheetsModal
        isOpen={isSheetsModalOpen}
        onClose={() => setIsSheetsModalOpen(false)}
        initialTab="quotes"
        preselectedQuoteId={sheetsPreselectedQuoteId}
      />

      {/* Gmail Compose Modal */}
      <GmailComposeModal
        isOpen={isGmailModalOpen}
        onClose={() => setIsGmailModalOpen(false)}
        prefill={gmailPrefill}
      />

      {/* Audit History Modal */}
      {auditModalQuote && (
        <EntityAuditHistoryModal
          isOpen={!!auditModalQuote}
          onClose={() => setAuditModalQuote(null)}
          entityType="quote"
          entityId={auditModalQuote.id}
          entityTitle={auditModalQuote.quoteNumber}
          subtitle={auditModalQuote.eventName}
        />
      )}

      {/* Gemini AI RFP Proposal Studio Modal */}
      <RfpProposalModal
        isOpen={isRfpModalOpen}
        onClose={() => {
          setIsRfpModalOpen(false);
          setActiveRfpQuote(null);
        }}
        existingQuote={activeRfpQuote}
      />

      {/* ADI Global Equipment Integration & Proposal Pricer Modal */}
      <AdiProposalEquipmentModal
        isOpen={isAdiModalOpen}
        onClose={() => {
          setIsAdiModalOpen(false);
          setIsAdiForBuilderDraft(false);
        }}
        targetQuote={isAdiForBuilderDraft ? null : adiTargetQuote}
        onAddDraftEquipmentItem={
          isAdiForBuilderDraft
            ? (newItem) => {
                setBuilderEquipment((prev) => [...prev, newItem]);
              }
            : undefined
        }
      />

      {/* Client Proposal, Gemini Rental Agreement & Approval Studio Modal */}
      <ClientProposalStudioModal
        isOpen={Boolean(activeClientProposalQuote)}
        quote={activeClientProposalQuote}
        onClose={() => setActiveClientProposalQuote(null)}
        onOpenEmailCompose={(q) => {
          setActiveClientProposalQuote(null);
          setGmailPrefill({
            templateType: 'quote',
            quoteId: q.id,
            to: q.clientEmail,
          });
          setIsGmailModalOpen(true);
        }}
      />

      {/* Secure Time-Limited Read-Only Client Approval Link Modal */}
      <ClientApprovalLinkModal
        isOpen={Boolean(approvalLinkModalQuote)}
        quote={approvalLinkModalQuote}
        onClose={() => setApprovalLinkModalQuoteId(null)}
        generatedUrlsByLinkId={generatedApprovalUrlsByLinkId}
        onStoreGeneratedUrl={(linkId, url) =>
          setGeneratedApprovalUrlsByLinkId((prev) => ({ ...prev, [linkId]: url }))
        }
        onOpenEmailCompose={({ quote: q, approvalUrl, expiresAt, ttlHours, recipientEmail }) => {
          setApprovalLinkModalQuoteId(null);
          const safeClient = escapeHtml(q.clientName || 'Client');
          const safeQuoteNum = escapeHtml(q.quoteNumber);
          const safeEvent = escapeHtml(q.eventName);
          const safeVenue = escapeHtml(q.venueName || 'TBD');
          const safeUrl = escapeHtml(approvalUrl);
          const safeCompany = escapeHtml(settings.companyName || activeOrg?.name || 'StageGrid AV');
          const safeTotal = q.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 });
          const safeExp = escapeHtml(new Date(expiresAt).toLocaleString());

          setGmailPrefill({
            templateType: 'custom',
            to: recipientEmail || q.clientEmail,
            subject: `${settings.companyName || activeOrg?.name || 'StageGrid AV'} — Secure Client Approval Link (${q.quoteNumber})`,
            bodyHtml: `<div style="font-family: Arial, sans-serif; color: #18181b; line-height: 1.6;">
  <p>Hello ${safeClient},</p>
  <p>Your production quote <strong>${safeQuoteNum}</strong> for <strong>${safeEvent}</strong> (${safeVenue}) is ready for final read-only review and electronic signature.</p>
  <p><strong>Total Proposal Investment:</strong> $${safeTotal}</p>
  <p style="margin: 18px 0;">
    <a href="${safeUrl}" style="display: inline-block; padding: 12px 20px; background: #ff4d00; color: #ffffff; text-decoration: none; font-weight: bold; border-radius: 4px;">
      Review Terms &amp; Electronically Sign Quote
    </a>
  </p>
  <p style="font-size: 12px; color: #52525b;">Direct Secure Link: <a href="${safeUrl}">${safeUrl}</a></p>
  <p style="font-size: 12px; color: #71717a;">Security Notice: This link is read-only and expires in ${ttlHours} hours (${safeExp}).</p>
  <p>Best regards,<br/>${safeCompany}</p>
</div>`,
          });
          setIsGmailModalOpen(true);
        }}
      />
    </div>
  );
};
