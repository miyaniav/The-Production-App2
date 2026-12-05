import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../utils/apiClient';
import {
  ClientLineApprovalStatus,
  ClientQuote,
  ConferenceSessionItem,
  QuoteEquipmentItem,
  QuoteLaborItem,
  TermsAndCancellationPolicy,
} from '../types';
import {
  buildStandardAvRentalAgreementFallback,
  estimateQuoteGearReplacementValue,
  generateRentalAgreementWithGemini,
} from '../services/rentalAgreementService';
import {
  buildDefaultConferenceSessions,
  buildDefaultTermsAndCancellationPolicy,
  deriveEventDaysRange,
} from '../utils/conferenceSchedule';
import {
  extractZipFromText,
  lookupJurisdictionalTaxByZip,
  normalizeZipInput,
} from '../utils/jurisdictionalTax';
import {
  buildClientPortalAbsoluteUrl,
  buildClientPortalPath,
  deriveFallbackProjectCode,
} from '../utils/projectCode';
import { navigateToPath } from '../utils/router';
import {
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Eraser,
  ExternalLink,
  FileCheck2,
  FileSignature,
  Loader2,
  Mail,
  MapPin,
  PenTool,
  Plus,
  Printer,
  Scale,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Type,
  Users,
  X,
  Calculator,
} from 'lucide-react';

interface ClientProposalStudioModalProps {
  isOpen: boolean;
  quote: ClientQuote | null;
  onClose: () => void;
  onOpenEmailCompose?: (quote: ClientQuote, portalUrl: string) => void;
}

type ProposalStudioTab = 'proposal' | 'agreement' | 'send-approve';

function renderTypedSignatureToDataUrl(text: string): string {
  if (typeof document === 'undefined' || !text.trim()) return '';
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#111113';
  ctx.font = 'italic 44px Georgia, "Times New Roman", serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.trim().slice(0, 48), 28, 84);
  return canvas.toDataURL('image/png');
}

export const ClientProposalStudioModal: React.FC<ClientProposalStudioModalProps> = ({
  isOpen,
  quote: initialQuote,
  onClose,
  onOpenEmailCompose,
}) => {
  const {
    quotes,
    settings,
    updateQuote,
    updateQuoteStatus,
    updateClientLineApprovals,
    signQuoteContract,
    setActiveQuoteForPrint,
  } = useApp();

  // Keep synced with live quote in context
  const activeQuote = useMemo(() => {
    if (!initialQuote) return null;
    return quotes.find((q) => q.id === initialQuote.id) || initialQuote;
  }, [quotes, initialQuote]);

  const [activeTab, setActiveTab] = useState<ProposalStudioTab>('proposal');
  const [draftEquipment, setDraftEquipment] = useState<QuoteEquipmentItem[]>([]);
  const [draftLabor, setDraftLabor] = useState<QuoteLaborItem[]>([]);
  const [draftSessions, setDraftSessions] = useState<ConferenceSessionItem[]>([]);
  const [draftTermsPolicy, setDraftTermsPolicy] = useState<TermsAndCancellationPolicy>(() =>
    buildDefaultTermsAndCancellationPolicy(settings)
  );
  const [manifestDayFilter, setManifestDayFilter] = useState<string>('ALL');
  const [manifestRoomFilter, setManifestRoomFilter] = useState<string>('ALL');
  const [clientPortalNotes, setClientPortalNotes] = useState('');
  const [customClauseInstructions, setCustomClauseInstructions] = useState('');
  const [editableAgreementText, setEditableAgreementText] = useState('');
  const [isGeneratingAgreement, setIsGeneratingAgreement] = useState(false);
  const [isSavingAgreement, setIsSavingAgreement] = useState(false);
  const [isSavingApprovals, setIsSavingApprovals] = useState(false);
  const [isSavingScheduleAndPolicy, setIsSavingScheduleAndPolicy] = useState(false);
  const [copiedPortalUrl, setCopiedPortalUrl] = useState(false);
  const [draftEventZip, setDraftEventZip] = useState('');
  const [isRecalculatingTax, setIsRecalculatingTax] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Client Approval & E-Signature state
  const [signatureMode, setSignatureMode] = useState<'drawn' | 'typed'>('typed');
  const [signerName, setSignerName] = useState('');
  const [signerTitle, setSignerTitle] = useState('');
  const [signerEmail, setSignerEmail] = useState('');
  const [typedSignature, setTypedSignature] = useState('');
  const [agreementAccepted, setAgreementAccepted] = useState(false);
  const [hasDrawnStroke, setHasDrawnStroke] = useState(false);
  const [isExecutingSignature, setIsExecutingSignature] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  useEffect(() => {
    if (!activeQuote) return;
    setDraftEquipment(
      activeQuote.equipmentItems.map((i) => ({
        ...i,
        clientApprovalStatus:
          i.clientApprovalStatus ||
          (activeQuote.status === 'Approved' || activeQuote.status === 'Completed'
            ? 'Approved'
            : 'Pending'),
      }))
    );
    setDraftLabor(
      activeQuote.laborItems.map((l) => ({
        ...l,
        clientApprovalStatus:
          l.clientApprovalStatus ||
          (activeQuote.status === 'Approved' || activeQuote.status === 'Completed'
            ? 'Approved'
            : 'Pending'),
      }))
    );
    setDraftSessions(
      activeQuote.conferenceSessions && activeQuote.conferenceSessions.length > 0
        ? activeQuote.conferenceSessions
        : buildDefaultConferenceSessions(
            activeQuote.showStartDate,
            activeQuote.showEndDate || activeQuote.strikeDate,
            activeQuote.venueName
          )
    );
    setDraftTermsPolicy(
      activeQuote.termsAndCancellationPolicy ||
        buildDefaultTermsAndCancellationPolicy(settings, activeQuote)
    );
    setManifestDayFilter('ALL');
    setManifestRoomFilter('ALL');
    setClientPortalNotes(activeQuote.clientPortalNotes || '');
    setEditableAgreementText(
      activeQuote.rentalAgreementText ||
        buildStandardAvRentalAgreementFallback(activeQuote, settings).formattedText
    );
    setSignerName(activeQuote.contractSignature?.signerName || activeQuote.clientName || '');
    setSignerTitle(activeQuote.contractSignature?.signerTitle || '');
    setSignerEmail(activeQuote.contractSignature?.signerEmail || activeQuote.clientEmail || '');
    setTypedSignature(
      activeQuote.contractSignature?.typedSignature || activeQuote.clientName || ''
    );
    setAgreementAccepted(Boolean(activeQuote.contractSignature?.agreementAccepted));
    setDraftEventZip(
      activeQuote.eventZipCode || extractZipFromText(activeQuote.venueAddress || '') || ''
    );
    setHasDrawnStroke(false);
  }, [activeQuote, settings]);

  useEffect(() => {
    if (
      activeTab !== 'send-approve' ||
      signatureMode !== 'drawn' ||
      activeQuote?.contractSignature
    ) {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#111113';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    setHasDrawnStroke(false);
  }, [activeTab, signatureMode, activeQuote?.id, activeQuote?.contractSignature]);

  const eventDaysList = useMemo(() => {
    if (!activeQuote) return [];
    return deriveEventDaysRange(
      activeQuote.showStartDate,
      activeQuote.showEndDate || activeQuote.strikeDate
    );
  }, [activeQuote]);

  const availableRooms = useMemo(() => {
    const rooms = new Set<string>(['Grand Ballroom A', 'Breakout Room 201', 'Breakout Room 202']);
    draftSessions.forEach((s) => {
      if (s.roomName.trim()) rooms.add(s.roomName.trim());
    });
    draftEquipment.forEach((eq) => {
      if (eq.roomName?.trim()) rooms.add(eq.roomName.trim());
    });
    return Array.from(rooms);
  }, [draftSessions, draftEquipment]);

  if (!isOpen || !activeQuote) return null;

  const projectCode = activeQuote.projectCode || deriveFallbackProjectCode(activeQuote);
  const portalUrl = buildClientPortalAbsoluteUrl(projectCode);
  const portalPath = buildClientPortalPath(projectCode);
  const isContractSigned = Boolean(activeQuote.contractSignature);
  const replacementValueEstimate = estimateQuoteGearReplacementValue(activeQuote);

  const approvedEqCount = draftEquipment.filter(
    (i) => i.clientApprovalStatus === 'Approved'
  ).length;
  const approvedLaborCount = draftLabor.filter(
    (l) => l.clientApprovalStatus === 'Approved'
  ).length;
  const changesRequestedCount =
    draftEquipment.filter((i) => i.clientApprovalStatus === 'Changes Requested').length +
    draftLabor.filter((l) => l.clientApprovalStatus === 'Changes Requested').length;

  const handleCopyPortalLink = async () => {
    try {
      await navigator.clipboard.writeText(portalUrl);
      setCopiedPortalUrl(true);
      setTimeout(() => setCopiedPortalUrl(false), 2000);
    } catch {
      setCopiedPortalUrl(false);
    }
  };

  const handleSplitAllMultiDayEquipment = () => {
    if (isContractSigned) return;
    const days = eventDaysList;
    if (days.length === 0) return;

    const nextList: QuoteEquipmentItem[] = [];
    draftEquipment.forEach((item) => {
      const numDays = Math.max(1, item.days || days.length);
      if (numDays <= 1 && days.length <= 1) {
        nextList.push(item);
        return;
      }
      const countToSplit = Math.min(Math.max(numDays, days.length), 14);
      for (let i = 0; i < countToSplit; i++) {
        const dObj = days[i] || {
          dayNumber: i + 1,
          dayLabel: `Day ${i + 1}`,
          date: activeQuote.showStartDate,
        };
        const matchingSession =
          draftSessions.find(
            (s) =>
              s.dayLabel === dObj.dayLabel &&
              (!item.roomName || s.roomName === item.roomName)
          ) || draftSessions.find((s) => s.dayLabel === dObj.dayLabel);
        const perDayTotal =
          item.quantity * 1 * item.dayRate * (1 - (item.discountPercent || 0) / 100);
        nextList.push({
          ...item,
          id: `${item.id}-d${i + 1}-${Math.floor(Math.random() * 900 + 100)}`,
          days: 1,
          total: perDayTotal,
          eventDayLabel: dObj.dayLabel,
          scheduledDate: dObj.date,
          roomName: item.roomName || matchingSession?.roomName || 'Grand Ballroom A',
          sessionName:
            matchingSession?.sessionName || item.sessionName || 'General Conference Session',
          sessionStartTime:
            matchingSession?.startTime || item.sessionStartTime || '08:00',
          sessionEndTime: matchingSession?.endTime || item.sessionEndTime || '17:00',
        });
      }
    });
    setDraftEquipment(nextList);
    setBanner({
      type: 'success',
      text: `Equipment manifest broken into ${nextList.length} day-by-day & session-linked line items. Click "Save Schedule & Policy" to persist.`,
    });
  };

  const handleAddSessionRow = () => {
    const firstDay = eventDaysList[0] || {
      dayNumber: 1,
      dayLabel: 'Day 1',
      date: activeQuote.showStartDate,
    };
    setDraftSessions((prev) => [
      ...prev,
      {
        id: `SESS-${Date.now()}-${prev.length + 1}`,
        dayLabel: firstDay.dayLabel,
        date: firstDay.date,
        roomName: `Breakout Room ${201 + prev.length}`,
        sessionName: `Breakout Session ${prev.length + 1}`,
        startTime: '09:00',
        endTime: '11:30',
        roomSetup: 'Classroom',
        avNotes: 'Laser projector, podium mic, confidence monitor',
      },
    ]);
  };

  const handleSaveScheduleAndPolicy = async () => {
    setIsSavingScheduleAndPolicy(true);
    setBanner(null);
    try {
      const eqSub = draftEquipment.reduce((s, i) => s + i.total, 0);
      const lbSub = draftLabor.reduce((s, l) => s + l.total, 0);
      const dwAmt = (eqSub * (activeQuote.damageWaiverPercent || 0)) / 100;
      const taxAmt = ((eqSub + dwAmt) * (activeQuote.taxPercent || 0)) / 100;
      const discAmt = (eqSub * (activeQuote.clientDiscountPercent || 0)) / 100;
      const newTotal =
        eqSub + lbSub + (activeQuote.logisticsFee || 0) + dwAmt + taxAmt - discAmt;

      await updateQuote(activeQuote.id, {
        equipmentItems: draftEquipment,
        laborItems: draftLabor,
        conferenceSessions: draftSessions,
        termsAndCancellationPolicy: draftTermsPolicy,
        equipmentSubtotal: eqSub,
        laborSubtotal: lbSub,
        damageWaiverAmount: dwAmt,
        taxAmount: taxAmt,
        totalAmount: newTotal,
      });
      setBanner({
        type: 'success',
        text: 'Saved multi-day equipment manifest, conference rooms & timed sessions, and Terms & Cancellation Policy to proposal.',
      });
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Unable to save schedule and cancellation policy.',
      });
    } finally {
      setIsSavingScheduleAndPolicy(false);
    }
  };

  const handleApplyZipTaxInStudio = async () => {
    if (isContractSigned) return;
    const cleanZip = normalizeZipInput(draftEventZip);
    if (cleanZip.length !== 5) {
      setBanner({
        type: 'error',
        text: 'Enter a valid 5-digit Event ZIP Code to recalculate local sales tax.',
      });
      return;
    }
    setIsRecalculatingTax(true);
    setBanner(null);
    try {
      let resolved = lookupJurisdictionalTaxByZip(cleanZip);
      try {
        const resp = await authFetch(`/api/tax/lookup?zip=${encodeURIComponent(cleanZip)}`);
        if (resp.ok) {
          const body = await resp.json();
          if (body?.jurisdiction) {
            resolved = body.jurisdiction;
          }
        }
      } catch {
        // Fallback to deterministic lookup already resolved
      }
      if (!resolved) {
        setBanner({ type: 'error', text: `No tax jurisdiction found for ZIP ${cleanZip}.` });
        return;
      }

      const eqSub = draftEquipment.reduce((s, i) => s + i.total, 0);
      const lbSub = draftLabor.reduce((s, l) => s + l.total, 0);
      const dwAmt = (eqSub * (activeQuote.damageWaiverPercent || 0)) / 100;
      const newTaxPercent = resolved.combinedRate;
      const taxAmt = ((eqSub + dwAmt) * newTaxPercent) / 100;
      const discAmt = (eqSub * (activeQuote.clientDiscountPercent || 0)) / 100;
      const newTotal = eqSub + lbSub + (activeQuote.logisticsFee || 0) + dwAmt + taxAmt - discAmt;

      await updateQuote(activeQuote.id, {
        eventZipCode: cleanZip,
        taxJurisdiction: resolved,
        taxPercent: newTaxPercent,
        taxAmount: taxAmt,
        totalAmount: newTotal,
      });

      setBanner({
        type: 'success',
        text: `Applied ${resolved.city}, ${resolved.stateCode} (${cleanZip}) local tax rate of ${newTaxPercent.toFixed(3)}% (State ${resolved.stateRate}% + County ${resolved.countyRate}% + City ${resolved.cityRate}% + District ${resolved.specialDistrictRate}%).`,
      });
    } finally {
      setIsRecalculatingTax(false);
    }
  };

  const handleGenerateRentalAgreement = async () => {
    setIsGeneratingAgreement(true);
    setBanner(null);
    const quoteSnapshot: ClientQuote = {
      ...activeQuote,
      equipmentItems: draftEquipment,
      laborItems: draftLabor,
      conferenceSessions: draftSessions,
      termsAndCancellationPolicy: draftTermsPolicy,
    };
    try {
      const agreement = await generateRentalAgreementWithGemini({
        quote: quoteSnapshot,
        companySettings: settings,
        customInstructions: customClauseInstructions,
      });
      const bounded = agreement.formattedText.slice(0, 58000);
      const nowIso = agreement.generatedAt.slice(0, 64);
      setEditableAgreementText(bounded);
      await updateQuote(activeQuote.id, {
        conferenceSessions: draftSessions,
        termsAndCancellationPolicy: draftTermsPolicy,
        rentalAgreementText: bounded,
        rentalAgreementGeneratedAt: nowIso,
      });
      setBanner({
        type: 'success',
        text: `Gemini auto-generated PDF-ready Rental Agreement (${agreement.clauses.length} professional AV gear liability & cancellation clauses) and saved to Proposal ${activeQuote.quoteNumber}.`,
      });
    } catch {
      const fallback = buildStandardAvRentalAgreementFallback(
        quoteSnapshot,
        settings,
        customClauseInstructions
      );
      setEditableAgreementText(fallback.formattedText);
      await updateQuote(activeQuote.id, {
        conferenceSessions: draftSessions,
        termsAndCancellationPolicy: draftTermsPolicy,
        rentalAgreementText: fallback.formattedText,
        rentalAgreementGeneratedAt: fallback.generatedAt.slice(0, 64),
      });
      setBanner({
        type: 'success',
        text: 'Generated and saved PDF-ready Rental Agreement with standard professional AV liability and cancellation clauses.',
      });
    } finally {
      setIsGeneratingAgreement(false);
    }
  };

  const handleSaveEditedAgreement = async () => {
    setIsSavingAgreement(true);
    setBanner(null);
    try {
      const nowIso = new Date().toISOString().slice(0, 64);
      await updateQuote(activeQuote.id, {
        rentalAgreementText: editableAgreementText.slice(0, 58000),
        rentalAgreementGeneratedAt: nowIso,
      });
      setBanner({
        type: 'success',
        text: 'Saved custom PDF-ready rental agreement text to proposal.',
      });
    } finally {
      setIsSavingAgreement(false);
    }
  };

  const handleSaveLineApprovals = async () => {
    setIsSavingApprovals(true);
    setBanner(null);
    try {
      await updateQuote(activeQuote.id, {
        conferenceSessions: draftSessions,
        termsAndCancellationPolicy: draftTermsPolicy,
      });
      await updateClientLineApprovals(activeQuote.id, {
        equipmentItems: draftEquipment,
        laborItems: draftLabor,
        clientPortalNotes,
      });
      setBanner({
        type: 'success',
        text: `Saved client line-item review, multi-day assignments & cancellation policy (${approvedEqCount + approvedLaborCount} approved, ${changesRequestedCount} change requests).`,
      });
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Unable to save line approvals.',
      });
    } finally {
      setIsSavingApprovals(false);
    }
  };

  const handleMarkSentToClient = async () => {
    setBanner(null);
    if (activeQuote.status === 'Draft') {
      await updateQuoteStatus(activeQuote.id, 'Sent');
    }
    await updateQuote(activeQuote.id, {
      conferenceSessions: draftSessions,
      termsAndCancellationPolicy: draftTermsPolicy,
      ...(editableAgreementText && !activeQuote.rentalAgreementText
        ? {
            rentalAgreementText: editableAgreementText.slice(0, 58000),
            rentalAgreementGeneratedAt: new Date().toISOString().slice(0, 64),
          }
        : {}),
    });
    if (onOpenEmailCompose) {
      onOpenEmailCompose(activeQuote, portalUrl);
    } else {
      await handleCopyPortalLink();
      setBanner({
        type: 'success',
        text: `Proposal ${activeQuote.quoteNumber} marked as Sent and Client Approval Portal link copied (${portalUrl}).`,
      });
    }
  };

  // Signature pad pointer handlers
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isContractSigned) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);
    ctx.strokeStyle = '#111113';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    isDrawingRef.current = true;
    setHasDrawnStroke(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || isContractSigned) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setHasDrawnStroke(false);
  };

  const handleExecuteApprovalAndSignature = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isContractSigned) return;
    setBanner(null);

    if (!signerName.trim() || !signerEmail.trim()) {
      setBanner({
        type: 'error',
        text: 'Enter the authorized client signer name and email address.',
      });
      return;
    }
    if (!agreementAccepted) {
      setBanner({
        type: 'error',
        text: 'Check the box confirming acceptance of the Professional AV Equipment Rental Agreement, Liability Clauses & Cancellation Policy.',
      });
      return;
    }
    if (signatureMode === 'drawn' && !hasDrawnStroke) {
      setBanner({
        type: 'error',
        text: 'Draw a signature on the pad or switch to Typed Signature.',
      });
      return;
    }
    if (signatureMode === 'typed' && !typedSignature.trim()) {
      setBanner({
        type: 'error',
        text: 'Type the authorized signer legal name.',
      });
      return;
    }

    const signatureDataUrl =
      signatureMode === 'drawn'
        ? canvasRef.current?.toDataURL('image/png') || ''
        : renderTypedSignatureToDataUrl(typedSignature);

    const normalizedEq = draftEquipment.map((i) => ({
      ...i,
      clientApprovalStatus: (
        i.clientApprovalStatus === 'Changes Requested' ? 'Changes Requested' : 'Approved'
      ) as ClientLineApprovalStatus,
    }));
    const normalizedLb = draftLabor.map((l) => ({
      ...l,
      clientApprovalStatus: (
        l.clientApprovalStatus === 'Changes Requested' ? 'Changes Requested' : 'Approved'
      ) as ClientLineApprovalStatus,
    }));

    setIsExecutingSignature(true);
    try {
      await updateQuote(activeQuote.id, {
        conferenceSessions: draftSessions,
        termsAndCancellationPolicy: draftTermsPolicy,
        ...(editableAgreementText && editableAgreementText !== activeQuote.rentalAgreementText
          ? {
              rentalAgreementText: editableAgreementText.slice(0, 58000),
              rentalAgreementGeneratedAt: new Date().toISOString().slice(0, 64),
            }
          : {}),
      });

      const signed = await signQuoteContract(activeQuote.id, {
        signerName: signerName.trim(),
        signerTitle: signerTitle.trim(),
        signerEmail: signerEmail.trim(),
        signerCompany: activeQuote.clientCompany,
        signatureMode,
        signatureDataUrl,
        typedSignature: signatureMode === 'typed' ? typedSignature.trim() : undefined,
        agreementAccepted: true,
        equipmentItems: normalizedEq,
        laborItems: normalizedLb,
        clientPortalNotes,
        approvedTotalAmount: activeQuote.totalAmount,
      });

      setBanner({
        type: 'success',
        text: `Proposal ${activeQuote.quoteNumber} approved and digitally executed by ${signed.signerName} (${signed.contractHash}). Fleet gear reserved.`,
      });
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Failed to execute client proposal approval.',
      });
    } finally {
      setIsExecutingSignature(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-6xl w-full overflow-hidden shadow-2xl my-auto flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-4 bg-neutral-950/70">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-amber-400">
                {activeQuote.quoteNumber}
              </span>
              <span className="px-2 py-0.5 rounded bg-neutral-800 border border-neutral-700 font-mono text-[11px] text-neutral-300">
                Portal Code: {projectCode}
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                  activeQuote.status === 'Approved' || activeQuote.status === 'Completed'
                    ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40'
                    : activeQuote.status === 'Sent'
                    ? 'bg-sky-950 text-sky-300 border border-sky-500/40'
                    : 'bg-amber-950 text-amber-300 border border-amber-500/40'
                }`}
              >
                {activeQuote.status}
              </span>
            </div>
            <h2 className="text-lg font-bold text-white mt-0.5">
              Client Proposal, Multi-Day Conference Schedule &amp; Approval Studio — {activeQuote.eventName}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveQuoteForPrint(activeQuote)}
              className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-lg text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 text-amber-400" />
              <span>Print / PDF Proposal &amp; Agreement</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                navigateToPath(portalPath);
              }}
              className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 border border-amber-500/30 rounded-lg text-xs font-semibold text-amber-300 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              title="Open full-page Client Approval Portal view"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Client Portal Page</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 py-2.5 bg-neutral-950/40 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('proposal')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'proposal'
                  ? 'bg-amber-400 text-neutral-950'
                  : 'bg-neutral-800/80 text-neutral-300 hover:text-white'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>1. Multi-Day Manifest, Rooms/Sessions &amp; Terms Policy</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('agreement')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'agreement'
                  ? 'bg-amber-400 text-neutral-950'
                  : 'bg-neutral-800/80 text-neutral-300 hover:text-white'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              <span>2. Gemini PDF-Ready Rental Agreement &amp; AV Liability</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('send-approve')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'send-approve'
                  ? 'bg-amber-400 text-neutral-950'
                  : 'bg-neutral-800/80 text-neutral-300 hover:text-white'
              }`}
            >
              <FileSignature className="w-3.5 h-3.5" />
              <span>
                3. Send to Client &amp; {isContractSigned ? 'Signed Certificate' : 'Client E-Signature'}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyPortalLink}
              className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 rounded-lg text-xs font-mono text-neutral-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {copiedPortalUrl ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-amber-400" />
              )}
              <span>{copiedPortalUrl ? 'Copied Client Link!' : 'Copy Client Approval Link'}</span>
            </button>
            <button
              type="button"
              onClick={handleMarkSentToClient}
              className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-bold rounded-lg text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send Proposal to Client</span>
            </button>
          </div>
        </div>

        {/* Status Banner */}
        {banner && (
          <div
            className={`mx-6 mt-4 px-4 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-3 ${
              banner.type === 'success'
                ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-950/70 border-rose-500/40 text-rose-200'
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-neutral-300 hover:text-white font-mono text-[11px] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Body Content */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* ==================== TAB 1: INTERACTIVE CLIENT PROPOSAL ==================== */}
          {activeTab === 'proposal' && (
            <div className="space-y-6">
              {/* Proposal Executive Header Card */}
              <div className="bg-neutral-950/80 border border-neutral-800 rounded-xl p-5 grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="space-y-1">
                  <span className="text-[10px] font-mono uppercase text-neutral-400">
                    Prepared For Client
                  </span>
                  <p className="text-base font-bold text-white flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>{activeQuote.clientCompany || activeQuote.clientName}</span>
                  </p>
                  <p className="text-xs text-neutral-300">
                    {activeQuote.clientName} · {activeQuote.clientEmail}
                  </p>
                  <p className="text-xs text-neutral-400">{activeQuote.clientPhone}</p>
                </div>

                <div className="space-y-1">
                  <span className="text-[10px] font-mono uppercase text-neutral-400">
                    Venue &amp; Multi-Day Production Schedule ({eventDaysList.length} Days)
                  </span>
                  <p className="text-base font-bold text-white flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>{activeQuote.venueName}</span>
                  </p>
                  <p className="text-xs text-neutral-400">{activeQuote.venueAddress}</p>
                  <p className="text-xs font-mono text-neutral-300 flex items-center gap-1.5 pt-0.5">
                    <Calendar className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      Load-In {activeQuote.loadInDate} · Show {activeQuote.showStartDate} –{' '}
                      {activeQuote.showEndDate}
                    </span>
                  </p>
                </div>

                <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase text-neutral-400">
                      Proposal Total
                    </span>
                    <span className="text-[11px] font-mono text-emerald-400">
                      {approvedEqCount + approvedLaborCount}/
                      {draftEquipment.length + draftLabor.length} Lines Approved
                    </span>
                  </div>
                  <div className="text-2xl font-black font-mono text-amber-400 tabular-nums">
                    ${activeQuote.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-[11px] font-mono text-neutral-400 tabular-nums">
                    Tax: {activeQuote.taxPercent}% ($
                    {activeQuote.taxAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })})
                    {activeQuote.taxJurisdiction
                      ? ` · ${activeQuote.taxJurisdiction.city}, ${activeQuote.taxJurisdiction.stateCode} ${activeQuote.taxJurisdiction.zipCode}`
                      : activeQuote.eventZipCode
                      ? ` · ZIP ${activeQuote.eventZipCode}`
                      : ''}
                  </div>
                  {!isContractSigned && (
                    <div className="flex items-center gap-1.5 pt-1 border-t border-neutral-800">
                      <Calculator className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={5}
                        value={draftEventZip}
                        onChange={(e) => setDraftEventZip(normalizeZipInput(e.target.value))}
                        placeholder="Event ZIP"
                        className="w-24 h-7 px-2 bg-neutral-950 border border-neutral-700 rounded text-[11px] font-mono text-white"
                      />
                      <button
                        type="button"
                        disabled={isRecalculatingTax || draftEventZip.length !== 5}
                        onClick={() => void handleApplyZipTaxInStudio()}
                        className="h-7 px-2.5 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 border border-neutral-700 rounded text-[11px] font-semibold text-amber-300 cursor-pointer whitespace-nowrap"
                      >
                        {isRecalculatingTax ? 'Applying...' : 'Apply ZIP Tax'}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Section A: Conference Rooms & Timed Sessions Schedule */}
              <div className="bg-neutral-950/70 border border-neutral-800 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-emerald-400" />
                      <span>
                        1. Conference Rooms &amp; Timed Sessions Schedule ({draftSessions.length} sessions)
                      </span>
                    </h3>
                    <p className="text-[11px] text-neutral-400">
                      Breakdown of plenary halls, breakout rooms, setup styles, and session times across conference days.
                    </p>
                  </div>
                  {!isContractSigned && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleAddSessionRow}
                        className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 border border-emerald-500/40 rounded-lg text-xs font-semibold text-emerald-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Room / Session</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveScheduleAndPolicy}
                        disabled={isSavingScheduleAndPolicy}
                        className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold rounded-lg text-xs cursor-pointer whitespace-nowrap"
                      >
                        {isSavingScheduleAndPolicy ? 'Saving...' : 'Save Schedule & Policy'}
                      </button>
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-neutral-900 text-neutral-400 font-mono text-[10px] uppercase border-b border-neutral-800">
                      <tr>
                        <th className="py-2.5 px-4">Day &amp; Date</th>
                        <th className="py-2.5 px-3">Conference Room / Space</th>
                        <th className="py-2.5 px-3">Session Title</th>
                        <th className="py-2.5 px-3">Time Window</th>
                        <th className="py-2.5 px-3">Room Setup &amp; AV Notes</th>
                        {!isContractSigned && <th className="py-2.5 px-3 text-center">Del</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-800/70">
                      {draftSessions.map((session, sIdx) => (
                        <tr key={session.id} className="hover:bg-neutral-900/40">
                          <td className="py-2 px-4">
                            <div className="flex items-center gap-1.5">
                              <select
                                disabled={isContractSigned}
                                value={session.dayLabel}
                                onChange={(e) => {
                                  const nextDay = e.target.value;
                                  const match = eventDaysList.find((d) => d.dayLabel === nextDay);
                                  const updated = [...draftSessions];
                                  updated[sIdx] = {
                                    ...updated[sIdx],
                                    dayLabel: nextDay,
                                    date: match ? match.date : updated[sIdx].date,
                                  };
                                  setDraftSessions(updated);
                                }}
                                className="h-7 px-2 bg-neutral-900 border border-neutral-700 rounded text-xs font-mono text-amber-300"
                              >
                                {eventDaysList.map((d) => (
                                  <option key={d.dayLabel} value={d.dayLabel}>
                                    {d.dayLabel}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="date"
                                disabled={isContractSigned}
                                value={session.date}
                                onChange={(e) => {
                                  const updated = [...draftSessions];
                                  updated[sIdx] = { ...updated[sIdx], date: e.target.value };
                                  setDraftSessions(updated);
                                }}
                                className="h-7 px-2 bg-neutral-900 border border-neutral-700 rounded text-[11px] font-mono text-neutral-200"
                              />
                            </div>
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              disabled={isContractSigned}
                              value={session.roomName}
                              onChange={(e) => {
                                const updated = [...draftSessions];
                                updated[sIdx] = { ...updated[sIdx], roomName: e.target.value };
                                setDraftSessions(updated);
                              }}
                              className="w-full min-w-[140px] h-7 px-2 bg-neutral-900 border border-neutral-700 rounded text-xs text-white font-semibold"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              disabled={isContractSigned}
                              value={session.sessionName}
                              onChange={(e) => {
                                const updated = [...draftSessions];
                                updated[sIdx] = { ...updated[sIdx], sessionName: e.target.value };
                                setDraftSessions(updated);
                              }}
                              className="w-full min-w-[160px] h-7 px-2 bg-neutral-900 border border-neutral-700 rounded text-xs text-white"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <div className="flex items-center gap-1 font-mono tabular-nums">
                              <input
                                type="time"
                                disabled={isContractSigned}
                                value={session.startTime}
                                onChange={(e) => {
                                  const updated = [...draftSessions];
                                  updated[sIdx] = { ...updated[sIdx], startTime: e.target.value };
                                  setDraftSessions(updated);
                                }}
                                className="h-7 px-1.5 bg-neutral-900 border border-neutral-700 rounded text-[11px] text-white font-mono"
                              />
                              <span className="text-neutral-500">–</span>
                              <input
                                type="time"
                                disabled={isContractSigned}
                                value={session.endTime}
                                onChange={(e) => {
                                  const updated = [...draftSessions];
                                  updated[sIdx] = { ...updated[sIdx], endTime: e.target.value };
                                  setDraftSessions(updated);
                                }}
                                className="h-7 px-1.5 bg-neutral-900 border border-neutral-700 rounded text-[11px] text-white font-mono"
                              />
                            </div>
                          </td>
                          <td className="py-2 px-3">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                disabled={isContractSigned}
                                value={session.roomSetup || ''}
                                onChange={(e) => {
                                  const updated = [...draftSessions];
                                  updated[sIdx] = { ...updated[sIdx], roomSetup: e.target.value };
                                  setDraftSessions(updated);
                                }}
                                placeholder="Setup"
                                className="w-24 h-7 px-2 bg-neutral-900 border border-neutral-700 rounded text-[11px] text-neutral-300"
                              />
                              <input
                                type="text"
                                disabled={isContractSigned}
                                value={session.avNotes || ''}
                                onChange={(e) => {
                                  const updated = [...draftSessions];
                                  updated[sIdx] = { ...updated[sIdx], avNotes: e.target.value };
                                  setDraftSessions(updated);
                                }}
                                placeholder="AV notes"
                                className="w-full min-w-[130px] h-7 px-2 bg-neutral-900 border border-neutral-700 rounded text-[11px] text-neutral-300"
                              />
                            </div>
                          </td>
                          {!isContractSigned && (
                            <td className="py-2 px-3 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftSessions(draftSessions.filter((_, i) => i !== sIdx))
                                }
                                className="p-1 text-neutral-500 hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Section B: Multi-Day & Room-Segmented Equipment Line-By-Line Approval Table */}
              <div className="bg-neutral-950/70 border border-neutral-800 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                      2. Multi-Day Equipment &amp; ADI Global Integration Manifest ({draftEquipment.length} items)
                    </h3>
                    <p className="text-[11px] text-neutral-400">
                      Filter or break equipment down across event days, conference rooms, and timed sessions.
                    </p>
                  </div>
                  {!isContractSigned && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSplitAllMultiDayEquipment}
                        className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 border border-emerald-500/40 rounded-lg text-xs font-semibold text-emerald-300 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>Break Manifest Into Daily Lines</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDraftEquipment((prev) =>
                            prev.map((i) => ({ ...i, clientApprovalStatus: 'Approved' }))
                          );
                          setDraftLabor((prev) =>
                            prev.map((l) => ({ ...l, clientApprovalStatus: 'Approved' }))
                          );
                        }}
                        className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-lg text-xs font-semibold text-emerald-300 cursor-pointer whitespace-nowrap"
                      >
                        Approve All Lines
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveLineApprovals}
                        disabled={isSavingApprovals}
                        className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold rounded-lg text-xs cursor-pointer whitespace-nowrap"
                      >
                        {isSavingApprovals ? 'Saving...' : 'Save Line Approvals'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Day & Room Filter Strip */}
                <div className="px-5 py-2.5 bg-neutral-900/70 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-mono uppercase text-neutral-400 mr-1">
                      Event Day:
                    </span>
                    <button
                      type="button"
                      onClick={() => setManifestDayFilter('ALL')}
                      className={`px-2.5 py-1 rounded text-[11px] font-mono font-semibold cursor-pointer ${
                        manifestDayFilter === 'ALL'
                          ? 'bg-amber-400 text-neutral-950'
                          : 'bg-neutral-950 text-neutral-300 border border-neutral-800'
                      }`}
                    >
                      All Days ({draftEquipment.length})
                    </button>
                    {eventDaysList.map((d) => (
                      <button
                        key={d.dayLabel}
                        type="button"
                        onClick={() => setManifestDayFilter(d.dayLabel)}
                        className={`px-2.5 py-1 rounded text-[11px] font-mono font-semibold cursor-pointer ${
                          manifestDayFilter === d.dayLabel
                            ? 'bg-amber-400 text-neutral-950'
                            : 'bg-neutral-950 text-neutral-300 border border-neutral-800'
                        }`}
                      >
                        {d.dayLabel} ({d.date})
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono uppercase text-neutral-400">Room:</span>
                    <select
                      value={manifestRoomFilter}
                      onChange={(e) => setManifestRoomFilter(e.target.value)}
                      className="h-7 px-2 bg-neutral-950 border border-neutral-700 rounded text-xs text-white"
                    >
                      <option value="ALL">All Rooms</option>
                      {availableRooms.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-neutral-900 text-neutral-400 font-mono text-[10px] uppercase border-b border-neutral-800">
                      <tr>
                        <th className="py-2.5 px-4">Equipment / Integration Hardware</th>
                        <th className="py-2.5 px-3">Assigned Day</th>
                        <th className="py-2.5 px-3">Conference Room &amp; Session Time</th>
                        <th className="py-2.5 px-2 text-center">Qty</th>
                        <th className="py-2.5 px-2 text-center">Days</th>
                        <th className="py-2.5 px-3 text-right">Rate</th>
                        <th className="py-2.5 px-3 text-right">Total</th>
                        <th className="py-2.5 px-4 text-right">Client Decision</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-800/70">
                      {draftEquipment
                        .map((item, idx) => ({ item, idx }))
                        .filter(({ item }) => {
                          const matchDay =
                            manifestDayFilter === 'ALL' ||
                            item.eventDayLabel === manifestDayFilter ||
                            !item.eventDayLabel ||
                            item.eventDayLabel === 'All Event Days';
                          const matchRoom =
                            manifestRoomFilter === 'ALL' ||
                            (item.roomName || 'Grand Ballroom A') === manifestRoomFilter;
                          return matchDay && matchRoom;
                        })
                        .map(({ item, idx }) => {
                          const status = item.clientApprovalStatus || 'Pending';
                          return (
                            <tr key={item.id} className="hover:bg-neutral-900/40">
                              <td className="py-2.5 px-4">
                                <div className="font-semibold text-white">{item.name}</div>
                                <div className="text-[10px] text-neutral-400 font-mono">
                                  {item.category}
                                  {item.adiPartNumber
                                    ? ` · ADI #${item.adiPartNumber} (${item.pricingMode || 'rental'})`
                                    : ' · Rental Fleet'}
                                </div>
                              </td>
                              <td className="py-2.5 px-3">
                                <select
                                  disabled={isContractSigned}
                                  value={item.eventDayLabel || 'All Event Days'}
                                  onChange={(e) => {
                                    const nextDay = e.target.value;
                                    const match = eventDaysList.find((d) => d.dayLabel === nextDay);
                                    const updated = [...draftEquipment];
                                    updated[idx] = {
                                      ...updated[idx],
                                      eventDayLabel: nextDay,
                                      scheduledDate: match
                                        ? match.date
                                        : activeQuote.showStartDate,
                                    };
                                    setDraftEquipment(updated);
                                  }}
                                  className="h-7 px-2 bg-neutral-900 border border-neutral-700 rounded text-[11px] font-mono text-amber-300"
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
                                      disabled={isContractSigned}
                                      value={item.roomName || ''}
                                      onChange={(e) => {
                                        const updated = [...draftEquipment];
                                        updated[idx] = {
                                          ...updated[idx],
                                          roomName: e.target.value,
                                        };
                                        setDraftEquipment(updated);
                                      }}
                                      placeholder="Room (e.g. Grand Ballroom)"
                                      className="w-36 h-6 px-2 bg-neutral-900 border border-neutral-700 rounded text-[11px] text-white"
                                    />
                                    {!isContractSigned && (
                                      <select
                                        value=""
                                        onChange={(e) => {
                                          const picked = draftSessions.find(
                                            (s) => s.id === e.target.value
                                          );
                                          if (!picked) return;
                                          const updated = [...draftEquipment];
                                          updated[idx] = {
                                            ...updated[idx],
                                            eventDayLabel: picked.dayLabel,
                                            scheduledDate: picked.date,
                                            roomName: picked.roomName,
                                            sessionName: picked.sessionName,
                                            sessionStartTime: picked.startTime,
                                            sessionEndTime: picked.endTime,
                                          };
                                          setDraftEquipment(updated);
                                        }}
                                        className="h-6 px-1.5 bg-neutral-900 border border-neutral-700 rounded text-[10px] text-emerald-300"
                                      >
                                        <option value="">Link Session...</option>
                                        {draftSessions.map((s) => (
                                          <option key={s.id} value={s.id}>
                                            {s.dayLabel} · {s.roomName} · {s.sessionName} ({s.startTime}–{s.endTime})
                                          </option>
                                        ))}
                                      </select>
                                    )}
                                  </div>
                                  <div className="text-[10px] font-mono text-neutral-400">
                                    {item.sessionName || 'General Room Schedule'}{' '}
                                    {item.sessionStartTime || item.sessionEndTime
                                      ? `(${item.sessionStartTime || '08:00'}–${item.sessionEndTime || '17:00'})`
                                      : ''}
                                  </div>
                                </div>
                              </td>
                              <td className="py-2.5 px-2 text-center font-mono tabular-nums text-neutral-200">
                                {item.quantity}
                              </td>
                              <td className="py-2.5 px-2 text-center font-mono tabular-nums text-neutral-200">
                                {item.days}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-300">
                                ${item.dayRate.toFixed(2)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-white">
                                ${item.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                              </td>
                              <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isContractSigned}
                                    onClick={() =>
                                      setDraftEquipment((prev) =>
                                        prev.map((row) =>
                                          row.id === item.id
                                            ? { ...row, clientApprovalStatus: 'Approved' }
                                            : row
                                        )
                                      )
                                    }
                                    className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                                      status === 'Approved'
                                        ? 'bg-emerald-950 border-emerald-500/50 text-emerald-300'
                                        : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                                    }`}
                                  >
                                    {status === 'Approved' ? 'Approved' : 'Approve'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isContractSigned}
                                    onClick={() =>
                                      setDraftEquipment((prev) =>
                                        prev.map((row) =>
                                          row.id === item.id
                                            ? { ...row, clientApprovalStatus: 'Changes Requested' }
                                            : row
                                        )
                                      )
                                    }
                                    className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                                      status === 'Changes Requested'
                                        ? 'bg-amber-950 border-amber-500/50 text-amber-300'
                                        : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                                    }`}
                                  >
                                    Request Change
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Section C: Crew & Engineering Table */}
              <div className="bg-neutral-950/70 border border-neutral-800 rounded-xl overflow-hidden">
                <div className="px-5 py-3 border-b border-neutral-800 flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2">
                    <Users className="w-3.5 h-3.5 text-amber-400" />
                    <span>3. Technical Production Crew ({draftLabor.length} roles)</span>
                  </h3>
                  <span className="font-mono text-xs text-neutral-400 tabular-nums">
                    Labor Subtotal: $
                    {activeQuote.laborSubtotal.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                    })}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-neutral-900 text-neutral-400 font-mono text-[10px] uppercase border-b border-neutral-800">
                      <tr>
                        <th className="py-2.5 px-4">Role &amp; Call Phase</th>
                        <th className="py-2.5 px-3 text-center">Techs</th>
                        <th className="py-2.5 px-3 text-center">Days / Hrs</th>
                        <th className="py-2.5 px-3 text-right">Rate</th>
                        <th className="py-2.5 px-3 text-right">Total</th>
                        <th className="py-2.5 px-4 text-right">Client Decision</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-800/70">
                      {draftLabor.map((labor) => {
                        const status = labor.clientApprovalStatus || 'Pending';
                        return (
                          <tr key={labor.id} className="hover:bg-neutral-900/40">
                            <td className="py-2.5 px-4">
                              <div className="font-semibold text-white">{labor.role}</div>
                              <div className="text-[10px] text-neutral-500">
                                {labor.callType} ({labor.rateType})
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono tabular-nums text-neutral-200">
                              {labor.quantity}
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono tabular-nums text-neutral-200">
                              {labor.daysOrHours}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-300">
                              ${labor.rate.toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-white">
                              ${labor.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isContractSigned}
                                  onClick={() =>
                                    setDraftLabor((prev) =>
                                      prev.map((row) =>
                                        row.id === labor.id
                                          ? { ...row, clientApprovalStatus: 'Approved' }
                                          : row
                                      )
                                    )
                                  }
                                  className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                                    status === 'Approved'
                                      ? 'bg-emerald-950 border-emerald-500/50 text-emerald-300'
                                      : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                                  }`}
                                >
                                  {status === 'Approved' ? 'Approved' : 'Approve'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isContractSigned}
                                  onClick={() =>
                                    setDraftLabor((prev) =>
                                      prev.map((row) =>
                                        row.id === labor.id
                                          ? { ...row, clientApprovalStatus: 'Changes Requested' }
                                          : row
                                      )
                                    )
                                  }
                                  className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                                    status === 'Changes Requested'
                                      ? 'bg-amber-950 border-amber-500/50 text-amber-300'
                                      : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                                  }`}
                                >
                                  Request Change
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Section D: Terms & Cancellation Policy Section */}
              <div className="bg-neutral-950/70 border border-neutral-800 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800 pb-3">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2">
                      <FileCheck2 className="w-4 h-4 text-amber-400" />
                      <span>4. Production Terms &amp; Cancellation Policy Section</span>
                    </h3>
                    <p className="text-[11px] text-neutral-400">
                      Graduated cancellation fee schedule, deposit retainer, crew overtime terms, and COI liability provisions.
                    </p>
                  </div>
                  {!isContractSigned && (
                    <button
                      type="button"
                      onClick={handleSaveScheduleAndPolicy}
                      disabled={isSavingScheduleAndPolicy}
                      className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold rounded-lg text-xs cursor-pointer whitespace-nowrap"
                    >
                      {isSavingScheduleAndPolicy ? 'Saving...' : 'Save Terms & Cancellation Policy'}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                  <div className="bg-neutral-900 border border-neutral-800 rounded-lg p-3">
                    <span className="text-[10px] font-mono uppercase text-neutral-400 block">
                      Booking Deposit
                    </span>
                    <div className="mt-1 flex items-center gap-1">
                      <input
                        type="number"
                        disabled={isContractSigned}
                        value={draftTermsPolicy.depositPercent}
                        onChange={(e) =>
                          setDraftTermsPolicy({
                            ...draftTermsPolicy,
                            depositPercent: Number(e.target.value),
                          })
                        }
                        className="w-16 px-2 py-1 bg-neutral-950 border border-neutral-700 rounded font-mono font-bold text-white tabular-nums"
                      />
                      <span className="font-mono text-neutral-400">%</span>
                    </div>
                  </div>
                  <div className="bg-neutral-900 border border-neutral-800 rounded-lg p-3">
                    <span className="text-[10px] font-mono uppercase text-neutral-400 block">
                      Cancel 30+ Days
                    </span>
                    <div className="mt-1 flex items-center gap-1">
                      <input
                        type="number"
                        disabled={isContractSigned}
                        value={draftTermsPolicy.tier30PlusDaysPercent}
                        onChange={(e) =>
                          setDraftTermsPolicy({
                            ...draftTermsPolicy,
                            tier30PlusDaysPercent: Number(e.target.value),
                          })
                        }
                        className="w-16 px-2 py-1 bg-neutral-950 border border-neutral-700 rounded font-mono font-bold text-amber-300 tabular-nums"
                      />
                      <span className="font-mono text-neutral-400">% Fee</span>
                    </div>
                  </div>
                  <div className="bg-neutral-900 border border-neutral-800 rounded-lg p-3">
                    <span className="text-[10px] font-mono uppercase text-neutral-400 block">
                      Cancel 15–29 Days
                    </span>
                    <div className="mt-1 flex items-center gap-1">
                      <input
                        type="number"
                        disabled={isContractSigned}
                        value={draftTermsPolicy.tier15To29DaysPercent}
                        onChange={(e) =>
                          setDraftTermsPolicy({
                            ...draftTermsPolicy,
                            tier15To29DaysPercent: Number(e.target.value),
                          })
                        }
                        className="w-16 px-2 py-1 bg-neutral-950 border border-neutral-700 rounded font-mono font-bold text-amber-300 tabular-nums"
                      />
                      <span className="font-mono text-neutral-400">% Fee</span>
                    </div>
                  </div>
                  <div className="bg-neutral-900 border border-neutral-800 rounded-lg p-3">
                    <span className="text-[10px] font-mono uppercase text-neutral-400 block">
                      Cancel &lt;14 Days
                    </span>
                    <div className="mt-1 flex items-center gap-1">
                      <input
                        type="number"
                        disabled={isContractSigned}
                        value={draftTermsPolicy.tierUnder14DaysPercent}
                        onChange={(e) =>
                          setDraftTermsPolicy({
                            ...draftTermsPolicy,
                            tierUnder14DaysPercent: Number(e.target.value),
                          })
                        }
                        className="w-16 px-2 py-1 bg-neutral-950 border border-neutral-700 rounded font-mono font-bold text-rose-400 tabular-nums"
                      />
                      <span className="font-mono text-neutral-400">% Fee</span>
                    </div>
                  </div>
                  <div className="bg-neutral-900 border border-neutral-800 rounded-lg p-3 col-span-2 sm:col-span-1">
                    <span className="text-[10px] font-mono uppercase text-neutral-400 block">
                      Payment Schedule
                    </span>
                    <input
                      type="text"
                      disabled={isContractSigned}
                      value={draftTermsPolicy.paymentTermsLabel}
                      onChange={(e) =>
                        setDraftTermsPolicy({
                          ...draftTermsPolicy,
                          paymentTermsLabel: e.target.value,
                        })
                      }
                      className="mt-1 w-full px-2 py-1 bg-neutral-950 border border-neutral-700 rounded text-xs text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                      General Production &amp; Equipment Rental Terms
                    </label>
                    <textarea
                      rows={4}
                      disabled={isContractSigned}
                      value={draftTermsPolicy.termsText}
                      onChange={(e) =>
                        setDraftTermsPolicy({
                          ...draftTermsPolicy,
                          termsText: e.target.value,
                        })
                      }
                      className="w-full p-3 bg-neutral-900 border border-neutral-700 rounded-lg text-xs text-neutral-200 leading-relaxed"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                      Cancellation, Postponement &amp; Force Majeure Policy
                    </label>
                    <textarea
                      rows={4}
                      disabled={isContractSigned}
                      value={draftTermsPolicy.cancellationPolicyText}
                      onChange={(e) =>
                        setDraftTermsPolicy({
                          ...draftTermsPolicy,
                          cancellationPolicyText: e.target.value,
                        })
                      }
                      className="w-full p-3 bg-neutral-900 border border-neutral-700 rounded-lg text-xs text-neutral-200 leading-relaxed"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== TAB 2: GEMINI RENTAL AGREEMENT & AV LIABILITY ==================== */}
          {activeTab === 'agreement' && (
            <div className="space-y-4">
              <div className="bg-neutral-950/80 border border-neutral-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-400" />
                      <span>
                        Gemini Auto-Generated PDF-Ready Rental Agreement &amp; AV Gear Liability Clauses
                      </span>
                    </h3>
                    <p className="text-xs text-neutral-400">
                      Tailored to Quote {activeQuote.quoteNumber} ({activeQuote.eventName} at{' '}
                      {activeQuote.venueName}) including multi-day conference room/session schedules,
                      Care/Custody/Control, ${replacementValueEstimate.toLocaleString()} Replacement
                      Value Liability, and graduated cancellation policy clauses.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleGenerateRentalAgreement}
                      disabled={isGeneratingAgreement}
                      className="px-4 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-neutral-950 font-bold rounded-lg text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      {isGeneratingAgreement ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Sparkles className="w-4 h-4" />
                      )}
                      <span>
                        {isGeneratingAgreement
                          ? 'Drafting with Gemini...'
                          : 'Auto-Generate with Gemini AI'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveEditedAgreement}
                      disabled={isSavingAgreement}
                      className="px-3.5 py-2 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-white font-semibold rounded-lg text-xs cursor-pointer whitespace-nowrap"
                    >
                      {isSavingAgreement ? 'Saving...' : 'Save Agreement Text'}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                    Optional Special Rider / Venue Liability Instructions for Gemini
                  </label>
                  <input
                    type="text"
                    value={customClauseInstructions}
                    onChange={(e) => setCustomClauseInstructions(e.target.value)}
                    placeholder="e.g. Outdoor festival rain cover requirement, union house steward coordination, or 24-hour overnight security guard mandate..."
                    className="w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono text-[11px] uppercase text-neutral-400">
                    PDF-Ready Rental Agreement Document (Editable prior to PDF export &amp; client execution)
                  </span>
                  {activeQuote.rentalAgreementGeneratedAt && (
                    <span className="font-mono text-[11px] text-emerald-400">
                      Last Generated: {new Date(activeQuote.rentalAgreementGeneratedAt).toLocaleString()}
                    </span>
                  )}
                </div>
                <textarea
                  rows={18}
                  value={editableAgreementText}
                  onChange={(e) => setEditableAgreementText(e.target.value)}
                  className="w-full bg-neutral-950 border border-neutral-800 focus:border-amber-400 focus:outline-none rounded-xl p-4 font-mono text-xs text-neutral-200 leading-relaxed"
                />
              </div>
            </div>
          )}

          {/* ==================== TAB 3: SEND TO CLIENT & E-SIGNATURE ==================== */}
          {activeTab === 'send-approve' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              {/* Left Column: Dispatch Proposal Link & Email to Client */}
              <div className="bg-neutral-950/80 border border-neutral-800 rounded-xl p-5 space-y-4">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400">
                    Client Dispatch &amp; Portal Access
                  </span>
                  <h3 className="text-base font-bold text-white mt-0.5">
                    Send Proposal for Client Review &amp; Approval
                  </h3>
                  <p className="text-xs text-neutral-400 mt-1">
                    Share the dedicated Client Portal link or dispatch via email so{' '}
                    <span className="text-white font-semibold">{activeQuote.clientName}</span> (
                    {activeQuote.clientCompany}) can inspect the multi-day equipment manifest,
                    conference room &amp; session schedule, Terms &amp; Cancellation Policy, and sign
                    electronically.
                  </p>
                </div>

                <div className="bg-neutral-900 border border-neutral-800 rounded-lg p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-neutral-400">Unique Project Access Code:</span>
                    <span className="font-mono font-bold text-amber-400">{projectCode}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={portalUrl}
                      className="flex-1 bg-neutral-950 border border-neutral-800 rounded px-3 py-2 text-xs font-mono text-neutral-300"
                    />
                    <button
                      type="button"
                      onClick={handleCopyPortalLink}
                      className="px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      {copiedPortalUrl ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      <span>{copiedPortalUrl ? 'Copied' : 'Copy URL'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleMarkSentToClient}
                    className="py-2.5 px-4 bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold rounded-lg text-xs flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Mail className="w-4 h-4" />
                    <span>Email Proposal to Client</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveQuoteForPrint(activeQuote)}
                    className="py-2.5 px-4 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-white font-semibold rounded-lg text-xs flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Printer className="w-4 h-4 text-amber-400" />
                    <span>Export PDF Proposal</span>
                  </button>
                </div>

                <div className="pt-3 border-t border-neutral-800 space-y-2">
                  <label className="block text-[10px] font-mono uppercase text-neutral-400">
                    Client Portal Notes / Revision Comments
                  </label>
                  <textarea
                    rows={3}
                    value={clientPortalNotes}
                    onChange={(e) => setClientPortalNotes(e.target.value)}
                    placeholder="Notes from client regarding dock access, COI certificates, or billing PO..."
                    className="w-full bg-neutral-900 border border-neutral-800 rounded-lg p-3 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              {/* Right Column: Client Approval & Binding E-Signature */}
              {isContractSigned && activeQuote.contractSignature ? (
                <div className="bg-neutral-950/90 border border-emerald-500/40 rounded-xl p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3 border-b border-neutral-800 pb-3">
                    <div>
                      <span className="text-[11px] font-mono uppercase text-emerald-400 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4" />
                        <span>Client Approved &amp; Digitally Executed</span>
                      </span>
                      <h3 className="text-lg font-bold text-white mt-0.5">
                        Executed Proposal Certificate
                      </h3>
                    </div>
                    <FileCheck2 className="w-6 h-6 text-emerald-400 shrink-0" />
                  </div>

                  <div className="bg-white rounded-lg p-4 border border-neutral-200">
                    <div className="text-[10px] font-mono uppercase text-neutral-500 mb-1">
                      Authorized Signature ({activeQuote.contractSignature.signatureMode})
                    </div>
                    {activeQuote.contractSignature.signatureDataUrl ? (
                      <img
                        src={activeQuote.contractSignature.signatureDataUrl}
                        alt="Client Signature"
                        className="h-20 w-auto object-contain"
                      />
                    ) : (
                      <div className="font-serif italic text-2xl text-neutral-900 py-2">
                        {activeQuote.contractSignature.typedSignature ||
                          activeQuote.contractSignature.signerName}
                      </div>
                    )}
                  </div>

                  <div className="bg-neutral-900 border border-neutral-800 rounded-lg p-3.5 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-neutral-400">Signer:</span>
                      <span className="font-bold text-white">
                        {activeQuote.contractSignature.signerName}
                        {activeQuote.contractSignature.signerTitle
                          ? ` (${activeQuote.contractSignature.signerTitle})`
                          : ''}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-neutral-400">Email:</span>
                      <span className="font-mono text-neutral-200">
                        {activeQuote.contractSignature.signerEmail}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-neutral-400">Approved Amount:</span>
                      <span className="font-mono font-bold text-amber-400 tabular-nums">
                        $
                        {activeQuote.contractSignature.approvedTotalAmount.toLocaleString(
                          undefined,
                          { minimumFractionDigits: 2 }
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-neutral-400">Verification Hash:</span>
                      <span className="font-mono text-emerald-400">
                        {activeQuote.contractSignature.contractHash}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={handleExecuteApprovalAndSignature}
                  className="bg-neutral-950/80 border border-neutral-800 rounded-xl p-5 space-y-4"
                >
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400">
                      Client Approval &amp; Execution
                    </span>
                    <h3 className="text-base font-bold text-white mt-0.5">
                      Approve &amp; Sign Proposal ({activeQuote.quoteNumber})
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                        Authorized Signer Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={signerName}
                        onChange={(e) => setSignerName(e.target.value)}
                        placeholder="Full Legal Name"
                        className="w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                        Title / Role
                      </label>
                      <input
                        type="text"
                        value={signerTitle}
                        onChange={(e) => setSignerTitle(e.target.value)}
                        placeholder="VP of Production"
                        className="w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-xs text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                      Signer Email *
                    </label>
                    <input
                      type="email"
                      required
                      value={signerEmail}
                      onChange={(e) => setSignerEmail(e.target.value)}
                      placeholder="client@company.com"
                      className="w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-xs text-white"
                    />
                  </div>

                  {/* Signature Input Mode */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono uppercase text-neutral-400">
                        Electronic Signature
                      </span>
                      <div className="inline-flex bg-neutral-900 border border-neutral-700 rounded p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setSignatureMode('typed')}
                          className={`px-2.5 py-1 rounded flex items-center gap-1 cursor-pointer ${
                            signatureMode === 'typed'
                              ? 'bg-amber-400 text-neutral-950 font-bold'
                              : 'text-neutral-400 hover:text-white'
                          }`}
                        >
                          <Type className="w-3 h-3" />
                          <span>Type</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSignatureMode('drawn')}
                          className={`px-2.5 py-1 rounded flex items-center gap-1 cursor-pointer ${
                            signatureMode === 'drawn'
                              ? 'bg-amber-400 text-neutral-950 font-bold'
                              : 'text-neutral-400 hover:text-white'
                          }`}
                        >
                          <PenTool className="w-3 h-3" />
                          <span>Draw</span>
                        </button>
                      </div>
                    </div>

                    {signatureMode === 'typed' ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={typedSignature}
                          onChange={(e) => setTypedSignature(e.target.value)}
                          placeholder="Type full legal name to sign"
                          className="w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-xs text-white"
                        />
                        <div className="bg-white rounded-lg px-4 py-3 border border-neutral-300">
                          <span className="font-serif italic text-2xl text-neutral-900">
                            {typedSignature.trim() || 'Signature Preview'}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="relative bg-white rounded-lg border border-neutral-300 overflow-hidden">
                          <canvas
                            ref={canvasRef}
                            width={560}
                            height={150}
                            onPointerDown={handlePointerDown}
                            onPointerMove={handlePointerMove}
                            onPointerUp={handlePointerUp}
                            onPointerLeave={handlePointerUp}
                            className="w-full h-32 touch-none cursor-crosshair block"
                          />
                          {!hasDrawnStroke && (
                            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-neutral-400 text-xs font-mono uppercase">
                              Draw client signature here
                            </div>
                          )}
                        </div>
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={handleClearCanvas}
                            className="text-[11px] font-mono text-neutral-400 hover:text-white flex items-center gap-1 cursor-pointer"
                          >
                            <Eraser className="w-3 h-3" />
                            <span>Clear Pad</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-neutral-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={agreementAccepted}
                      onChange={(e) => setAgreementAccepted(e.target.checked)}
                      className="mt-0.5 accent-amber-400"
                    />
                    <span>
                      I approve the multi-day equipment manifest, conference room &amp; session
                      schedule, and crew calls totaling{' '}
                      <strong className="text-white font-mono">
                        ${activeQuote.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </strong>{' '}
                      and agree to the Terms &amp; Cancellation Policy and Professional AV Equipment
                      Rental Agreement.
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={isExecutingSignature}
                    className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-neutral-950 font-black uppercase tracking-wider rounded-lg text-xs flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {isExecutingSignature
                        ? 'Executing Client Approval...'
                        : 'Approve & Execute Client Proposal'}
                    </span>
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
