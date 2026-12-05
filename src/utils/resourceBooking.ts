import {
  ClientQuote,
  InventoryItem,
  LaborShift,
  AssignedShiftEquipment,
} from '../types';

export interface QuoteGearBookingDetail {
  quote: ClientQuote;
  quantity: number;
  isConfirmed: boolean;
}

export interface ShiftGearAssignmentDetail {
  shift: LaborShift;
  equipment: AssignedShiftEquipment;
  quantity: number;
}

export interface EquipmentDayAllocation {
  item: InventoryItem;
  date: string;
  totalFleet: number;
  inMaintenance: number;
  usableFleet: number;
  quoteBookings: QuoteGearBookingDetail[];
  shiftAssignments: ShiftGearAssignmentDetail[];
  quoteUnits: number;
  shiftUnits: number;
  committedUnits: number;
  availableUnits: number;
  shortageUnits: number;
  utilizationPct: number;
  state: 'overbooked' | 'tight' | 'booked' | 'available';
}

export interface EventDateCoverage {
  key: string;
  eventName: string;
  venueName: string;
  quote?: ClientQuote;
  isConfirmedQuote: boolean;
  shifts: LaborShift[];
  quoteGearUnits: number;
  quoteGearLinesCount: number;
  shiftStagedUnits: number;
  hasStaffingGap: boolean;
  hasStagingGap: boolean;
}

export function parseYmd(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

export function formatYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysYmd(ymd: string, deltaDays: number): string {
  const d = parseYmd(ymd);
  d.setDate(d.getDate() + deltaDays);
  return formatYmd(d);
}

export function formatShortDayLabel(ymd: string): { weekday: string; monthDay: string } {
  const d = parseYmd(ymd);
  const weekday = d.toLocaleDateString('en-US', { weekday: 'short' });
  const monthDay = ymd.slice(5);
  return { weekday, monthDay };
}

export function getQuoteActiveDateRange(quote: ClientQuote): { startDate: string; endDate: string } {
  const startDate = quote.loadInDate || quote.showStartDate || quote.strikeDate;
  const endDate = quote.strikeDate || quote.showEndDate || quote.showStartDate || startDate;
  if (!startDate) return { startDate: '', endDate: '' };
  return startDate <= endDate
    ? { startDate, endDate }
    : { startDate: endDate, endDate: startDate };
}

export function isQuoteActiveOnDate(
  quote: ClientQuote,
  dateStr: string,
  includePendingHolds: boolean
): boolean {
  if (quote.status === 'Declined') return false;
  if (!includePendingHolds && (quote.status === 'Draft' || quote.status === 'Sent')) {
    return false;
  }
  const { startDate, endDate } = getQuoteActiveDateRange(quote);
  if (!startDate || !endDate) return false;
  return dateStr >= startDate && dateStr <= endDate;
}

export function computeEquipmentDayAllocation(
  item: InventoryItem,
  dateStr: string,
  quotes: ClientQuote[],
  shifts: LaborShift[],
  includePendingHolds: boolean
): EquipmentDayAllocation {
  const totalFleet = Math.max(0, item.totalQuantity || 0);
  const inMaintenance = Math.max(0, item.inRepairQuantity || 0);
  const usableFleet = Math.max(0, totalFleet - inMaintenance);

  const quoteBookings: QuoteGearBookingDetail[] = [];
  const shiftAssignments: ShiftGearAssignmentDetail[] = [];

  // Track demand per production/event so staging equipment on a shift for an already-quoted
  // event doesn't double-count the same physical units.
  const eventDemandMap = new Map<string, { quoteQty: number; shiftQty: number }>();

  const normalizeEventKey = (quoteId?: string, eventName?: string) =>
    quoteId ? `q:${quoteId}` : `e:${(eventName || '').trim().toLowerCase()}`;

  for (const q of quotes) {
    if (!isQuoteActiveOnDate(q, dateStr, includePendingHolds)) continue;
    const matchingLines = (q.equipmentItems || []).filter((line) => line.inventoryId === item.id);
    if (matchingLines.length === 0) continue;

    const qty = matchingLines.reduce((sum, line) => sum + (line.quantity || 0), 0);
    if (qty <= 0) continue;

    const isConfirmed = q.status === 'Approved' || q.status === 'Completed';
    quoteBookings.push({ quote: q, quantity: qty, isConfirmed });

    const key = normalizeEventKey(q.id, q.eventName);
    const prev = eventDemandMap.get(key) || { quoteQty: 0, shiftQty: 0 };
    prev.quoteQty += qty;
    eventDemandMap.set(key, prev);
  }

  for (const s of shifts) {
    if (s.date !== dateStr) continue;
    const matchingGear = (s.assignedEquipment || []).filter((eq) => eq.inventoryId === item.id);
    if (matchingGear.length === 0) continue;

    for (const eq of matchingGear) {
      const qty = eq.quantity || 0;
      if (qty <= 0) continue;
      shiftAssignments.push({ shift: s, equipment: eq, quantity: qty });

      // Match shift to an active quote by quoteId or exact eventName
      const matchedQuote = quoteBookings.find(
        (qb) =>
          (s.quoteId && qb.quote.id === s.quoteId) ||
          qb.quote.eventName.trim().toLowerCase() === s.eventName.trim().toLowerCase()
      );
      const key = matchedQuote
        ? normalizeEventKey(matchedQuote.quote.id, matchedQuote.quote.eventName)
        : normalizeEventKey(s.quoteId, s.eventName);

      const prev = eventDemandMap.get(key) || { quoteQty: 0, shiftQty: 0 };
      prev.shiftQty += qty;
      eventDemandMap.set(key, prev);
    }
  }

  const quoteUnits = quoteBookings.reduce((sum, b) => sum + b.quantity, 0);
  const shiftUnits = shiftAssignments.reduce((sum, a) => sum + a.quantity, 0);

  let committedUnits = 0;
  eventDemandMap.forEach((entry) => {
    committedUnits += Math.max(entry.quoteQty, entry.shiftQty);
  });

  const availableUnits = usableFleet - committedUnits;
  const shortageUnits = Math.max(0, committedUnits - usableFleet);
  const utilizationPct =
    usableFleet > 0
      ? Math.round((committedUnits / usableFleet) * 100)
      : committedUnits > 0
      ? 100
      : 0;

  let state: EquipmentDayAllocation['state'] = 'available';
  if (shortageUnits > 0) {
    state = 'overbooked';
  } else if (committedUnits > 0 && utilizationPct >= 80) {
    state = 'tight';
  } else if (committedUnits > 0) {
    state = 'booked';
  }

  return {
    item,
    date: dateStr,
    totalFleet,
    inMaintenance,
    usableFleet,
    quoteBookings,
    shiftAssignments,
    quoteUnits,
    shiftUnits,
    committedUnits,
    availableUnits,
    shortageUnits,
    utilizationPct,
    state,
  };
}

export function computeEventCoverageOnDate(
  dateStr: string,
  quotes: ClientQuote[],
  shifts: LaborShift[],
  includePendingHolds: boolean
): EventDateCoverage[] {
  const dayShifts = shifts.filter((s) => s.date === dateStr);
  const activeQuotes = quotes.filter((q) => isQuoteActiveOnDate(q, dateStr, includePendingHolds));

  const coverages: EventDateCoverage[] = [];
  const consumedShiftIds = new Set<string>();

  for (const quote of activeQuotes) {
    const matchingShifts = dayShifts.filter(
      (s) =>
        (s.quoteId && s.quoteId === quote.id) ||
        s.eventName.trim().toLowerCase() === quote.eventName.trim().toLowerCase()
    );
    matchingShifts.forEach((s) => consumedShiftIds.add(s.id));

    const quoteGearLines = quote.equipmentItems || [];
    const quoteGearUnits = quoteGearLines.reduce((sum, l) => sum + (l.quantity || 0), 0);
    const shiftStagedUnits = matchingShifts.reduce(
      (sum, s) => sum + (s.assignedEquipment?.reduce((sub, eq) => sub + (eq.quantity || 0), 0) || 0),
      0
    );

    coverages.push({
      key: `quote:${quote.id}`,
      eventName: quote.eventName,
      venueName: quote.venueName,
      quote,
      isConfirmedQuote: quote.status === 'Approved' || quote.status === 'Completed',
      shifts: matchingShifts,
      quoteGearUnits,
      quoteGearLinesCount: quoteGearLines.length,
      shiftStagedUnits,
      hasStaffingGap: quoteGearUnits > 0 && matchingShifts.length === 0,
      hasStagingGap: quoteGearUnits > 0 && matchingShifts.length > 0 && shiftStagedUnits === 0,
    });
  }

  // Group remaining standalone shifts (not tied to an active quote on this date) by eventName
  const unquotedShiftsByEvent = new Map<string, LaborShift[]>();
  for (const s of dayShifts) {
    if (consumedShiftIds.has(s.id)) continue;
    const key = s.eventName.trim() || 'Standalone Crew Call';
    const arr = unquotedShiftsByEvent.get(key) || [];
    arr.push(s);
    unquotedShiftsByEvent.set(key, arr);
  }

  unquotedShiftsByEvent.forEach((eventShifts, eventName) => {
    const shiftStagedUnits = eventShifts.reduce(
      (sum, s) => sum + (s.assignedEquipment?.reduce((sub, eq) => sub + (eq.quantity || 0), 0) || 0),
      0
    );
    coverages.push({
      key: `shifts:${eventName}`,
      eventName,
      venueName: eventShifts[0]?.venue || 'TBD Venue',
      isConfirmedQuote: true,
      shifts: eventShifts,
      quoteGearUnits: 0,
      quoteGearLinesCount: 0,
      shiftStagedUnits,
      hasStaffingGap: false,
      hasStagingGap: false,
    });
  });

  return coverages;
}
