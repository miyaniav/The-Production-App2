import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  Printer,
  X,
  FileText,
  Sparkles,
  MapPin,
  User,
  Phone,
  Mail,
  CheckCircle2,
  ShieldCheck,
  Loader2,
  Scale,
  Calendar,
  FileCheck2,
} from 'lucide-react';
import {
  buildStandardAvRentalAgreementFallback,
  estimateQuoteGearReplacementValue,
  generateRentalAgreementWithGemini,
} from '../services/rentalAgreementService';
import {
  buildDefaultConferenceSessions,
  buildDefaultTermsAndCancellationPolicy,
} from '../utils/conferenceSchedule';
import { deriveFallbackProjectCode } from '../utils/projectCode';

export const QuotePrintView: React.FC = () => {
  const { activeQuoteForPrint, setActiveQuoteForPrint, settings, updateQuote } = useApp();
  const [isGeneratingAgreement, setIsGeneratingAgreement] = useState(false);
  const [agreementNotice, setAgreementNotice] = useState<string | null>(null);

  if (!activeQuoteForPrint) return null;

  const q = activeQuoteForPrint;
  const projectCode = q.projectCode || deriveFallbackProjectCode(q);
  const replacementValueEstimate = estimateQuoteGearReplacementValue(q);
  const conferenceSessions =
    q.conferenceSessions && q.conferenceSessions.length > 0
      ? q.conferenceSessions
      : buildDefaultConferenceSessions(
          q.showStartDate,
          q.showEndDate || q.strikeDate,
          q.venueName
        );
  const policy =
    q.termsAndCancellationPolicy || buildDefaultTermsAndCancellationPolicy(settings, q);

  const handlePrint = () => {
    window.print();
  };

  const handleAutoGenerateRentalAgreement = async () => {
    setIsGeneratingAgreement(true);
    setAgreementNotice(null);
    try {
      const agreement = await generateRentalAgreementWithGemini({
        quote: q,
        companySettings: settings,
      });
      const nowIso = agreement.generatedAt.slice(0, 64);
      const boundedText = agreement.formattedText.slice(0, 58000);
      await updateQuote(q.id, {
        rentalAgreementText: boundedText,
        rentalAgreementGeneratedAt: nowIso,
      });
      setActiveQuoteForPrint({
        ...q,
        rentalAgreementText: boundedText,
        rentalAgreementGeneratedAt: nowIso,
      });
      setAgreementNotice(
        `Gemini generated PDF-ready AV Rental Agreement (${agreement.clauses.length} liability & cancellation clauses).`
      );
    } catch {
      const fallback = buildStandardAvRentalAgreementFallback(q, settings);
      const nowIso = fallback.generatedAt.slice(0, 64);
      await updateQuote(q.id, {
        rentalAgreementText: fallback.formattedText,
        rentalAgreementGeneratedAt: nowIso,
      });
      setActiveQuoteForPrint({
        ...q,
        rentalAgreementText: fallback.formattedText,
        rentalAgreementGeneratedAt: nowIso,
      });
      setAgreementNotice(
        'Generated PDF-ready AV Rental Agreement with standard professional AV liability and cancellation clauses.'
      );
    } finally {
      setIsGeneratingAgreement(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/90 backdrop-blur-md overflow-y-auto print:bg-white print:static print:overflow-visible">
      {/* Screen-only Top Action Bar */}
      <div className="sticky top-0 z-10 bg-neutral-900 border-b border-neutral-800 px-6 py-3 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <FileText className="w-5 h-5 text-amber-400" />
          <div>
            <span className="text-sm font-bold text-white">
              Print / Save PDF Preview — {q.quoteNumber}
            </span>
            <span className="ml-2 text-xs font-mono text-neutral-400">
              Code: {projectCode}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleAutoGenerateRentalAgreement}
            disabled={isGeneratingAgreement}
            className="flex items-center gap-2 px-3.5 py-2 bg-neutral-800 hover:bg-neutral-700 border border-amber-500/40 text-amber-300 font-semibold rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            {isGeneratingAgreement ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>
              {isGeneratingAgreement
                ? 'Generating AV Rental Agreement...'
                : q.rentalAgreementText
                ? 'Regenerate Gemini Rental Agreement'
                : 'Auto-Generate PDF Rental Agreement (Gemini)'}
            </span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center gap-2 px-4 py-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold rounded-lg text-xs shadow-lg shadow-amber-400/10 transition-all cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>Print / Save as PDF</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveQuoteForPrint(null)}
            className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <X className="w-4 h-4" />
            <span>Close Preview</span>
          </button>
        </div>
      </div>

      {agreementNotice && (
        <div className="max-w-4xl mx-auto mt-4 px-4 py-2.5 bg-emerald-950/80 border border-emerald-500/40 rounded-lg text-xs text-emerald-200 flex items-center justify-between print:hidden">
          <span>{agreementNotice}</span>
          <button
            type="button"
            onClick={() => setAgreementNotice(null)}
            className="text-emerald-400 hover:text-white font-mono text-[11px] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Printable Document Container */}
      <div className="max-w-4xl mx-auto my-8 bg-white text-neutral-900 rounded-xl shadow-2xl p-8 sm:p-12 print:shadow-none print:my-0 print:p-6 print:max-w-none print:rounded-none">
        {/* Header / Brand */}
        <div className="flex flex-col sm:flex-row justify-between items-start gap-6 pb-8 border-b-2 border-neutral-900">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-neutral-900 text-amber-400 flex items-center justify-center shrink-0 print:border print:border-neutral-900">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-black tracking-tight text-neutral-950 uppercase">
                {settings.companyName}
              </h1>
              <p className="text-xs font-semibold text-neutral-600 mt-0.5">{settings.tagline}</p>
              <div className="text-xs text-neutral-500 mt-2 space-y-0.5">
                <p>{settings.address}</p>
                <p>
                  {settings.phone} • {settings.email} • {settings.website}
                </p>
              </div>
            </div>
          </div>

          <div className="text-left sm:text-right shrink-0">
            <span className="inline-block px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-neutral-900 text-amber-400 mb-2">
              Production Proposal &amp; Rental Agreement
            </span>
            <p className="text-2xl font-black font-mono text-neutral-950">{q.quoteNumber}</p>
            <p className="text-xs font-mono font-bold text-neutral-700 mt-0.5">
              Client Portal Code: {projectCode}
            </p>
            <p className="text-xs text-neutral-500 mt-1">Issued: {q.createdAt}</p>
            <p className="text-xs font-semibold text-neutral-700">Valid Until: {q.validUntil}</p>
            <p className="text-xs font-bold uppercase mt-1 text-emerald-700">Status: {q.status}</p>
          </div>
        </div>

        {/* Client & Event Metadata Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 py-6 border-b border-neutral-200">
          <div className="bg-neutral-50 p-4 rounded-lg border border-neutral-200">
            <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mb-2">
              Prepared For (Client / Lessee)
            </p>
            <p className="text-base font-bold text-neutral-900">{q.clientCompany}</p>
            <div className="mt-2 space-y-1 text-xs text-neutral-600">
              <p className="flex items-center gap-2">
                <User className="w-3.5 h-3.5 text-neutral-400" /> {q.clientName}
              </p>
              <p className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-neutral-400" /> {q.clientEmail}
              </p>
              <p className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-neutral-400" /> {q.clientPhone}
              </p>
            </div>
          </div>

          <div className="bg-neutral-50 p-4 rounded-lg border border-neutral-200">
            <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mb-2">
              Event &amp; Venue Schedule
            </p>
            <p className="text-base font-bold text-neutral-900">{q.eventName}</p>
            <div className="mt-2 space-y-1 text-xs text-neutral-600">
              <p className="flex items-center gap-2 font-medium text-neutral-800">
                <MapPin className="w-3.5 h-3.5 text-neutral-400 shrink-0" /> {q.venueName}
              </p>
              <p className="pl-5 text-[11px] text-neutral-500">{q.venueAddress}</p>
              <div className="pt-1 grid grid-cols-3 gap-2 text-[11px]">
                <div>
                  <span className="text-neutral-400 block">Load-In:</span>
                  <span className="font-semibold text-neutral-800">{q.loadInDate}</span>
                </div>
                <div>
                  <span className="text-neutral-400 block">Show Dates:</span>
                  <span className="font-semibold text-neutral-800">
                    {q.showStartDate} – {q.showEndDate}
                  </span>
                </div>
                <div>
                  <span className="text-neutral-400 block">Strike:</span>
                  <span className="font-semibold text-neutral-800">{q.strikeDate}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Section 1: Conference Rooms & Timed Sessions Breakdown */}
        <div className="py-6 border-b border-neutral-200">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-black uppercase tracking-wider text-neutral-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-neutral-800" />
              <span>1. Conference Rooms &amp; Timed Sessions Schedule</span>
            </h2>
            <span className="text-[11px] font-mono text-neutral-500">
              {conferenceSessions.length} Scheduled Rooms / Sessions
            </span>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b-2 border-neutral-900 text-neutral-500 uppercase text-[10px]">
                <th className="py-2 px-2">Day &amp; Date</th>
                <th className="py-2 px-2">Conference Room / Space</th>
                <th className="py-2 px-2">Session Name</th>
                <th className="py-2 px-2">Time Window</th>
                <th className="py-2 px-2">Room Setup &amp; AV Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {conferenceSessions.map((s) => (
                <tr key={s.id}>
                  <td className="py-2 px-2 font-mono font-semibold text-neutral-900">
                    {s.dayLabel} · {s.date}
                  </td>
                  <td className="py-2 px-2 font-bold text-neutral-900">{s.roomName}</td>
                  <td className="py-2 px-2 text-neutral-800">{s.sessionName}</td>
                  <td className="py-2 px-2 font-mono tabular-nums text-neutral-800">
                    {s.startTime} – {s.endTime}
                  </td>
                  <td className="py-2 px-2 text-neutral-600">
                    {s.roomSetup ? `${s.roomSetup}` : ''}
                    {s.avNotes ? ` · ${s.avNotes}` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Section 2: Multi-Day Equipment Manifest */}
        <div className="py-6">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-black uppercase tracking-wider text-neutral-900">
              2. Multi-Day Audio, Video, Lighting &amp; ADI Global Integration Manifest
            </h2>
            <span className="text-[11px] font-mono text-neutral-500">
              Est. Scheduled Fleet Replacement Value: ${replacementValueEstimate.toLocaleString()}
            </span>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b-2 border-neutral-900 text-neutral-500 uppercase text-[10px]">
                <th className="py-2 px-2">Description</th>
                <th className="py-2 px-2">Event Day &amp; Room / Session</th>
                <th className="py-2 px-2 text-center">Qty</th>
                <th className="py-2 px-2 text-center">Days</th>
                <th className="py-2 px-2 text-right">Rate</th>
                <th className="py-2 px-2 text-right">Disc %</th>
                <th className="py-2 px-2 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {q.equipmentItems.map((item) => (
                <tr key={item.id}>
                  <td className="py-2.5 px-2 font-medium text-neutral-900">
                    <div>{item.name}</div>
                    <div className="text-[10px] text-neutral-500">
                      {item.category}
                      {item.adiPartNumber
                        ? ` · ADI Global #${item.adiPartNumber} (${
                            item.pricingMode === 'integration' ? 'Integration Sale' : 'Rental'
                          })`
                        : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-[11px] text-neutral-700">
                    <div className="font-mono font-semibold text-neutral-900">
                      {item.eventDayLabel || 'All Event Days'}
                      {item.scheduledDate ? ` (${item.scheduledDate})` : ''}
                    </div>
                    <div className="text-neutral-600">
                      {item.roomName || 'Main Ballroom'}
                      {item.sessionName ? ` · ${item.sessionName}` : ''}
                      {item.sessionStartTime || item.sessionEndTime
                        ? ` (${item.sessionStartTime || '08:00'}–${item.sessionEndTime || '17:00'})`
                        : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono tabular-nums">{item.quantity}</td>
                  <td className="py-2.5 px-2 text-center font-mono tabular-nums">{item.days}</td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                    ${item.dayRate.toFixed(2)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                    {item.discountPercent > 0 ? `${item.discountPercent}%` : '—'}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono font-bold text-neutral-900 tabular-nums">
                    ${item.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Technical Labor Section */}
        <div className="py-6 border-t border-neutral-200">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-black uppercase tracking-wider text-neutral-900">
              3. Production Crew &amp; Engineering Labor
            </h2>
            {q.laborBillingMode === 'labor-only' && (
              <span className="text-[11px] font-mono font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 px-2.5 py-0.5 rounded">
                Standalone Labor-Only Engagement (No Gear Rental · +{q.standaloneLaborMarkupPercent ?? 25}% Burden Coverage)
              </span>
            )}
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b-2 border-neutral-900 text-neutral-500 uppercase text-[10px]">
                <th className="py-2 px-2">Role / Position</th>
                <th className="py-2 px-2">Call Phase</th>
                <th className="py-2 px-2 text-center">Techs</th>
                <th className="py-2 px-2 text-center">Billing Basis</th>
                <th className="py-2 px-2 text-center">Days / Hrs</th>
                <th className="py-2 px-2 text-right">Rate</th>
                <th className="py-2 px-2 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {q.laborItems.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 px-2 font-medium text-neutral-900">{l.role}</td>
                  <td className="py-2.5 px-2 text-neutral-600">{l.callType}</td>
                  <td className="py-2.5 px-2 text-center font-mono tabular-nums">{l.quantity}</td>
                  <td className="py-2.5 px-2 text-center text-neutral-500">{l.rateType}</td>
                  <td className="py-2.5 px-2 text-center font-mono tabular-nums">
                    {l.daysOrHours}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                    ${l.rate.toFixed(2)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono font-bold text-neutral-900 tabular-nums">
                    ${l.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals & Notes */}
        <div className="py-6 border-t-2 border-neutral-900 grid grid-cols-1 sm:grid-cols-2 gap-8">
          <div className="space-y-4">
            {q.clientNotes && (
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mb-1">
                  Production &amp; Scope Notes
                </p>
                <p className="text-xs text-neutral-700 leading-relaxed bg-neutral-50 p-3 rounded-lg border border-neutral-200">
                  {q.clientNotes}
                </p>
              </div>
            )}
            <div className="p-3 bg-neutral-50 rounded-lg border border-neutral-200 text-[11px] text-neutral-600 space-y-1">
              <div className="font-bold text-neutral-900 uppercase text-[10px] tracking-wider">
                Scheduled AV Fleet Insurance Requirement
              </div>
              <p>
                Client COI must include Commercial General Liability ($2,000,000) and Inland Marine
                Rented Equipment Coverage for full replacement value ($
                {replacementValueEstimate.toLocaleString()}).
              </p>
            </div>
          </div>

          <div className="bg-neutral-50 p-5 rounded-xl border border-neutral-200 space-y-2 text-xs">
            <div className="flex justify-between text-neutral-600">
              <span>Equipment Rental &amp; Integration Subtotal:</span>
              <span className="font-mono font-semibold text-neutral-900 tabular-nums">
                ${q.equipmentSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex justify-between text-neutral-600">
              <span>Technical Crew Labor Subtotal:</span>
              <span className="font-mono font-semibold text-neutral-900 tabular-nums">
                ${q.laborSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex justify-between text-neutral-600">
              <span>Trucking, Freight &amp; Logistics:</span>
              <span className="font-mono font-semibold text-neutral-900 tabular-nums">
                ${q.logisticsFee.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex justify-between text-neutral-600">
              <span>Equipment Damage Waiver ({q.damageWaiverPercent}%):</span>
              <span className="font-mono font-semibold text-neutral-900 tabular-nums">
                ${q.damageWaiverAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex justify-between text-neutral-600">
              <span>
                Estimated Sales / Rental Tax ({q.taxPercent}%
                {q.laborBillingMode === 'labor-only' && q.equipmentSubtotal === 0 && q.taxAmount === 0
                  ? ' · Standalone Labor Exempt'
                  : q.taxJurisdiction
                  ? ` · ${q.taxJurisdiction.city}, ${q.taxJurisdiction.stateCode} ${q.taxJurisdiction.zipCode}`
                  : q.eventZipCode
                  ? ` · ZIP ${q.eventZipCode}`
                  : ''}
                ):
              </span>
              <span className="font-mono font-semibold text-neutral-900 tabular-nums">
                ${q.taxAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="pt-3 border-t-2 border-neutral-900 flex justify-between items-baseline">
              <span className="text-sm font-black uppercase text-neutral-950">Grand Total:</span>
              <span className="text-xl font-black font-mono text-neutral-950 tabular-nums">
                ${q.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        </div>

        {/* Section 4: Dedicated Terms & Cancellation Policy Section */}
        <div className="py-6 border-t-2 border-neutral-900 space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-300 pb-2">
            <h2 className="text-sm font-black uppercase tracking-wider text-neutral-950 flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-neutral-900" />
              <span>4. Production Terms &amp; Cancellation Policy</span>
            </h2>
            <span className="text-xs font-mono text-neutral-600">{policy.paymentTermsLabel}</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-3">
              <span className="text-[10px] font-bold uppercase text-neutral-500 block">
                Booking Deposit Retainer
              </span>
              <span className="font-mono text-base font-black text-neutral-900 tabular-nums">
                {policy.depositPercent}% ($
                {((q.totalAmount * policy.depositPercent) / 100).toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                })}
                )
              </span>
            </div>
            <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-3">
              <span className="text-[10px] font-bold uppercase text-neutral-500 block">
                Cancel 30+ Days Prior
              </span>
              <span className="font-mono text-base font-black text-neutral-900 tabular-nums">
                {policy.tier30PlusDaysPercent}% of Total
              </span>
            </div>
            <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-3">
              <span className="text-[10px] font-bold uppercase text-neutral-500 block">
                Cancel 15–29 Days Prior
              </span>
              <span className="font-mono text-base font-black text-neutral-900 tabular-nums">
                {policy.tier15To29DaysPercent}% of Total
              </span>
            </div>
            <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-3">
              <span className="text-[10px] font-bold uppercase text-neutral-500 block">
                Cancel &lt;14 Days / Staged
              </span>
              <span className="font-mono text-base font-black text-neutral-900 tabular-nums">
                {policy.tierUnder14DaysPercent}% of Total
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-3.5 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                General Rental &amp; Production Terms
              </div>
              <p className="text-neutral-700 leading-relaxed whitespace-pre-line">
                {policy.termsText}
              </p>
            </div>
            <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-3.5 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                Cancellation, Postponement &amp; Force Majeure Policy
              </div>
              <p className="text-neutral-700 leading-relaxed whitespace-pre-line">
                {policy.cancellationPolicyText}
              </p>
            </div>
          </div>
        </div>

        {/* Formal RFP Proposal Dossier Section (When Generated via RFP Engine) */}
        {q.rfpProposal && (
          <div className="py-8 border-t-2 border-neutral-900 space-y-6 break-before-page">
            <div className="flex items-center justify-between border-b border-neutral-300 pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">
                  Formal RFP Response Dossier • {q.rfpProposal.extractedRfp.rfpNumber}
                </span>
                <h2 className="text-lg font-black uppercase text-neutral-950">
                  {q.rfpProposal.extractedRfp.rfpTitle}
                </h2>
              </div>
              <span className="text-xs font-mono text-neutral-500">
                Prepared for {q.rfpProposal.extractedRfp.issuingOrganization}
              </span>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900">
                A. Letter of Transmittal
              </h3>
              <p className="text-xs text-neutral-700 whitespace-pre-line leading-relaxed bg-neutral-50 p-4 rounded-lg border border-neutral-200">
                {q.rfpProposal.letterOfTransmittal}
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900">
                B. Executive Summary
              </h3>
              <p className="text-xs text-neutral-700 whitespace-pre-line leading-relaxed">
                {q.rfpProposal.executiveSummary}
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900">
                C. Technical Production Proposal &amp; System Architecture
              </h3>
              <p className="text-xs text-neutral-700 whitespace-pre-line leading-relaxed">
                {q.rfpProposal.technicalProposal}
              </p>
              {q.rfpProposal.technicalArchitectureHighlights.length > 0 && (
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                  {q.rfpProposal.technicalArchitectureHighlights.map((hl, i) => (
                    <li
                      key={i}
                      className="text-[11px] text-neutral-800 bg-neutral-50 px-3 py-2 rounded border border-neutral-200 flex items-start gap-2"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{hl}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* Section 5: PDF-Ready Rental Agreement & Professional AV Gear Liability Clauses */}
        <div className="py-8 border-t-2 border-neutral-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-300 pb-3">
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-neutral-900" />
              <h2 className="text-sm font-black uppercase tracking-wider text-neutral-950">
                5. Professional AV Equipment Rental Agreement &amp; Standard Liability Clauses
              </h2>
            </div>
            {q.rentalAgreementGeneratedAt && (
              <span className="text-[10px] font-mono text-neutral-500">
                Generated: {new Date(q.rentalAgreementGeneratedAt).toLocaleString()}
              </span>
            )}
          </div>

          <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-5">
            <pre className="font-sans text-[11px] text-neutral-800 whitespace-pre-wrap leading-relaxed">
              {q.rentalAgreementText ||
                buildStandardAvRentalAgreementFallback(q, settings).formattedText}
            </pre>
          </div>
        </div>

        {/* Signature Block */}
        <div className="pt-8 border-t-2 border-neutral-900 grid grid-cols-1 sm:grid-cols-2 gap-8 text-xs">
          <div>
            {q.contractSignature ? (
              <div className="space-y-1.5 bg-emerald-50/70 border border-emerald-300 rounded-lg p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" /> Digitally Executed Client Contract
                  </span>
                  <span className="font-mono text-[10px] text-emerald-700">
                    {q.contractSignature.contractHash}
                  </span>
                </div>
                {q.contractSignature.signatureDataUrl ? (
                  <img
                    src={q.contractSignature.signatureDataUrl}
                    alt={`Signature of ${q.contractSignature.signerName}`}
                    className="h-14 w-auto object-contain bg-white border border-neutral-200 rounded px-2"
                  />
                ) : (
                  <div className="font-serif italic text-xl text-neutral-900 py-1">
                    {q.contractSignature.typedSignature || q.contractSignature.signerName}
                  </div>
                )}
                <p className="font-bold text-neutral-900">
                  {q.contractSignature.signerName}
                  {q.contractSignature.signerTitle ? ` — ${q.contractSignature.signerTitle}` : ''} (
                  {q.clientCompany})
                </p>
                <p className="text-[10px] text-neutral-600 font-mono">
                  Signed: {new Date(q.contractSignature.signedAt).toLocaleString()} ·{' '}
                  {q.contractSignature.signerEmail}
                </p>
              </div>
            ) : (
              <>
                <div className="border-b border-neutral-400 h-10 mb-2"></div>
                <p className="font-bold text-neutral-800">
                  Authorized Client Signature ({q.clientCompany})
                </p>
                <p className="text-neutral-500 text-[11px]">Printed Name, Title &amp; Date</p>
              </>
            )}
          </div>
          <div>
            <div className="border-b border-neutral-400 h-10 mb-2 flex items-end pb-1 font-serif italic text-neutral-700 text-base">
              {settings.companyName} Production Office
            </div>
            <p className="font-bold text-neutral-800">{settings.companyName} Representative</p>
            <p className="text-neutral-500 text-[11px]">Production Approval &amp; Date</p>
          </div>
        </div>
      </div>
    </div>
  );
};
