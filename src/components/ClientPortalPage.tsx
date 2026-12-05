import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  ClientLineApprovalStatus,
  ClientQuote,
  QuoteEquipmentItem,
  QuoteLaborItem,
} from '../types';
import {
  buildClientPortalAbsoluteUrl,
  buildClientPortalPath,
  deriveFallbackProjectCode,
  normalizeProjectCode,
} from '../utils/projectCode';
import {
  APP_ROUTES,
  extractPortalCodeFromLocation,
  navigateToPath,
} from '../utils/router';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Eraser,
  FileCheck2,
  FileSignature,
  FileText,
  KeyRound,
  Lock,
  MapPin,
  MessageSquare,
  PenTool,
  Printer,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Loader2,
  Type,
  Users,
  XCircle,
} from 'lucide-react';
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

type PortalTab = 'approvals' | 'specs' | 'contract';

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

export const ClientPortalPage: React.FC = () => {
  const {
    quotes,
    settings,
    activeOrg,
    activeOrgId,
    setActiveQuoteForPrint,
    updateClientLineApprovals,
    signQuoteContract,
    updateQuote,
  } = useApp();
  const brandTitle = (settings.companyName || activeOrg?.name || 'StageGrid AV').toUpperCase();
  const [isGeneratingAgreement, setIsGeneratingAgreement] = useState(false);

  // Active unlocked project code (synchronized with URL ?code= or /portal/<code)
  const [unlockedCode, setUnlockedCode] = useState<string>(() =>
    extractPortalCodeFromLocation()
  );
  const [codeInput, setCodeInput] = useState<string>(() =>
    extractPortalCodeFromLocation()
  );
  const [accessError, setAccessError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<PortalTab>('approvals');
  const [copiedCode, setCopiedCode] = useState(false);

  // Sync if user uses browser back/forward or navigates to /portal?code=...
  useEffect(() => {
    const syncFromUrl = () => {
      const code = extractPortalCodeFromLocation();
      setUnlockedCode(code);
      if (code) setCodeInput(code);
    };
    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('itw-route-change', syncFromUrl);
    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('itw-route-change', syncFromUrl);
    };
  }, []);

  const activeQuote: ClientQuote | null = useMemo(() => {
    const target = normalizeProjectCode(unlockedCode);
    if (!target) return null;
    return (
      quotes.find(
        (q) =>
          normalizeProjectCode(q.projectCode || deriveFallbackProjectCode(q)) ===
          target
      ) || null
    );
  }, [quotes, unlockedCode]);

  // Editable line-item state synced from activeQuote
  const [draftEquipment, setDraftEquipment] = useState<QuoteEquipmentItem[]>([]);
  const [draftLabor, setDraftLabor] = useState<QuoteLaborItem[]>([]);
  const [clientPortalNotes, setClientPortalNotes] = useState('');
  const [portalDayFilter, setPortalDayFilter] = useState<string>('ALL');
  const [expandedCommentIds, setExpandedCommentIds] = useState<Record<string, boolean>>({});
  const [isSavingApprovals, setIsSavingApprovals] = useState(false);
  const [portalBanner, setPortalBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Digital signature form & canvas state
  const [signatureMode, setSignatureMode] = useState<'drawn' | 'typed'>('drawn');
  const [signerName, setSignerName] = useState('');
  const [signerTitle, setSignerTitle] = useState('');
  const [signerEmail, setSignerEmail] = useState('');
  const [typedSignature, setTypedSignature] = useState('');
  const [agreementAccepted, setAgreementAccepted] = useState(false);
  const [hasDrawnStroke, setHasDrawnStroke] = useState(false);
  const [isSubmittingSignature, setIsSubmittingSignature] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  useEffect(() => {
    if (!activeQuote) return;
    setDraftEquipment(
      activeQuote.equipmentItems.map((item) => ({
        ...item,
        clientApprovalStatus:
          item.clientApprovalStatus ||
          (activeQuote.status === 'Approved' || activeQuote.status === 'Completed'
            ? 'Approved'
            : 'Pending'),
      }))
    );
    setDraftLabor(
      activeQuote.laborItems.map((item) => ({
        ...item,
        clientApprovalStatus:
          item.clientApprovalStatus ||
          (activeQuote.status === 'Approved' || activeQuote.status === 'Completed'
            ? 'Approved'
            : 'Pending'),
      }))
    );
    setClientPortalNotes(activeQuote.clientPortalNotes || '');
    setSignerName(activeQuote.contractSignature?.signerName || activeQuote.clientName || '');
    setSignerTitle(activeQuote.contractSignature?.signerTitle || '');
    setSignerEmail(activeQuote.contractSignature?.signerEmail || activeQuote.clientEmail || '');
    setTypedSignature(activeQuote.contractSignature?.typedSignature || activeQuote.clientName || '');
    setAgreementAccepted(Boolean(activeQuote.contractSignature?.agreementAccepted));
    setHasDrawnStroke(false);
  }, [activeQuote]);

  // Initialize crisp white drawing canvas when Contract tab is active and unsigned
  useEffect(() => {
    if (activeTab !== 'contract' || signatureMode !== 'drawn' || activeQuote?.contractSignature) {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#111113';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    setHasDrawnStroke(false);
  }, [activeTab, signatureMode, activeQuote?.id, activeQuote?.contractSignature]);

  const handleUnlockProject = (e?: React.FormEvent, explicitCode?: string) => {
    if (e) e.preventDefault();
    const targetCode = normalizeProjectCode(explicitCode ?? codeInput);
    if (!targetCode) {
      setAccessError('Enter your unique project access code (for example, PRJ-091-BIOG).');
      return;
    }

    const found = quotes.find(
      (q) =>
        normalizeProjectCode(q.projectCode || deriveFallbackProjectCode(q)) ===
        targetCode
    );

    if (!found) {
      setAccessError(
        `No quote or production record matched project code "${targetCode}". Verify the code from your proposal email.`
      );
      return;
    }

    const effectiveCode = found.projectCode || deriveFallbackProjectCode(found);
    setAccessError(null);
    setPortalBanner(null);
    setUnlockedCode(effectiveCode);
    setCodeInput(effectiveCode);
    setActiveTab('approvals');
    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', buildClientPortalPath(effectiveCode));
    }
  };

  const handleExitPortalProject = () => {
    setUnlockedCode('');
    setCodeInput('');
    setAccessError(null);
    setPortalBanner(null);
    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', APP_ROUTES['client-portal']);
    }
  };

  const handleCopyPortalLink = async () => {
    if (!activeQuote) return;
    const effectiveCode =
      activeQuote.projectCode || deriveFallbackProjectCode(activeQuote);
    const url = buildClientPortalAbsoluteUrl(effectiveCode);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setCopiedCode(false);
    }
  };

  // Financial & approval calculations
  const scopeStats = useMemo(() => {
    if (!activeQuote) {
      return {
        approvedEqCount: 0,
        approvedLaborCount: 0,
        changesCount: 0,
        pendingCount: 0,
        totalLines: 0,
        approvedEqSubtotal: 0,
        approvedLaborSubtotal: 0,
        approvedDamageWaiver: 0,
        approvedTax: 0,
        approvedGrandTotal: 0,
      };
    }

    const approvedEq = draftEquipment.filter((i) => i.clientApprovalStatus === 'Approved');
    const approvedLb = draftLabor.filter((i) => i.clientApprovalStatus === 'Approved');
    const changesCount =
      draftEquipment.filter((i) => i.clientApprovalStatus === 'Changes Requested').length +
      draftLabor.filter((i) => i.clientApprovalStatus === 'Changes Requested').length;
    const pendingCount =
      draftEquipment.filter((i) => !i.clientApprovalStatus || i.clientApprovalStatus === 'Pending').length +
      draftLabor.filter((i) => !i.clientApprovalStatus || i.clientApprovalStatus === 'Pending').length;

    const approvedEqSubtotal = approvedEq.reduce((sum, i) => sum + i.total, 0);
    const approvedLaborSubtotal = approvedLb.reduce((sum, i) => sum + i.total, 0);
    const hasAnyApproved = approvedEq.length > 0 || approvedLb.length > 0;
    const approvedDamageWaiver = (approvedEqSubtotal * (activeQuote.damageWaiverPercent || 0)) / 100;
    const taxableBasis = approvedEqSubtotal + approvedDamageWaiver;
    const approvedTax = (taxableBasis * (activeQuote.taxPercent || 0)) / 100;
    const discountAmt = (approvedEqSubtotal * (activeQuote.clientDiscountPercent || 0)) / 100;
    const logistics = hasAnyApproved ? activeQuote.logisticsFee || 0 : 0;
    const approvedGrandTotal =
      approvedEqSubtotal +
      approvedLaborSubtotal +
      logistics +
      approvedDamageWaiver +
      approvedTax -
      discountAmt;

    return {
      approvedEqCount: approvedEq.length,
      approvedLaborCount: approvedLb.length,
      changesCount,
      pendingCount,
      totalLines: draftEquipment.length + draftLabor.length,
      approvedEqSubtotal,
      approvedLaborSubtotal,
      approvedDamageWaiver,
      approvedTax,
      approvedGrandTotal,
    };
  }, [activeQuote, draftEquipment, draftLabor]);

  const isContractSigned = Boolean(activeQuote?.contractSignature);

  const setEquipmentStatus = (id: string, status: ClientLineApprovalStatus) => {
    if (isContractSigned) return;
    setDraftEquipment((prev) =>
      prev.map((item) => (item.id === id ? { ...item, clientApprovalStatus: status } : item))
    );
    if (status === 'Changes Requested') {
      setExpandedCommentIds((prev) => ({ ...prev, [id]: true }));
    }
  };

  const setLaborStatus = (id: string, status: ClientLineApprovalStatus) => {
    if (isContractSigned) return;
    setDraftLabor((prev) =>
      prev.map((item) => (item.id === id ? { ...item, clientApprovalStatus: status } : item))
    );
    if (status === 'Changes Requested') {
      setExpandedCommentIds((prev) => ({ ...prev, [id]: true }));
    }
  };

  const handleApproveAllLineItems = () => {
    if (isContractSigned) return;
    setDraftEquipment((prev) => prev.map((i) => ({ ...i, clientApprovalStatus: 'Approved' })));
    setDraftLabor((prev) => prev.map((i) => ({ ...i, clientApprovalStatus: 'Approved' })));
    setPortalBanner({
      type: 'success',
      text: 'All equipment and crew line items marked Approved. Save your review or proceed to Contract Signing.',
    });
  };

  const handleSaveApprovals = async () => {
    if (!activeQuote || isContractSigned) return;
    setIsSavingApprovals(true);
    setPortalBanner(null);
    try {
      await updateClientLineApprovals(activeQuote.id, {
        equipmentItems: draftEquipment,
        laborItems: draftLabor,
        clientPortalNotes,
      });
      setPortalBanner({
        type: 'success',
        text: `Line-item review saved (${scopeStats.approvedEqCount + scopeStats.approvedLaborCount} approved, ${scopeStats.changesCount} change requests).`,
      });
    } catch (err: any) {
      setPortalBanner({
        type: 'error',
        text: err?.message || 'Unable to save line-item approvals.',
      });
    } finally {
      setIsSavingApprovals(false);
    }
  };

  // Pointer drawing handlers for Signature Canvas
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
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
    ctx.lineWidth = 2.6;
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

  const handleExecuteContractSignature = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeQuote || isContractSigned) return;

    setPortalBanner(null);
    if (!signerName.trim() || !signerEmail.trim()) {
      setPortalBanner({
        type: 'error',
        text: 'Provide the authorized signer full name and email address.',
      });
      return;
    }
    if (!agreementAccepted) {
      setPortalBanner({
        type: 'error',
        text: 'Confirm acceptance of the Terms & Conditions before executing the contract.',
      });
      return;
    }
    if (signatureMode === 'drawn' && !hasDrawnStroke) {
      setPortalBanner({
        type: 'error',
        text: 'Draw your signature inside the signature pad or switch to Typed Signature.',
      });
      return;
    }
    if (signatureMode === 'typed' && !typedSignature.trim()) {
      setPortalBanner({
        type: 'error',
        text: 'Type your legal name to generate an electronic signature.',
      });
      return;
    }

    const signatureDataUrl =
      signatureMode === 'drawn'
        ? canvasRef.current?.toDataURL('image/png') || ''
        : renderTypedSignatureToDataUrl(typedSignature);

    // If client hasn't clicked "Approve" on pending items yet, normalize pending -> Approved on signing
    const finalEquipment = draftEquipment.map((i) => ({
      ...i,
      clientApprovalStatus: (
        i.clientApprovalStatus === 'Changes Requested' ? 'Changes Requested' : 'Approved'
      ) as ClientLineApprovalStatus,
    }));
    const finalLabor = draftLabor.map((i) => ({
      ...i,
      clientApprovalStatus: (
        i.clientApprovalStatus === 'Changes Requested' ? 'Changes Requested' : 'Approved'
      ) as ClientLineApprovalStatus,
    }));

    const finalEqSub = finalEquipment
      .filter((i) => i.clientApprovalStatus === 'Approved')
      .reduce((s, i) => s + i.total, 0);
    const finalLbSub = finalLabor
      .filter((i) => i.clientApprovalStatus === 'Approved')
      .reduce((s, i) => s + i.total, 0);
    const finalWaiver = (finalEqSub * (activeQuote.damageWaiverPercent || 0)) / 100;
    const finalTax = ((finalEqSub + finalWaiver) * (activeQuote.taxPercent || 0)) / 100;
    const finalDisc = (finalEqSub * (activeQuote.clientDiscountPercent || 0)) / 100;
    const finalTotal =
      finalEqSub + finalLbSub + (activeQuote.logisticsFee || 0) + finalWaiver + finalTax - finalDisc;

    setIsSubmittingSignature(true);
    try {
      const signed = await signQuoteContract(activeQuote.id, {
        signerName: signerName.trim(),
        signerTitle: signerTitle.trim(),
        signerEmail: signerEmail.trim(),
        signerCompany: activeQuote.clientCompany,
        signatureMode,
        signatureDataUrl,
        typedSignature: signatureMode === 'typed' ? typedSignature.trim() : undefined,
        agreementAccepted,
        equipmentItems: finalEquipment,
        laborItems: finalLabor,
        clientPortalNotes,
        approvedTotalAmount: finalTotal,
      });
      setPortalBanner({
        type: 'success',
        text: `Contract digitally executed (${signed.contractHash}). Quote status updated to Approved and gear reservations committed.`,
      });
    } catch (err: any) {
      setPortalBanner({
        type: 'error',
        text: err?.message || 'Contract execution failed. Please verify your entries.',
      });
    } finally {
      setIsSubmittingSignature(false);
    }
  };

  // ==================== VIEW 1: PROJECT CODE ACCESS GATE ====================
  if (!activeQuote) {
    return (
      <div className="min-h-screen bg-[#111113] text-white flex flex-col justify-between font-sans selection:bg-[#ff4d00]/25 selection:text-orange-200">
        {/* Top Bar Contract */}
        <header className="border-b border-white/[0.08] px-4 sm:px-8 lg:px-12 py-4 flex items-center justify-between gap-8 bg-[#111113]">
          <button
            type="button"
            onClick={() => navigateToPath(APP_ROUTES.home)}
            className="font-display text-xl sm:text-2xl font-semibold tracking-tight uppercase text-white hover:text-[#ff4d00] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {brandTitle}
          </button>

          <nav className="hidden md:flex items-center gap-6">
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.home)}
              className="text-xs font-semibold uppercase tracking-wider text-white/60 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.techs)}
              className="text-xs font-semibold uppercase tracking-wider text-white/60 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Techs
            </button>
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES['admin-proposals'])}
              className="text-xs font-semibold uppercase tracking-wider text-white/60 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Proposals
            </button>
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.login)}
              className="text-xs font-semibold uppercase tracking-wider text-white/60 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Log In
            </button>
          </nav>

          <button
            type="button"
            onClick={() => navigateToPath(APP_ROUTES.dashboard)}
            className="font-mono text-[11px] uppercase tracking-[0.12em] text-white hover:text-[#ff4d00] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            OPS CONSOLE
          </button>
        </header>

        {/* Split Gate Layout */}
        <main className="flex-1 grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] max-w-7xl w-full mx-auto px-4 sm:px-8 lg:px-12 py-10 lg:py-16 gap-8 lg:gap-12 items-stretch">
          {/* Left Architectural Overview */}
          <div className="flex flex-col justify-center space-y-6">
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#ff4d00]">
              Client Approval &amp; Contracting Gateway
            </div>
            <h1
              className="font-display font-semibold uppercase text-white tracking-[-0.03em] leading-[0.9] text-balance"
              style={{ fontSize: 'clamp(2.5rem, 5vw, 4.5rem)' }}
            >
              Client Production Portal
            </h1>
            <p className="text-sm sm:text-base text-white/65 max-w-xl leading-relaxed">
              Enter the unique project access code from your proposal to inspect live production status, review and approve itemized audio/video/lighting schedules, and execute your rental contract electronically.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-4 border-t border-white/[0.08]">
              <div>
                <div className="font-mono text-[11px] text-[#ff4d00] uppercase tracking-wider">
                  01. Live Status
                </div>
                <p className="text-xs text-white/55 mt-1.5 leading-relaxed">
                  Real-time schedule dates, venue load-in windows, and current quote standing.
                </p>
              </div>
              <div>
                <div className="font-mono text-[11px] text-[#ff4d00] uppercase tracking-wider">
                  02. Line Approvals
                </div>
                <p className="text-xs text-white/55 mt-1.5 leading-relaxed">
                  Approve individual gear packages and crew roles or attach revision requests.
                </p>
              </div>
              <div>
                <div className="font-mono text-[11px] text-[#ff4d00] uppercase tracking-wider">
                  03. E-Signature
                </div>
                <p className="text-xs text-white/55 mt-1.5 leading-relaxed">
                  Sign contracts directly on screen with SHA-256 verification and PDF print output.
                </p>
              </div>
            </div>
          </div>

          {/* Right Code Unlock Panel */}
          <div className="bg-[#18181b] border border-white/[0.08] rounded-[4px] p-6 sm:p-8 flex flex-col justify-between space-y-6">
            <form onSubmit={(e) => handleUnlockProject(e)} className="space-y-5">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#ff4d00]">
                  Project Verification
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold uppercase text-white mt-1">
                  Enter Project Code
                </h2>
              </div>

              {accessError && (
                <div className="p-3 bg-rose-950/60 border border-rose-500/40 rounded-[4px] text-xs font-mono text-rose-200">
                  {accessError}
                </div>
              )}

              {unlockedCode && !activeQuote && (
                <div className="p-3 bg-amber-950/50 border border-amber-500/40 rounded-[4px] text-xs font-mono text-amber-200">
                  Project code &quot;{unlockedCode}&quot; was not found in active proposals.
                </div>
              )}

              <div className="space-y-2">
                <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-white/60">
                  Unique Project Code
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#ff4d00] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={codeInput}
                    onChange={(e) => {
                      setCodeInput(e.target.value.toUpperCase());
                      setAccessError(null);
                    }}
                    placeholder="PRJ-091-BIOG"
                    autoFocus
                    className="w-full bg-[#111113] border border-white/[0.12] focus:border-[#ff4d00] focus:outline-none pl-10 pr-4 py-3.5 rounded-[4px] text-white font-mono text-sm tracking-widest uppercase placeholder-white/25"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full bg-[#ff4d00] hover:bg-[#ff621f] text-white font-display uppercase tracking-[0.1em] text-base py-3.5 rounded-[4px] transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <span>Access Client Portal</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {/* Quick Active Project Codes (Preview / Signed-in Member Aid) */}
            {(!import.meta.env.PROD || Boolean(activeOrgId)) && quotes.length > 0 && (
              <div className="pt-5 border-t border-white/[0.08] space-y-2.5">
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/50">
                  Active Proposal Codes (Quick Open)
                </div>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {quotes.slice(0, 5).map((q) => {
                    const code = q.projectCode || deriveFallbackProjectCode(q);
                    const signed = Boolean(q.contractSignature);
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => handleUnlockProject(undefined, code)}
                        className="w-full flex items-center justify-between gap-3 px-3 py-2.5 bg-[#111113] hover:border-[#ff4d00] border border-white/[0.08] rounded-[4px] text-left transition-colors cursor-pointer group"
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-xs font-bold text-[#ff4d00] tracking-wider">
                            {code}
                          </div>
                          <div className="text-xs text-white/75 truncate mt-0.5">
                            {q.eventName}
                          </div>
                        </div>
                        <div className="text-right shrink-0 font-mono text-[10px] uppercase">
                          <div className={signed ? 'text-emerald-400' : 'text-amber-300'}>
                            {signed ? 'Signed' : q.status}
                          </div>
                          <div className="text-white/45 tabular-nums">
                            ${q.totalAmount.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </main>

        <footer className="border-t border-white/[0.08] px-4 sm:px-8 lg:px-12 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-white/45">
          <div>{brandTitle} · ENCRYPTED CLIENT PORTAL</div>
          <div>SUPPORT: {settings.email} · {settings.phone}</div>
        </footer>
      </div>
    );
  }

  // ==================== VIEW 2: UNLOCKED CLIENT PORTAL ====================
  const effectiveCode =
    activeQuote.projectCode || deriveFallbackProjectCode(activeQuote);

  return (
    <div className="min-h-screen bg-[#111113] text-white flex flex-col font-sans selection:bg-[#ff4d00]/25 selection:text-orange-200">
      {/* Top Bar Contract (3-Zone Single Row) */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#111113]/95 backdrop-blur-md px-4 sm:px-8 lg:px-12 py-3.5 flex items-center justify-between gap-6">
        <button
          type="button"
          onClick={() => navigateToPath(APP_ROUTES.home)}
          className="font-display text-lg sm:text-xl font-semibold uppercase tracking-tight text-white hover:text-[#ff4d00] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {brandTitle}
        </button>

        <nav className="hidden md:flex items-center gap-6">
          <button
            type="button"
            onClick={() => setActiveTab('approvals')}
            className={`text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'approvals'
                ? 'text-[#ff4d00] underline underline-offset-4'
                : 'text-white/60 hover:text-white'
            }`}
          >
            Quote &amp; Line Items
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('specs')}
            className={`text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'specs'
                ? 'text-[#ff4d00] underline underline-offset-4'
                : 'text-white/60 hover:text-white'
            }`}
          >
            Stage &amp; Proposal
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('contract')}
            className={`text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'contract'
                ? 'text-[#ff4d00] underline underline-offset-4'
                : 'text-white/60 hover:text-white'
            }`}
          >
            {isContractSigned ? 'Signed Contract' : 'Sign Contract'}
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyPortalLink}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-[#18181b] hover:bg-neutral-800 border border-white/[0.1] rounded-[4px] font-mono text-[11px] text-white/80 cursor-pointer whitespace-nowrap"
            title="Copy direct client portal link"
          >
            {copiedCode ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#ff4d00]" />
            )}
            <span>{copiedCode ? 'Copied Link' : effectiveCode}</span>
          </button>
          <button
            type="button"
            onClick={handleExitPortalProject}
            className="px-3 py-1.5 bg-[#ff4d00] hover:bg-[#ff621f] text-white text-xs font-semibold rounded-[4px] transition-colors cursor-pointer whitespace-nowrap"
          >
            Switch Code
          </button>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 lg:px-12 py-8 space-y-6">
        {/* Project Header & Live Status Banner */}
        <section className="border border-white/[0.08] bg-[#18181b] rounded-[4px] p-6 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono text-white/60">
                <span className="text-[#ff4d00] font-bold">{activeQuote.quoteNumber}</span>
                <span aria-hidden="true">·</span>
                <span>Code: {effectiveCode}</span>
                <span aria-hidden="true">·</span>
                <span>Valid Until {activeQuote.validUntil}</span>
              </div>
              <h1 className="font-display text-2xl sm:text-4xl font-semibold uppercase tracking-tight text-white">
                {activeQuote.eventName}
              </h1>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-white/70">
                <span className="flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#ff4d00]" />
                  <span>{activeQuote.clientCompany || activeQuote.clientName}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#ff4d00]" />
                  <span>{activeQuote.venueName}</span>
                </span>
                <span className="flex items-center gap-1.5 font-mono tabular-nums">
                  <Calendar className="w-3.5 h-3.5 text-[#ff4d00]" />
                  <span>
                    Show {activeQuote.showStartDate} – {activeQuote.showEndDate} (Load-in {activeQuote.loadInDate})
                  </span>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveQuoteForPrint(activeQuote)}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-[#111113] hover:bg-neutral-800 border border-white/[0.12] rounded-[4px] text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5 text-[#ff4d00]" />
                <span>Print / PDF Proposal</span>
              </button>
              {!isContractSigned && (
                <button
                  type="button"
                  onClick={() => setActiveTab('contract')}
                  className="flex items-center gap-1.5 px-4 py-2 bg-[#ff4d00] hover:bg-[#ff621f] text-white text-xs font-bold uppercase tracking-wider rounded-[4px] cursor-pointer whitespace-nowrap"
                >
                  <FileSignature className="w-3.5 h-3.5" />
                  <span>Proceed to Sign Contract</span>
                </button>
              )}
            </div>
          </div>

          {/* 4-Column Live Quote KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-5 border-t border-white/[0.08]">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-white/50">
                Live Quote Status
              </div>
              <div
                className={`mt-1 text-lg font-bold flex items-center gap-2 ${
                  activeQuote.status === 'Approved' || activeQuote.status === 'Completed'
                    ? 'text-emerald-400'
                    : activeQuote.status === 'Declined'
                    ? 'text-rose-400'
                    : 'text-amber-300'
                }`}
              >
                {activeQuote.status === 'Approved' || activeQuote.status === 'Completed' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <FileText className="w-4 h-4 shrink-0" />
                )}
                <span>{activeQuote.status}</span>
              </div>
              <div className="text-[11px] font-mono text-white/45 mt-0.5">
                {isContractSigned
                  ? `Signed by ${activeQuote.contractSignature?.signerName}`
                  : 'Awaiting digital execution'}
              </div>
            </div>

            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-white/50">
                Line-Item Approvals
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
                {scopeStats.approvedEqCount + scopeStats.approvedLaborCount} / {scopeStats.totalLines}
              </div>
              <div className="text-[11px] font-mono text-white/45 mt-0.5 tabular-nums">
                {scopeStats.changesCount > 0
                  ? `${scopeStats.changesCount} change requested`
                  : scopeStats.pendingCount > 0
                  ? `${scopeStats.pendingCount} pending review`
                  : 'All line items approved'}
              </div>
            </div>

            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-white/50">
                Proposed Estimate Total
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
                ${activeQuote.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
              <div className="text-[11px] font-mono text-white/45 mt-0.5 tabular-nums">
                Eq ${activeQuote.equipmentSubtotal.toLocaleString()} · Crew ${activeQuote.laborSubtotal.toLocaleString()}
              </div>
            </div>

            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-white/50">
                {isContractSigned ? 'Executed Contract Value' : 'Approved Scope Total'}
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-[#ff4d00] tabular-nums">
                $
                {(isContractSigned && activeQuote.contractSignature
                  ? activeQuote.contractSignature.approvedTotalAmount
                  : scopeStats.approvedGrandTotal
                ).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
              <div className="text-[11px] font-mono text-white/45 mt-0.5">
                {isContractSigned ? 'Contract locked' : 'Updates live as you approve lines'}
              </div>
            </div>
          </div>
        </section>

        {/* Mobile Section Tabs */}
        <div className="flex md:hidden items-center gap-1 bg-[#18181b] border border-white/[0.08] p-1 rounded-[4px] overflow-x-auto">
          {(
            [
              { id: 'approvals', label: 'Quote & Line Items' },
              { id: 'specs', label: 'Stage & Proposal' },
              { id: 'contract', label: isContractSigned ? 'Signed Contract' : 'Sign Contract' },
            ] as { id: PortalTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`flex-1 px-3 py-2 text-xs font-semibold rounded-[4px] whitespace-nowrap cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[#ff4d00] text-white'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Feedback Banner */}
        {portalBanner && (
          <div
            className={`px-4 py-3 rounded-[4px] border text-xs flex items-center justify-between gap-3 ${
              portalBanner.type === 'success'
                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
            }`}
          >
            <span className="flex items-center gap-2">
              {portalBanner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{portalBanner.text}</span>
            </span>
            <button
              type="button"
              onClick={() => setPortalBanner(null)}
              className="text-white/60 hover:text-white cursor-pointer text-xs font-mono"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* ==================== TAB 1: LINE-ITEM APPROVALS ==================== */}
        {activeTab === 'approvals' && (
          <div className="space-y-6">
            {/* Bulk Review Action Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#18181b] border border-white/[0.08] rounded-[4px] p-4">
              <div>
                <h2 className="font-display text-lg uppercase tracking-tight text-white">
                  01. Line-Item Approval Schedule
                </h2>
                <p className="text-xs text-white/55 mt-0.5">
                  {isContractSigned
                    ? `Line approvals are locked under executed contract ${activeQuote.contractSignature?.contractHash}.`
                    : 'Review each equipment package and technical crew call below. Approve items or request revisions before signing.'}
                </p>
              </div>
              {!isContractSigned && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleApproveAllLineItems}
                    className="px-3.5 py-2 bg-[#111113] hover:bg-neutral-800 border border-white/[0.12] rounded-[4px] text-xs font-semibold text-white cursor-pointer whitespace-nowrap flex items-center gap-1.5"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Approve All Lines</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveApprovals}
                    disabled={isSavingApprovals}
                    className="px-4 py-2 bg-[#ff4d00] hover:bg-[#ff621f] disabled:opacity-60 text-white text-xs font-bold uppercase tracking-wider rounded-[4px] cursor-pointer whitespace-nowrap"
                  >
                    {isSavingApprovals ? 'Saving Review...' : 'Save Line Review'}
                  </button>
                </div>
              )}
            </div>

            {/* Section 0: Conference Rooms & Timed Sessions Breakdown */}
            {(() => {
              const sessions =
                activeQuote.conferenceSessions && activeQuote.conferenceSessions.length > 0
                  ? activeQuote.conferenceSessions
                  : buildDefaultConferenceSessions(
                      activeQuote.showStartDate,
                      activeQuote.showEndDate || activeQuote.strikeDate,
                      activeQuote.venueName
                    );
              const eventDays = deriveEventDaysRange(
                activeQuote.showStartDate,
                activeQuote.showEndDate || activeQuote.strikeDate
              );
              const termsPolicy =
                activeQuote.termsAndCancellationPolicy ||
                buildDefaultTermsAndCancellationPolicy(settings, activeQuote);
              return (
                <>
                  <div className="bg-[#18181b] border border-white/[0.08] rounded-[4px] overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-mono text-xs uppercase tracking-wider text-white font-semibold flex items-center gap-2">
                          <Calendar className="w-3.5 h-3.5 text-[#ff4d00]" />
                          <span>
                            Conference Rooms &amp; Timed Sessions Breakdown ({sessions.length} sessions)
                          </span>
                        </h3>
                        <p className="text-[11px] text-white/50 mt-0.5">
                          Scheduled plenary halls, breakout rooms, setups, and session windows across {eventDays.length} conference day(s).
                        </p>
                      </div>
                      <span className="font-mono text-xs text-white/60 tabular-nums">
                        {activeQuote.showStartDate} – {activeQuote.showEndDate}
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#111113] border-b border-white/[0.08] font-mono text-[10px] uppercase tracking-wider text-white/50">
                          <tr>
                            <th className="py-2.5 px-4">Day &amp; Date</th>
                            <th className="py-2.5 px-4">Room / Space</th>
                            <th className="py-2.5 px-4">Session Title</th>
                            <th className="py-2.5 px-4">Time Window</th>
                            <th className="py-2.5 px-4">Setup &amp; AV Notes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06]">
                          {sessions.map((s) => (
                            <tr key={s.id} className="hover:bg-white/[0.02]">
                              <td className="py-2.5 px-4 font-mono text-[#ff4d00] font-semibold">
                                {s.dayLabel} · <span className="text-white/75">{s.date}</span>
                              </td>
                              <td className="py-2.5 px-4 font-semibold text-white">
                                {s.roomName}
                              </td>
                              <td className="py-2.5 px-4 text-white/85">{s.sessionName}</td>
                              <td className="py-2.5 px-4 font-mono tabular-nums text-white/80">
                                {s.startTime} – {s.endTime}
                              </td>
                              <td className="py-2.5 px-4 text-white/60">
                                {s.roomSetup ? `${s.roomSetup}` : ''}
                                {s.avNotes ? ` · ${s.avNotes}` : ''}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Section 1: Multi-Day Equipment Manifest Table */}
                  <div className="bg-[#18181b] border border-white/[0.08] rounded-[4px] overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-mono text-xs uppercase tracking-wider text-white font-semibold">
                          Multi-Day Equipment Manifest ({draftEquipment.length} items)
                        </h3>
                        <div className="flex flex-wrap items-center gap-1.5 mt-2">
                          <button
                            type="button"
                            onClick={() => setPortalDayFilter('ALL')}
                            className={`px-2.5 py-1 rounded-[4px] font-mono text-[10px] uppercase cursor-pointer ${
                              portalDayFilter === 'ALL'
                                ? 'bg-[#ff4d00] text-white font-bold'
                                : 'bg-[#111113] text-white/65 border border-white/[0.08]'
                            }`}
                          >
                            All Days ({draftEquipment.length})
                          </button>
                          {eventDays.map((d) => (
                            <button
                              key={d.dayLabel}
                              type="button"
                              onClick={() => setPortalDayFilter(d.dayLabel)}
                              className={`px-2.5 py-1 rounded-[4px] font-mono text-[10px] uppercase cursor-pointer ${
                                portalDayFilter === d.dayLabel
                                  ? 'bg-[#ff4d00] text-white font-bold'
                                  : 'bg-[#111113] text-white/65 border border-white/[0.08]'
                              }`}
                            >
                              {d.dayLabel} ({d.date})
                            </button>
                          ))}
                        </div>
                      </div>
                      <span className="font-mono text-xs text-white/60 tabular-nums">
                        Approved Eq Subtotal: ${scopeStats.approvedEqSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#111113] border-b border-white/[0.08] font-mono text-[10px] uppercase tracking-wider text-white/50">
                          <tr>
                            <th className="py-3 px-4">Equipment Item</th>
                            <th className="py-3 px-4">Event Day &amp; Room / Session</th>
                            <th className="py-3 px-4 text-center">Qty</th>
                            <th className="py-3 px-4 text-center">Days</th>
                            <th className="py-3 px-4 text-right">Day Rate</th>
                            <th className="py-3 px-4 text-right">Line Total</th>
                            <th className="py-3 px-4 text-right">Client Approval</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06]">
                          {draftEquipment
                            .filter((item) => {
                              if (portalDayFilter === 'ALL') return true;
                              return (
                                item.eventDayLabel === portalDayFilter ||
                                !item.eventDayLabel ||
                                item.eventDayLabel === 'All Event Days'
                              );
                            })
                            .map((item) => {
                              const status = item.clientApprovalStatus || 'Pending';
                              const showComment = Boolean(expandedCommentIds[item.id] || item.clientComment);
                              return (
                                <React.Fragment key={item.id}>
                                  <tr className="hover:bg-white/[0.02] transition-colors">
                                    <td className="py-3 px-4">
                                      <div className="font-semibold text-white">{item.name}</div>
                                      <div className="text-[11px] font-mono text-white/45 mt-0.5">
                                        {item.category}
                                        {item.discountPercent > 0 ? ` · ${item.discountPercent}% disc.` : ''}
                                      </div>
                                    </td>
                                    <td className="py-3 px-4">
                                      <div className="font-mono text-[11px] font-semibold text-[#ff4d00]">
                                        {item.eventDayLabel || 'All Event Days'}
                                        {item.scheduledDate ? ` (${item.scheduledDate})` : ''}
                                      </div>
                                      <div className="text-[11px] text-white/65">
                                        {item.roomName || 'Main Ballroom'}
                                        {item.sessionName ? ` · ${item.sessionName}` : ''}
                                        {item.sessionStartTime || item.sessionEndTime
                                          ? ` (${item.sessionStartTime || '08:00'}–${item.sessionEndTime || '17:00'})`
                                          : ''}
                                      </div>
                                    </td>
                                    <td className="py-3 px-4 text-center font-mono tabular-nums text-white/85">
                                      {item.quantity}
                                    </td>
                                    <td className="py-3 px-4 text-center font-mono tabular-nums text-white/85">
                                      {item.days}
                                    </td>
                                    <td className="py-3 px-4 text-right font-mono tabular-nums text-white/75">
                                      ${item.dayRate.toFixed(2)}
                                    </td>
                                    <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-white">
                                      ${item.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                    </td>
                                    <td className="py-3 px-4 text-right whitespace-nowrap">
                                      <div className="inline-flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          disabled={isContractSigned}
                                          onClick={() => setEquipmentStatus(item.id, 'Approved')}
                                          className={`px-2.5 py-1 rounded-[4px] text-[11px] font-semibold border transition-colors cursor-pointer disabled:cursor-default ${
                                            status === 'Approved'
                                              ? 'bg-emerald-950 border-emerald-500/60 text-emerald-300'
                                              : 'bg-[#111113] border-white/[0.08] text-white/60 hover:text-white'
                                          }`}
                                        >
                                          {status === 'Approved' ? 'Approved' : 'Approve'}
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isContractSigned}
                                          onClick={() => setEquipmentStatus(item.id, 'Changes Requested')}
                                          className={`px-2.5 py-1 rounded-[4px] text-[11px] font-semibold border transition-colors cursor-pointer disabled:cursor-default ${
                                            status === 'Changes Requested'
                                              ? 'bg-amber-950 border-amber-500/60 text-amber-300'
                                              : 'bg-[#111113] border-white/[0.08] text-white/60 hover:text-white'
                                          }`}
                                        >
                                          Request Change
                                        </button>
                                        {!isContractSigned && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setExpandedCommentIds((prev) => ({
                                                ...prev,
                                                [item.id]: !prev[item.id],
                                              }))
                                            }
                                            title="Add line note"
                                            className="p-1.5 text-white/45 hover:text-white cursor-pointer"
                                          >
                                            <MessageSquare className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                  {showComment && (
                                    <tr className="bg-[#111113]/60">
                                      <td colSpan={7} className="px-4 py-2.5">
                                        <input
                                          type="text"
                                          disabled={isContractSigned}
                                          value={item.clientComment || ''}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setDraftEquipment((prev) =>
                                              prev.map((row) =>
                                                row.id === item.id ? { ...row, clientComment: val } : row
                                              )
                                            );
                                          }}
                                          placeholder="Optional note or revision request for this line item..."
                                          className="w-full bg-[#18181b] border border-white/[0.1] focus:border-[#ff4d00] focus:outline-none px-3 py-1.5 rounded-[4px] text-xs text-white placeholder-white/35"
                                        />
                                      </td>
                                    </tr>
                                  )}
                                </React.Fragment>
                              );
                            })}
                          {draftEquipment.length === 0 && (
                            <tr>
                              <td colSpan={7} className="py-8 text-center text-white/45 font-mono text-xs">
                                No equipment items listed on this quote.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Section 1B: Production Terms & Cancellation Policy Card */}
                  <div className="bg-[#18181b] border border-white/[0.08] rounded-[4px] p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                      <h3 className="font-mono text-xs uppercase tracking-wider text-white font-semibold flex items-center gap-2">
                        <FileCheck2 className="w-3.5 h-3.5 text-[#ff4d00]" />
                        <span>Production Terms &amp; Cancellation Policy</span>
                      </h3>
                      <span className="font-mono text-xs text-[#ff4d00]">
                        {termsPolicy.paymentTermsLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="bg-[#111113] border border-white/[0.08] rounded-[4px] p-3">
                        <span className="font-mono text-[10px] uppercase text-white/50 block">
                          Booking Deposit
                        </span>
                        <span className="font-mono text-base font-bold text-white tabular-nums mt-0.5 block">
                          {termsPolicy.depositPercent}% Retainer
                        </span>
                      </div>
                      <div className="bg-[#111113] border border-white/[0.08] rounded-[4px] p-3">
                        <span className="font-mono text-[10px] uppercase text-white/50 block">
                          Cancel 30+ Days
                        </span>
                        <span className="font-mono text-base font-bold text-amber-300 tabular-nums mt-0.5 block">
                          {termsPolicy.tier30PlusDaysPercent}% Fee
                        </span>
                      </div>
                      <div className="bg-[#111113] border border-white/[0.08] rounded-[4px] p-3">
                        <span className="font-mono text-[10px] uppercase text-white/50 block">
                          Cancel 15–29 Days
                        </span>
                        <span className="font-mono text-base font-bold text-amber-300 tabular-nums mt-0.5 block">
                          {termsPolicy.tier15To29DaysPercent}% Fee
                        </span>
                      </div>
                      <div className="bg-[#111113] border border-white/[0.08] rounded-[4px] p-3">
                        <span className="font-mono text-[10px] uppercase text-white/50 block">
                          Cancel &lt;14 Days
                        </span>
                        <span className="font-mono text-base font-bold text-rose-400 tabular-nums mt-0.5 block">
                          {termsPolicy.tierUnder14DaysPercent}% Fee
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="bg-[#111113] border border-white/[0.08] rounded-[4px] p-3.5 space-y-1">
                        <div className="font-mono text-[10px] uppercase text-[#ff4d00]">
                          General Rental &amp; Production Terms
                        </div>
                        <p className="text-white/70 leading-relaxed whitespace-pre-line">
                          {termsPolicy.termsText}
                        </p>
                      </div>
                      <div className="bg-[#111113] border border-white/[0.08] rounded-[4px] p-3.5 space-y-1">
                        <div className="font-mono text-[10px] uppercase text-[#ff4d00]">
                          Cancellation &amp; Postponement Policy
                        </div>
                        <p className="text-white/70 leading-relaxed whitespace-pre-line">
                          {termsPolicy.cancellationPolicyText}
                        </p>
                      </div>
                    </div>
                  </div>
                </>
              );
            })()}

            {/* Section 2: Technical Crew & Labor Table */}
            <div className="bg-[#18181b] border border-white/[0.08] rounded-[4px] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
                <h3 className="font-mono text-xs uppercase tracking-wider text-white font-semibold flex items-center gap-2">
                  <Users className="w-3.5 h-3.5 text-[#ff4d00]" />
                  <span>Production Engineers &amp; Technical Crew ({draftLabor.length} roles)</span>
                </h3>
                <span className="font-mono text-xs text-white/60 tabular-nums">
                  Approved Crew Subtotal: ${scopeStats.approvedLaborSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#111113] border-b border-white/[0.08] font-mono text-[10px] uppercase tracking-wider text-white/50">
                    <tr>
                      <th className="py-3 px-4">Role &amp; Call Description</th>
                      <th className="py-3 px-4 text-center">Calls / Days</th>
                      <th className="py-3 px-4 text-center">Crew Count</th>
                      <th className="py-3 px-4 text-right">Rate</th>
                      <th className="py-3 px-4 text-right">Line Total</th>
                      <th className="py-3 px-4 text-right">Client Approval</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {draftLabor.map((labor) => {
                      const status = labor.clientApprovalStatus || 'Pending';
                      const showComment = Boolean(expandedCommentIds[labor.id] || labor.clientComment);
                      return (
                        <React.Fragment key={labor.id}>
                          <tr className="hover:bg-white/[0.02] transition-colors">
                            <td className="py-3 px-4">
                              <div className="font-semibold text-white">
                                {labor.role} {labor.staffName ? `· ${labor.staffName}` : ''}
                              </div>
                              <div className="text-[11px] font-mono text-white/45 mt-0.5">
                                {labor.callType} ({labor.rateType})
                              </div>
                            </td>
                            <td className="py-3 px-4 text-center font-mono tabular-nums text-white/85">
                              {labor.daysOrHours}
                            </td>
                            <td className="py-3 px-4 text-center font-mono tabular-nums text-white/85">
                              {labor.quantity}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-white/75">
                              ${labor.rate.toFixed(2)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-white">
                              ${labor.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isContractSigned}
                                  onClick={() => setLaborStatus(labor.id, 'Approved')}
                                  className={`px-2.5 py-1 rounded-[4px] text-[11px] font-semibold border transition-colors cursor-pointer disabled:cursor-default ${
                                    status === 'Approved'
                                      ? 'bg-emerald-950 border-emerald-500/60 text-emerald-300'
                                      : 'bg-[#111113] border-white/[0.08] text-white/60 hover:text-white'
                                  }`}
                                >
                                  {status === 'Approved' ? 'Approved' : 'Approve'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isContractSigned}
                                  onClick={() => setLaborStatus(labor.id, 'Changes Requested')}
                                  className={`px-2.5 py-1 rounded-[4px] text-[11px] font-semibold border transition-colors cursor-pointer disabled:cursor-default ${
                                    status === 'Changes Requested'
                                      ? 'bg-amber-950 border-amber-500/60 text-amber-300'
                                      : 'bg-[#111113] border-white/[0.08] text-white/60 hover:text-white'
                                  }`}
                                >
                                  Request Change
                                </button>
                                {!isContractSigned && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedCommentIds((prev) => ({
                                        ...prev,
                                        [labor.id]: !prev[labor.id],
                                      }))
                                    }
                                    title="Add crew note"
                                    className="p-1.5 text-white/45 hover:text-white cursor-pointer"
                                  >
                                    <MessageSquare className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                          {showComment && (
                            <tr className="bg-[#111113]/60">
                              <td colSpan={6} className="px-4 py-2.5">
                                <input
                                  type="text"
                                  disabled={isContractSigned}
                                  value={labor.clientComment || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setDraftLabor((prev) =>
                                      prev.map((row) =>
                                        row.id === labor.id ? { ...row, clientComment: val } : row
                                      )
                                    );
                                  }}
                                  placeholder="Optional crew call or scheduling note..."
                                  className="w-full bg-[#18181b] border border-white/[0.1] focus:border-[#ff4d00] focus:outline-none px-3 py-1.5 rounded-[4px] text-xs text-white placeholder-white/35"
                                />
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Client Notes & Financial Summary Footer */}
            <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-6">
              <div className="bg-[#18181b] border border-white/[0.08] rounded-[4px] p-5 space-y-3">
                <label className="block font-mono text-[10px] uppercase tracking-wider text-white/60">
                  Client Production Notes &amp; Dock / Site Instructions
                </label>
                <textarea
                  rows={4}
                  disabled={isContractSigned}
                  value={clientPortalNotes}
                  onChange={(e) => setClientPortalNotes(e.target.value)}
                  placeholder="Share loading dock clearance, credential requirements, billing PO numbers, or line-item adjustment requests..."
                  className="w-full bg-[#111113] border border-white/[0.08] focus:border-[#ff4d00] focus:outline-none p-3 rounded-[4px] text-xs text-white placeholder-white/30"
                />
                {activeQuote.clientLineApprovalsUpdatedAt && (
                  <div className="font-mono text-[10px] text-white/45">
                    Last saved review: {new Date(activeQuote.clientLineApprovalsUpdatedAt).toLocaleString()}
                  </div>
                )}
              </div>

              <div className="bg-[#18181b] border border-white/[0.08] rounded-[4px] p-5 space-y-2.5 text-xs">
                <div className="font-mono text-[10px] uppercase tracking-wider text-[#ff4d00] pb-2 border-b border-white/[0.08]">
                  Approved Scope Financial Summary
                </div>
                <div className="flex justify-between text-white/70">
                  <span>Approved Equipment Subtotal</span>
                  <span className="font-mono tabular-nums">${scopeStats.approvedEqSubtotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-white/70">
                  <span>Approved Crew Subtotal</span>
                  <span className="font-mono tabular-nums">${scopeStats.approvedLaborSubtotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-white/70">
                  <span>Trucking &amp; Logistics</span>
                  <span className="font-mono tabular-nums">
                    ${(scopeStats.approvedEqCount + scopeStats.approvedLaborCount > 0
                      ? activeQuote.logisticsFee
                      : 0
                    ).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-white/70">
                  <span>Damage Waiver ({activeQuote.damageWaiverPercent}%)</span>
                  <span className="font-mono tabular-nums">${scopeStats.approvedDamageWaiver.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-white/70">
                  <span>Estimated Tax ({activeQuote.taxPercent}%)</span>
                  <span className="font-mono tabular-nums">${scopeStats.approvedTax.toFixed(2)}</span>
                </div>
                <div className="pt-3 border-t border-white/[0.12] flex justify-between items-baseline text-base font-bold text-white">
                  <span>Approved Total</span>
                  <span className="font-mono tabular-nums text-[#ff4d00]">
                    ${scopeStats.approvedGrandTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: STAGE LAYOUT & PROPOSAL ==================== */}
        {activeTab === 'specs' && (
          <div className="space-y-6">
            <div className="bg-[#18181b] border border-white/[0.08] rounded-[4px] p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                <div>
                  <h2 className="font-display text-lg uppercase tracking-tight text-white">
                    Venue Staging &amp; Signal Layout
                  </h2>
                  <p className="text-xs text-white/55">
                    {activeQuote.venueName} · {activeQuote.venueAddress}
                  </p>
                </div>
                {activeQuote.meetingDiagram?.roomDimensions && (
                  <div className="font-mono text-xs text-white/60 tabular-nums">
                    {activeQuote.meetingDiagram.roomDimensions.lengthFt}ft ×{' '}
                    {activeQuote.meetingDiagram.roomDimensions.widthFt}ft · Trim{' '}
                    {activeQuote.meetingDiagram.roomDimensions.ceilingHeightFt || 22}ft
                  </div>
                )}
              </div>

              {activeQuote.meetingDiagram?.drawioSvgDataUrl ? (
                <div className="bg-white rounded-[4px] p-4 flex items-center justify-center">
                  <img
                    src={activeQuote.meetingDiagram.drawioSvgDataUrl}
                    alt={`${activeQuote.eventName} Stage Schematic`}
                    className="max-h-[420px] w-auto object-contain"
                  />
                </div>
              ) : activeQuote.meetingDiagram && activeQuote.meetingDiagram.elements.length > 0 ? (
                <div className="relative w-full h-80 bg-[#111113] border border-white/[0.08] rounded-[4px] overflow-hidden flex items-center justify-center">
                  <div className="relative w-[700px] h-[450px] scale-[0.68] origin-center">
                    {activeQuote.meetingDiagram.elements.map((el) => (
                      <div
                        key={el.id}
                        className="absolute flex items-center justify-center text-center p-1 rounded font-mono text-[10px] font-bold text-white"
                        style={{
                          left: `${el.x}px`,
                          top: `${el.y}px`,
                          width: `${el.width}px`,
                          height: `${el.height}px`,
                          backgroundColor: el.color || '#3b82f6',
                          transform: `rotate(${el.rotation || 0}deg)`,
                        }}
                      >
                        <span className="truncate px-1">{el.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="py-10 text-center text-xs font-mono text-white/45 border border-dashed border-white/[0.1] rounded-[4px]">
                  Stage schematic will appear here once finalized by engineering.
                </div>
              )}

              {activeQuote.clientNotes && (
                <div className="pt-2 text-xs text-white/70">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[#ff4d00] block mb-1">
                    Production Dispatch Notes
                  </span>
                  {activeQuote.clientNotes}
                </div>
              )}
            </div>

            {activeQuote.rfpProposal && (
              <div className="bg-[#18181b] border border-white/[0.08] rounded-[4px] p-6 space-y-5 text-xs text-white/80">
                <div className="border-b border-white/[0.08] pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h2 className="font-display text-lg uppercase text-white">
                    Formal Proposal Dossier · {activeQuote.rfpProposal.extractedRfp.rfpNumber}
                  </h2>
                  <span className="font-mono text-[11px] text-[#ff4d00]">
                    {activeQuote.rfpProposal.extractedRfp.rfpTitle}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-1.5">
                    <div className="font-mono text-[10px] uppercase text-[#ff4d00]">
                      Executive Summary
                    </div>
                    <p className="leading-relaxed whitespace-pre-wrap text-white/70">
                      {activeQuote.rfpProposal.executiveSummary}
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <div className="font-mono text-[10px] uppercase text-[#ff4d00]">
                      Technical Proposal
                    </div>
                    <p className="leading-relaxed whitespace-pre-wrap text-white/70">
                      {activeQuote.rfpProposal.technicalProposal}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3: DIGITAL CONTRACT & SIGNATURE ==================== */}
        {activeTab === 'contract' && (
          <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-6 items-start">
            {/* Left: Master Production Agreement & Scope Ledger */}
            <div className="bg-[#18181b] border border-white/[0.08] rounded-[4px] p-6 space-y-5">
              <div className="border-b border-white/[0.08] pb-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[#ff4d00]">
                    Binding Production Agreement &amp; AV Liability Clauses
                  </div>
                  <h2 className="font-display text-xl uppercase text-white mt-1">
                    Master Rental Agreement &amp; Scope Schedule
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={isGeneratingAgreement}
                  onClick={async () => {
                    if (!activeQuote) return;
                    setIsGeneratingAgreement(true);
                    setPortalBanner(null);
                    try {
                      const generated = await generateRentalAgreementWithGemini({
                        quote: activeQuote,
                        companySettings: settings,
                      });
                      const boundedText = generated.formattedText.slice(0, 58000);
                      const nowIso = generated.generatedAt.slice(0, 64);
                      await updateQuote(activeQuote.id, {
                        rentalAgreementText: boundedText,
                        rentalAgreementGeneratedAt: nowIso,
                      });
                      setPortalBanner({
                        type: 'success',
                        text: `Gemini auto-generated PDF-ready Rental Agreement (${generated.clauses.length} professional AV liability clauses).`,
                      });
                    } catch {
                      const fallback = buildStandardAvRentalAgreementFallback(activeQuote, settings);
                      await updateQuote(activeQuote.id, {
                        rentalAgreementText: fallback.formattedText,
                        rentalAgreementGeneratedAt: fallback.generatedAt.slice(0, 64),
                      });
                      setPortalBanner({
                        type: 'success',
                        text: 'Generated PDF-ready Rental Agreement with standard professional AV gear liability clauses.',
                      });
                    } finally {
                      setIsGeneratingAgreement(false);
                    }
                  }}
                  className="px-3 py-1.5 bg-[#111113] hover:bg-neutral-800 border border-[#ff4d00]/40 rounded-[4px] text-[11px] font-semibold text-white cursor-pointer flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                >
                  {isGeneratingAgreement ? (
                    <Loader2 className="w-3.5 h-3.5 text-[#ff4d00] animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-[#ff4d00]" />
                  )}
                  <span>
                    {isGeneratingAgreement
                      ? 'Generating with Gemini...'
                      : activeQuote.rentalAgreementText
                      ? 'Refresh Gemini Rental Agreement'
                      : 'Generate Gemini Rental Agreement'}
                  </span>
                </button>
              </div>

              <div className="bg-[#111113] border border-white/[0.08] rounded-[4px] p-4 space-y-2 text-xs">
                <div className="flex justify-between text-white/70">
                  <span>Client Entity</span>
                  <span className="font-semibold text-white">
                    {activeQuote.clientCompany || activeQuote.clientName}
                  </span>
                </div>
                <div className="flex justify-between text-white/70">
                  <span>Event &amp; Venue</span>
                  <span className="font-semibold text-white text-right">
                    {activeQuote.eventName} · {activeQuote.venueName}
                  </span>
                </div>
                <div className="flex justify-between text-white/70">
                  <span>Approved Equipment Items</span>
                  <span className="font-mono tabular-nums text-white">
                    {scopeStats.approvedEqCount} of {draftEquipment.length} lines
                  </span>
                </div>
                <div className="flex justify-between text-white/70">
                  <span>Scheduled Gear Replacement Value</span>
                  <span className="font-mono tabular-nums text-white">
                    ${estimateQuoteGearReplacementValue(activeQuote).toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between text-white/70">
                  <span>Approved Crew Roles</span>
                  <span className="font-mono tabular-nums text-white">
                    {scopeStats.approvedLaborCount} of {draftLabor.length} roles
                  </span>
                </div>
                <div className="pt-2 border-t border-white/[0.08] flex justify-between font-bold text-sm text-white">
                  <span>Total Contract Value</span>
                  <span className="font-mono tabular-nums text-[#ff4d00]">
                    $
                    {(isContractSigned && activeQuote.contractSignature
                      ? activeQuote.contractSignature.approvedTotalAmount
                      : scopeStats.approvedGrandTotal
                    ).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-white/60">
                    PDF-Ready Rental Agreement &amp; AV Gear Liability Clauses ({settings.companyName})
                  </div>
                  {activeQuote.rentalAgreementGeneratedAt && (
                    <span className="font-mono text-[10px] text-emerald-400">
                      Gemini Legal Draft Active
                    </span>
                  )}
                </div>
                <pre className="font-sans text-xs text-white/75 whitespace-pre-wrap leading-relaxed bg-[#111113] border border-white/[0.08] rounded-[4px] p-4 max-h-96 overflow-y-auto">
                  {activeQuote.rentalAgreementText ||
                    buildStandardAvRentalAgreementFallback(activeQuote, settings).formattedText}
                </pre>
              </div>
            </div>

            {/* Right: Executed Certificate OR Interactive Signature Pad */}
            {isContractSigned && activeQuote.contractSignature ? (
              <div className="bg-[#18181b] border border-emerald-500/40 rounded-[4px] p-6 space-y-5">
                <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-4">
                  <div>
                    <div className="flex items-center gap-2 text-emerald-400 font-mono text-[11px] uppercase tracking-wider">
                      <ShieldCheck className="w-4 h-4" />
                      <span>Contract Digitally Executed</span>
                    </div>
                    <h2 className="font-display text-2xl uppercase text-white mt-1">
                      Execution Certificate
                    </h2>
                  </div>
                  <FileCheck2 className="w-7 h-7 text-emerald-400 shrink-0" />
                </div>

                {/* Rendered Signature */}
                <div className="bg-white rounded-[4px] p-4 border border-white/20 space-y-2">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-neutral-500">
                    Authorized Client Signature ({activeQuote.contractSignature.signatureMode})
                  </div>
                  {activeQuote.contractSignature.signatureDataUrl ? (
                    <img
                      src={activeQuote.contractSignature.signatureDataUrl}
                      alt={`Signature of ${activeQuote.contractSignature.signerName}`}
                      className="h-24 w-auto object-contain"
                    />
                  ) : (
                    <div className="font-serif italic text-3xl text-neutral-900 py-4">
                      {activeQuote.contractSignature.typedSignature ||
                        activeQuote.contractSignature.signerName}
                    </div>
                  )}
                </div>

                <div className="bg-[#111113] border border-white/[0.08] rounded-[4px] p-4 space-y-2 text-xs">
                  <div className="flex justify-between gap-4">
                    <span className="text-white/55">Authorized Signer</span>
                    <span className="font-semibold text-white text-right">
                      {activeQuote.contractSignature.signerName}
                      {activeQuote.contractSignature.signerTitle
                        ? ` (${activeQuote.contractSignature.signerTitle})`
                        : ''}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-white/55">Signer Email</span>
                    <span className="font-mono text-white/85">
                      {activeQuote.contractSignature.signerEmail}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-white/55">Executed Timestamp</span>
                    <span className="font-mono tabular-nums text-white/85">
                      {new Date(activeQuote.contractSignature.signedAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-white/55">Verification Hash</span>
                    <span className="font-mono text-emerald-400 truncate max-w-[220px]">
                      {activeQuote.contractSignature.contractHash}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveQuoteForPrint(activeQuote)}
                  className="w-full py-3 bg-[#ff4d00] hover:bg-[#ff621f] text-white font-display uppercase tracking-[0.08em] text-sm rounded-[4px] cursor-pointer flex items-center justify-center gap-2"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print / Download Signed Contract PDF</span>
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleExecuteContractSignature}
                className="bg-[#18181b] border border-white/[0.08] rounded-[4px] p-6 space-y-5"
              >
                <div className="border-b border-white/[0.08] pb-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#ff4d00]">
                      Electronic Authorization
                    </div>
                    <h2 className="font-display text-xl uppercase text-white mt-1">
                      Sign Production Contract
                    </h2>
                  </div>
                  <Lock className="w-5 h-5 text-white/40" />
                </div>

                {scopeStats.changesCount > 0 && (
                  <div className="p-3 bg-amber-950/50 border border-amber-500/40 rounded-[4px] text-xs text-amber-200">
                    {scopeStats.changesCount} line item(s) are marked &quot;Changes Requested&quot; and excluded from the approved contract total.
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1">
                    <label className="block font-mono text-[10px] uppercase text-white/60">
                      Signer Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={128}
                      value={signerName}
                      onChange={(e) => setSignerName(e.target.value)}
                      placeholder="Authorized Representative"
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#ff4d00] focus:outline-none px-3 py-2.5 rounded-[4px] text-xs text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-mono text-[10px] uppercase text-white/60">
                      Title / Role
                    </label>
                    <input
                      type="text"
                      maxLength={128}
                      value={signerTitle}
                      onChange={(e) => setSignerTitle(e.target.value)}
                      placeholder="VP of Events"
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#ff4d00] focus:outline-none px-3 py-2.5 rounded-[4px] text-xs text-white"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block font-mono text-[10px] uppercase text-white/60">
                    Authorized Signer Email *
                  </label>
                  <input
                    type="email"
                    required
                    maxLength={256}
                    value={signerEmail}
                    onChange={(e) => setSignerEmail(e.target.value)}
                    placeholder="client@company.com"
                    className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#ff4d00] focus:outline-none px-3 py-2.5 rounded-[4px] text-xs text-white"
                  />
                </div>

                {/* Signature Mode Switcher */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-white/60">
                      Signature Input
                    </span>
                    <div className="inline-flex bg-[#111113] border border-white/[0.1] rounded-[4px] p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setSignatureMode('drawn')}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-[3px] cursor-pointer ${
                          signatureMode === 'drawn'
                            ? 'bg-[#ff4d00] text-white font-semibold'
                            : 'text-white/60 hover:text-white'
                        }`}
                      >
                        <PenTool className="w-3 h-3" />
                        <span>Draw</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSignatureMode('typed')}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-[3px] cursor-pointer ${
                          signatureMode === 'typed'
                            ? 'bg-[#ff4d00] text-white font-semibold'
                            : 'text-white/60 hover:text-white'
                        }`}
                      >
                        <Type className="w-3 h-3" />
                        <span>Type</span>
                      </button>
                    </div>
                  </div>

                  {signatureMode === 'drawn' ? (
                    <div className="space-y-1.5">
                      <div className="relative bg-white rounded-[4px] border border-white/20 overflow-hidden">
                        <canvas
                          ref={canvasRef}
                          width={640}
                          height={180}
                          onPointerDown={handlePointerDown}
                          onPointerMove={handlePointerMove}
                          onPointerUp={handlePointerUp}
                          onPointerLeave={handlePointerUp}
                          className="w-full h-36 touch-none cursor-crosshair block"
                        />
                        {!hasDrawnStroke && (
                          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-neutral-400 text-xs font-mono uppercase tracking-wider">
                            Draw signature here using mouse or touch
                          </div>
                        )}
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleClearCanvas}
                          className="flex items-center gap-1 text-[11px] font-mono text-white/60 hover:text-white cursor-pointer"
                        >
                          <Eraser className="w-3 h-3" />
                          <span>Clear Signature Pad</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <input
                        type="text"
                        maxLength={128}
                        value={typedSignature}
                        onChange={(e) => setTypedSignature(e.target.value)}
                        placeholder="Type Full Legal Name"
                        className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#ff4d00] focus:outline-none px-3 py-2.5 rounded-[4px] text-xs text-white"
                      />
                      <div className="bg-white rounded-[4px] px-4 py-5 min-h-[84px] flex items-center border border-white/20">
                        <span className="font-serif italic text-3xl text-neutral-900">
                          {typedSignature.trim() || 'Signature Preview'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <label className="flex items-start gap-2.5 text-xs text-white/75 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={agreementAccepted}
                    onChange={(e) => setAgreementAccepted(e.target.checked)}
                    className="mt-0.5 accent-[#ff4d00] cursor-pointer"
                  />
                  <span className="leading-relaxed">
                    I certify that I am authorized to execute this agreement, approve the selected equipment and crew scope, and consent to binding electronic execution under the Terms &amp; Conditions.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={isSubmittingSignature}
                  className="w-full py-3.5 bg-[#ff4d00] hover:bg-[#ff621f] disabled:opacity-60 text-white font-display uppercase tracking-[0.1em] text-base rounded-[4px] transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  <FileSignature className="w-4 h-4" />
                  <span>
                    {isSubmittingSignature
                      ? 'Executing Contract...'
                      : 'Sign & Execute Production Contract'}
                  </span>
                </button>
              </form>
            )}
          </div>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-white/[0.08] px-4 sm:px-8 lg:px-12 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-white/45">
        <div>
          {brandTitle} · PROJECT {effectiveCode} · QUOTE {activeQuote.quoteNumber}
        </div>
        <button
          type="button"
          onClick={() => navigateToPath(APP_ROUTES.home)}
          className="hover:text-[#ff4d00] transition-colors cursor-pointer flex items-center gap-1"
        >
          <ArrowLeft className="w-3 h-3" />
          <span>Back to Main Site</span>
        </button>
      </footer>
    </div>
  );
};
