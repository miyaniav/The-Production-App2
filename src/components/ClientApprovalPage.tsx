import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useApp } from '../context/AppContext';
import {
  ClientApprovalLinkRecord,
  ClientLineApprovalStatus,
  ClientQuote,
  ContractSignatureRecord,
  PublicApprovalRecord,
} from '../types';
import {
  extractApprovalTokenFromLocation,
  formatApprovalCountdown,
  hashApprovalToken,
  parseApprovalTokenPayloadUnsafe,
} from '../utils/approvalToken';
import { computeContractDigest } from '../utils/projectCode';
import {
  buildDefaultConferenceSessions,
  buildDefaultTermsAndCancellationPolicy,
  deriveEventDaysRange,
  formatEquipmentScheduleSummary,
} from '../utils/conferenceSchedule';
import {
  buildStandardAvRentalAgreementFallback,
  estimateQuoteGearReplacementValue,
} from '../services/rentalAgreementService';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Eraser,
  FileCheck2,
  FileSignature,
  Lock,
  MapPin,
  PenTool,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Type,
  XCircle,
} from 'lucide-react';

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

export const ClientApprovalPage: React.FC = () => {
  const {
    quotes,
    approvalLinks,
    settings,
    setActiveQuoteForPrint,
    signQuoteContract,
    markApprovalLinkSigned,
  } = useApp();

  const [rawToken, setRawToken] = useState<string>(() => extractApprovalTokenFromLocation());
  const [tokenHash, setTokenHash] = useState<string>('');
  const [publicApprovalDoc, setPublicApprovalDoc] = useState<PublicApprovalRecord | null>(null);
  const [publicDocLoading, setPublicDocLoading] = useState<boolean>(false);
  const [serverHmacChecked, setServerHmacChecked] = useState<boolean>(false);
  const [serverVerifyResult, setServerVerifyResult] = useState<{
    validFormat: boolean;
    hmacVerified: boolean;
    expired: boolean;
    quoteId?: string;
  } | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [activeDayFilter, setActiveDayFilter] = useState<string>('ALL');

  // Electronic signature state
  const [signatureMode, setSignatureMode] = useState<'drawn' | 'typed'>('drawn');
  const [signerName, setSignerName] = useState<string>('');
  const [signerTitle, setSignerTitle] = useState<string>('');
  const [signerEmail, setSignerEmail] = useState<string>('');
  const [typedSignature, setTypedSignature] = useState<string>('');
  const [agreementAccepted, setAgreementAccepted] = useState<boolean>(false);
  const [hasDrawnStroke, setHasDrawnStroke] = useState<boolean>(false);
  const [isSubmittingSignature, setIsSubmittingSignature] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef<boolean>(false);

  // Sync token on route changes
  useEffect(() => {
    const syncToken = () => {
      setRawToken(extractApprovalTokenFromLocation());
    };
    window.addEventListener('popstate', syncToken);
    window.addEventListener('itw-route-change', syncToken);
    return () => {
      window.removeEventListener('popstate', syncToken);
      window.removeEventListener('itw-route-change', syncToken);
    };
  }, []);

  // Tick live countdown every second
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Compute SHA-256 token hash + backend HMAC verification
  useEffect(() => {
    let cancelled = false;
    const clean = rawToken.trim();
    if (!clean) {
      setTokenHash('');
      setServerVerifyResult(null);
      setServerHmacChecked(true);
      return;
    }

    setServerHmacChecked(false);
    void (async () => {
      const digest = await hashApprovalToken(clean);
      if (!cancelled) setTokenHash(digest);

      try {
        const resp = await fetch('/api/approval-links/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: clean }),
        });
        if (resp.ok) {
          const data = await resp.json();
          if (!cancelled) {
            setServerVerifyResult(data);
            if (data?.tokenHash) setTokenHash(data.tokenHash);
          }
        }
      } catch {
        // Offline / fallback: rely on parsed payload + SHA-256 tokenHash match
      } finally {
        if (!cancelled) setServerHmacChecked(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [rawToken]);

  // Load anonymous public_approvals/{tokenHash} snapshot from Firestore
  useEffect(() => {
    let cancelled = false;
    if (!tokenHash || !/^[a-f0-9]{64}$/i.test(tokenHash)) {
      setPublicApprovalDoc(null);
      setPublicDocLoading(false);
      return;
    }

    setPublicDocLoading(true);
    void (async () => {
      try {
        const snap = await getDoc(doc(db, 'public_approvals', tokenHash));
        if (!cancelled) {
          setPublicApprovalDoc(snap.exists() ? (snap.data() as PublicApprovalRecord) : null);
        }
      } catch {
        if (!cancelled) setPublicApprovalDoc(null);
      } finally {
        if (!cancelled) setPublicDocLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [tokenHash]);

  const parsedPayload = useMemo(() => {
    if (!rawToken.trim()) return { validFormat: false };
    return parseApprovalTokenPayloadUnsafe(rawToken);
  }, [rawToken]);

  const effectiveCompanyName =
    publicApprovalDoc?.companyName || settings.companyName || 'StageGrid AV';
  const effectiveCompanyEmail = publicApprovalDoc?.companyEmail || settings.email;
  const effectiveCompanyPhone = publicApprovalDoc?.companyPhone || settings.phone;
  const effectiveSettings = useMemo(
    () => ({
      ...settings,
      companyName: effectiveCompanyName,
      email: effectiveCompanyEmail,
      phone: effectiveCompanyPhone,
    }),
    [settings, effectiveCompanyName, effectiveCompanyEmail, effectiveCompanyPhone]
  );

  const matchedLink: ClientApprovalLinkRecord | null = useMemo(() => {
    if (!tokenHash) return null;
    const direct = approvalLinks.find((l) => l.tokenHash === tokenHash);
    if (direct) return direct;
    // Fallback to embedded quote.activeApprovalLink summary if collection listener hasn't synced yet
    const qMatch = quotes.find((q) => q.activeApprovalLink?.tokenHash === tokenHash);
    if (qMatch?.activeApprovalLink) {
      return {
        id: qMatch.activeApprovalLink.linkId,
        quoteId: qMatch.id,
        quoteNumber: qMatch.quoteNumber,
        eventName: qMatch.eventName,
        clientCompany: qMatch.clientCompany,
        recipientEmail: qMatch.activeApprovalLink.recipientEmail,
        tokenHash: qMatch.activeApprovalLink.tokenHash,
        tokenHint: qMatch.activeApprovalLink.tokenHint,
        issuedAt: qMatch.activeApprovalLink.issuedAt,
        expiresAt: qMatch.activeApprovalLink.expiresAt,
        ttlHours: qMatch.activeApprovalLink.ttlHours,
        readOnly: true,
        revoked: qMatch.activeApprovalLink.revoked,
        createdBy: 'System',
      };
    }
    if (publicApprovalDoc) {
      return {
        id: `public-${publicApprovalDoc.quoteId}`,
        quoteId: publicApprovalDoc.quoteId,
        quoteNumber: publicApprovalDoc.quoteSnapshot.quoteNumber,
        eventName: publicApprovalDoc.quoteSnapshot.eventName,
        clientCompany: publicApprovalDoc.quoteSnapshot.clientCompany,
        recipientEmail: publicApprovalDoc.quoteSnapshot.clientEmail,
        tokenHash: publicApprovalDoc.tokenHash,
        tokenHint: rawToken ? `${rawToken.slice(0, 8)}...` : 'SECURE',
        issuedAt: publicApprovalDoc.quoteSnapshot.createdAt || new Date().toISOString(),
        expiresAt: publicApprovalDoc.expiresAt,
        ttlHours: 72,
        readOnly: true,
        revoked: publicApprovalDoc.revoked,
        signedAt: publicApprovalDoc.signedAt,
        signedByName: publicApprovalDoc.contractSignature?.signerName,
        signedByEmail: publicApprovalDoc.contractSignature?.signerEmail,
        createdBy: publicApprovalDoc.companyName || 'Producer',
      };
    }
    return null;
  }, [approvalLinks, quotes, tokenHash, publicApprovalDoc, rawToken]);

  const targetQuote: ClientQuote | null = useMemo(() => {
    if (!matchedLink) return null;
    if (parsedPayload.quoteId && parsedPayload.quoteId !== matchedLink.quoteId) {
      return null;
    }
    const orgQuote = quotes.find((q) => q.id === matchedLink.quoteId);
    if (orgQuote) return orgQuote;
    if (publicApprovalDoc?.quoteSnapshot) {
      return {
        ...publicApprovalDoc.quoteSnapshot,
        ...(publicApprovalDoc.contractSignature
          ? { contractSignature: publicApprovalDoc.contractSignature, status: 'Approved' as const }
          : {}),
      };
    }
    return null;
  }, [matchedLink, parsedPayload.quoteId, quotes, publicApprovalDoc]);

  // Access gate validation
  const accessCheck = useMemo(() => {
    if (!rawToken.trim()) {
      return { allowed: false, reason: 'missing', title: 'Approval Link Token Required', detail: 'Open the full secure link from your proposal email to view and sign this document.' };
    }
    if (!parsedPayload.validFormat) {
      return { allowed: false, reason: 'invalid', title: 'Invalid or Tampered Approval Link', detail: 'The security token in this URL could not be verified. Request a fresh link from your producer.' };
    }
    if (!serverHmacChecked || !tokenHash || (publicDocLoading && !targetQuote)) {
      return { allowed: false, reason: 'verifying', title: 'Verifying Secure Approval Link', detail: 'Checking token signature and expiration window...' };
    }
    if (serverVerifyResult && !serverVerifyResult.validFormat) {
      return { allowed: false, reason: 'invalid', title: 'Invalid Approval Token', detail: 'The security signature failed verification.' };
    }
    if (!matchedLink || !targetQuote) {
      return { allowed: false, reason: 'not_found', title: 'Approval Link Not Recognized', detail: 'This link does not match an active quote record or has been superseded.' };
    }
    if (matchedLink.revoked) {
      return { allowed: false, reason: 'revoked', title: 'Approval Link Revoked', detail: 'This approval link was explicitly revoked by the production team. Request an updated link to proceed.' };
    }
    const expiresAtMs = new Date(matchedLink.expiresAt).getTime();
    const isAlreadySigned = Boolean(targetQuote.contractSignature || matchedLink.signedAt);
    if (!isAlreadySigned && (!Number.isFinite(expiresAtMs) || nowMs >= expiresAtMs)) {
      return {
        allowed: false,
        reason: 'expired',
        title: 'Approval Link Expired',
        detail: `This time-limited approval link expired on ${new Date(matchedLink.expiresAt).toLocaleString()}. Contact ${effectiveCompanyName} to issue a new link.`,
      };
    }
    return { allowed: true, reason: 'ok', title: '', detail: '' };
  }, [rawToken, parsedPayload, serverHmacChecked, tokenHash, publicDocLoading, serverVerifyResult, matchedLink, targetQuote, nowMs, effectiveCompanyName]);

  // Prefill signer details when targetQuote loads
  useEffect(() => {
    if (!targetQuote) return;
    setSignerName(
      targetQuote.contractSignature?.signerName || targetQuote.clientName || ''
    );
    setSignerTitle(targetQuote.contractSignature?.signerTitle || '');
    setSignerEmail(
      targetQuote.contractSignature?.signerEmail ||
        matchedLink?.recipientEmail ||
        targetQuote.clientEmail ||
        ''
    );
    setTypedSignature(
      targetQuote.contractSignature?.typedSignature || targetQuote.clientName || ''
    );
    setAgreementAccepted(Boolean(targetQuote.contractSignature?.agreementAccepted));
  }, [targetQuote?.id, matchedLink?.id]);

  // Initialize crisp white drawing canvas when unsigned
  useEffect(() => {
    if (!accessCheck.allowed || !targetQuote || targetQuote.contractSignature || signatureMode !== 'drawn') {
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
  }, [accessCheck.allowed, targetQuote?.id, targetQuote?.contractSignature, signatureMode]);

  // Pointer drawing handlers
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (targetQuote?.contractSignature) return;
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
    if (!isDrawingRef.current || targetQuote?.contractSignature) return;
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

  // ==================== DENIED / EXPIRED / REVOKED GATE ====================
  if (!accessCheck.allowed || !targetQuote || !matchedLink) {
    return (
      <div className="min-h-screen bg-[#111113] text-white flex flex-col justify-between font-sans selection:bg-[#ff4d00]/25 selection:text-orange-200">
        <header className="border-b border-white/[0.08] px-4 sm:px-8 lg:px-12 py-4 flex items-center justify-between gap-6">
          <div className="font-display text-xl sm:text-2xl font-semibold tracking-tight uppercase text-white whitespace-nowrap">
            {effectiveCompanyName}
          </div>
          <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-white/60 whitespace-nowrap">
            Read-Only Approval Gateway
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="max-w-lg w-full bg-[#18181b] border border-white/[0.1] rounded-[4px] p-8 space-y-5 text-center">
            <div className="w-12 h-12 rounded-[4px] bg-rose-950/70 border border-rose-500/40 text-rose-400 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#ff4d00]">
                {accessCheck.reason === 'verifying' ? 'Security Check' : 'Access Restricted'}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl uppercase text-white">
                {accessCheck.title}
              </h1>
              <p className="text-xs sm:text-sm text-white/65 leading-relaxed">
                {accessCheck.detail}
              </p>
            </div>
            <div className="pt-4 border-t border-white/[0.08] font-mono text-[11px] text-white/45">
              Producer Contact: {effectiveCompanyEmail} · {effectiveCompanyPhone}
            </div>
          </div>
        </main>

        <footer className="border-t border-white/[0.08] px-4 sm:px-8 lg:px-12 py-4 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.1em] text-white/45">
          <span>{effectiveCompanyName}</span>
          <span>SECURED BY SHA-256 TOKEN VERIFICATION</span>
        </footer>
      </div>
    );
  }

  // ==================== AUTHORIZED READ-ONLY APPROVAL DOCUMENT ====================
  const isContractSigned = Boolean(targetQuote.contractSignature);
  const countdown = formatApprovalCountdown(matchedLink.expiresAt, nowMs);
  const eventDays = deriveEventDaysRange(
    targetQuote.showStartDate,
    targetQuote.showEndDate || targetQuote.strikeDate
  );
  const conferenceSessions =
    targetQuote.conferenceSessions && targetQuote.conferenceSessions.length > 0
      ? targetQuote.conferenceSessions
      : buildDefaultConferenceSessions(
          targetQuote.showStartDate,
          targetQuote.showEndDate || targetQuote.strikeDate,
          targetQuote.venueName
        );
  const termsPolicy =
    targetQuote.termsAndCancellationPolicy ||
    buildDefaultTermsAndCancellationPolicy(effectiveSettings, targetQuote);
  const agreementText =
    targetQuote.rentalAgreementText ||
    buildStandardAvRentalAgreementFallback(targetQuote, effectiveSettings).formattedText;

  const visibleSessions =
    activeDayFilter === 'ALL'
      ? conferenceSessions
      : conferenceSessions.filter((s) => s.dayLabel === activeDayFilter);

  const visibleEquipment =
    activeDayFilter === 'ALL'
      ? targetQuote.equipmentItems
      : targetQuote.equipmentItems.filter(
          (i) => !i.eventDayLabel || i.eventDayLabel === 'All Event Days' || i.eventDayLabel === activeDayFilter
        );

  const discountAmount = Number(
    ((targetQuote.equipmentSubtotal * (targetQuote.clientDiscountPercent || 0)) / 100).toFixed(2)
  );

  const handleSignDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isContractSigned) return;

    setBanner(null);
    if (matchedLink.revoked || Date.now() >= new Date(matchedLink.expiresAt).getTime()) {
      setBanner({
        type: 'error',
        text: 'This approval link has expired or been revoked. Request a new link from your producer.',
      });
      return;
    }
    if (!signerName.trim() || !signerEmail.trim()) {
      setBanner({
        type: 'error',
        text: 'Enter the authorized signer full name and email address.',
      });
      return;
    }
    if (!agreementAccepted) {
      setBanner({
        type: 'error',
        text: 'Confirm acceptance of the Terms, Cancellation Policy, and Liability Agreement before signing.',
      });
      return;
    }
    if (signatureMode === 'drawn' && !hasDrawnStroke) {
      setBanner({
        type: 'error',
        text: 'Draw your signature on the signature pad or switch to Typed Signature.',
      });
      return;
    }
    if (signatureMode === 'typed' && !typedSignature.trim()) {
      setBanner({
        type: 'error',
        text: 'Type your full legal name to generate your electronic signature.',
      });
      return;
    }

    const signatureDataUrl =
      signatureMode === 'drawn'
        ? canvasRef.current?.toDataURL('image/png') || ''
        : renderTypedSignatureToDataUrl(typedSignature);

    const approvedEquipment = targetQuote.equipmentItems.map((item) => ({
      ...item,
      clientApprovalStatus: 'Approved' as ClientLineApprovalStatus,
    }));
    const approvedLabor = targetQuote.laborItems.map((item) => ({
      ...item,
      clientApprovalStatus: 'Approved' as ClientLineApprovalStatus,
    }));

    setIsSubmittingSignature(true);
    try {
      const signedAt = new Date().toISOString();
      const contractHash = await computeContractDigest({
        quoteId: targetQuote.id,
        quoteNumber: targetQuote.quoteNumber,
        signerName: signerName.trim(),
        signerEmail: signerEmail.trim(),
        signedAt,
        approvedTotalAmount: targetQuote.totalAmount,
      });

      const signedRecord: ContractSignatureRecord = {
        signerName: signerName.trim(),
        ...(signerTitle.trim() ? { signerTitle: signerTitle.trim() } : {}),
        signerEmail: signerEmail.trim(),
        ...(targetQuote.clientCompany ? { signerCompany: targetQuote.clientCompany } : {}),
        signatureMode,
        ...(signatureDataUrl ? { signatureDataUrl } : {}),
        ...(signatureMode === 'typed' && typedSignature.trim()
          ? { typedSignature: typedSignature.trim() }
          : {}),
        signedAt,
        agreementAccepted: true,
        contractHash,
        approvedEquipmentIds: approvedEquipment.map((i) => i.id),
        approvedLaborIds: approvedLabor.map((i) => i.id),
        approvedTotalAmount: targetQuote.totalAmount,
      };

      const isOrgMemberQuote = quotes.some((q) => q.id === targetQuote.id);
      let effectiveDigest = contractHash;

      if (isOrgMemberQuote) {
        const signed = await signQuoteContract(targetQuote.id, {
          signerName: signerName.trim(),
          signerTitle: signerTitle.trim(),
          signerEmail: signerEmail.trim(),
          signerCompany: targetQuote.clientCompany,
          signatureMode,
          signatureDataUrl,
          typedSignature: signatureMode === 'typed' ? typedSignature.trim() : undefined,
          agreementAccepted: true,
          equipmentItems: approvedEquipment,
          laborItems: approvedLabor,
          approvedTotalAmount: targetQuote.totalAmount,
        });
        effectiveDigest = signed.contractHash;

        if (!matchedLink.id.startsWith('public-')) {
          await markApprovalLinkSigned(matchedLink.id, signerName.trim(), signerEmail.trim());
        }
      }

      if (publicApprovalDoc && tokenHash) {
        const updatedSnapshot: ClientQuote = {
          ...targetQuote,
          status: 'Approved',
          equipmentItems: approvedEquipment,
          laborItems: approvedLabor,
          contractSignature: {
            ...signedRecord,
            contractHash: effectiveDigest,
          },
          clientLineApprovalsUpdatedAt: signedAt,
        };
        await updateDoc(doc(db, 'public_approvals', tokenHash), {
          quoteSnapshot: updatedSnapshot,
          signedAt,
          contractSignature: {
            ...signedRecord,
            contractHash: effectiveDigest,
          },
          clientLineApprovalsUpdatedAt: signedAt,
        });
        setPublicApprovalDoc((prev) =>
          prev
            ? {
                ...prev,
                quoteSnapshot: updatedSnapshot,
                signedAt,
                contractSignature: {
                  ...signedRecord,
                  contractHash: effectiveDigest,
                },
                clientLineApprovalsUpdatedAt: signedAt,
              }
            : null
        );
      }

      setBanner({
        type: 'success',
        text: `Document electronically signed and approved (${effectiveDigest}). Production hold is now locked.`,
      });
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Electronic signature failed. Verify fields and try again.',
      });
    } finally {
      setIsSubmittingSignature(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#111113] text-white flex flex-col font-sans selection:bg-[#ff4d00]/25 selection:text-orange-200">
      {/* Minimal Read-Only Header */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#111113]/95 backdrop-blur-md px-4 sm:px-8 lg:px-12 py-3.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display text-lg sm:text-xl font-semibold uppercase tracking-tight text-white whitespace-nowrap">
            {effectiveCompanyName}
          </span>
          <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-[0.12em] text-[#ff4d00] border border-[#ff4d00]/40 bg-[#ff4d00]/10 px-2 py-0.5 rounded-[3px] whitespace-nowrap">
            Read-Only Client Approval
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {!isContractSigned && (
            <div className="hidden md:flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-amber-300">
              <Clock className="w-3.5 h-3.5" />
              <span>Link expires in {countdown.label}</span>
            </div>
          )}
          <button
            type="button"
            onClick={() => setActiveQuoteForPrint(targetQuote)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#18181b] hover:bg-neutral-800 border border-white/[0.12] rounded-[4px] text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 text-[#ff4d00]" />
            <span>Print / PDF</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-8 space-y-6">
        {/* Document Summary Header */}
        <section className="border border-white/[0.08] bg-[#18181b] rounded-[4px] p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono text-white/60">
                <span className="text-[#ff4d00] font-bold">{targetQuote.quoteNumber}</span>
                <span aria-hidden="true">·</span>
                <span>Read-Only Document ({matchedLink.tokenHint})</span>
                <span aria-hidden="true">·</span>
                <span>Valid Until {targetQuote.validUntil}</span>
              </div>
              <h1 className="font-display text-2xl sm:text-4xl font-semibold uppercase tracking-tight text-white">
                {targetQuote.eventName}
              </h1>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-white/70">
                <span className="flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#ff4d00]" />
                  <span>
                    {targetQuote.clientCompany || targetQuote.clientName} ({targetQuote.clientName})
                  </span>
                </span>
                <span className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#ff4d00]" />
                  <span>
                    {targetQuote.venueName}
                    {targetQuote.venueAddress ? ` · ${targetQuote.venueAddress}` : ''}
                  </span>
                </span>
                <span className="flex items-center gap-1.5 font-mono tabular-nums">
                  <Calendar className="w-3.5 h-3.5 text-[#ff4d00]" />
                  <span>
                    Load-In {targetQuote.loadInDate} · Show {targetQuote.showStartDate} – {targetQuote.showEndDate} · Strike {targetQuote.strikeDate}
                  </span>
                </span>
              </div>
            </div>

            <div className="bg-[#111113] border border-white/[0.08] rounded-[4px] px-5 py-4 min-w-[230px] shrink-0">
              <div className="font-mono text-[10px] uppercase tracking-wider text-white/50">
                {isContractSigned ? 'Executed Contract Total' : 'Total Proposal Investment'}
              </div>
              <div className="font-mono text-2xl font-bold text-[#ff4d00] tabular-nums mt-1">
                ${targetQuote.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
              <div className="font-mono text-[11px] mt-1 flex items-center gap-1.5">
                {isContractSigned ? (
                  <span className="text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Signed &amp; Approved</span>
                  </span>
                ) : (
                  <span className="text-amber-300 flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Expires in {countdown.label}</span>
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>

        {banner && (
          <div
            className={`px-4 py-3 rounded-[4px] border text-xs flex items-center gap-2.5 ${
              banner.type === 'success'
                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
            }`}
          >
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
        )}

        {/* Day View Filter for Multi-Day Conferences */}
        {eventDays.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 bg-[#18181b] border border-white/[0.08] rounded-[4px] px-4 py-2.5">
            <span className="font-mono text-[10px] uppercase tracking-wider text-white/50 mr-1">
              Schedule View:
            </span>
            <button
              type="button"
              onClick={() => setActiveDayFilter('ALL')}
              className={`px-3 py-1 rounded-[3px] font-mono text-[11px] cursor-pointer whitespace-nowrap ${
                activeDayFilter === 'ALL'
                  ? 'bg-[#ff4d00] text-white font-semibold'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              All Days ({eventDays.length})
            </button>
            {eventDays.map((d) => (
              <button
                key={d.dayLabel}
                type="button"
                onClick={() => setActiveDayFilter(d.dayLabel)}
                className={`px-3 py-1 rounded-[3px] font-mono text-[11px] cursor-pointer whitespace-nowrap ${
                  activeDayFilter === d.dayLabel
                    ? 'bg-[#ff4d00] text-white font-semibold'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                {d.dayLabel} ({d.date})
              </button>
            ))}
          </div>
        )}

        {/* Section 1: Conference Rooms & Timed Sessions */}
        <section className="bg-[#18181b] border border-white/[0.08] rounded-[4px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
            <h2 className="font-mono text-xs uppercase tracking-wider text-white">
              01. Conference Rooms &amp; Session Schedule ({visibleSessions.length})
            </h2>
            <span className="font-mono text-[10px] uppercase text-white/45">Read-Only</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#111113] border-b border-white/[0.08] font-mono text-[10px] uppercase text-white/50">
                <tr>
                  <th className="py-2.5 px-4">Event Day</th>
                  <th className="py-2.5 px-4">Room / Hall</th>
                  <th className="py-2.5 px-4">Session</th>
                  <th className="py-2.5 px-4">Hours</th>
                  <th className="py-2.5 px-4">AV Coverage Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-white/80">
                {visibleSessions.map((sess) => (
                  <tr key={sess.id}>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-[#ff4d00] whitespace-nowrap">
                      {sess.dayLabel} ({sess.date})
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-white">{sess.roomName}</td>
                    <td className="py-2.5 px-4">{sess.sessionName}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                      {sess.startTime} – {sess.endTime}
                    </td>
                    <td className="py-2.5 px-4 text-white/60">{sess.avNotes || sess.roomSetup || 'Standard AV package'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 2: Read-Only Equipment Manifest */}
        <section className="bg-[#18181b] border border-white/[0.08] rounded-[4px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
            <h2 className="font-mono text-xs uppercase tracking-wider text-white">
              02. Itemized Equipment Manifest ({visibleEquipment.length} lines)
            </h2>
            <span className="font-mono text-[10px] uppercase text-white/45">Read-Only</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#111113] border-b border-white/[0.08] font-mono text-[10px] uppercase text-white/50">
                <tr>
                  <th className="py-2.5 px-4">Equipment Item</th>
                  <th className="py-2.5 px-4">Day / Room / Session</th>
                  <th className="py-2.5 px-4 text-center">Qty</th>
                  <th className="py-2.5 px-4 text-center">Days</th>
                  <th className="py-2.5 px-4 text-right">Day Rate</th>
                  <th className="py-2.5 px-4 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-white/85">
                {visibleEquipment.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-white">{item.name}</div>
                      <div className="text-[11px] font-mono text-white/45">{item.category}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-white/70">
                      {formatEquipmentScheduleSummary(item)}
                    </td>
                    <td className="py-3 px-4 text-center font-mono tabular-nums">{item.quantity}</td>
                    <td className="py-3 px-4 text-center font-mono tabular-nums">{item.days}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      ${item.dayRate.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-white tabular-nums">
                      ${item.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 3: Read-Only Technical Crew Schedule & Financial Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-6">
          <section className="bg-[#18181b] border border-white/[0.08] rounded-[4px] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
              <h2 className="font-mono text-xs uppercase tracking-wider text-white">
                03. Technical Crew &amp; Labor Calls ({targetQuote.laborItems.length})
              </h2>
              <span className="font-mono text-[10px] uppercase text-white/45">Read-Only</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#111113] border-b border-white/[0.08] font-mono text-[10px] uppercase text-white/50">
                  <tr>
                    <th className="py-2.5 px-4">Crew Role</th>
                    <th className="py-2.5 px-4 text-center">Units</th>
                    <th className="py-2.5 px-4 text-right">Rate</th>
                    <th className="py-2.5 px-4 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-white/85">
                  {targetQuote.laborItems.map((lab) => (
                    <tr key={lab.id}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-white">{lab.role}</div>
                        <div className="text-[11px] text-white/50">
                          {lab.callType}
                          {lab.roomName ? ` · ${lab.roomName}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center font-mono tabular-nums">
                        {lab.daysOrHours} {lab.rateType === 'Hourly' ? 'hrs' : 'days'} × {lab.quantity}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        ${lab.rate.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-white tabular-nums">
                        ${lab.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))}
                  {targetQuote.laborItems.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-white/45">
                        Dry hire equipment quote (no operator labor included).
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="bg-[#18181b] border border-white/[0.08] rounded-[4px] p-5 space-y-3 text-xs">
            <div className="border-b border-white/[0.08] pb-2.5 flex items-center justify-between">
              <h2 className="font-mono text-xs uppercase tracking-wider text-white">
                04. Financial Breakdown
              </h2>
              {targetQuote.eventZipCode && (
                <span className="font-mono text-[10px] text-[#ff4d00]">
                  ZIP {targetQuote.eventZipCode} Tax
                </span>
              )}
            </div>

            <div className="space-y-2 text-white/75">
              <div className="flex justify-between">
                <span>Equipment Subtotal</span>
                <span className="font-mono tabular-nums text-white">
                  ${targetQuote.equipmentSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Labor &amp; Engineering Subtotal</span>
                <span className="font-mono tabular-nums text-white">
                  ${targetQuote.laborSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Logistics, Freight &amp; Trucking</span>
                <span className="font-mono tabular-nums text-white">
                  ${targetQuote.logisticsFee.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Equipment Damage Waiver ({targetQuote.damageWaiverPercent}%)</span>
                <span className="font-mono tabular-nums text-white">
                  ${targetQuote.damageWaiverAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between">
                <span>
                  Jurisdictional Sales Tax ({targetQuote.taxPercent}%)
                  {targetQuote.taxJurisdiction
                    ? ` · ${targetQuote.taxJurisdiction.city}, ${targetQuote.taxJurisdiction.stateCode}`
                    : ''}
                </span>
                <span className="font-mono tabular-nums text-white">
                  ${targetQuote.taxAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-400">
                  <span>Client Volume Discount ({targetQuote.clientDiscountPercent}%)</span>
                  <span className="font-mono tabular-nums">
                    -${discountAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>
              )}
              <div className="pt-3 border-t border-white/[0.1] flex justify-between items-baseline">
                <span className="font-bold text-sm text-white">Total Approved Investment</span>
                <span className="font-mono text-xl font-bold text-[#ff4d00] tabular-nums">
                  ${targetQuote.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </section>
        </div>

        {/* Section 4: Terms & Cancellation Policy + Rental Agreement & E-Signature */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-6 items-start">
          {/* Left: Cancellation Policy & Full AV Rental Agreement */}
          <div className="bg-[#18181b] border border-white/[0.08] rounded-[4px] p-6 space-y-5">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#ff4d00]">
                05. Binding Production Terms &amp; Cancellation Policy
              </div>
              <h2 className="font-display text-xl uppercase text-white mt-1">
                Rental Agreement &amp; AV Liability Clauses
              </h2>
            </div>

            {/* Cancellation Schedule KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="bg-[#111113] border border-white/[0.08] rounded-[4px] p-3">
                <div className="font-mono text-[10px] text-white/50 uppercase">Deposit Due</div>
                <div className="font-mono font-bold text-white text-base tabular-nums mt-0.5">
                  {termsPolicy.depositPercent}%
                </div>
              </div>
              <div className="bg-[#111113] border border-white/[0.08] rounded-[4px] p-3">
                <div className="font-mono text-[10px] text-white/50 uppercase">30+ Days Cancel</div>
                <div className="font-mono font-bold text-amber-300 text-base tabular-nums mt-0.5">
                  {termsPolicy.tier30PlusDaysPercent}%
                </div>
              </div>
              <div className="bg-[#111113] border border-white/[0.08] rounded-[4px] p-3">
                <div className="font-mono text-[10px] text-white/50 uppercase">15–29 Days</div>
                <div className="font-mono font-bold text-amber-300 text-base tabular-nums mt-0.5">
                  {termsPolicy.tier15To29DaysPercent}%
                </div>
              </div>
              <div className="bg-[#111113] border border-white/[0.08] rounded-[4px] p-3">
                <div className="font-mono text-[10px] text-white/50 uppercase">&lt;14 Days Cancel</div>
                <div className="font-mono font-bold text-rose-400 text-base tabular-nums mt-0.5">
                  {termsPolicy.tierUnder14DaysPercent}%
                </div>
              </div>
            </div>

            <div className="bg-[#111113] border border-white/[0.08] rounded-[4px] p-4 space-y-2 text-xs text-white/75 leading-relaxed">
              <div>
                <span className="font-mono text-[10px] uppercase text-[#ff4d00] block mb-1">
                  Production Terms ({termsPolicy.paymentTermsLabel})
                </span>
                <p>{termsPolicy.termsText}</p>
              </div>
              <div className="pt-2 border-t border-white/[0.06]">
                <span className="font-mono text-[10px] uppercase text-[#ff4d00] block mb-1">
                  Cancellation &amp; Postponement Policy
                </span>
                <p>{termsPolicy.cancellationPolicyText}</p>
              </div>
              <div className="pt-2 border-t border-white/[0.06] flex justify-between font-mono text-[11px]">
                <span className="text-white/50">Scheduled Gear Replacement Value</span>
                <span className="text-white tabular-nums">
                  ${estimateQuoteGearReplacementValue(targetQuote).toLocaleString()}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-mono text-[10px] uppercase tracking-wider text-white/60">
                Full AV Equipment Rental Agreement ({effectiveCompanyName})
              </div>
              <pre className="font-sans text-xs text-white/75 whitespace-pre-wrap leading-relaxed bg-[#111113] border border-white/[0.08] rounded-[4px] p-4 max-h-80 overflow-y-auto">
                {agreementText}
              </pre>
            </div>
          </div>

          {/* Right: Executed Certificate OR Electronic Signature Form */}
          {isContractSigned && targetQuote.contractSignature ? (
            <div className="bg-[#18181b] border border-emerald-500/40 rounded-[4px] p-6 space-y-5">
              <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-4">
                <div>
                  <div className="flex items-center gap-2 text-emerald-400 font-mono text-[11px] uppercase tracking-wider">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Electronically Signed &amp; Approved</span>
                  </div>
                  <h2 className="font-display text-2xl uppercase text-white mt-1">
                    Execution Certificate
                  </h2>
                </div>
                <FileCheck2 className="w-7 h-7 text-emerald-400 shrink-0" />
              </div>

              <div className="bg-white rounded-[4px] p-4 border border-white/20 space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-wider text-neutral-500">
                  Authorized Client Signature ({targetQuote.contractSignature.signatureMode})
                </div>
                {targetQuote.contractSignature.signatureDataUrl ? (
                  <img
                    src={targetQuote.contractSignature.signatureDataUrl}
                    alt={`Signature of ${targetQuote.contractSignature.signerName}`}
                    className="h-24 w-auto object-contain"
                  />
                ) : (
                  <div className="font-serif italic text-3xl text-neutral-900 py-4">
                    {targetQuote.contractSignature.typedSignature ||
                      targetQuote.contractSignature.signerName}
                  </div>
                )}
              </div>

              <div className="bg-[#111113] border border-white/[0.08] rounded-[4px] p-4 space-y-2 text-xs">
                <div className="flex justify-between gap-4">
                  <span className="text-white/55">Authorized Signer</span>
                  <span className="font-semibold text-white text-right">
                    {targetQuote.contractSignature.signerName}
                    {targetQuote.contractSignature.signerTitle
                      ? ` (${targetQuote.contractSignature.signerTitle})`
                      : ''}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-white/55">Signer Email</span>
                  <span className="font-mono text-white/85">
                    {targetQuote.contractSignature.signerEmail}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-white/55">Executed At</span>
                  <span className="font-mono tabular-nums text-white/85">
                    {new Date(targetQuote.contractSignature.signedAt).toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-white/55">Verification Digest</span>
                  <span className="font-mono text-emerald-400 truncate max-w-[220px]">
                    {targetQuote.contractSignature.contractHash}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveQuoteForPrint(targetQuote)}
                className="w-full py-3 bg-[#ff4d00] hover:bg-[#ff621f] text-white font-display uppercase tracking-[0.08em] text-sm rounded-[4px] cursor-pointer flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4" />
                <span>Print / Download Signed Agreement PDF</span>
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleSignDocument}
              className="bg-[#18181b] border border-white/[0.08] rounded-[4px] p-6 space-y-5"
            >
              <div className="border-b border-white/[0.08] pb-3 flex items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[#ff4d00]">
                    06. Electronic Authorization
                  </div>
                  <h2 className="font-display text-xl uppercase text-white mt-1">
                    Approve &amp; Sign Document
                  </h2>
                </div>
                <Lock className="w-5 h-5 text-white/40" />
              </div>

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
                    placeholder="Authorized Signer"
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
                    placeholder="Director of Events"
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

              {/* Signature Mode Toggle */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-white/60">
                    Electronic Signature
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
                          Draw signature here with mouse or touch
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
                        <span>Clear Pad</span>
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
                  I certify that I have reviewed this read-only quote (${targetQuote.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}), the cancellation policy, and the AV rental liability agreement, and consent to binding electronic execution.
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
                    : 'Approve & Electronically Sign Document'}
                </span>
              </button>
            </form>
          )}
        </div>
      </main>

      <footer className="border-t border-white/[0.08] px-4 sm:px-8 lg:px-12 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-white/45">
        <div>
          {effectiveCompanyName} · QUOTE {targetQuote.quoteNumber} · READ-ONLY CLIENT APPROVAL
        </div>
        <div>SUPPORT: {effectiveCompanyEmail} · {effectiveCompanyPhone}</div>
      </footer>
    </div>
  );
};
