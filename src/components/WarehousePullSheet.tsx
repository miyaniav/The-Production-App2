import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { ClientQuote, InventoryItem, MaintenanceRecord } from '../types';
import { QRCodeScannerModal } from './QRCodeScannerModal';
import { exportToCSV, getCsvDateStamp } from '../utils/csvExport';
import {
  ClipboardCheck,
  CheckCircle2,
  Scan,
  Printer,
  Package,
  Layers,
  Check,
  AlertTriangle,
  Wrench,
  X,
  ShieldAlert,
  Download,
  RotateCcw,
  Search,
  Minus,
  Plus,
  Zap,
  Weight,
  Truck,
} from 'lucide-react';

interface ScanBannerState {
  type: 'success' | 'warning' | 'info';
  message: string;
}

type PullFilterMode = 'all' | 'pending' | 'loaded' | 'conflicts';

export const WarehousePullSheet: React.FC = () => {
  const {
    quotes,
    inventory,
    maintenanceRecords,
    selectedQuoteForPull,
    setSelectedQuoteForPull,
    updatePulledGearCount,
    setActiveTab,
    settings,
  } = useApp();

  const approvedQuotes = useMemo(
    () => quotes.filter((q) => q.status === 'Approved' || q.status === 'Completed'),
    [quotes]
  );

  const activeQuote: ClientQuote | undefined = useMemo(() => {
    if (selectedQuoteForPull) {
      return quotes.find((q) => q.id === selectedQuoteForPull.id) || selectedQuoteForPull;
    }
    return approvedQuotes[0];
  }, [quotes, selectedQuoteForPull, approvedQuotes]);

  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scanBanner, setScanBanner] = useState<ScanBannerState | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<PullFilterMode>('all');
  const [confirmReset, setConfirmReset] = useState(false);
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);

  const [selectedConflictTicket, setSelectedConflictTicket] = useState<{
    itemName: string;
    sku: string;
    bin: string;
    ticket: MaintenanceRecord | null;
    inRepairCount: number;
    availableCount: number;
    requestedCount: number;
  } | null>(null);

  if (!activeQuote) {
    return (
      <div className="p-12 text-center text-neutral-400 bg-neutral-900 border border-neutral-800 rounded-2xl">
        <ClipboardCheck className="w-12 h-12 mx-auto mb-3 text-neutral-600" />
        <h3 className="text-base font-bold text-white">No Booked Shows for Warehouse Staging</h3>
        <p className="text-xs text-neutral-500 mt-1">
          Approve a client quote to generate an automated warehouse pick list.
        </p>
      </div>
    );
  }

  // Calculate readiness %, weight, and power draw
  const totalRequired = activeQuote.equipmentItems.reduce((sum, item) => sum + item.quantity, 0);
  const totalScanned = activeQuote.equipmentItems.reduce((sum, item) => {
    const pulled = activeQuote.pulledGearStatus?.[item.inventoryId] || 0;
    return sum + Math.min(item.quantity, Math.max(0, pulled));
  }, 0);

  const readinessPercent = totalRequired > 0 ? Math.round((totalScanned / totalRequired) * 100) : 0;
  const isTruckFullyStaged = totalRequired > 0 && totalScanned >= totalRequired;

  const { totalWeightLbs, stagedWeightLbs, totalPowerWatts } = activeQuote.equipmentItems.reduce(
    (acc, item) => {
      const inv = inventory.find((i) => i.id === item.inventoryId);
      const pulled = Math.min(item.quantity, Math.max(0, activeQuote.pulledGearStatus?.[item.inventoryId] || 0));
      const unitWeight = inv?.weightLbs || 0;
      const unitWatts = inv?.powerWatts || 0;
      acc.totalWeightLbs += unitWeight * item.quantity;
      acc.stagedWeightLbs += unitWeight * pulled;
      acc.totalPowerWatts += unitWatts * item.quantity;
      return acc;
    },
    { totalWeightLbs: 0, stagedWeightLbs: 0, totalPowerWatts: 0 }
  );

  const estimatedAmps120v = (totalPowerWatts / 120).toFixed(1);

  const isConflictLine = (inventoryId: string) => {
    const inv = inventory.find((i) => i.id === inventoryId);
    const hasTickets = maintenanceRecords.some(
      (m) =>
        m.inventoryItemId === inventoryId &&
        (m.status === 'In Progress' || m.status === 'Scheduled')
    );
    return (
      (inv?.inRepairQuantity ?? 0) > 0 ||
      inv?.status === 'In Maintenance' ||
      inv?.status === 'Decommissioned' ||
      hasTickets
    );
  };

  const conflictItems = activeQuote.equipmentItems.filter((item) => isConflictLine(item.inventoryId));
  const pendingCount = activeQuote.equipmentItems.filter((item) => {
    const pulled = activeQuote.pulledGearStatus?.[item.inventoryId] || 0;
    return pulled < item.quantity;
  }).length;
  const loadedCount = activeQuote.equipmentItems.length - pendingCount;

  const filteredEquipment = activeQuote.equipmentItems.filter((item) => {
    const inv = inventory.find((i) => i.id === item.inventoryId);
    const current = activeQuote.pulledGearStatus?.[item.inventoryId] || 0;
    const isComplete = current >= item.quantity;
    const hasConflict = isConflictLine(item.inventoryId);

    if (filterMode === 'pending' && isComplete) return false;
    if (filterMode === 'loaded' && !isComplete) return false;
    if (filterMode === 'conflicts' && !hasConflict) return false;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      (inv?.sku || '').toLowerCase().includes(q) ||
      (inv?.barcode || '').toLowerCase().includes(q) ||
      (inv?.locationBin || '').toLowerCase().includes(q)
    );
  });

  const handleSetCount = async (inventoryId: string, nextVal: number, max: number) => {
    const clamped = Math.max(0, Math.min(max, nextVal));
    await updatePulledGearCount(activeQuote.id, inventoryId, clamped);
  };

  const handleMarkAllPulled = async () => {
    setIsBulkUpdating(true);
    try {
      for (const item of activeQuote.equipmentItems) {
        const current = activeQuote.pulledGearStatus?.[item.inventoryId] || 0;
        if (current < item.quantity) {
          await updatePulledGearCount(activeQuote.id, item.inventoryId, item.quantity);
        }
      }
      setScanBanner({
        type: 'success',
        message: `All ${totalRequired} required cases marked staged on truck for ${activeQuote.quoteNumber}.`,
      });
    } finally {
      setIsBulkUpdating(false);
    }
  };

  const handleResetPullCounts = async () => {
    setIsBulkUpdating(true);
    setConfirmReset(false);
    try {
      for (const item of activeQuote.equipmentItems) {
        const current = activeQuote.pulledGearStatus?.[item.inventoryId] || 0;
        if (current > 0) {
          await updatePulledGearCount(activeQuote.id, item.inventoryId, 0);
        }
      }
      setScanBanner({
        type: 'info',
        message: `Cleared all staged counts for ${activeQuote.quoteNumber}. Ready for fresh dock scan.`,
      });
    } finally {
      setIsBulkUpdating(false);
    }
  };

  const handleBarcodeMatch = async (scannedItem: InventoryItem, scannedCode: string) => {
    setIsScannerOpen(false);
    const quoteLine = activeQuote.equipmentItems.find(
      (line) => line.inventoryId === scannedItem.id
    );

    if (!quoteLine) {
      setScanBanner({
        type: 'warning',
        message: `Scanned "${scannedItem.name}" (${scannedCode}), which is NOT on ${activeQuote.quoteNumber}'s pull sheet.`,
      });
      return;
    }

    const currentCount = activeQuote.pulledGearStatus?.[quoteLine.inventoryId] || 0;
    if (currentCount >= quoteLine.quantity) {
      setScanBanner({
        type: 'info',
        message: `All ${quoteLine.quantity} required units of "${quoteLine.name}" are already verified on truck.`,
      });
      return;
    }

    const nextCount = currentCount + 1;
    await updatePulledGearCount(activeQuote.id, quoteLine.inventoryId, nextCount);

    const hasConflict = isConflictLine(quoteLine.inventoryId);
    setScanBanner({
      type: hasConflict ? 'warning' : 'success',
      message: hasConflict
        ? `Scanned "${quoteLine.name}" (${nextCount}/${quoteLine.quantity} staged). Verify unit serial is NOT tagged in maintenance bay.`
        : `Verified "${quoteLine.name}" (${nextCount}/${quoteLine.quantity} staged on truck).`,
    });
  };

  const handleExportCsv = () => {
    const headers = [
      'Quote Number',
      'Event Name',
      'Venue',
      'Load-In Date',
      'SKU',
      'Barcode',
      'Equipment Name',
      'Category',
      'Warehouse Bin',
      'Required Qty',
      'Staged Qty',
      'Remaining Qty',
      'Status',
      'Conflict / Repair Qty',
      'Unit Weight (lbs)',
      'Unit Power (W)',
    ];

    const rows = activeQuote.equipmentItems.map((item) => {
      const inv = inventory.find((i) => i.id === item.inventoryId);
      const pulled = Math.min(item.quantity, Math.max(0, activeQuote.pulledGearStatus?.[item.inventoryId] || 0));
      const remaining = Math.max(0, item.quantity - pulled);
      const inRepair = inv?.inRepairQuantity ?? (inv?.status === 'In Maintenance' ? 1 : 0);
      return [
        activeQuote.quoteNumber,
        activeQuote.eventName,
        activeQuote.venueName,
        activeQuote.loadInDate,
        inv?.sku || '',
        inv?.barcode || '',
        item.name,
        item.category,
        inv?.locationBin || 'Warehouse',
        item.quantity,
        pulled,
        remaining,
        remaining === 0 ? 'Verified on Truck' : 'Pending Scan',
        inRepair,
        inv?.weightLbs || 0,
        inv?.powerWatts || 0,
      ];
    });

    exportToCSV(
      `${activeQuote.quoteNumber}-warehouse-pull-sheet-${getCsvDateStamp()}.csv`,
      headers,
      rows
    );
  };

  return (
    <div className="space-y-6">
      {/* Print-Only Formal Warehouse Pull Sheet Header */}
      <div className="hidden print:block border-b-2 border-neutral-800 pb-4 mb-4">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-bold text-black uppercase tracking-tight">
              {settings.companyName} — Truck Pull & Load Manifest
            </h1>
            <p className="text-xs text-neutral-700 mt-0.5">
              {settings.address} · {settings.phone} · {settings.email}
            </p>
          </div>
          <div className="text-right text-xs">
            <div className="font-mono font-bold text-black">{activeQuote.quoteNumber}</div>
            <div>Printed: {new Date().toLocaleDateString()}</div>
          </div>
        </div>
      </div>

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            Warehouse Staging & Truck Pull Sheet
          </h1>
          <p className="text-xs text-neutral-400 mt-1">
            Loading dock checklist with barcode verification, truck weight/power totals, and maintenance conflict checks
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Select Quote Dropdown */}
          <select
            value={activeQuote.id}
            onChange={(e) => {
              const q = quotes.find((item) => item.id === e.target.value);
              if (q) {
                setSelectedQuoteForPull(q);
                setScanBanner(null);
                setConfirmReset(false);
              }
            }}
            className="px-3 py-2 bg-neutral-900 border border-neutral-800 rounded-lg text-xs font-semibold text-white focus:outline-none focus:border-amber-400"
          >
            {approvedQuotes.map((q) => (
              <option key={q.id} value={q.id}>
                {q.quoteNumber} - {q.eventName}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setIsScannerOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold bg-amber-400 hover:bg-amber-300 text-neutral-950 rounded-lg transition-colors cursor-pointer"
          >
            <Scan className="w-3.5 h-3.5" />
            <span>Scan Case Barcode</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-200 hover:text-white bg-neutral-800 hover:bg-neutral-700 rounded-lg transition-colors cursor-pointer"
            title="Export Pull Sheet as CSV"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden md:inline">CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="p-2 text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-700 rounded-lg transition-colors cursor-pointer"
            title="Print Pull Sheet"
          >
            <Printer className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Live Scan Feedback Banner */}
      {scanBanner && (
        <div
          className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs print:hidden ${
            scanBanner.type === 'success'
              ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-200'
              : scanBanner.type === 'warning'
              ? 'bg-amber-950/50 border-amber-600/60 text-amber-200'
              : 'bg-neutral-900 border-neutral-700 text-neutral-200'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {scanBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : scanBanner.type === 'warning' ? (
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <Package className="w-4 h-4 text-neutral-400 shrink-0" />
            )}
            <span>{scanBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setScanBanner(null)}
            className="text-neutral-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Production Details & Truck Load Summary Card */}
      <div className="p-5 bg-neutral-900 border border-neutral-800 rounded-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono text-amber-400">{activeQuote.quoteNumber}</span>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                  isTruckFullyStaged
                    ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700/70'
                    : 'bg-neutral-950 text-neutral-300 border-neutral-800'
                }`}
              >
                {isTruckFullyStaged ? 'TRUCK STAGED & VERIFIED' : 'STAGING IN PROGRESS'}
              </span>
            </div>
            <h2 className="text-base font-bold text-white mt-0.5">{activeQuote.eventName}</h2>
            <div className="text-xs text-neutral-400 mt-1">
              Venue: {activeQuote.venueName}
              {activeQuote.venueAddress ? ` (${activeQuote.venueAddress})` : ''} · Load-in:{' '}
              {activeQuote.loadInDate} · Show: {activeQuote.showStartDate} – {activeQuote.showEndDate} · Strike:{' '}
              {activeQuote.strikeDate}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {confirmReset ? (
              <div className="flex items-center gap-1.5 bg-neutral-950 border border-rose-500/40 rounded-lg px-2 py-1">
                <span className="text-[11px] text-rose-300 font-medium">Reset all counts?</span>
                <button
                  type="button"
                  disabled={isBulkUpdating}
                  onClick={handleResetPullCounts}
                  className="px-2 py-1 text-[11px] font-bold bg-rose-600 hover:bg-rose-500 text-white rounded cursor-pointer disabled:opacity-50"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2 py-1 text-[11px] text-neutral-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              totalScanned > 0 && (
                <button
                  type="button"
                  disabled={isBulkUpdating}
                  onClick={() => setConfirmReset(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-neutral-950 hover:bg-neutral-800 text-neutral-300 rounded-lg border border-neutral-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Counts</span>
                </button>
              )
            )}

            <button
              type="button"
              disabled={isTruckFullyStaged || isBulkUpdating}
              onClick={handleMarkAllPulled}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-emerald-400 rounded-lg border border-neutral-700 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{isTruckFullyStaged ? 'All Cases Loaded' : 'Mark All Cases Pulled'}</span>
            </button>
          </div>
        </div>

        {/* Readiness Bar */}
        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="text-neutral-400">Truck Load Preparation:</span>
            <span className="font-mono font-bold text-white tabular-nums">
              {totalScanned} of {totalRequired} units staged ({readinessPercent}%)
            </span>
          </div>
          <div className="w-full bg-neutral-950 h-2.5 rounded-full overflow-hidden border border-neutral-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                readinessPercent === 100 ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
              style={{ width: `${readinessPercent}%` }}
            />
          </div>
        </div>

        {/* Truck Manifest Metrics Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="p-3 bg-neutral-950 border border-neutral-800/80 rounded-lg flex items-center gap-2.5">
            <Truck className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase text-neutral-500">Line Items</div>
              <div className="text-xs font-bold text-white tabular-nums">
                {loadedCount} / {activeQuote.equipmentItems.length} complete
              </div>
            </div>
          </div>

          <div className="p-3 bg-neutral-950 border border-neutral-800/80 rounded-lg flex items-center gap-2.5">
            <Weight className="w-4 h-4 text-sky-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase text-neutral-500">Est. Pack Weight</div>
              <div className="text-xs font-bold text-white tabular-nums truncate">
                {stagedWeightLbs.toLocaleString()} / {totalWeightLbs.toLocaleString()} lbs
              </div>
            </div>
          </div>

          <div className="p-3 bg-neutral-950 border border-neutral-800/80 rounded-lg flex items-center gap-2.5">
            <Zap className="w-4 h-4 text-yellow-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase text-neutral-500">Total Show Power</div>
              <div className="text-xs font-bold text-white tabular-nums truncate">
                {totalPowerWatts.toLocaleString()} W (~{estimatedAmps120v}A)
              </div>
            </div>
          </div>

          <div className="p-3 bg-neutral-950 border border-neutral-800/80 rounded-lg flex items-center gap-2.5">
            <Layers className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase text-neutral-500">Bay Conflicts</div>
              <div
                className={`text-xs font-bold tabular-nums ${
                  conflictItems.length > 0 ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {conflictItems.length === 0 ? '0 Conflicts' : `${conflictItems.length} Flagged`}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Maintenance Conflict Alert Banner (if any conflict items exist) */}
      {conflictItems.length > 0 && (
        <div className="p-4 bg-amber-950/40 border border-amber-600/50 rounded-xl flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs">
            <h4 className="font-bold text-amber-300">
              Maintenance Cross-Reference Alert ({conflictItems.length} line item
              {conflictItems.length > 1 ? 's' : ''} affected)
            </h4>
            <p className="text-neutral-300 mt-0.5 leading-relaxed">
              Certain gear on this manifest currently has units in the repair bay or scheduled for safety inspection.
              Inspect the <strong className="text-white">Maintenance Conflicts</strong> column below to confirm quarantine road cases are not loaded onto the truck.
            </p>
          </div>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Filter by gear name, SKU, barcode, or bin..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-2 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
          />
        </div>

        <div className="flex items-center gap-1 bg-neutral-900 border border-neutral-800 rounded-lg p-1 text-xs">
          {(
            [
              { id: 'all', label: `All (${activeQuote.equipmentItems.length})` },
              { id: 'pending', label: `Pending (${pendingCount})` },
              { id: 'loaded', label: `Loaded (${loadedCount})` },
              { id: 'conflicts', label: `Conflicts (${conflictItems.length})` },
            ] as { id: PullFilterMode; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                filterMode === tab.id
                  ? 'bg-neutral-800 text-amber-400'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Equipment Checklist Table */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-950/70 border-b border-neutral-800 text-neutral-400 font-semibold uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Required Equipment</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Maintenance Conflicts</th>
                <th className="py-3 px-4 text-center">Required Qty</th>
                <th className="py-3 px-4 text-center">Staged / Scanned</th>
                <th className="py-3 px-4 text-center">Verification Status</th>
                <th className="py-3 px-4 text-right print:hidden">Dock Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/70 text-neutral-200">
              {filteredEquipment.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-neutral-500">
                    No equipment lines match the current filter criteria.
                  </td>
                </tr>
              ) : (
                filteredEquipment.map((item) => {
                  const currentCount = Math.min(
                    item.quantity,
                    Math.max(0, activeQuote.pulledGearStatus?.[item.inventoryId] || 0)
                  );
                  const isComplete = currentCount >= item.quantity;

                  const invItem = inventory.find((i) => i.id === item.inventoryId);
                  const activeTickets = maintenanceRecords.filter(
                    (m) =>
                      m.inventoryItemId === item.inventoryId &&
                      (m.status === 'In Progress' || m.status === 'Scheduled')
                  );

                  const inRepairCount =
                    invItem?.inRepairQuantity ||
                    (invItem?.status === 'In Maintenance' ? 1 : 0);
                  const hasMaintenanceUnits = inRepairCount > 0 || activeTickets.length > 0;
                  const hasShortage = invItem ? item.quantity > invItem.availableQuantity : false;

                  const openConflictDetail = () => {
                    setSelectedConflictTicket({
                      itemName: invItem?.name || item.name,
                      sku: invItem?.sku || 'N/A',
                      bin: invItem?.locationBin || 'Warehouse',
                      ticket: activeTickets[0] || null,
                      inRepairCount,
                      availableCount: invItem?.availableQuantity ?? item.quantity,
                      requestedCount: item.quantity,
                    });
                  };

                  return (
                    <tr key={item.id} className="hover:bg-neutral-800/30 transition-colors">
                      {/* Equipment Description */}
                      <td className="py-3.5 px-4 font-semibold text-white max-w-xs">
                        <div className="truncate">{item.name}</div>
                        <div className="text-[11px] font-mono text-neutral-400">
                          {invItem?.sku || 'CUSTOM'} · Bin: {invItem?.locationBin || 'Warehouse'}
                          {invItem?.barcode ? ` · ${invItem.barcode}` : ''}
                        </div>
                        {(invItem?.weightLbs || invItem?.powerWatts) ? (
                          <div className="text-[10px] font-mono text-neutral-500 mt-0.5">
                            {invItem?.weightLbs ? `${invItem.weightLbs * item.quantity} lbs total` : ''}
                            {invItem?.weightLbs && invItem?.powerWatts ? ' · ' : ''}
                            {invItem?.powerWatts ? `${invItem.powerWatts * item.quantity} W` : ''}
                          </div>
                        ) : null}
                      </td>

                      {/* Category */}
                      <td className="py-3.5 px-4 text-neutral-400 whitespace-nowrap">
                        {item.category}
                      </td>

                      {/* Conflicts Column */}
                      <td className="py-3.5 px-4 max-w-xs">
                        {hasShortage && hasMaintenanceUnits ? (
                          <div className="space-y-1">
                            <button
                              type="button"
                              onClick={openConflictDetail}
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono bg-rose-950 text-rose-300 border border-rose-800/80 font-semibold hover:bg-rose-900 transition-colors cursor-pointer text-left"
                            >
                              <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
                              <span>Shortage: {inRepairCount} in repair</span>
                            </button>
                            <div className="text-[10px] text-rose-400 leading-tight">
                              Needs {item.quantity} · Only {invItem?.availableQuantity} available
                            </div>
                          </div>
                        ) : hasMaintenanceUnits ? (
                          <div className="space-y-1">
                            <button
                              type="button"
                              onClick={openConflictDetail}
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono bg-amber-950 text-amber-300 border border-amber-800/80 hover:bg-amber-900 transition-colors cursor-pointer text-left"
                            >
                              <Wrench className="w-3 h-3 text-amber-400 shrink-0" />
                              <span>
                                {inRepairCount} in service ({activeTickets[0]?.status || 'In Maintenance'})
                              </span>
                            </button>
                            <div
                              className="text-[10px] text-neutral-400 leading-tight truncate max-w-[200px]"
                              title={activeTickets[0]?.issueDescription}
                            >
                              {activeTickets[0]?.issueDescription ||
                                `Do not load repair units from ${invItem?.locationBin || 'bay'}`}
                            </div>
                          </div>
                        ) : invItem?.status === 'Decommissioned' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-neutral-800 text-neutral-400 border border-neutral-700">
                            Decommissioned
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Clear · {invItem?.availableQuantity ?? item.quantity} Ready</span>
                          </span>
                        )}
                      </td>

                      {/* Required Qty */}
                      <td className="py-3.5 px-4 text-center font-mono font-bold text-white whitespace-nowrap">
                        {item.quantity}
                      </td>

                      {/* Staged / Scanned */}
                      <td className="py-3.5 px-4 text-center font-mono font-bold whitespace-nowrap">
                        <span className={isComplete ? 'text-emerald-400' : 'text-amber-400'}>
                          {currentCount}
                        </span>{' '}
                        / {item.quantity}
                      </td>

                      {/* Verification Status */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        {isComplete ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-800/80">
                            <Check className="w-3 h-3" />
                            Verified on Truck
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800/80">
                            Pending Scan ({item.quantity - currentCount} left)
                          </span>
                        )}
                      </td>

                      {/* Dock Action */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap print:hidden">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSetCount(item.inventoryId, currentCount - 1, item.quantity)}
                            disabled={currentCount <= 0}
                            title="Decrement staged count by 1"
                            className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSetCount(item.inventoryId, currentCount + 1, item.quantity)}
                            disabled={isComplete}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                              isComplete
                                ? 'bg-neutral-800 text-neutral-500 cursor-not-allowed'
                                : 'bg-amber-400 hover:bg-amber-300 text-neutral-950'
                            }`}
                          >
                            {!isComplete && <Plus className="w-3 h-3" />}
                            <span>{isComplete ? 'Loaded' : '+1 Case'}</span>
                          </button>

                          {!isComplete && item.quantity - currentCount > 1 && (
                            <button
                              type="button"
                              onClick={() => handleSetCount(item.inventoryId, item.quantity, item.quantity)}
                              title="Mark all units of this item loaded"
                              className="px-2 py-1.5 text-[11px] font-semibold rounded-lg bg-neutral-800 hover:bg-neutral-700 text-emerald-400 border border-neutral-700 transition-colors cursor-pointer"
                            >
                              All
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Print-Only Dock Sign-Off Footer */}
      <div className="hidden print:grid grid-cols-3 gap-6 pt-8 mt-6 border-t border-neutral-400 text-xs text-black">
        <div>
          <div className="border-b border-black pb-6 mb-1" />
          <span>Warehouse Pull Lead Signature & Date</span>
        </div>
        <div>
          <div className="border-b border-black pb-6 mb-1" />
          <span>Driver / Truck Loader Signature</span>
        </div>
        <div>
          <div className="border-b border-black pb-6 mb-1" />
          <span>Truck # / Dock Seal ID</span>
        </div>
      </div>

      {/* Conflict Detail Modal */}
      {selectedConflictTicket && (
        <div className="fixed inset-0 z-50 bg-neutral-950/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl my-auto">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-bold text-white">Maintenance Conflict Report</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedConflictTicket(null)}
                className="text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <h4 className="text-sm font-bold text-white">{selectedConflictTicket.itemName}</h4>
              <p className="text-xs font-mono text-neutral-400 mt-0.5">
                SKU: {selectedConflictTicket.sku} · Location Bin: {selectedConflictTicket.bin}
              </p>
            </div>

            <div className="p-3 bg-neutral-950 border border-neutral-800 rounded-xl space-y-2 text-xs">
              <div className="flex justify-between text-neutral-400">
                <span>Requested on Pull Sheet:</span>
                <span className="font-mono text-white font-bold">
                  {selectedConflictTicket.requestedCount} units
                </span>
              </div>
              <div className="flex justify-between text-neutral-400">
                <span>Currently Available in Fleet:</span>
                <span className="font-mono text-emerald-400 font-bold">
                  {selectedConflictTicket.availableCount} units
                </span>
              </div>
              <div className="flex justify-between text-neutral-400">
                <span>Currently in Service/Repair:</span>
                <span className="font-mono text-amber-400 font-bold">
                  {selectedConflictTicket.inRepairCount} units
                </span>
              </div>
            </div>

            {selectedConflictTicket.ticket ? (
              <div className="p-3 bg-neutral-950 border border-neutral-800 rounded-xl space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-neutral-500">Service Type:</span>
                  <span className="text-white font-medium">{selectedConflictTicket.ticket.type}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-500">Service Vendor:</span>
                  <span className="text-white">{selectedConflictTicket.ticket.serviceVendor}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-500">Assigned Tech:</span>
                  <span className="text-white">{selectedConflictTicket.ticket.technician}</span>
                </div>
                <div>
                  <span className="text-neutral-500 block mb-0.5">Reported Issue:</span>
                  <p className="text-neutral-300 leading-relaxed bg-neutral-900 p-2 rounded border border-neutral-800/80">
                    {selectedConflictTicket.ticket.issueDescription}
                  </p>
                </div>
              </div>
            ) : (
              <div className="p-3 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-300 leading-relaxed">
                {selectedConflictTicket.inRepairCount} unit(s) flagged in repair/quarantine status in warehouse inventory without an active service work order. Verify road-case red/amber service tags before loading from bin{' '}
                <span className="font-mono text-white">{selectedConflictTicket.bin}</span>.
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedConflictTicket(null);
                  setActiveTab('maintenance');
                }}
                className="text-xs text-amber-400 hover:underline cursor-pointer flex items-center gap-1 font-semibold"
              >
                <span>Go to Maintenance module →</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedConflictTicket(null)}
                className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dock Barcode / QR Scanner Modal */}
      <QRCodeScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        inventory={inventory}
        onItemFound={handleBarcodeMatch}
      />
    </div>
  );
};
