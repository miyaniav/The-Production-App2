import {
  ClientQuote,
  CompanySettings,
  GeneratedRentalAgreement,
  RentalAgreementClause,
} from '../types';
import { authFetch } from '../utils/apiClient';

export interface GenerateRentalAgreementOptions {
  quote: ClientQuote;
  companySettings: CompanySettings;
  customInstructions?: string;
}

/**
 * Computes the estimated full replacement value for all equipment on an active quote.
 * Uses ADI Global unit cost when available, or industry standard ~12.5x daily rental rate.
 */
export function estimateQuoteGearReplacementValue(quote: ClientQuote): number {
  return Math.round(
    (quote.equipmentItems || []).reduce((sum, item) => {
      if (item.adiUnitCost && item.adiUnitCost > 0) {
        return sum + item.adiUnitCost * item.quantity;
      }
      return sum + Math.max(item.dayRate * 12.5, 450) * item.quantity;
    }, 0)
  );
}

/**
 * Deterministic fallback PDF-ready professional AV rental agreement generator
 * if offline or if Gemini API is temporarily unavailable, ensuring PDF generation
 * never blocks production workflows.
 */
export function buildStandardAvRentalAgreementFallback(
  quote: ClientQuote,
  settings: CompanySettings,
  customInstructions?: string
): GeneratedRentalAgreement {
  const generatedAt = new Date().toISOString();
  const effectiveDate = generatedAt.split('T')[0];
  const agreementNumber = `AGR-${quote.quoteNumber}`;
  const replacementValue = estimateQuoteGearReplacementValue(quote);
  const clientEntity = quote.clientCompany || quote.clientName || 'Client';

  const preamble = `This Master Professional AV Equipment Rental, Integration & Production Services Agreement ("Agreement") is entered into as of ${effectiveDate} by and between ${settings.companyName} ("Lessor" or "Production Provider"), with principal offices at ${settings.address}, and ${clientEntity} ("Lessee" or "Client"), represented by ${quote.clientName || 'Authorized Representative'}, for the live event production titled "${quote.eventName}" at ${quote.venueName}${quote.venueAddress ? ` (${quote.venueAddress})` : ''}.`;

  const clauses: RentalAgreementClause[] = [
    {
      clauseNumber: 'Section 1',
      title: 'Scope of Multi-Day Equipment Rental, Conference Room Schedule & Production Services',
      body: `Lessor agrees to provide the professional audio, video, lighting, rigging, staging, and integration hardware (${quote.equipmentItems.length} scheduled line items totaling $${quote.equipmentSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}) and technical engineering crew (${quote.laborItems.length} scheduled calls totaling $${quote.laborSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}) itemized in Quote ${quote.quoteNumber}. Scheduled production dates are Load-In on ${quote.loadInDate}, Show Operations from ${quote.showStartDate} through ${quote.showEndDate}, and Strike/Load-Out on ${quote.strikeDate}.${
        quote.conferenceSessions && quote.conferenceSessions.length > 0
          ? ` Scheduled Conference Rooms & Timed Sessions (${quote.conferenceSessions.length}): ` +
            quote.conferenceSessions
              .map(
                (s) =>
                  `${s.dayLabel} (${s.date}) ${s.startTime}–${s.endTime} in ${s.roomName} ("${s.sessionName}")`
              )
              .join('; ') +
            '.'
          : ''
      }`,
    },
    {
      clauseNumber: 'Section 2',
      title: 'Care, Custody, Control & Full Replacement Value Liability for Professional AV Gear',
      body: `From the moment equipment is delivered to ${quote.venueName} or released to Lessee's custody until formal check-in and diagnostic verification at Lessor's warehouse following Strike on ${quote.strikeDate}, Lessee assumes full care, custody, control, and risk of loss for all scheduled gear across all conference rooms and breakout spaces. The aggregate replacement value of the scheduled AV fleet is estimated at $${replacementValue.toLocaleString()}. Lessee shall not alter internal DSP firmware, open amplifier/console chassis, remove asset barcodes, or permit unqualified personnel to operate line arrays, LED processors, wireless RF racks, or motorized hoists. Any lost, stolen, dropped, or destroyed equipment shall be billed at full OEM or ADI Global replacement cost plus expedited freight.`,
    },
    {
      clauseNumber: 'Section 3',
      title: `Equipment Damage Waiver (${quote.damageWaiverPercent}%) & Explicit Liability Exclusions`,
      body: `The ${quote.damageWaiverPercent}% Equipment Damage Waiver ($${quote.damageWaiverAmount.toFixed(2)}) limits Lessee's liability for minor, accidental operational wear and tear occurring during normal show usage. EXPLICIT EXCLUSIONS: The Damage Waiver IS NOT INSURANCE and strictly excludes: (a) theft, mysterious disappearance, burglary, or loss from unattended venues, breakout rooms, or vehicles; (b) damage caused by rain, water intrusion, high humidity, beverage spills, pyrotechnics, cryo/CO2 jets, confetti blowers, or oil-based haze fluid; (c) electrical surges, phase loss, or neutral faults originating from venue power or third-party generators; (d) unauthorized rigging, relocation, or operation by non-${settings.companyName} technicians; and (e) gross negligence or willful misconduct.`,
    },
    {
      clauseNumber: 'Section 4',
      title: 'Certificate of Insurance (COI) & Additional Insured Endorsements',
      body: `Prior to Load-In on ${quote.loadInDate}, Lessee shall furnish a valid Certificate of Insurance naming "${settings.companyName}" as Additional Insured and Loss Payee, evidencing: (a) Commercial General Liability insurance of not less than $2,000,000 per occurrence; (b) Inland Marine / Miscellaneous Rented Equipment Floater covering the full scheduled replacement value of $${replacementValue.toLocaleString()} on an "All-Risk" replacement cost basis with no co-insurance penalty; and (c) statutory Workers' Compensation coverage for all Lessee personnel on site.`,
    },
    {
      clauseNumber: 'Section 5',
      title: 'Rigging, Structural Load, Electrical Power & Venue Safety Compliance',
      body: `All overhead rigging, truss suspension, and motor points must comply with ANSI E1.6, OSHA, and ETCP safety standards. Lessee and Venue shall provide certified structural load drawings, exclusive point access, and clean, dedicated three-phase cam-lock or company switch electrical service isolated from venue HVAC/kitchen loads. Lessor's Rigging Lead or Production Manager retains absolute, non-negotiable authority to halt rigging, lower flown arrays, or power down equipment during severe weather, wind gusts exceeding 25 mph, lightning, structural instability, or unsafe crowd conditions without liability or fee reduction.`,
    },
    {
      clauseNumber: 'Section 6',
      title: 'ADI Global Integration Equipment, Title & OEM Warranties',
      body: `All rental inventory remains the exclusive personal property of ${settings.companyName}. Where Quote ${quote.quoteNumber} includes permanent or pass-through integration hardware sourced and priced through ADI Global, legal title to such integration hardware shall remain vested in ${settings.companyName} until 100% of the Total Contract Value ($${quote.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}) is paid in full, at which point applicable OEM manufacturer warranties transfer to Lessee.`,
    },
    {
      clauseNumber: 'Section 7',
      title: 'Payment Terms, Retainer, Crew Overtime & Late Charges',
      body: `A non-refundable ${quote.termsAndCancellationPolicy?.depositPercent ?? 50}% reservation retainer ($${(quote.totalAmount * ((quote.termsAndCancellationPolicy?.depositPercent ?? 50) / 100)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}) is due upon execution of this Agreement (${quote.termsAndCancellationPolicy?.paymentTermsLabel || 'Balance due prior to Load-In'}). ${quote.termsAndCancellationPolicy?.overtimeTerms || 'Technical crew day rates are based on a standard 10-hour call; hours worked beyond 10 hours are billed at 1.5x standard hourly rate, and hours beyond 12 hours or calls with less than 10 hours turnaround are billed at 2.0x.'} Overdue balances accrue interest at 1.5% per month (18% APR).`,
    },
    {
      clauseNumber: 'Section 8',
      title: 'Cancellation, Postponement & Force Majeure Policy',
      body: `${
        quote.termsAndCancellationPolicy?.cancellationPolicyText ||
        `Cancellations must be delivered in writing. Cancellation 30+ days prior to ${quote.loadInDate} incurs ${quote.termsAndCancellationPolicy?.tier30PlusDaysPercent ?? 25}% of Total Contract Value; cancellation within 15 to 29 days of ${quote.loadInDate} incurs ${quote.termsAndCancellationPolicy?.tier15To29DaysPercent ?? 50}% of the Total Contract Value; cancellation within 14 days of ${quote.loadInDate} or after warehouse pull-sheet staging or ADI Global special-order procurement incurs ${quote.termsAndCancellationPolicy?.tierUnder14DaysPercent ?? 100}% of the Total Contract Value plus non-recoverable restocking fees. Neither party shall be liable for failure to perform due to bona fide Force Majeure events, provided Lessee remains responsible for all costs incurred and equipment rental already staged or dispatched.`
      }`,
    },
    {
      clauseNumber: 'Section 9',
      title: 'Indemnification, Content Clearances, Limitation of Liability & Governing Law',
      body: `Lessee shall defend, indemnify, and hold harmless ${settings.companyName}, its officers, engineers, and crew from any claims, bodily injury, property damage, or third-party liability arising out of the event at ${quote.venueName}, including any copyright, ASCAP/BMI, or broadcast licensing claims for media displayed or amplified through Lessor's systems. In no event shall Lessor's aggregate liability exceed the Total Contract Value of $${quote.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}. This Agreement shall be governed by the laws of the State of California.${customInstructions ? `\n\nSPECIAL PROJECT RIDER: ${customInstructions}` : ''}`,
    },
  ];

  const executionAttestation = `IN WITNESS WHEREOF, the undersigned authorized representative of ${clientEntity} has read, understood, and agreed to all equipment schedules, crew calls, financial terms, and professional AV gear liability clauses set forth in this Agreement (${agreementNumber} / Quote ${quote.quoteNumber}) for "${quote.eventName}".`;

  const formattedText = formatStructuredAgreementToText(
    {
      agreementNumber,
      title: 'MASTER PROFESSIONAL AV EQUIPMENT RENTAL, INTEGRATION & PRODUCTION SERVICES AGREEMENT',
      effectiveDate,
      preamble,
      equipmentReplacementValueEstimate: replacementValue,
      clauses,
      executionAttestation,
      formattedText: '',
      generatedAt,
      model: 'standard-legal-template',
    },
    quote,
    settings
  );

  return {
    agreementNumber,
    title: 'MASTER PROFESSIONAL AV EQUIPMENT RENTAL, INTEGRATION & PRODUCTION SERVICES AGREEMENT',
    effectiveDate,
    preamble,
    equipmentReplacementValueEstimate: replacementValue,
    clauses,
    executionAttestation,
    formattedText,
    generatedAt,
    model: 'standard-legal-template',
  };
}

/**
 * Formats a structured rental agreement into clean, multi-section PDF-ready text.
 */
export function formatStructuredAgreementToText(
  agreement: GeneratedRentalAgreement,
  quote: ClientQuote,
  settings: CompanySettings
): string {
  const lines: string[] = [
    agreement.title.toUpperCase(),
    `Agreement Ref: ${agreement.agreementNumber} | Quote Ref: ${quote.quoteNumber}${
      quote.projectCode ? ` | Project Code: ${quote.projectCode}` : ''
    }`,
    `Effective Date: ${agreement.effectiveDate}`,
    `Lessor / Production Provider: ${settings.companyName} (${settings.address} | ${settings.phone} | ${settings.email})`,
    `Lessee / Client: ${quote.clientCompany || quote.clientName} (Attn: ${quote.clientName}${
      quote.clientEmail ? ` | ${quote.clientEmail}` : ''
    })`,
    `Event & Venue: ${quote.eventName} — ${quote.venueName}${
      quote.venueAddress ? `, ${quote.venueAddress}` : ''
    }`,
    `Production Schedule: Load-In ${quote.loadInDate} | Show ${quote.showStartDate} – ${quote.showEndDate} | Strike ${quote.strikeDate}`,
    `Total Contract Value: $${quote.totalAmount.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} | Scheduled Fleet Replacement Value: $${(
      agreement.equipmentReplacementValueEstimate || estimateQuoteGearReplacementValue(quote)
    ).toLocaleString()}`,
    '================================================================================',
    '',
    agreement.preamble,
    '',
    ...agreement.clauses.map(
      (c) => `${c.clauseNumber.toUpperCase()}: ${c.title.toUpperCase()}\n${c.body}\n`
    ),
    '================================================================================',
    'BINDING EXECUTION & LIABILITY ATTESTATION',
    agreement.executionAttestation,
  ];

  return lines.join('\n').trim();
}

/**
 * Calls the server-side Gemini endpoint (/api/gemini/rental-agreement) to auto-generate
 * PDF-ready rental agreement text based on the active quote, including standard
 * liability clauses for professional AV gear.
 */
export async function generateRentalAgreementWithGemini({
  quote,
  companySettings,
  customInstructions,
}: GenerateRentalAgreementOptions): Promise<GeneratedRentalAgreement> {
  const response = await authFetch('/api/gemini/rental-agreement', {
    method: 'POST',
    body: JSON.stringify({
      quote,
      companySettings,
      customInstructions,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.agreement) {
    throw new Error(
      data?.error || `Gemini rental agreement service returned HTTP ${response.status}`
    );
  }

  return data.agreement as GeneratedRentalAgreement;
}
