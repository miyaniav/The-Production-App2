import React, { useState, useMemo } from 'react';
import {
  InventoryItem,
  InventoryCategory,
  LaborShift,
  ClientQuote,
} from '../types';
import {
  addDaysYmd,
  formatShortDayLabel,
  computeEquipmentDayAllocation,
  computeEventCoverageOnDate,
  EquipmentDayAllocation,
  getQuoteActiveDateRange,
} from '../utils/resourceBooking';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Search,
  Package,
  Users,
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  Plus,
  Wrench,
  ArrowRight,
  Layers,
  X,
} from 'lucide-react';

interface ResourceGearTimelineViewProps {
  inventory: InventoryItem[];
  shifts: LaborShift[];
  quotes: ClientQuote[];
  selectedDate: string;
  onSelectDate: (date: string) => void;
  onOpenGearModal: (shift: LaborShift) => void;
  onDispatchShiftForEvent: (prefill: {
    date: string;
    eventName: string;
    venue?: string;
  }) => void;
  onInspectHourlyTimeline: (date: string) => void;
}

const INVENTORY_CATEGORIES: Array<'All' | InventoryCategory> = [
  'All',
  'Audio',
  'Video',
  'Lighting',
  'Rigging & Power',
  'Staging & Truss',
  'Cables & Comms',
  'Packages & Bundles',
];

export const ResourceGearTimelineView: React.FC<ResourceGearTimelineViewProps> = ({
  inventory,
  shifts,
  quotes,
  selectedDate,
  onSelectDate,
  onOpenGearModal,
  onDispatchShiftForEvent,
  onInspectHourlyTimeline,
}) => {
  const [viewMode, setViewMode] = useState<'matrix' | 'day'>('matrix');
  const [horizonDays, setHorizonDays] = useState<7 | 14>(7);
  const [windowStartDate, setWindowStartDate] = useState<string>(() =>
    addDaysYmd(selectedDate || '2026-10-04', -1)
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | InventoryCategory>('All');
  const [bookingFilter, setBookingFilter] = useState<'booked' | 'all' | 'alerts'>('booked');
  const [includePendingHolds, setIncludePendingHolds] = useState<boolean>(true);
  const [selectedCell, setSelectedCell] = useState<{
    inventoryId: string;
    date: string;
  } | null>(null);

  // Ordered dates visible in the multi-day matrix
  const windowDates = useMemo(() => {
    return Array.from({ length: horizonDays }, (_, i) => addDaysYmd(windowStartDate, i));
  }, [windowStartDate, horizonDays]);

  // Quick jump dates gathered from scheduled shifts and active quotes
  const keyProductionDates = useMemo(() => {
    const dateSet = new Set<string>();
    shifts.forEach((s) => {
      if (s.date) dateSet.add(s.date);
    });
    quotes.forEach((q) => {
      if (q.status === 'Declined') return;
      if (q.loadInDate) dateSet.add(q.loadInDate);
      if (q.showStartDate) dateSet.add(q.showStartDate);
    });
    return Array.from(dateSet).sort().slice(0, 10);
  }, [shifts, quotes]);

  // Compute allocations for all inventory items across windowDates
  const matrixRows = useMemo(() => {
    return inventory.map((item) => {
      const cellsByDate = new Map<string, EquipmentDayAllocation>();
      let maxCommittedInWindow = 0;
      let hasAlertInWindow = false;

      for (const dateStr of windowDates) {
        const alloc = computeEquipmentDayAllocation(
          item,
          dateStr,
          quotes,
          shifts,
          includePendingHolds
        );
        cellsByDate.set(dateStr, alloc);
        if (alloc.committedUnits > maxCommittedInWindow) {
          maxCommittedInWindow = alloc.committedUnits;
        }
        if (alloc.state === 'overbooked' || alloc.state === 'tight') {
          hasAlertInWindow = true;
        }
      }

      const focusAlloc = cellsByDate.get(selectedDate) ||
        computeEquipmentDayAllocation(item, selectedDate, quotes, shifts, includePendingHolds);

      return {
        item,
        cellsByDate,
        focusAlloc,
        maxCommittedInWindow,
        hasAlertInWindow,
      };
    });
  }, [inventory, windowDates, quotes, shifts, includePendingHolds, selectedDate]);

  // Event & staffing coverage per date in the visible window
  const coverageByDate = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeEventCoverageOnDate>>();
    for (const dateStr of windowDates) {
      map.set(dateStr, computeEventCoverageOnDate(dateStr, quotes, shifts, includePendingHolds));
    }
    return map;
  }, [windowDates, quotes, shifts, includePendingHolds]);

  // Focus date coverage
  const selectedDateCoverage = useMemo(() => {
    return (
      coverageByDate.get(selectedDate) ||
      computeEventCoverageOnDate(selectedDate, quotes, shifts, includePendingHolds)
    );
  }, [coverageByDate, selectedDate, quotes, shifts, includePendingHolds]);

  // Window KPI totals
  const windowStats = useMemo(() => {
    const activeQuoteIds = new Set<string>();
    const activeShiftIds = new Set<string>();
    let shortageCells = 0;
    let staffingGaps = 0;
    let peakBookedUnitsOnFocusDate = 0;

    windowDates.forEach((d) => {
      const covs = coverageByDate.get(d) || [];
      covs.forEach((c) => {
        if (c.quote) activeQuoteIds.add(c.quote.id);
        c.shifts.forEach((s) => activeShiftIds.add(s.id));
        if (c.hasStaffingGap) staffingGaps += 1;
      });
    });

    matrixRows.forEach((row) => {
      windowDates.forEach((d) => {
        const cell = row.cellsByDate.get(d);
        if (cell && cell.state === 'overbooked') shortageCells += 1;
      });
      peakBookedUnitsOnFocusDate += row.focusAlloc.committedUnits;
    });

    return {
      activeShowsCount: activeQuoteIds.size,
      crewShiftsCount: activeShiftIds.size,
      peakBookedUnitsOnFocusDate,
      shortageCells,
      staffingGaps,
    };
  }, [windowDates, coverageByDate, matrixRows]);

  // Filtered & sorted inventory rows
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return matrixRows
      .filter(({ item, maxCommittedInWindow, hasAlertInWindow, cellsByDate }) => {
        if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
        if (bookingFilter === 'booked' && maxCommittedInWindow === 0) return false;
        if (bookingFilter === 'alerts' && !hasAlertInWindow) return false;

        if (q) {
          const matchesItem =
            item.name.toLowerCase().includes(q) ||
            item.sku.toLowerCase().includes(q) ||
            item.model.toLowerCase().includes(q) ||
            item.locationBin.toLowerCase().includes(q);

          const matchesBookedEvent = Array.from(cellsByDate.values()).some(
            (c) =>
              c.quoteBookings.some((qb) => qb.quote.eventName.toLowerCase().includes(q)) ||
              c.shiftAssignments.some(
                (sa) =>
                  sa.shift.eventName.toLowerCase().includes(q) ||
                  sa.shift.staffName.toLowerCase().includes(q)
              )
          );

          if (!matchesItem && !matchesBookedEvent) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Shortages first, then highest utilization on focus/window
        const aOver = Array.from(a.cellsByDate.values()).some((c) => c.state === 'overbooked') ? 1 : 0;
        const bOver = Array.from(b.cellsByDate.values()).some((c) => c.state === 'overbooked') ? 1 : 0;
        if (bOver !== aOver) return bOver - aOver;
        if (b.maxCommittedInWindow !== a.maxCommittedInWindow) {
          return b.maxCommittedInWindow - a.maxCommittedInWindow;
        }
        return a.item.name.localeCompare(b.item.name);
      });
  }, [matrixRows, selectedCategory, bookingFilter, searchQuery]);

  // Selected cell detail for cross-reference inspector
  const inspectedAllocation = useMemo(() => {
    if (!selectedCell) return null;
    const row = matrixRows.find((r) => r.item.id === selectedCell.inventoryId);
    if (!row) return null;
    return (
      row.cellsByDate.get(selectedCell.date) ||
      computeEquipmentDayAllocation(row.item, selectedCell.date, quotes, shifts, includePendingHolds)
    );
  }, [selectedCell, matrixRows, quotes, shifts, includePendingHolds]);

  const inspectedDateCoverage = useMemo(() => {
    const targetDate = selectedCell?.date || selectedDate;
    return (
      coverageByDate.get(targetDate) ||
      computeEventCoverageOnDate(targetDate, quotes, shifts, includePendingHolds)
    );
  }, [selectedCell, selectedDate, coverageByDate, quotes, shifts, includePendingHolds]);

  const handleShiftWindow = (daysDelta: number) => {
    const nextStart = addDaysYmd(windowStartDate, daysDelta);
    setWindowStartDate(nextStart);
    onSelectDate(addDaysYmd(selectedDate, daysDelta));
  };

  const handleJumpToDate = (dateStr: string) => {
    onSelectDate(dateStr);
    if (!windowDates.includes(dateStr)) {
      setWindowStartDate(addDaysYmd(dateStr, -1));
    }
  };

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('All');
    setBookingFilter('all');
  };

  const renderAllocationCell = (alloc: EquipmentDayAllocation) => {
    const isSelectedCell =
      selectedCell?.inventoryId === alloc.item.id && selectedCell?.date === alloc.date;
    const isFocusColumn = alloc.date === selectedDate;

    const fillPct =
      alloc.usableFleet > 0
        ? Math.min(100, Math.round((alloc.committedUnits / alloc.usableFleet) * 100))
        : alloc.committedUnits > 0
        ? 100
        : 0;

    let cellTone = 'bg-neutral-950/60 border-neutral-800/70 text-neutral-500 hover:border-neutral-700';
    let barTone = 'bg-neutral-700';
    let labelText = `${alloc.usableFleet} free`;

    if (alloc.state === 'overbooked') {
      cellTone =
        'bg-rose-950/60 border-rose-500/60 text-rose-200 hover:bg-rose-950/80';
      barTone = 'bg-rose-500';
      labelText = `SHORT -${alloc.shortageUnits}`;
    } else if (alloc.state === 'tight') {
      cellTone =
        'bg-amber-950/50 border-amber-500/50 text-amber-200 hover:bg-amber-950/75';
      barTone = 'bg-amber-400';
      labelText =
        alloc.availableUnits === 0
          ? `FULL ${alloc.committedUnits}/${alloc.usableFleet}`
          : `${alloc.committedUnits}/${alloc.usableFleet}`;
    } else if (alloc.state === 'booked') {
      cellTone =
        'bg-emerald-950/40 border-emerald-700/50 text-emerald-200 hover:bg-emerald-950/65';
      barTone = 'bg-emerald-400';
      labelText = `${alloc.committedUnits}/${alloc.usableFleet}`;
    }

    return (
      <button
        key={alloc.date}
        type="button"
        onClick={() => {
          onSelectDate(alloc.date);
          setSelectedCell({ inventoryId: alloc.item.id, date: alloc.date });
        }}
        title={`${alloc.item.name} on ${alloc.date}\nCommitted: ${alloc.committedUnits} / ${alloc.usableFleet} usable (${alloc.inMaintenance} in repair)\nClick to cross-reference quotes & assigned crew`}
        className={`relative h-11 w-full rounded-lg border px-1.5 py-1 flex flex-col justify-between text-left transition-all cursor-pointer ${cellTone} ${
          isSelectedCell
            ? 'ring-2 ring-amber-400 border-amber-400'
            : isFocusColumn
            ? 'ring-1 ring-amber-400/30'
            : ''
        }`}
      >
        <div className="flex items-center justify-between gap-1 w-full">
          <span className="text-[10px] font-mono tabular-nums font-bold leading-none truncate">
            {alloc.committedUnits > 0 ? labelText : '—'}
          </span>
          {alloc.shiftUnits > 0 && (
            <span
              className="text-[9px] font-mono tabular-nums text-neutral-300/90 leading-none shrink-0"
              title={`${alloc.shiftUnits} units staged across crew shifts`}
            >
              {alloc.shiftAssignments.length}c
            </span>
          )}
        </div>

        <div className="w-full h-1.5 rounded-full bg-neutral-900 overflow-hidden">
          {alloc.committedUnits > 0 && (
            <div
              className={`h-full rounded-full transition-all ${barTone}`}
              style={{ width: `${fillPct}%` }}
            />
          )}
        </div>

        <div className="text-[9px] font-mono tabular-nums leading-none opacity-75 truncate">
          {alloc.committedUnits > 0
            ? `${alloc.availableUnits >= 0 ? `${alloc.availableUnits} left` : `${alloc.committedUnits} req`}`
            : `${alloc.usableFleet} avail`}
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Workspace Control Bar */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-neutral-800">
          <div>
            <h2 className="text-base font-bold text-white tracking-tight">
              Resource &amp; Equipment Booking Timeline
            </h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              Cross-reference fleet availability, quote holds, and crew shift staging across event dates
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mode Switcher */}
            <div className="flex items-center gap-1 p-1 bg-neutral-950 border border-neutral-800 rounded-lg">
              <button
                type="button"
                onClick={() => setViewMode('matrix')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === 'matrix'
                    ? 'bg-amber-400 text-neutral-950'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                Multi-Day Matrix
              </button>
              <button
                type="button"
                onClick={() => setViewMode('day')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === 'day'
                    ? 'bg-amber-400 text-neutral-950'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                Day Crew + Gear Sync ({selectedDate.slice(5)})
              </button>
            </div>

            {viewMode === 'matrix' && (
              <div className="flex items-center gap-1 p-1 bg-neutral-950 border border-neutral-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setHorizonDays(7)}
                  className={`px-2.5 py-1 text-xs font-mono rounded transition-colors cursor-pointer ${
                    horizonDays === 7
                      ? 'bg-neutral-800 text-amber-400 font-bold'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  7D
                </button>
                <button
                  type="button"
                  onClick={() => setHorizonDays(14)}
                  className={`px-2.5 py-1 text-xs font-mono rounded transition-colors cursor-pointer ${
                    horizonDays === 14
                      ? 'bg-neutral-800 text-amber-400 font-bold'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  14D
                </button>
              </div>
            )}

            {/* Date Window Navigator */}
            <div className="flex items-center gap-1 bg-neutral-950 border border-neutral-800 rounded-lg p-1">
              <button
                type="button"
                onClick={() => handleShiftWindow(viewMode === 'day' ? -1 : -horizonDays)}
                title={viewMode === 'day' ? 'Previous day' : `Previous ${horizonDays} days`}
                className="p-1.5 text-neutral-400 hover:text-white rounded hover:bg-neutral-800 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-1.5 px-2 text-xs font-mono font-bold text-white whitespace-nowrap">
                <Calendar className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  {viewMode === 'day'
                    ? selectedDate
                    : `${windowDates[0].slice(5)} to ${windowDates[windowDates.length - 1].slice(5)}`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleShiftWindow(viewMode === 'day' ? 1 : horizonDays)}
                title={viewMode === 'day' ? 'Next day' : `Next ${horizonDays} days`}
                className="p-1.5 text-neutral-400 hover:text-white rounded hover:bg-neutral-800 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onInspectHourlyTimeline(selectedDate)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              <span>Crew Hours ({selectedDate.slice(5)})</span>
            </button>
          </div>
        </div>

        {/* Window KPI Strip (Tabular Numerals, Hairline Separated) */}
        <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-neutral-800 bg-neutral-950/70 border border-neutral-800 rounded-lg">
          <div className="p-3">
            <div className="text-[11px] text-neutral-400">Active Shows in Window</div>
            <div className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">
              {windowStats.activeShowsCount}
            </div>
          </div>
          <div className="p-3">
            <div className="text-[11px] text-neutral-400">Crew Shifts Scheduled</div>
            <div className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">
              {windowStats.crewShiftsCount}
            </div>
          </div>
          <div className="p-3">
            <div className="text-[11px] text-neutral-400">
              Gear Units on {selectedDate.slice(5)}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-amber-400 mt-0.5">
              {windowStats.peakBookedUnitsOnFocusDate}
            </div>
          </div>
          <div className="p-3">
            <div className="text-[11px] text-neutral-400">Equipment Shortages</div>
            <div
              className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                windowStats.shortageCells > 0 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {windowStats.shortageCells > 0
                ? `${windowStats.shortageCells} Overbooked`
                : '0 Overbooked'}
            </div>
          </div>
          <div className="p-3">
            <div className="text-[11px] text-neutral-400">Gear Without Crew Assigned</div>
            <div
              className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                windowStats.staffingGaps > 0 ? 'text-amber-300' : 'text-emerald-400'
              }`}
            >
              {windowStats.staffingGaps > 0
                ? `${windowStats.staffingGaps} Event-Days`
                : 'Fully Staffed'}
            </div>
          </div>
        </div>

        {/* Search, Category, Quick Dates & Booking Scope Filters */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search gear, SKU, event, or technician..."
                className="w-full pl-8 pr-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value as 'All' | InventoryCategory)}
              className="px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-neutral-200 focus:outline-none focus:border-amber-400"
            >
              {INVENTORY_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'All' ? 'All Equipment Categories' : cat}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 bg-neutral-950 border border-neutral-800 rounded-lg p-1">
              <button
                type="button"
                onClick={() => setBookingFilter('booked')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  bookingFilter === 'booked'
                    ? 'bg-neutral-800 text-amber-400 font-semibold'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                Active Bookings
              </button>
              <button
                type="button"
                onClick={() => setBookingFilter('alerts')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  bookingFilter === 'alerts'
                    ? 'bg-rose-950 text-rose-300 font-semibold'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                Tight / Shortages
              </button>
              <button
                type="button"
                onClick={() => setBookingFilter('all')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  bookingFilter === 'all'
                    ? 'bg-neutral-800 text-white font-semibold'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                All Fleet ({inventory.length})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-neutral-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includePendingHolds}
                onChange={(e) => setIncludePendingHolds(e.target.checked)}
                className="rounded border-neutral-700 bg-neutral-950 text-amber-400 focus:ring-amber-400"
              />
              <span>Include Sent/Draft Quote Holds</span>
            </label>

            {keyProductionDates.length > 0 && (
              <div className="flex items-center gap-1 overflow-x-auto">
                <span className="text-[11px] text-neutral-500 mr-1">Show Dates:</span>
                {keyProductionDates.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleJumpToDate(d)}
                    className={`px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors cursor-pointer whitespace-nowrap ${
                      selectedDate === d
                        ? 'bg-amber-400 text-neutral-950 border-amber-400 font-bold'
                        : 'bg-neutral-950 text-neutral-400 border-neutral-800 hover:text-white'
                    }`}
                  >
                    {d.slice(5)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* VIEW MODE 1: MULTI-DAY RESOURCE MATRIX */}
      {viewMode === 'matrix' && (
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <div className={horizonDays === 14 ? 'min-w-[1200px]' : 'min-w-[880px]'}>
              {/* Synchronized Date & Staff Coverage Header */}
              <div
                className="grid items-stretch border-b border-neutral-800 bg-neutral-950/80"
                style={{
                  gridTemplateColumns: `250px repeat(${windowDates.length}, minmax(0, 1fr))`,
                }}
              >
                <div className="p-3 border-r border-neutral-800 flex flex-col justify-between">
                  <div className="text-xs font-bold text-white">Equipment / Fleet Cap</div>
                  <div className="text-[11px] text-neutral-400 mt-0.5">
                    Click any date or cell to inspect crew &amp; quotes
                  </div>
                </div>

                {windowDates.map((dateStr) => {
                  const { weekday, monthDay } = formatShortDayLabel(dateStr);
                  const covs = coverageByDate.get(dateStr) || [];
                  const dayShiftCount = covs.reduce((sum, c) => sum + c.shifts.length, 0);
                  const dayShowsCount = covs.filter((c) => !!c.quote).length;
                  const hasGap = covs.some((c) => c.hasStaffingGap);
                  const hasShortage = matrixRows.some(
                    (r) => r.cellsByDate.get(dateStr)?.state === 'overbooked'
                  );
                  const isFocused = dateStr === selectedDate;

                  return (
                    <button
                      key={dateStr}
                      type="button"
                      onClick={() => {
                        onSelectDate(dateStr);
                        setSelectedCell(null);
                      }}
                      className={`p-2 border-r border-neutral-800/80 last:border-r-0 text-left transition-colors cursor-pointer ${
                        isFocused
                          ? 'bg-amber-400/10'
                          : 'hover:bg-neutral-800/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-xs font-mono tabular-nums font-bold ${
                            isFocused ? 'text-amber-400' : 'text-white'
                          }`}
                        >
                          {weekday} {monthDay}
                        </span>
                        {hasShortage ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        ) : hasGap ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        ) : null}
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-neutral-400 mt-1 truncate">
                        {dayShowsCount} show{dayShowsCount === 1 ? '' : 's'} · {dayShiftCount} crew
                      </div>
                      {hasGap && (
                        <div className="text-[9px] font-mono text-amber-300 mt-0.5 truncate">
                          Unstaffed gear
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Matrix Equipment Rows */}
              <div className="divide-y divide-neutral-800/70 max-h-[500px] overflow-y-auto">
                {filteredRows.map(({ item, cellsByDate }) => {
                  const usable = Math.max(0, item.totalQuantity - (item.inRepairQuantity || 0));
                  return (
                    <div
                      key={item.id}
                      className="grid items-center hover:bg-neutral-800/20 transition-colors"
                      style={{
                        gridTemplateColumns: `250px repeat(${windowDates.length}, minmax(0, 1fr))`,
                      }}
                    >
                      {/* Equipment Info Column */}
                      <div className="p-2.5 pr-3 border-r border-neutral-800/80 min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {item.name}
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] text-neutral-400 font-mono tabular-nums mt-0.5 truncate">
                          <span>{item.sku}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-neutral-300">
                            {usable}/{item.totalQuantity} cap
                          </span>
                        </div>
                        {(item.inRepairQuantity || 0) > 0 && (
                          <div className="text-[10px] font-mono text-amber-300 flex items-center gap-1 mt-0.5">
                            <Wrench className="w-2.5 h-2.5" />
                            <span>{item.inRepairQuantity} in maintenance</span>
                          </div>
                        )}
                      </div>

                      {/* Date Allocation Cells */}
                      {windowDates.map((dateStr) => {
                        const alloc = cellsByDate.get(dateStr)!;
                        return (
                          <div
                            key={dateStr}
                            className="p-1.5 border-r border-neutral-800/40 last:border-r-0"
                          >
                            {renderAllocationCell(alloc)}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}

                {filteredRows.length === 0 && (
                  <div className="py-12 px-4 text-center space-y-2">
                    <Package className="w-8 h-8 text-neutral-600 mx-auto" />
                    <p className="text-sm font-semibold text-neutral-300">
                      No equipment matches the current timeline filters
                    </p>
                    <p className="text-xs text-neutral-500">
                      Try switching to &quot;All Fleet&quot; or adjusting the date window / search query.
                    </p>
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="mt-1 px-3 py-1.5 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-amber-400 rounded-lg transition-colors cursor-pointer"
                    >
                      Show All Fleet Equipment
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Legend */}
          <div className="px-4 py-2.5 border-t border-neutral-800 bg-neutral-950/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-400">
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500/70 inline-block" />
                <span>Booked within capacity</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-400/80 inline-block" />
                <span>High utilization (&ge;80% or Full)</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-500/80 inline-block" />
                <span>Overbooked / Fleet shortage</span>
              </span>
              <span className="font-mono text-neutral-500">
                Nc = crew shifts with gear staged
              </span>
            </div>
            <span className="font-mono tabular-nums text-neutral-400">
              Showing {filteredRows.length} of {inventory.length} fleet items
            </span>
          </div>
        </div>
      )}

      {/* VIEW MODE 2 OR FOCUSED CROSS-REFERENCE INSPECTOR */}
      {viewMode === 'day' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Productions & Assigned Crew on selectedDate */}
          <div className="lg:col-span-6 bg-neutral-900 border border-neutral-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Events &amp; Crew Coverage on {selectedDate}
                </h3>
                <p className="text-xs text-neutral-400">
                  Cross-check scheduled technicians against quote equipment holds
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onDispatchShiftForEvent({
                    date: selectedDate,
                    eventName: selectedDateCoverage[0]?.eventName || 'Production Call',
                    venue: selectedDateCoverage[0]?.venueName,
                  })
                }
                className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-neutral-950 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Dispatch Shift</span>
              </button>
            </div>

            {selectedDateCoverage.length > 0 ? (
              <div className="divide-y divide-neutral-800">
                {selectedDateCoverage.map((cov) => {
                  const range = cov.quote ? getQuoteActiveDateRange(cov.quote) : null;
                  return (
                    <div key={cov.key} className="py-3 first:pt-0 last:pb-0 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {cov.eventName}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-400 mt-0.5">
                            <span className="flex items-center gap-1">
                              <MapPin className="w-3 h-3 shrink-0" />
                              {cov.venueName}
                            </span>
                            {cov.quote && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-neutral-300">
                                  {cov.quote.quoteNumber} ({cov.quote.status})
                                </span>
                              </>
                            )}
                            {range && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {range.startDate} to {range.endDate}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0 font-mono tabular-nums text-[11px]">
                          <div className="text-amber-400 font-semibold">
                            {cov.quoteGearUnits} gear units held
                          </div>
                          <div className="text-neutral-400">
                            {cov.shifts.length} tech{cov.shifts.length === 1 ? '' : 's'} assigned
                          </div>
                        </div>
                      </div>

                      {cov.hasStaffingGap && (
                        <div className="p-2.5 bg-amber-950/40 border border-amber-500/40 rounded-lg flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 text-amber-200">
                            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                            <span>
                              Equipment reserved ({cov.quoteGearUnits} units) but no crew shifts booked on {selectedDate}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onDispatchShiftForEvent({
                                date: selectedDate,
                                eventName: cov.eventName,
                                venue: cov.venueName,
                              })
                            }
                            className="px-2.5 py-1 text-[11px] font-bold bg-amber-400 hover:bg-amber-300 text-neutral-950 rounded cursor-pointer shrink-0"
                          >
                            Assign Crew
                          </button>
                        </div>
                      )}

                      {cov.shifts.length > 0 && (
                        <div className="space-y-1.5 pl-1">
                          {cov.shifts.map((shift) => {
                            const stagedCount =
                              shift.assignedEquipment?.reduce((s, eq) => s + eq.quantity, 0) || 0;
                            return (
                              <div
                                key={shift.id}
                                className="flex items-center justify-between gap-2 p-2 bg-neutral-950/70 border border-neutral-800 rounded-lg text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-white truncate">
                                    {shift.staffName}
                                    <span className="text-neutral-400 font-normal ml-1.5">
                                      · {shift.role}
                                    </span>
                                  </div>
                                  <div className="text-[11px] font-mono tabular-nums text-neutral-400 mt-0.5">
                                    {shift.startTime}–{shift.endTime} ({shift.hours}h) · {shift.callType} · {shift.status}
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => onOpenGearModal(shift)}
                                  className="px-2.5 py-1 text-[11px] font-semibold bg-neutral-800 hover:bg-neutral-700 text-amber-300 border border-neutral-700 rounded transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                                >
                                  {stagedCount > 0 ? `Gear (${stagedCount})` : '+ Stage Gear'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-10 text-center space-y-2">
                <Users className="w-8 h-8 text-neutral-600 mx-auto" />
                <p className="text-xs font-semibold text-neutral-300">
                  No quotes or crew shifts scheduled on {selectedDate}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onDispatchShiftForEvent({
                      date: selectedDate,
                      eventName: quotes[0]?.eventName || 'General Production Call',
                      venue: quotes[0]?.venueName,
                    })
                  }
                  className="px-3 py-1.5 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-amber-400 rounded-lg cursor-pointer"
                >
                  Dispatch First Shift for {selectedDate}
                </button>
              </div>
            )}
          </div>

          {/* Right: Equipment Commitments on selectedDate */}
          <div className="lg:col-span-6 bg-neutral-900 border border-neutral-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Equipment Commitments on {selectedDate}
                </h3>
                <p className="text-xs text-neutral-400">
                  Fleet capacity vs quote holds and shift-staged gear
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-neutral-400">
                {filteredRows.length} items shown
              </span>
            </div>

            <div className="divide-y divide-neutral-800/70 max-h-[520px] overflow-y-auto">
              {filteredRows.map(({ item, focusAlloc }) => (
                <div
                  key={item.id}
                  onClick={() => setSelectedCell({ inventoryId: item.id, date: selectedDate })}
                  className="py-2.5 flex items-center justify-between gap-3 hover:bg-neutral-800/30 px-2 rounded-lg transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {item.name}
                    </div>
                    <div className="text-[11px] font-mono text-neutral-400 truncate mt-0.5">
                      {item.sku} · {item.category} · Bin {item.locationBin}
                    </div>
                    {(focusAlloc.quoteBookings.length > 0 || focusAlloc.shiftAssignments.length > 0) && (
                      <div className="text-[11px] text-neutral-300 mt-1 truncate">
                        {focusAlloc.quoteBookings.map((qb) => `${qb.quote.eventName} (x${qb.quantity})`).join(', ')}
                        {focusAlloc.quoteBookings.length > 0 && focusAlloc.shiftAssignments.length > 0 ? ' · ' : ''}
                        {focusAlloc.shiftAssignments.map((sa) => `${sa.shift.staffName} staged x${sa.quantity}`).join(', ')}
                      </div>
                    )}
                  </div>

                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <div
                      className={`text-xs font-bold ${
                        focusAlloc.state === 'overbooked'
                          ? 'text-rose-400'
                          : focusAlloc.state === 'tight'
                          ? 'text-amber-300'
                          : focusAlloc.state === 'booked'
                          ? 'text-emerald-400'
                          : 'text-neutral-400'
                      }`}
                    >
                      {focusAlloc.state === 'overbooked'
                        ? `SHORT -${focusAlloc.shortageUnits}`
                        : `${focusAlloc.committedUnits} / ${focusAlloc.usableFleet} booked`}
                    </div>
                    <div className="text-[10px] text-neutral-400">
                      {focusAlloc.availableUnits >= 0
                        ? `${focusAlloc.availableUnits} remaining`
                        : `${focusAlloc.usableFleet} usable total`}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* Matrix Cross-Reference Inspector Panel (shown below Matrix for selectedDate or selected cell) */
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-800 pb-3">
            <div>
              <h3 className="text-sm font-bold text-white">
                {inspectedAllocation
                  ? `${inspectedAllocation.item.name} · Cross-Reference for ${inspectedAllocation.date}`
                  : `Production & Crew Cross-Reference for ${selectedDate}`}
              </h3>
              <p className="text-xs text-neutral-400 mt-0.5">
                {inspectedAllocation
                  ? `${inspectedAllocation.item.sku} · Total Fleet: ${inspectedAllocation.totalFleet} · In Repair: ${inspectedAllocation.inMaintenance} · Usable: ${inspectedAllocation.usableFleet} · Committed: ${inspectedAllocation.committedUnits}`
                  : 'Compare equipment reservations with assigned technicians on this date'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {inspectedAllocation && (
                <button
                  type="button"
                  onClick={() => setSelectedCell(null)}
                  className="flex items-center gap-1 px-2.5 py-1.5 text-xs text-neutral-300 bg-neutral-800 hover:bg-neutral-700 rounded-lg transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Show Day Overview</span>
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  onDispatchShiftForEvent({
                    date: inspectedAllocation?.date || selectedDate,
                    eventName:
                      inspectedAllocation?.quoteBookings[0]?.quote.eventName ||
                      inspectedDateCoverage[0]?.eventName ||
                      'Production Call',
                    venue:
                      inspectedAllocation?.quoteBookings[0]?.quote.venueName ||
                      inspectedDateCoverage[0]?.venueName,
                  })
                }
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-neutral-950 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Dispatch Crew on {(inspectedAllocation?.date || selectedDate).slice(5)}</span>
              </button>
            </div>
          </div>

          {inspectedAllocation ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Equipment Bookings for Selected Item */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold text-neutral-300 flex items-center justify-between">
                  <span>Quote Holds &amp; Shift Staging</span>
                  <span
                    className={`font-mono tabular-nums ${
                      inspectedAllocation.state === 'overbooked'
                        ? 'text-rose-400'
                        : inspectedAllocation.state === 'tight'
                        ? 'text-amber-300'
                        : 'text-emerald-400'
                    }`}
                  >
                    {inspectedAllocation.shortageUnits > 0
                      ? `Short ${inspectedAllocation.shortageUnits} units`
                      : `${inspectedAllocation.availableUnits} units available`}
                  </span>
                </div>

                {inspectedAllocation.quoteBookings.length === 0 &&
                inspectedAllocation.shiftAssignments.length === 0 ? (
                  <div className="p-4 bg-neutral-950/60 border border-neutral-800 rounded-lg text-xs text-neutral-400">
                    No active quote holds or shift staging for this item on {inspectedAllocation.date}. All {inspectedAllocation.usableFleet} usable units are available.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {inspectedAllocation.quoteBookings.map(({ quote, quantity, isConfirmed }) => {
                      const range = getQuoteActiveDateRange(quote);
                      return (
                        <div
                          key={quote.id}
                          className="p-3 bg-neutral-950/70 border border-neutral-800 rounded-lg flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate">
                              {quote.eventName}
                            </div>
                            <div className="text-[11px] font-mono text-neutral-400 mt-0.5 truncate">
                              {quote.quoteNumber} · {isConfirmed ? 'Confirmed' : `${quote.status} Hold`} · {range.startDate} to {range.endDate}
                            </div>
                          </div>
                          <div className="font-mono tabular-nums font-bold text-amber-400 shrink-0">
                            x{quantity} units
                          </div>
                        </div>
                      );
                    })}

                    {inspectedAllocation.shiftAssignments.map(({ shift, equipment, quantity }) => (
                      <div
                        key={`${shift.id}-${equipment.id}`}
                        className="p-3 bg-neutral-950/70 border border-neutral-800 rounded-lg flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">
                            {shift.staffName} · {shift.role}
                          </div>
                          <div className="text-[11px] font-mono text-neutral-400 mt-0.5 truncate">
                            {shift.eventName} · {shift.startTime}–{shift.endTime} · {equipment.stagedStatus}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono tabular-nums font-bold text-emerald-400">
                            x{quantity} staged
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpenGearModal(shift)}
                            className="px-2 py-1 text-[11px] font-semibold bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded cursor-pointer"
                          >
                            Edit Gear
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Matching Staff Coverage on That Date */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold text-neutral-300 flex items-center justify-between">
                  <span>Crew Scheduled on {inspectedAllocation.date}</span>
                  <button
                    type="button"
                    onClick={() => onInspectHourlyTimeline(inspectedAllocation.date)}
                    className="text-amber-400 hover:underline font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <span>Open Hourly Staff View</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>

                {inspectedDateCoverage.length === 0 ? (
                  <div className="p-4 bg-neutral-950/60 border border-neutral-800 rounded-lg text-xs text-neutral-400">
                    No crew shifts or productions scheduled on {inspectedAllocation.date}.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {inspectedDateCoverage.map((cov) => (
                      <div
                        key={cov.key}
                        className="p-3 bg-neutral-950/70 border border-neutral-800 rounded-lg space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-semibold text-white truncate">{cov.eventName}</div>
                          <span className="text-[11px] font-mono tabular-nums text-neutral-400 shrink-0">
                            {cov.shifts.length} tech{cov.shifts.length === 1 ? '' : 's'}
                          </span>
                        </div>
                        {cov.shifts.length === 0 ? (
                          <div className="flex items-center justify-between gap-2 text-[11px] text-amber-300">
                            <span>No technicians dispatched yet for this date</span>
                            <button
                              type="button"
                              onClick={() =>
                                onDispatchShiftForEvent({
                                  date: inspectedAllocation.date,
                                  eventName: cov.eventName,
                                  venue: cov.venueName,
                                })
                              }
                              className="px-2 py-1 bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold rounded cursor-pointer"
                            >
                              Assign Crew
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {cov.shifts.map((s) => (
                              <div
                                key={s.id}
                                className="flex items-center justify-between gap-2 text-[11px] text-neutral-300"
                              >
                                <span className="truncate">
                                  <strong className="text-white">{s.staffName}</strong> · {s.role} ({s.startTime}–{s.endTime})
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onOpenGearModal(s)}
                                  className="text-amber-400 hover:underline font-mono shrink-0 cursor-pointer"
                                >
                                  Stage Gear →
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {inspectedDateCoverage.length === 0 ? (
                <div className="col-span-full py-6 text-center text-xs text-neutral-400">
                  No active quotes or crew shifts on {selectedDate}. Select another highlighted date above or dispatch a shift.
                </div>
              ) : (
                inspectedDateCoverage.map((cov) => (
                  <div
                    key={cov.key}
                    className="p-3 bg-neutral-950/70 border border-neutral-800 rounded-lg space-y-2 text-xs flex flex-col justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-white truncate">{cov.eventName}</div>
                        {cov.hasStaffingGap ? (
                          <span className="text-[10px] font-mono text-amber-300 shrink-0">
                            Needs Crew
                          </span>
                        ) : (
                          <span className="text-[10px] font-mono text-emerald-400 shrink-0">
                            {cov.shifts.length} Crew
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-neutral-400 truncate">
                        {cov.venueName}
                        {cov.quote ? ` · ${cov.quote.quoteNumber}` : ''}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-neutral-300">
                        {cov.quoteGearUnits} gear units held · {cov.shiftStagedUnits} staged on shifts
                      </div>
                    </div>

                    <div className="pt-2 border-t border-neutral-800 flex items-center justify-between gap-2">
                      {cov.shifts[0] ? (
                        <button
                          type="button"
                          onClick={() => onOpenGearModal(cov.shifts[0])}
                          className="text-[11px] font-semibold text-amber-400 hover:underline cursor-pointer"
                        >
                          Manage Shift Gear ({cov.shifts[0].staffName})
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onDispatchShiftForEvent({
                              date: selectedDate,
                              eventName: cov.eventName,
                              venue: cov.venueName,
                            })
                          }
                          className="text-[11px] font-semibold text-amber-400 hover:underline cursor-pointer"
                        >
                          + Dispatch Crew for Show
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setViewMode('day')}
                        className="text-[11px] text-neutral-400 hover:text-white cursor-pointer"
                      >
                        Full Day View →
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
