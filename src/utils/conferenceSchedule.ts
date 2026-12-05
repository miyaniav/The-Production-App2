import {
  ClientQuote,
  CompanySettings,
  ConferenceSessionItem,
  QuoteEquipmentItem,
  TermsAndCancellationPolicy,
} from '../types';

export interface EventDayBucket {
  dayLabel: string; // "Day 1", "Day 2", etc.
  date: string; // YYYY-MM-DD
  formattedLabel: string; // e.g. "Day 1 (2026-10-19)"
}

/**
 * Generates an ordered list of event days between loadInDate/showStartDate and strikeDate/showEndDate.
 * Caps at 14 days so arbitrary date typos never explode UI loops.
 */
export function deriveEventDaysRange(
  startDateStr: string,
  endDateStr: string
): EventDayBucket[] {
  const start = new Date(`${startDateStr}T00:00:00`);
  const end = new Date(`${endDateStr}T00:00:00`);
  if (Number.isNaN(start.getTime())) {
    const today = new Date().toISOString().split('T')[0];
    return [{ dayLabel: 'Day 1', date: today, formattedLabel: `Day 1 (${today})` }];
  }
  const effectiveEnd =
    Number.isNaN(end.getTime()) || end.getTime() < start.getTime() ? start : end;

  const diffDays = Math.min(
    14,
    Math.max(1, Math.round((effectiveEnd.getTime() - start.getTime()) / 86400000) + 1)
  );

  const buckets: EventDayBucket[] = [];
  for (let i = 0; i < diffDays; i++) {
    const d = new Date(start.getTime() + i * 86400000);
    const iso = d.toISOString().split('T')[0];
    const dayLabel = `Day ${i + 1}`;
    buckets.push({
      dayLabel,
      date: iso,
      formattedLabel: `${dayLabel} (${iso})`,
    });
  }
  return buckets;
}

/**
 * Builds starter multi-room conference sessions across the event days.
 */
export function buildDefaultConferenceSessions(
  showStartDate: string,
  showEndDate: string,
  venueName?: string
): ConferenceSessionItem[] {
  const days = deriveEventDaysRange(showStartDate, showEndDate);
  const day1 = days[0]?.date || showStartDate;
  const day2 = days[1]?.date || day1;
  const mainRoom = venueName ? `${venueName} — Grand Ballroom (General Session)` : 'Grand Ballroom A (General Session)';

  const sessions: ConferenceSessionItem[] = [
    {
      id: 'sess-1',
      dayLabel: 'Day 1',
      date: day1,
      roomName: mainRoom,
      sessionName: 'Opening Keynote & Executive Plenary',
      startTime: '08:30',
      endTime: '11:30',
      roomSetup: 'Theater / Arena (800 pax)',
      avNotes: 'Line array PA, dual 16ft LED walls, 6 RF lavaliers, confidence DSM monitors',
    },
    {
      id: 'sess-2',
      dayLabel: 'Day 1',
      date: day1,
      roomName: 'Breakout Room 201 (Track A)',
      sessionName: 'Technical Architecture & Enterprise Track',
      startTime: '13:30',
      endTime: '16:30',
      roomSetup: 'Classroom (150 pax)',
      avNotes: '75" 4K confidence displays, podium mic + 2 handhelds, Q-SYS DSP matrix',
    },
    {
      id: 'sess-3',
      dayLabel: 'Day 1',
      date: day1,
      roomName: 'Breakout Room 202 (Track B)',
      sessionName: 'Partner Fireside Chat & Panel Workshop',
      startTime: '13:30',
      endTime: '16:30',
      roomSetup: 'Crescent Rounds (120 pax)',
      avNotes: '4-channel wireless lav rack, compact point-source PA, HDMI switcher',
    },
  ];

  if (days.length >= 2) {
    sessions.push(
      {
        id: 'sess-4',
        dayLabel: 'Day 2',
        date: day2,
        roomName: mainRoom,
        sessionName: 'Day 2 Product Showcase & Closing General Session',
        startTime: '09:00',
        endTime: '15:00',
        roomSetup: 'Theater / Arena (800 pax)',
        avNotes: 'Full main stage production, live IMAG camera switch, multi-track record',
      },
      {
        id: 'sess-5',
        dayLabel: 'Day 2',
        date: day2,
        roomName: 'VIP Executive Boardroom 305',
        sessionName: 'Executive Analyst Briefing & Hybrid Broadcast',
        startTime: '10:00',
        endTime: '14:00',
        roomSetup: 'Boardroom (30 pax)',
        avNotes: 'Beamforming ceiling mic array, PTZ USB-C camera feed, acoustic echo cancellation',
      }
    );
  }

  return sessions;
}

/**
 * Builds the default Terms & Cancellation Policy block for a quote.
 */
export function buildDefaultTermsAndCancellationPolicy(
  settings?: CompanySettings,
  quote?: Partial<ClientQuote>
): TermsAndCancellationPolicy {
  const companyName = settings?.companyName || 'In The Wind AV';
  const damageWaiverPct = quote?.damageWaiverPercent ?? settings?.defaultDamageWaiver ?? 6.0;
  const loadInDate = quote?.loadInDate || 'scheduled load-in date';

  return {
    depositPercent: 50,
    paymentTermsLabel: '50% Non-Refundable Reservation Retainer on Signature · Balance Due Prior to Load-In',
    tier30PlusDaysPercent: 25,
    tier15To29DaysPercent: 50,
    tierUnder14DaysPercent: 100,
    overtimeTerms:
      'Standard engineering and technical crew day rates are based on a 10-hour call. Hours worked beyond 10 hours are billed at 1.5x standard hourly rate; hours beyond 12 hours or calls with less than 10 hours turnaround are billed at 2.0x.',
    coiAndLiabilityTerms: `Client assumes full care, custody, control, and full replacement value liability for all scheduled AV gear from venue delivery through strike check-in. Client must provide a Certificate of Insurance ($2,000,000 Commercial General Liability + Inland Marine Rented Equipment Floater naming ${companyName} as Additional Insured and Loss Payee) at least 7 business days prior to ${loadInDate}. The ${damageWaiverPct}% Damage Waiver covers minor accidental show wear only and explicitly excludes theft, mysterious disappearance, weather/water/liquid damage, power surges, and unauthorized operation.`,
    termsText:
      settings?.termsAndConditions ||
      `1. BOOKING & RETAINER: A 50% non-refundable retainer and signed proposal are required to lock equipment allocations and technical engineering crew.\n2. VENUE ACCESS, RIGGING & POWER: Client/Venue shall provide certified structural rigging points, dedicated isolated 3-phase power drops, and clear loading dock access. ${companyName} Stage Lead has authority to power down systems during unsafe weather or structural conditions.\n3. ADI GLOBAL INTEGRATION HARDWARE: Title to any permanently installed or pass-through integration hardware transfers only upon 100% final invoice payment.`,
    cancellationPolicyText: `CANCELLATION, POSTPONEMENT & RESCHEDULING POLICY:\n• 30+ Calendar Days Prior to Load-In: Cancellation incurs 25% of the Total Contract Value (plus any non-recoverable special-order ADI Global integration hardware or sub-rental restocking fees).\n• 15 to 29 Calendar Days Prior to Load-In: Cancellation incurs 50% of the Total Contract Value to cover committed equipment holds and crew turn-away costs.\n• 14 Calendar Days or Less Prior to Load-In (or After Warehouse Pull-Sheet Staging): Cancellation incurs 100% of the Total Contract Value.\n• Force Majeure & Date Rescheduling: Written postponement requests due to verifiable Force Majeure events may apply paid retainers toward a rescheduled date within 180 days, subject to fleet and crew availability, provided Client reimburses all costs already incurred.`,
  };
}

/**
 * Formats an equipment line item's multi-day, room, and session schedule badge text.
 */
export function formatEquipmentScheduleSummary(item: QuoteEquipmentItem): string {
  const parts: string[] = [];
  if (item.eventDayLabel && item.eventDayLabel !== 'All Event Days') {
    parts.push(
      item.scheduledDate ? `${item.eventDayLabel} (${item.scheduledDate})` : item.eventDayLabel
    );
  } else if (item.scheduledDate) {
    parts.push(item.scheduledDate);
  } else {
    parts.push(`All Event Days (${item.days}d)`);
  }

  if (item.roomName) {
    parts.push(item.roomName);
  }
  if (item.sessionName) {
    const timeStr =
      item.sessionStartTime && item.sessionEndTime
        ? ` [${item.sessionStartTime}–${item.sessionEndTime}]`
        : item.sessionStartTime
        ? ` [${item.sessionStartTime}]`
        : '';
    parts.push(`${item.sessionName}${timeStr}`);
  } else if (item.sessionStartTime && item.sessionEndTime) {
    parts.push(`${item.sessionStartTime}–${item.sessionEndTime}`);
  }

  return parts.join(' · ');
}
