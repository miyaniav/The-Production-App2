import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../utils/apiClient';
import {
  ClientQuote,
  QuoteEquipmentItem,
  QuoteLaborItem,
  QuoteStatus,
  RfpProposalDocument,
} from '../types';
import {
  Upload,
  FileText,
  Sparkles,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Printer,
  Download,
  Users,
  ShieldCheck,
  DollarSign,
  Cpu,
  CalendarClock,
  FileSignature,
  Briefcase,
  Plus,
  Trash2,
  FolderOpen,
} from 'lucide-react';

interface RfpProposalModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingQuote?: ClientQuote | null;
}

type ProposalSectionTab =
  | 'extracted'
  | 'transmittal'
  | 'executive'
  | 'personnel'
  | 'qualifications'
  | 'pricing'
  | 'technical'
  | 'timeline';

const SECTION_TABS: { id: ProposalSectionTab; label: string; icon: React.ReactNode }[] = [
  { id: 'extracted', label: 'RFP Scope', icon: <FolderOpen className="w-3.5 h-3.5" /> },
  { id: 'transmittal', label: 'Transmittal Letter', icon: <FileSignature className="w-3.5 h-3.5" /> },
  { id: 'executive', label: 'Executive Summary', icon: <Briefcase className="w-3.5 h-3.5" /> },
  { id: 'personnel', label: 'Key Personnel', icon: <Users className="w-3.5 h-3.5" /> },
  { id: 'qualifications', label: 'Qualifications & Certs', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  { id: 'pricing', label: 'Pricing Proposal', icon: <DollarSign className="w-3.5 h-3.5" /> },
  { id: 'technical', label: 'Technical Proposal', icon: <Cpu className="w-3.5 h-3.5" /> },
  { id: 'timeline', label: 'Production Timeline', icon: <CalendarClock className="w-3.5 h-3.5" /> },
];

export const RfpProposalModal: React.FC<RfpProposalModalProps> = ({
  isOpen,
  onClose,
  existingQuote,
}) => {
  const {
    inventory,
    staff,
    settings,
    addQuote,
    updateQuote,
    quotes,
    setActiveQuoteForPrint,
  } = useApp();

  // Upload & extraction inputs
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    mimeType: string;
    size: number;
    base64: string;
  } | null>(null);
  const [pastedRfpText, setPastedRfpText] = useState('');
  const [estimatorNotes, setEstimatorNotes] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ProposalSectionTab>('extracted');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Generated / editable proposal + quote state
  const [proposal, setProposal] = useState<RfpProposalDocument | null>(null);
  const [equipmentItems, setEquipmentItems] = useState<QuoteEquipmentItem[]>([]);
  const [laborItems, setLaborItems] = useState<QuoteLaborItem[]>([]);
  const [logisticsFee, setLogisticsFee] = useState<number>(850);
  const [damageWaiverPercent, setDamageWaiverPercent] = useState<number>(settings.defaultDamageWaiver);
  const [taxPercent, setTaxPercent] = useState<number>(settings.defaultTaxRate);
  const [clientDiscountPercent, setClientDiscountPercent] = useState<number>(0);

  // Sync modal state when opening or switching quote
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setSavedNotice(null);

    if (existingQuote?.rfpProposal) {
      setProposal(existingQuote.rfpProposal);
      setEquipmentItems(existingQuote.equipmentItems || []);
      setLaborItems(existingQuote.laborItems || []);
      setLogisticsFee(existingQuote.logisticsFee ?? 850);
      setDamageWaiverPercent(existingQuote.damageWaiverPercent ?? settings.defaultDamageWaiver);
      setTaxPercent(existingQuote.taxPercent ?? settings.defaultTaxRate);
      setClientDiscountPercent(existingQuote.clientDiscountPercent ?? 0);
      setActiveTab('transmittal');
    } else {
      setProposal(null);
      setSelectedFile(null);
      setPastedRfpText('');
      setEstimatorNotes('');
      setEquipmentItems([]);
      setLaborItems([]);
      setLogisticsFee(850);
      setDamageWaiverPercent(settings.defaultDamageWaiver);
      setTaxPercent(settings.defaultTaxRate);
      setClientDiscountPercent(0);
      setActiveTab('extracted');
    }
  }, [isOpen, existingQuote, settings.defaultDamageWaiver, settings.defaultTaxRate]);

  // Financial totals
  const financials = useMemo(() => {
    const equipmentSubtotal = equipmentItems.reduce((sum, item) => sum + item.total, 0);
    const laborSubtotal = laborItems.reduce((sum, item) => sum + item.total, 0);
    const damageWaiverAmount = (equipmentSubtotal * damageWaiverPercent) / 100;
    const taxableBasis = equipmentSubtotal + damageWaiverAmount;
    const taxAmount = (taxableBasis * taxPercent) / 100;
    const discountAmount = (equipmentSubtotal * clientDiscountPercent) / 100;
    const totalAmount =
      equipmentSubtotal + laborSubtotal + logisticsFee + damageWaiverAmount + taxAmount - discountAmount;
    const estimatedLaborCost = laborItems.reduce((sum, item) => sum + item.total * 0.75, 0);
    return {
      equipmentSubtotal,
      laborSubtotal,
      damageWaiverAmount,
      taxAmount,
      discountAmount,
      totalAmount: Math.max(0, totalAmount),
      estimatedLaborCost,
    };
  }, [equipmentItems, laborItems, logisticsFee, damageWaiverPercent, taxPercent, clientDiscountPercent]);

  if (!isOpen) return null;

  const readFileAsBase64 = (file: File) => {
    setErrorMsg(null);
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('File exceeds 10 MB limit. Please upload a smaller RFP PDF or paste key sections.');
      return;
    }

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    let mime = file.type;
    if (!mime) {
      if (ext === 'pdf') mime = 'application/pdf';
      else if (ext === 'md' || ext === 'markdown') mime = 'text/markdown';
      else if (ext === 'csv') mime = 'text/csv';
      else if (ext === 'txt') mime = 'text/plain';
      else if (ext === 'json') mime = 'application/json';
      else if (ext === 'png') mime = 'image/png';
      else if (ext === 'jpg' || ext === 'jpeg') mime = 'image/jpeg';
      else if (ext === 'webp') mime = 'image/webp';
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes('base64,') ? result.split('base64,').pop() || '' : result;
      setSelectedFile({
        name: file.name,
        mimeType: mime,
        size: file.size,
        base64,
      });
    };
    reader.onerror = () => {
      setErrorMsg('Failed to read selected file from disk.');
    };
    reader.readAsDataURL(file);
  };

  const handleLoadSampleRfp = async () => {
    setErrorMsg(null);
    try {
      const resp = await fetch('/assets/aistudio/26-R090974ED_Request_for_Proposals_2_f759aeeb.PDF');
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const blob = await resp.blob();
      const file = new File([blob], '26-R090974ED_BACC_AV_RFP.pdf', { type: 'application/pdf' });
      readFileAsBase64(file);
    } catch (err: any) {
      setErrorMsg(`Unable to load sample RFP PDF: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleGenerateProposal = async () => {
    if (!selectedFile && !pastedRfpText.trim()) {
      setErrorMsg('Please upload an RFP document (PDF, TXT, MD, CSV) or paste RFP text first.');
      return;
    }

    setIsGenerating(true);
    setErrorMsg(null);
    setSavedNotice(null);

    try {
      const res = await authFetch('/api/gemini/rfp-proposal', {
        method: 'POST',
        body: JSON.stringify({
          fileName: selectedFile?.name || 'Pasted RFP Scope',
          mimeType: selectedFile?.mimeType || 'text/plain',
          fileBase64: selectedFile?.base64 || undefined,
          rfpText: pastedRfpText.trim() || undefined,
          additionalNotes: estimatorNotes.trim() || undefined,
          companySettings: settings,
          inventoryCatalog: inventory.map((i) => ({
            id: i.id,
            sku: i.sku,
            name: i.name,
            category: i.category,
            dayRate: i.dayRate,
            availableQuantity: i.availableQuantity,
          })),
          staffRoster: staff.map((s) => ({
            id: s.id,
            name: s.name,
            role: s.role,
            dayRate: s.dayRate,
            skills: s.skills,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `RFP generation failed (HTTP ${res.status})`);
      }

      const generatedProposal = data.rfpProposal as RfpProposalDocument;
      const suggestedQuote = data.suggestedQuote || {};

      setProposal(generatedProposal);
      setEquipmentItems(Array.isArray(suggestedQuote.equipmentItems) ? suggestedQuote.equipmentItems : []);
      setLaborItems(Array.isArray(suggestedQuote.laborItems) ? suggestedQuote.laborItems : []);
      setLogisticsFee(Number(suggestedQuote.logisticsFee ?? 850));
      setDamageWaiverPercent(Number(suggestedQuote.damageWaiverPercent ?? settings.defaultDamageWaiver));
      setTaxPercent(Number(suggestedQuote.taxPercent ?? settings.defaultTaxRate));
      setClientDiscountPercent(Number(suggestedQuote.clientDiscountPercent ?? 0));
      setActiveTab('extracted');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to analyze RFP and build proposal.');
    } finally {
      setIsGenerating(false);
    }
  };

  const buildQuotePayload = (status: QuoteStatus): Omit<ClientQuote, 'id' | 'quoteNumber'> => {
    const ext = proposal!.extractedRfp;
    return {
      clientName: ext.contactName || 'RFP Procurement Contact',
      clientCompany: ext.issuingOrganization || 'RFP Issuing Organization',
      clientEmail: ext.contactEmail || 'procurement@client.org',
      clientPhone: ext.contactPhone || '',
      eventName: ext.eventName || ext.rfpTitle || 'RFP AV Production',
      venueName: ext.venueName || 'Venue TBD',
      venueAddress: ext.venueAddress || '',
      loadInDate: ext.loadInDate || new Date(Date.now() + 44 * 86400000).toISOString().split('T')[0],
      showStartDate: ext.showStartDate || new Date(Date.now() + 45 * 86400000).toISOString().split('T')[0],
      showEndDate: ext.showEndDate || new Date(Date.now() + 47 * 86400000).toISOString().split('T')[0],
      strikeDate: ext.strikeDate || new Date(Date.now() + 48 * 86400000).toISOString().split('T')[0],
      equipmentItems,
      laborItems,
      logisticsFee,
      damageWaiverPercent,
      taxPercent,
      clientDiscountPercent,
      equipmentSubtotal: financials.equipmentSubtotal,
      laborSubtotal: financials.laborSubtotal,
      damageWaiverAmount: financials.damageWaiverAmount,
      taxAmount: financials.taxAmount,
      totalAmount: financials.totalAmount,
      estimatedLaborCost: financials.estimatedLaborCost,
      status,
      termsAccepted: status === 'Approved',
      clientNotes: `RFP #${ext.rfpNumber}: ${ext.rfpTitle}`,
      internalNotes: `Generated from ${proposal!.sourceFileName} via Gemini RFP Studio`,
      createdAt: existingQuote?.createdAt || new Date().toISOString().split('T')[0],
      validUntil:
        existingQuote?.validUntil ||
        new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
      rfpProposal: proposal!,
    };
  };

  const handleSaveToQuotes = async (status: QuoteStatus, openPrintAfter = false) => {
    if (!proposal) return;
    setErrorMsg(null);
    const payload = buildQuotePayload(status);

    let savedQuote: ClientQuote | undefined;
    try {
      if (existingQuote) {
        await updateQuote(existingQuote.id, payload);
        savedQuote = { ...existingQuote, ...payload };
        setSavedNotice(`Updated ${existingQuote.quoteNumber} with latest RFP proposal sections.`);
      } else {
        const newId = addQuote(payload);
        const seq = quotes.length + 1;
        const quoteNumber = `SG-2026-${String(seq).padStart(3, '0')}`;
        savedQuote = { ...payload, id: newId, quoteNumber };
        setSavedNotice(`Saved new quote ${quoteNumber} & RFP proposal.`);
      }

      if (openPrintAfter && savedQuote) {
        setActiveQuoteForPrint(savedQuote);
        onClose();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to save quote to workspace.');
    }
  };

  const handleDownloadMarkdown = () => {
    if (!proposal) return;
    const ext = proposal.extractedRfp;
    const lines = [
      `# AV Production RFP Proposal: ${ext.eventName}`,
      `**RFP Reference:** ${ext.rfpNumber} — ${ext.rfpTitle}`,
      `**Prepared For:** ${ext.issuingOrganization} (${ext.contactName})`,
      `**Submitted By:** ${settings.companyName} | ${settings.address} | ${settings.phone} | ${settings.email}`,
      `**Venue & Dates:** ${ext.venueName} (${ext.loadInDate} Load-In · ${ext.showStartDate} to ${ext.showEndDate} · ${ext.strikeDate} Strike)`,
      '',
      '---',
      '',
      '## 1. Letter of Transmittal',
      proposal.letterOfTransmittal,
      '',
      '## 2. Executive Summary',
      proposal.executiveSummary,
      '',
      '## 3. Key Personnel',
      proposal.keyPersonnelNarrative,
      '',
      ...proposal.keyPersonnel.map(
        (kp) =>
          `- **${kp.name}** (${kp.role}) — ${kp.responsibilities} | Certifications: ${kp.certifications.join(', ')}`
      ),
      '',
      '## 4. Company Qualifications & Certifications',
      proposal.companyQualificationsAndCertifications,
      '',
      ...proposal.certificationsList.map((cert) => `- ${cert}`),
      '',
      '## 5. Pricing Proposal',
      proposal.pricingNarrative,
      '',
      '### Equipment Line Items',
      '| Description | Qty | Days | Day Rate | Total |',
      '| --- | ---: | ---: | ---: | ---: |',
      ...equipmentItems.map(
        (e) => `| ${e.name} | ${e.quantity} | ${e.days} | $${e.dayRate.toFixed(2)} | $${e.total.toFixed(2)} |`
      ),
      '',
      '### Technical Crew & Labor',
      '| Role / Lead | Call Description | Calls | Rate | Total |',
      '| --- | --- | ---: | ---: | ---: |',
      ...laborItems.map(
        (l) =>
          `| ${l.role}${l.staffName ? ` (${l.staffName})` : ''} | ${l.callType} | ${l.daysOrHours} | $${l.rate.toFixed(2)} | $${l.total.toFixed(2)} |`
      ),
      '',
      `- **Equipment Subtotal:** $${financials.equipmentSubtotal.toFixed(2)}`,
      `- **Labor Subtotal:** $${financials.laborSubtotal.toFixed(2)}`,
      `- **Trucking & Logistics:** $${logisticsFee.toFixed(2)}`,
      `- **Damage Waiver (${damageWaiverPercent}%):** $${financials.damageWaiverAmount.toFixed(2)}`,
      `- **Tax (${taxPercent}%):** $${financials.taxAmount.toFixed(2)}`,
      `- **Grand Total:** $${financials.totalAmount.toFixed(2)}`,
      '',
      '## 6. Technical Proposal',
      proposal.technicalProposal,
      '',
      ...proposal.technicalArchitectureHighlights.map((h) => `- ${h}`),
      '',
      '## 7. Production Timeline to Event Day',
      '| Phase | Target Date / Window | Owner | Deliverables |',
      '| --- | --- | --- | --- |',
      ...proposal.productionTimeline.map(
        (m) => `| ${m.phase} | ${m.targetDateOrWindow} | ${m.owner} | ${m.deliverables} |`
      ),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeSlug = (ext.rfpNumber || 'rfp-proposal').replace(/[^a-zA-Z0-9_-]/g, '-');
    a.href = url;
    a.download = `${safeSlug}-proposal.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const updateExtractedField = (field: keyof RfpProposalDocument['extractedRfp'], value: string) => {
    if (!proposal) return;
    setProposal({
      ...proposal,
      extractedRfp: {
        ...proposal.extractedRfp,
        [field]: value,
      },
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5 overflow-y-auto">
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl max-w-6xl w-full shadow-2xl flex flex-col max-h-[92vh]">
        {/* Header Bar */}
        <div className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-amber-400/15 border border-amber-400/30 text-amber-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                {proposal
                  ? `RFP Proposal Studio — ${proposal.extractedRfp.rfpNumber}: ${proposal.extractedRfp.eventName}`
                  : 'Gemini AI RFP Extractor & Proposal Builder'}
              </h2>
              <p className="text-xs text-neutral-400 truncate">
                Upload an RFP document to extract scope and author a 7-section proposal with live fleet pricing and production timeline
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {proposal && (
              <button
                type="button"
                onClick={() => {
                  setProposal(null);
                  setSavedNotice(null);
                }}
                className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-medium rounded-lg border border-neutral-700 cursor-pointer"
              >
                Upload New RFP
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-neutral-400 hover:text-white rounded-lg cursor-pointer"
              aria-label="Close RFP Proposal Modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Status / Feedback Banners */}
        {errorMsg && (
          <div className="mx-5 mt-4 px-4 py-2.5 bg-rose-950/60 border border-rose-800/80 rounded-lg text-xs text-rose-200 flex items-center gap-2 shrink-0">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {savedNotice && (
          <div className="mx-5 mt-4 px-4 py-2.5 bg-emerald-950/60 border border-emerald-800/80 rounded-lg text-xs text-emerald-200 flex items-center gap-2 shrink-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{savedNotice}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {!proposal ? (
            /* STEP 1: RFP UPLOAD & INTAKE */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-4">
                <div className="bg-neutral-950 border border-dashed border-neutral-700 hover:border-amber-400/70 rounded-xl p-6 text-center transition-colors">
                  <Upload className="w-8 h-8 text-amber-400 mx-auto mb-3" />
                  <h3 className="text-sm font-bold text-white">
                    Upload Client RFP Document
                  </h3>
                  <p className="text-xs text-neutral-400 mt-1 max-w-md mx-auto">
                    Supports PDF solicitations, plain text (.txt), Markdown (.md), CSV, or scanned RFP images up to 10 MB.
                  </p>

                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <label className="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Choose RFP File</span>
                      <input
                        type="file"
                        accept=".pdf,.txt,.md,.markdown,.csv,.json,.png,.jpg,.jpeg,.webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) readFileAsBase64(file);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleLoadSampleRfp}
                      className="px-3.5 py-2 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <FileText className="w-3.5 h-3.5 text-amber-400" />
                      <span>Use Sample BACC RFP PDF</span>
                    </button>
                  </div>

                  {selectedFile && (
                    <div className="mt-4 px-3.5 py-2.5 bg-neutral-900 border border-neutral-800 rounded-lg inline-flex items-center gap-3 text-left">
                      <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
                      <div className="text-xs">
                        <div className="font-semibold text-white">{selectedFile.name}</div>
                        <div className="font-mono text-[11px] text-neutral-400 tabular-nums">
                          {selectedFile.mimeType} · {(selectedFile.size / 1024).toFixed(1)} KB ready for extraction
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedFile(null)}
                        className="text-neutral-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                    Or Paste RFP Scope / Technical Requirements Text
                  </label>
                  <textarea
                    rows={6}
                    value={pastedRfpText}
                    onChange={(e) => setPastedRfpText(e.target.value)}
                    placeholder="Paste solicitation scope, room schedules, audio/video/lighting specs, submission deadlines, or mandatory bid deliverables..."
                    className="w-full px-3.5 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400 font-sans"
                  />
                </div>
              </div>

              <div className="lg:col-span-5 space-y-4">
                <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                    7-Section Proposal Output Blueprint
                  </h3>
                  <ul className="space-y-2 text-xs text-neutral-300">
                    <li className="flex items-start gap-2">
                      <span className="font-mono text-amber-400">01</span>
                      <span><strong>Letter of Transmittal</strong> addressed to issuing procurement lead</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="font-mono text-amber-400">02</span>
                      <span><strong>Executive Summary</strong> aligning methodology &amp; redundancy to RFP goals</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="font-mono text-amber-400">03</span>
                      <span><strong>Key Personnel</strong> matched from live crew roster ({staff.length} rostered techs)</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="font-mono text-amber-400">04</span>
                      <span><strong>Company Qualifications &amp; Certifications</strong> (CTS, Dante, ETCP, OSHA)</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="font-mono text-amber-400">05</span>
                      <span><strong>Pricing Proposal</strong> grounded in live warehouse rates ({inventory.length} SKUs)</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="font-mono text-amber-400">06</span>
                      <span><strong>Technical Proposal</strong> detailing RF, DSP, LED/switching, power &amp; rigging</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="font-mono text-amber-400">07</span>
                      <span><strong>Production Timeline</strong> from award kickoff through show day &amp; strike</span>
                    </li>
                  </ul>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                    Estimator / Bidder Guidance (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={estimatorNotes}
                    onChange={(e) => setEstimatorNotes(e.target.value)}
                    placeholder="e.g. Emphasize dual redundant Shure Axient wireless, include L-Acoustics Kara II package, or apply government tax exemption..."
                    className="w-full px-3.5 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
                  />
                </div>

                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={handleGenerateProposal}
                  className="w-full py-3 px-4 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-neutral-950 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Extracting RFP &amp; Authoring 7-Section Proposal...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Extract RFP &amp; Generate Proposal</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            /* STEP 2: 7-SECTION STRUCTURED PROPOSAL WORKSPACE */
            <div className="space-y-5">
              {/* Section Navigation Strip */}
              <div className="flex items-center gap-1 overflow-x-auto pb-2 border-b border-neutral-800">
                {SECTION_TABS.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 transition-colors cursor-pointer ${
                        active
                          ? 'bg-neutral-800 text-amber-400 border border-neutral-700'
                          : 'text-neutral-400 hover:text-white hover:bg-neutral-800/40'
                      }`}
                    >
                      {tab.icon}
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: EXTRACTED RFP BRIEF */}
              {activeTab === 'extracted' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-neutral-950 border border-neutral-800 rounded-xl p-4 text-xs">
                    <div>
                      <label className="block text-[11px] font-mono text-neutral-400 mb-1">RFP Number</label>
                      <input
                        type="text"
                        value={proposal.extractedRfp.rfpNumber}
                        onChange={(e) => updateExtractedField('rfpNumber', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-white font-mono"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-mono text-neutral-400 mb-1">RFP Title</label>
                      <input
                        type="text"
                        value={proposal.extractedRfp.rfpTitle}
                        onChange={(e) => updateExtractedField('rfpTitle', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-white font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-neutral-400 mb-1">Issuing Organization</label>
                      <input
                        type="text"
                        value={proposal.extractedRfp.issuingOrganization}
                        onChange={(e) => updateExtractedField('issuingOrganization', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-neutral-400 mb-1">Procurement Contact</label>
                      <input
                        type="text"
                        value={proposal.extractedRfp.contactName}
                        onChange={(e) => updateExtractedField('contactName', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-neutral-400 mb-1">Contact Email</label>
                      <input
                        type="email"
                        value={proposal.extractedRfp.contactEmail}
                        onChange={(e) => updateExtractedField('contactEmail', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-neutral-400 mb-1">Event Name</label>
                      <input
                        type="text"
                        value={proposal.extractedRfp.eventName}
                        onChange={(e) => updateExtractedField('eventName', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-neutral-400 mb-1">Venue Name</label>
                      <input
                        type="text"
                        value={proposal.extractedRfp.venueName}
                        onChange={(e) => updateExtractedField('venueName', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-neutral-400 mb-1">Submission Deadline</label>
                      <input
                        type="text"
                        value={proposal.extractedRfp.submissionDeadline}
                        onChange={(e) => updateExtractedField('submissionDeadline', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-neutral-400 mb-1">Load-In Date</label>
                      <input
                        type="date"
                        value={proposal.extractedRfp.loadInDate}
                        onChange={(e) => updateExtractedField('loadInDate', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-neutral-400 mb-1">Show Start Date</label>
                      <input
                        type="date"
                        value={proposal.extractedRfp.showStartDate}
                        onChange={(e) => updateExtractedField('showStartDate', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-neutral-400 mb-1">Strike Date</label>
                      <input
                        type="date"
                        value={proposal.extractedRfp.strikeDate}
                        onChange={(e) => updateExtractedField('strikeDate', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-white font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
                    <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-2">
                      <h4 className="font-bold text-white uppercase tracking-wider text-[11px]">
                        Extracted Key Requirements
                      </h4>
                      <ul className="space-y-1.5 text-neutral-300 list-disc pl-4">
                        {proposal.extractedRfp.keyRequirements.map((req, idx) => (
                          <li key={idx}>{req}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-2">
                      <h4 className="font-bold text-white uppercase tracking-wider text-[11px]">
                        Mandatory RFP Deliverables
                      </h4>
                      <ul className="space-y-1.5 text-neutral-300 list-disc pl-4">
                        {proposal.extractedRfp.mandatoryDeliverables.map((del, idx) => (
                          <li key={idx}>{del}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-2">
                      <h4 className="font-bold text-white uppercase tracking-wider text-[11px]">
                        Evaluation Criteria &amp; Scope
                      </h4>
                      <p className="text-neutral-300 leading-relaxed">{proposal.extractedRfp.scopeSummary}</p>
                      {proposal.extractedRfp.evaluationCriteria.length > 0 && (
                        <ul className="space-y-1 text-neutral-400 list-disc pl-4 pt-1 border-t border-neutral-800">
                          {proposal.extractedRfp.evaluationCriteria.map((crit, idx) => (
                            <li key={idx}>{crit}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: LETTER OF TRANSMITTAL */}
              {activeTab === 'transmittal' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                      Section 1: Formal Letter of Transmittal
                    </h3>
                    <span className="text-[11px] font-mono text-neutral-400">
                      Addressed to {proposal.extractedRfp.issuingOrganization}
                    </span>
                  </div>
                  <textarea
                    rows={15}
                    value={proposal.letterOfTransmittal}
                    onChange={(e) =>
                      setProposal({ ...proposal, letterOfTransmittal: e.target.value })
                    }
                    className="w-full px-4 py-3 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-100 leading-relaxed focus:outline-none focus:border-amber-400"
                  />
                </div>
              )}

              {/* TAB 3: EXECUTIVE SUMMARY */}
              {activeTab === 'executive' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                      Section 2: Executive Summary
                    </h3>
                    <span className="text-[11px] font-mono text-neutral-400">
                      Tailored for {proposal.extractedRfp.eventName}
                    </span>
                  </div>
                  <textarea
                    rows={15}
                    value={proposal.executiveSummary}
                    onChange={(e) =>
                      setProposal({ ...proposal, executiveSummary: e.target.value })
                    }
                    className="w-full px-4 py-3 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-100 leading-relaxed focus:outline-none focus:border-amber-400"
                  />
                </div>
              )}

              {/* TAB 4: KEY PERSONNEL */}
              {activeTab === 'personnel' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-amber-400 mb-1.5">
                      Section 3: Key Personnel &amp; Staffing Philosophy
                    </label>
                    <textarea
                      rows={4}
                      value={proposal.keyPersonnelNarrative}
                      onChange={(e) =>
                        setProposal({ ...proposal, keyPersonnelNarrative: e.target.value })
                      }
                      className="w-full px-4 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-100 leading-relaxed focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                      Assigned Leadership &amp; Technical Leads ({proposal.keyPersonnel.length})
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        const fallback = staff[0];
                        setProposal({
                          ...proposal,
                          keyPersonnel: [
                            ...proposal.keyPersonnel,
                            {
                              staffId: fallback?.id,
                              name: fallback?.name || 'Lead Production Engineer',
                              role: fallback?.role || 'Production Manager',
                              responsibilities: 'On-site client liaison and system oversight',
                              certifications: fallback?.skills || ['AVIXA CTS', 'OSHA 10'],
                              experienceSummary: '10+ years corporate & convention AV delivery',
                              dayRate: fallback?.dayRate || 750,
                            },
                          ],
                        });
                      }}
                      className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-amber-400 text-xs font-semibold rounded-lg border border-neutral-700 flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Personnel Role</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {proposal.keyPersonnel.map((person, idx) => (
                      <div
                        key={idx}
                        className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-2 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={person.name}
                              onChange={(e) => {
                                const next = [...proposal.keyPersonnel];
                                next[idx] = { ...next[idx], name: e.target.value };
                                setProposal({ ...proposal, keyPersonnel: next });
                              }}
                              className="px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-white font-bold"
                            />
                            <input
                              type="text"
                              value={person.role}
                              onChange={(e) => {
                                const next = [...proposal.keyPersonnel];
                                next[idx] = { ...next[idx], role: e.target.value };
                                setProposal({ ...proposal, keyPersonnel: next });
                              }}
                              className="px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-amber-300 font-medium"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setProposal({
                                ...proposal,
                                keyPersonnel: proposal.keyPersonnel.filter((_, i) => i !== idx),
                              })
                            }
                            className="p-1 text-neutral-500 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={person.responsibilities}
                          onChange={(e) => {
                            const next = [...proposal.keyPersonnel];
                            next[idx] = { ...next[idx], responsibilities: e.target.value };
                            setProposal({ ...proposal, keyPersonnel: next });
                          }}
                          className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-neutral-200"
                        />
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            value={person.certifications.join(', ')}
                            onChange={(e) => {
                              const next = [...proposal.keyPersonnel];
                              next[idx] = {
                                ...next[idx],
                                certifications: e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              };
                              setProposal({ ...proposal, keyPersonnel: next });
                            }}
                            placeholder="Certifications (comma-separated)"
                            className="flex-1 px-2.5 py-1 bg-neutral-900 border border-neutral-700 rounded text-[11px] font-mono text-emerald-300"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 5: COMPANY QUALIFICATIONS & CERTIFICATIONS */}
              {activeTab === 'qualifications' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-amber-400 mb-1.5">
                      Section 4: Company Qualifications, Past Performance &amp; Compliance
                    </label>
                    <textarea
                      rows={10}
                      value={proposal.companyQualificationsAndCertifications}
                      onChange={(e) =>
                        setProposal({
                          ...proposal,
                          companyQualificationsAndCertifications: e.target.value,
                        })
                      }
                      className="w-full px-4 py-3 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-100 leading-relaxed focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-white mb-1.5">
                      Verified Organizational Certifications &amp; Credentials (one per line)
                    </label>
                    <textarea
                      rows={5}
                      value={proposal.certificationsList.join('\n')}
                      onChange={(e) =>
                        setProposal({
                          ...proposal,
                          certificationsList: e.target.value
                            .split('\n')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      className="w-full px-4 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs font-mono text-emerald-300 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>
              )}

              {/* TAB 6: PRICING PROPOSAL */}
              {activeTab === 'pricing' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-amber-400 mb-1.5">
                      Section 5: Commercial Pricing Narrative
                    </label>
                    <textarea
                      rows={3}
                      value={proposal.pricingNarrative}
                      onChange={(e) =>
                        setProposal({ ...proposal, pricingNarrative: e.target.value })
                      }
                      className="w-full px-4 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-100 focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  {/* Equipment Line Items */}
                  <div className="bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden">
                    <div className="px-4 py-2.5 bg-neutral-900 border-b border-neutral-800 flex items-center justify-between">
                      <span className="text-xs font-bold text-white uppercase tracking-wider">
                        Proposed Equipment Manifest ({equipmentItems.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const first = inventory[0];
                          setEquipmentItems([
                            ...equipmentItems,
                            {
                              id: `qe-rfp-${Date.now()}`,
                              inventoryId: first?.id || 'custom-subrent',
                              name: first?.name || 'Custom AV Package',
                              category: first?.category || 'Packages & Bundles',
                              quantity: 1,
                              days: 2,
                              dayRate: first?.dayRate || 250,
                              discountPercent: 0,
                              total: (first?.dayRate || 250) * 2,
                            },
                          ]);
                        }}
                        className="px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 text-amber-400 text-xs font-semibold rounded border border-neutral-700 flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Equipment Line</span>
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-neutral-800 text-neutral-400 text-[11px] uppercase">
                          <tr>
                            <th className="py-2 px-3">Equipment Item</th>
                            <th className="py-2 px-3 text-center">Qty</th>
                            <th className="py-2 px-3 text-center">Days</th>
                            <th className="py-2 px-3 text-right">Day Rate ($)</th>
                            <th className="py-2 px-3 text-right">Line Total</th>
                            <th className="py-2 px-3 text-center">Del</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-800/70">
                          {equipmentItems.map((line, idx) => (
                            <tr key={line.id}>
                              <td className="py-2 px-3">
                                <input
                                  type="text"
                                  value={line.name}
                                  onChange={(e) => {
                                    const next = [...equipmentItems];
                                    next[idx] = { ...next[idx], name: e.target.value };
                                    setEquipmentItems(next);
                                  }}
                                  className="w-full px-2 py-1 bg-neutral-900 border border-neutral-800 rounded text-white"
                                />
                              </td>
                              <td className="py-2 px-3 text-center">
                                <input
                                  type="number"
                                  min={1}
                                  value={line.quantity}
                                  onChange={(e) => {
                                    const qty = Math.max(1, Number(e.target.value) || 1);
                                    const next = [...equipmentItems];
                                    next[idx] = {
                                      ...next[idx],
                                      quantity: qty,
                                      total: Number((qty * next[idx].days * next[idx].dayRate).toFixed(2)),
                                    };
                                    setEquipmentItems(next);
                                  }}
                                  className="w-14 px-2 py-1 bg-neutral-900 border border-neutral-800 rounded text-center font-mono text-white tabular-nums"
                                />
                              </td>
                              <td className="py-2 px-3 text-center">
                                <input
                                  type="number"
                                  min={1}
                                  value={line.days}
                                  onChange={(e) => {
                                    const days = Math.max(1, Number(e.target.value) || 1);
                                    const next = [...equipmentItems];
                                    next[idx] = {
                                      ...next[idx],
                                      days,
                                      total: Number((next[idx].quantity * days * next[idx].dayRate).toFixed(2)),
                                    };
                                    setEquipmentItems(next);
                                  }}
                                  className="w-14 px-2 py-1 bg-neutral-900 border border-neutral-800 rounded text-center font-mono text-white tabular-nums"
                                />
                              </td>
                              <td className="py-2 px-3 text-right">
                                <input
                                  type="number"
                                  min={0}
                                  value={line.dayRate}
                                  onChange={(e) => {
                                    const dayRate = Math.max(0, Number(e.target.value) || 0);
                                    const next = [...equipmentItems];
                                    next[idx] = {
                                      ...next[idx],
                                      dayRate,
                                      total: Number((next[idx].quantity * next[idx].days * dayRate).toFixed(2)),
                                    };
                                    setEquipmentItems(next);
                                  }}
                                  className="w-20 px-2 py-1 bg-neutral-900 border border-neutral-800 rounded text-right font-mono text-white tabular-nums"
                                />
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-white tabular-nums">
                                ${line.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                              </td>
                              <td className="py-2 px-3 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEquipmentItems(equipmentItems.filter((_, i) => i !== idx))
                                  }
                                  className="p-1 text-neutral-500 hover:text-rose-400 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Labor Line Items */}
                  <div className="bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden">
                    <div className="px-4 py-2.5 bg-neutral-900 border-b border-neutral-800 flex items-center justify-between">
                      <span className="text-xs font-bold text-white uppercase tracking-wider">
                        Proposed Crew &amp; Engineering Labor ({laborItems.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const lead = staff[0];
                          setLaborItems([
                            ...laborItems,
                            {
                              id: `ql-rfp-${Date.now()}`,
                              staffId: lead?.id,
                              staffName: lead?.name,
                              role: lead?.role || 'A1 Audio Lead',
                              callType: 'Load-In, Show Ops & Strike',
                              daysOrHours: 2,
                              rateType: 'Day Rate',
                              rate: lead?.dayRate || 650,
                              quantity: 1,
                              total: (lead?.dayRate || 650) * 2,
                            },
                          ]);
                        }}
                        className="px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 text-sky-400 text-xs font-semibold rounded border border-neutral-700 flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Labor Line</span>
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-neutral-800 text-neutral-400 text-[11px] uppercase">
                          <tr>
                            <th className="py-2 px-3">Role / Lead</th>
                            <th className="py-2 px-3">Call Description</th>
                            <th className="py-2 px-3 text-center">Calls</th>
                            <th className="py-2 px-3 text-right">Rate ($)</th>
                            <th className="py-2 px-3 text-right">Total</th>
                            <th className="py-2 px-3 text-center">Del</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-800/70">
                          {laborItems.map((line, idx) => (
                            <tr key={line.id}>
                              <td className="py-2 px-3">
                                <input
                                  type="text"
                                  value={`${line.role}${line.staffName ? ` (${line.staffName})` : ''}`}
                                  onChange={(e) => {
                                    const next = [...laborItems];
                                    next[idx] = { ...next[idx], staffName: e.target.value };
                                    setLaborItems(next);
                                  }}
                                  className="w-full px-2 py-1 bg-neutral-900 border border-neutral-800 rounded text-white"
                                />
                              </td>
                              <td className="py-2 px-3">
                                <input
                                  type="text"
                                  value={line.callType}
                                  onChange={(e) => {
                                    const next = [...laborItems];
                                    next[idx] = { ...next[idx], callType: e.target.value };
                                    setLaborItems(next);
                                  }}
                                  className="w-full px-2 py-1 bg-neutral-900 border border-neutral-800 rounded text-neutral-200"
                                />
                              </td>
                              <td className="py-2 px-3 text-center">
                                <input
                                  type="number"
                                  min={1}
                                  value={line.daysOrHours}
                                  onChange={(e) => {
                                    const calls = Math.max(1, Number(e.target.value) || 1);
                                    const next = [...laborItems];
                                    next[idx] = {
                                      ...next[idx],
                                      daysOrHours: calls,
                                      total: Number((calls * next[idx].rate * next[idx].quantity).toFixed(2)),
                                    };
                                    setLaborItems(next);
                                  }}
                                  className="w-14 px-2 py-1 bg-neutral-900 border border-neutral-800 rounded text-center font-mono text-white tabular-nums"
                                />
                              </td>
                              <td className="py-2 px-3 text-right">
                                <input
                                  type="number"
                                  min={0}
                                  value={line.rate}
                                  onChange={(e) => {
                                    const rate = Math.max(0, Number(e.target.value) || 0);
                                    const next = [...laborItems];
                                    next[idx] = {
                                      ...next[idx],
                                      rate,
                                      total: Number((next[idx].daysOrHours * rate * next[idx].quantity).toFixed(2)),
                                    };
                                    setLaborItems(next);
                                  }}
                                  className="w-20 px-2 py-1 bg-neutral-900 border border-neutral-800 rounded text-right font-mono text-white tabular-nums"
                                />
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-white tabular-nums">
                                ${line.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                              </td>
                              <td className="py-2 px-3 text-center">
                                <button
                                  type="button"
                                  onClick={() => setLaborItems(laborItems.filter((_, i) => i !== idx))}
                                  className="p-1 text-neutral-500 hover:text-rose-400 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Financial Controls & Summary */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-neutral-950 border border-neutral-800 rounded-xl p-4 text-xs">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-neutral-400">Trucking &amp; Logistics ($):</span>
                        <input
                          type="number"
                          min={0}
                          value={logisticsFee}
                          onChange={(e) => setLogisticsFee(Math.max(0, Number(e.target.value) || 0))}
                          className="w-24 px-2 py-1 bg-neutral-900 border border-neutral-700 rounded text-right font-mono text-white tabular-nums"
                        />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-neutral-400">Damage Waiver (%):</span>
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          value={damageWaiverPercent}
                          onChange={(e) => setDamageWaiverPercent(Math.max(0, Number(e.target.value) || 0))}
                          className="w-24 px-2 py-1 bg-neutral-900 border border-neutral-700 rounded text-right font-mono text-white tabular-nums"
                        />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-neutral-400">Tax Rate (%):</span>
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          value={taxPercent}
                          onChange={(e) => setTaxPercent(Math.max(0, Number(e.target.value) || 0))}
                          className="w-24 px-2 py-1 bg-neutral-900 border border-neutral-700 rounded text-right font-mono text-white tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5 sm:border-l border-neutral-800 sm:pl-4">
                      <div className="flex justify-between text-neutral-400">
                        <span>Equipment Subtotal:</span>
                        <span className="font-mono text-white tabular-nums">
                          ${financials.equipmentSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div className="flex justify-between text-neutral-400">
                        <span>Crew Labor Subtotal:</span>
                        <span className="font-mono text-white tabular-nums">
                          ${financials.laborSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div className="flex justify-between text-neutral-400">
                        <span>Damage Waiver &amp; Tax:</span>
                        <span className="font-mono text-white tabular-nums">
                          ${(financials.damageWaiverAmount + financials.taxAmount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div className="pt-2 border-t border-neutral-800 flex justify-between items-baseline">
                        <span className="font-bold text-white text-sm">Proposed Bid Total:</span>
                        <span className="font-mono font-bold text-amber-400 text-lg tabular-nums">
                          ${financials.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 7: TECHNICAL PROPOSAL */}
              {activeTab === 'technical' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-amber-400 mb-1.5">
                      Section 6: Technical Systems Engineering &amp; Architecture Proposal
                    </label>
                    <textarea
                      rows={11}
                      value={proposal.technicalProposal}
                      onChange={(e) =>
                        setProposal({ ...proposal, technicalProposal: e.target.value })
                      }
                      className="w-full px-4 py-3 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-100 leading-relaxed focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-white mb-1.5">
                      Key Engineering Highlights &amp; Redundancy Specs (one per line)
                    </label>
                    <textarea
                      rows={5}
                      value={proposal.technicalArchitectureHighlights.join('\n')}
                      onChange={(e) =>
                        setProposal({
                          ...proposal,
                          technicalArchitectureHighlights: e.target.value
                            .split('\n')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      className="w-full px-4 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-200 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>
              )}

              {/* TAB 8: PRODUCTION TIMELINE */}
              {activeTab === 'timeline' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                      Section 7: Timeline of Production to Event Day ({proposal.productionTimeline.length} Milestones)
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        setProposal({
                          ...proposal,
                          productionTimeline: [
                            ...proposal.productionTimeline,
                            {
                              phase: 'Additional Production Milestone',
                              targetDateOrWindow: proposal.extractedRfp.loadInDate || 'TBD',
                              owner: 'Production Manager',
                              deliverables: 'Confirm technical sign-off and gear dispatch',
                            },
                          ],
                        })
                      }
                      className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-amber-400 text-xs font-semibold rounded-lg border border-neutral-700 flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Milestone</span>
                    </button>
                  </div>

                  <div className="bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-neutral-900 border-b border-neutral-800 text-neutral-400 text-[11px] uppercase">
                        <tr>
                          <th className="py-2.5 px-3">Production Phase</th>
                          <th className="py-2.5 px-3">Target Date / Window</th>
                          <th className="py-2.5 px-3">Lead Owner</th>
                          <th className="py-2.5 px-3">Key Deliverables</th>
                          <th className="py-2.5 px-3 text-center">Del</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-800/70">
                        {proposal.productionTimeline.map((step, idx) => (
                          <tr key={idx}>
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                value={step.phase}
                                onChange={(e) => {
                                  const next = [...proposal.productionTimeline];
                                  next[idx] = { ...next[idx], phase: e.target.value };
                                  setProposal({ ...proposal, productionTimeline: next });
                                }}
                                className="w-full px-2 py-1 bg-neutral-900 border border-neutral-800 rounded text-white font-semibold"
                              />
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                value={step.targetDateOrWindow}
                                onChange={(e) => {
                                  const next = [...proposal.productionTimeline];
                                  next[idx] = { ...next[idx], targetDateOrWindow: e.target.value };
                                  setProposal({ ...proposal, productionTimeline: next });
                                }}
                                className="w-full px-2 py-1 bg-neutral-900 border border-neutral-800 rounded font-mono text-amber-300 tabular-nums"
                              />
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                value={step.owner}
                                onChange={(e) => {
                                  const next = [...proposal.productionTimeline];
                                  next[idx] = { ...next[idx], owner: e.target.value };
                                  setProposal({ ...proposal, productionTimeline: next });
                                }}
                                className="w-full px-2 py-1 bg-neutral-900 border border-neutral-800 rounded text-neutral-200"
                              />
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                value={step.deliverables}
                                onChange={(e) => {
                                  const next = [...proposal.productionTimeline];
                                  next[idx] = { ...next[idx], deliverables: e.target.value };
                                  setProposal({ ...proposal, productionTimeline: next });
                                }}
                                className="w-full px-2 py-1 bg-neutral-900 border border-neutral-800 rounded text-neutral-300"
                              />
                            </td>
                            <td className="py-2 px-3 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setProposal({
                                    ...proposal,
                                    productionTimeline: proposal.productionTimeline.filter(
                                      (_, i) => i !== idx
                                    ),
                                  })
                                }
                                className="p-1 text-neutral-500 hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions when Proposal is Active */}
        {proposal && (
          <div className="px-5 py-3.5 border-t border-neutral-800 bg-neutral-950/70 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="px-3 py-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-200 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              <span>Export Proposal (.md)</span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleSaveToQuotes('Draft', false)}
                className="px-3.5 py-2 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                {existingQuote ? 'Save Proposal Changes' : 'Save as Draft Quote'}
              </button>
              <button
                type="button"
                onClick={() => handleSaveToQuotes('Sent', false)}
                className="px-3.5 py-2 bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Save &amp; Mark Sent
              </button>
              <button
                type="button"
                onClick={() => handleSaveToQuotes('Sent', true)}
                className="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Save &amp; Print RFP PDF</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
