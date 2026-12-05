import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Calendar,
  CheckCircle2,
  Download,
  Filter,
  Layers,
  PackagePlus,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  TrendingUp,
  Wrench,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  exportToCSV,
  formatCsvCurrencyNumber,
  getCsvDateStamp,
} from '../utils/csvExport';
import {
  ForecastRiskTier,
  ForecastScenarioConfig,
  generateInventoryForecastReport,
  getUpcomingSeasonKey,
  SEASON_METADATA,
  SeasonKey,
  SkuForecastResult,
} from '../utils/inventoryForecasting';

interface InventoryForecastingViewProps {
  onOpenAdiModal: () => void;
  onNavigateMaintenance: () => void;
}

type RiskFilterOption = 'All' | 'Actionable' | ForecastRiskTier;

const RISK_STYLES: Record<
  ForecastRiskTier,
  { badgeClass: string; icon: React.ReactNode; label: string }
> = {
  'Critical Deficit': {
    badgeClass: 'bg-rose-950/80 text-rose-300 border-rose-700/70',
    icon: <ShieldAlert className="w-3 h-3 text-rose-400 shrink-0" />,
    label: 'Critical Deficit',
  },
  'Tight Buffer': {
    badgeClass: 'bg-amber-950/70 text-amber-300 border-amber-700/60',
    icon: <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />,
    label: 'Tight Buffer',
  },
  Balanced: {
    badgeClass: 'bg-emerald-950/70 text-emerald-300 border-emerald-700/60',
    icon: <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />,
    label: 'Balanced',
  },
  Surplus: {
    badgeClass: 'bg-neutral-900 text-neutral-400 border-neutral-700',
    icon: <Layers className="w-3 h-3 text-neutral-500 shrink-0" />,
    label: 'Surplus',
  },
};

export const InventoryForecastingView: React.FC<InventoryForecastingViewProps> = ({
  onOpenAdiModal,
  onNavigateMaintenance,
}) => {
  const {
    inventory,
    quotes,
    shifts,
    maintenanceRecords,
    procurementRequests,
    addProcurementRequest,
  } = useApp();

  const [scenarioConfig, setScenarioConfig] = useState<ForecastScenarioConfig>(() => ({
    season: getUpcomingSeasonKey(),
    growthRatePct: 18,
    safetyBufferPct: 10,
    includePipelineQuotes: true,
  }));

  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [riskFilter, setRiskFilter] = useState<RiskFilterOption>('Actionable');
  const [searchQuery, setSearchQuery] = useState('');
  const [customOrderQty, setCustomOrderQty] = useState<Record<string, number>>({});
  const [isQueueingBatch, setIsQueueingBatch] = useState(false);
  const [queueingItemId, setQueueingItemId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{
    type: 'success' | 'info';
    message: string;
  } | null>(null);

  const report = useMemo(
    () =>
      generateInventoryForecastReport({
        inventory,
        quotes,
        shifts,
        maintenanceRecords,
        procurementRequests,
        config: scenarioConfig,
      }),
    [inventory, quotes, shifts, maintenanceRecords, procurementRequests, scenarioConfig]
  );

  const categories = useMemo(
    () => ['All', ...report.categorySummaries.map((c) => c.category)],
    [report.categorySummaries]
  );

  const filteredSkus = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return report.skuForecasts.filter((row) => {
      if (selectedCategory !== 'All' && row.item.category !== selectedCategory) {
        return false;
      }
      if (riskFilter === 'Actionable') {
        if (
          row.recommendedOrderQty === 0 &&
          row.riskTier !== 'Critical Deficit' &&
          row.riskTier !== 'Tight Buffer' &&
          row.inboundAdiUnits === 0
        ) {
          return false;
        }
      } else if (riskFilter !== 'All' && row.riskTier !== riskFilter) {
        return false;
      }
      if (q) {
        const matchesText =
          row.item.name.toLowerCase().includes(q) ||
          row.item.sku.toLowerCase().includes(q) ||
          (row.item.model || '').toLowerCase().includes(q) ||
          row.item.category.toLowerCase().includes(q);
        if (!matchesText) return false;
      }
      return true;
    });
  }, [report.skuForecasts, selectedCategory, riskFilter, searchQuery]);

  const getOrderQtyForRow = (row: SkuForecastResult): number => {
    if (customOrderQty[row.item.id] !== undefined) {
      return customOrderQty[row.item.id];
    }
    return row.recommendedOrderQty;
  };

  const unqueuedDeficitRows = useMemo(
    () =>
      report.skuForecasts.filter(
        (row) => row.recommendedOrderQty > 0 && row.inboundAdiUnits === 0
      ),
    [report.skuForecasts]
  );

  const handleQueueSingleSku = async (row: SkuForecastResult) => {
    const qty = Math.max(1, getOrderQtyForRow(row));
    setQueueingItemId(row.item.id);
    try {
      const unitCost = row.item.replacementCost || 0;
      const brandMatch = row.item.name.split(' ')[0] || 'Commercial AV';
      await addProcurementRequest({
        adiPartNumber: row.item.sku,
        manufacturerSku: row.item.sku,
        productName: row.item.name,
        brand: brandMatch,
        category: row.item.category,
        quantity: qty,
        unitCost,
        estimatedTotal: Math.round(unitCost * qty * 100) / 100,
        branchLocation: 'SF Bay Area Warehouse (ZIP 94107)',
        status: 'Requested',
        linkedInventoryId: row.item.id,
        notes: `Predictive Seasonal Procurement (${report.seasonMeta.shortLabel}): Peak concurrent demand ${row.projectedPeakDemand} units vs ${row.usableFleet} usable fleet (${row.bookedProjectCount} projects analyzed, +${scenarioConfig.growthRatePct}% growth, ${scenarioConfig.safetyBufferPct}% buffer).`,
      });
      setActionNotice({
        type: 'success',
        message: `Queued ADI procurement requisition for ${qty}x ${row.item.name} ($${(
          unitCost * qty
        ).toLocaleString()}).`,
      });
    } finally {
      setQueueingItemId(null);
    }
  };

  const handleQueueAllDeficits = async () => {
    if (unqueuedDeficitRows.length === 0) return;
    setIsQueueingBatch(true);
    let queuedCount = 0;
    let totalUnits = 0;
    try {
      for (const row of unqueuedDeficitRows) {
        const qty = Math.max(1, getOrderQtyForRow(row));
        const unitCost = row.item.replacementCost || 0;
        const brandMatch = row.item.name.split(' ')[0] || 'Commercial AV';
        await addProcurementRequest({
          adiPartNumber: row.item.sku,
          manufacturerSku: row.item.sku,
          productName: row.item.name,
          brand: brandMatch,
          category: row.item.category,
          quantity: qty,
          unitCost,
          estimatedTotal: Math.round(unitCost * qty * 100) / 100,
          branchLocation: 'SF Bay Area Warehouse (ZIP 94107)',
          status: 'Requested',
          linkedInventoryId: row.item.id,
          notes: `Batch Seasonal Forecast Requisition (${report.seasonMeta.shortLabel}): Projected demand ${row.projectedPeakDemand} vs ${row.usableFleet} usable stock.`,
        });
        queuedCount += 1;
        totalUnits += qty;
      }
      setActionNotice({
        type: 'success',
        message: `Submitted ${queuedCount} ADI procurement requisitions totaling ${totalUnits} units for ${report.seasonMeta.label}.`,
      });
    } finally {
      setIsQueueingBatch(false);
    }
  };

  const handleExportForecastCSV = () => {
    const stamp = getCsvDateStamp();
    const headers = [
      'SKU',
      'Equipment Name',
      'Category',
      'Risk Tier',
      'Total Fleet',
      'In Repair',
      'Usable Fleet',
      'Inbound ADI Units',
      'Historical Projects',
      'Historical Unit-Days',
      'Hist Peak Concurrent',
      'Season Multiplier',
      'Projected Season Peak',
      'Recommended Target Fleet',
      'Recommended Buy Qty',
      'Projected Utilization (%)',
      'Unit Replacement Cost ($)',
      'Estimated CapEx ($)',
      'Payback Days',
      'Projected Seasonal Revenue Uplift ($)',
    ];

    const rows = filteredSkus.map((r) => {
      const orderQty = getOrderQtyForRow(r);
      const capEx = Math.round(orderQty * (r.item.replacementCost || 0));
      return [
        r.item.sku,
        r.item.name,
        r.item.category,
        r.riskTier,
        r.item.totalQuantity,
        r.inRepair,
        r.usableFleet,
        r.inboundAdiUnits,
        r.bookedProjectCount,
        r.totalUnitDaysBooked,
        r.historicalPeakConcurrent,
        r.seasonMultiplier.toFixed(2),
        r.projectedPeakDemand,
        r.recommendedFleetTarget,
        orderQty,
        r.projectedUtilizationPct,
        formatCsvCurrencyNumber(r.item.replacementCost),
        formatCsvCurrencyNumber(capEx),
        r.paybackDays ?? '',
        formatCsvCurrencyNumber(r.projectedSeasonalUplift),
      ];
    });

    const fileName = exportToCSV(
      `predictive_inventory_${scenarioConfig.season}_${stamp}`,
      headers,
      rows
    );
    setActionNotice({
      type: 'info',
      message: `Exported ${rows.length} SKU procurement forecasts to ${fileName}.`,
    });
  };

  const ForecastTooltip = ({ active, payload }: any) => {
    if (!active || !payload || !payload.length) return null;
    const item = payload[0]?.payload;
    if (!item) return null;
    return (
      <div className="bg-neutral-950/95 border border-neutral-800 p-3.5 rounded-lg shadow-2xl text-xs font-mono space-y-2 min-w-[230px]">
        <div className="flex items-center justify-between border-b border-neutral-800 pb-1.5">
          <span className="font-bold text-white">{item.category}</span>
          <span className="text-[11px] text-amber-400">
            {item.shortfallSkus} shortfall SKU{item.shortfallSkus === 1 ? '' : 's'}
          </span>
        </div>
        <div className="space-y-1">
          <div className="flex justify-between gap-4">
            <span className="text-neutral-400">Usable Fleet:</span>
            <span className="text-neutral-200 tabular-nums">{item.usableFleet} units</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-sky-400">Hist. Peak Concurrent:</span>
            <span className="text-sky-300 font-semibold tabular-nums">
              {item.historicalPeakUnits} units
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-amber-400">Forecast Target (w/ Buffer):</span>
            <span className="text-amber-300 font-bold tabular-nums">
              {item.recommendedTargetUnits} units
            </span>
          </div>
          {item.inboundAdiUnits > 0 && (
            <div className="flex justify-between gap-4">
              <span className="text-emerald-400">Inbound ADI Orders:</span>
              <span className="text-emerald-300 tabular-nums">+{item.inboundAdiUnits} units</span>
            </div>
          )}
        </div>
        <div className="border-t border-neutral-800 pt-1.5 flex justify-between gap-4">
          <span className="text-neutral-400">Recommended Buy:</span>
          <span
            className={`font-bold tabular-nums ${
              item.recommendedOrderUnits > 0 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {item.recommendedOrderUnits > 0
              ? `+${item.recommendedOrderUnits} units ($${item.estimatedCapEx.toLocaleString()})`
              : 'Stock Sufficient'}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Analytical Model Banner & Top Actions */}
      <div className="p-5 bg-neutral-900 border border-neutral-800 rounded-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-amber-400">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Predictive Capacity &amp; Procurement Ledger</span>
            <span className="text-neutral-600">|</span>
            <span className="text-neutral-300">
              {report.kpis.analyzedProjectsCount} Projects ·{' '}
              {report.kpis.analyzedUnitDays.toLocaleString()} Unit-Days Analyzed
            </span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-semibold uppercase tracking-tight text-white">
            Seasonal Stock &amp; CapEx Planning — {report.seasonMeta.label}
          </h2>
          <p className="text-xs text-neutral-400 max-w-3xl">
            {report.seasonMeta.description} Evaluates daily project date overlaps, active maintenance holds, and inbound ADI orders to pinpoint deficits before booking peaks hit.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportForecastCSV}
            disabled={filteredSkus.length === 0}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-neutral-200 bg-neutral-950 hover:bg-neutral-800 disabled:opacity-40 rounded-lg border border-neutral-800 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-amber-400" />
            <span>Export Forecast CSV</span>
          </button>

          <button
            type="button"
            onClick={onOpenAdiModal}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-neutral-200 bg-neutral-950 hover:bg-neutral-800 rounded-lg border border-neutral-800 transition-colors cursor-pointer"
          >
            <Building2 className="w-3.5 h-3.5 text-sky-400" />
            <span>ADI Procurement Queue</span>
          </button>

          <button
            type="button"
            onClick={handleQueueAllDeficits}
            disabled={unqueuedDeficitRows.length === 0 || isQueueingBatch}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-neutral-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
          >
            <PackagePlus className="w-3.5 h-3.5" />
            <span>
              {isQueueingBatch
                ? 'Queueing Orders...'
                : `Queue All Deficit SKUs (${unqueuedDeficitRows.length})`}
            </span>
          </button>
        </div>
      </div>

      {/* Action Feedback Banner */}
      {actionNotice && (
        <div
          className={`px-4 py-3 rounded-xl border flex items-center justify-between gap-3 text-xs ${
            actionNotice.type === 'success'
              ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-200'
              : 'bg-sky-950/50 border-sky-700/60 text-sky-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>{actionNotice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-neutral-400 hover:text-white cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Scenario Simulation Controls */}
      <div className="p-4 sm:p-5 bg-neutral-900 border border-neutral-800 rounded-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Season Window Selector */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-neutral-400">
              <Calendar className="w-3.5 h-3.5 text-amber-400" />
              <span>Target Season Window</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(SEASON_METADATA) as SeasonKey[]).map((key) => {
                const meta = SEASON_METADATA[key];
                const isActive = scenarioConfig.season === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      setScenarioConfig((prev) => ({ ...prev, season: key }))
                    }
                    className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer flex items-center gap-1.5 ${
                      isActive
                        ? 'bg-amber-400 text-neutral-950 border-amber-400 font-bold'
                        : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-700 hover:text-white'
                    }`}
                  >
                    <span>{meta.shortLabel}</span>
                    <span
                      className={`text-[10px] font-mono ${
                        isActive ? 'text-neutral-900' : 'text-neutral-500'
                      }`}
                    >
                      {meta.windowLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sliders & Pipeline Scope */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 lg:w-[560px]">
            <div className="p-3 bg-neutral-950 border border-neutral-800 rounded-lg space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-neutral-400 font-medium flex items-center gap-1">
                  <SlidersHorizontal className="w-3 h-3 text-amber-400" />
                  Demand Growth
                </span>
                <span className="font-mono font-bold text-amber-400 tabular-nums">
                  {scenarioConfig.growthRatePct >= 0 ? '+' : ''}
                  {scenarioConfig.growthRatePct}%
                </span>
              </div>
              <input
                type="range"
                min={-10}
                max={50}
                step={2}
                value={scenarioConfig.growthRatePct}
                onChange={(e) =>
                  setScenarioConfig((prev) => ({
                    ...prev,
                    growthRatePct: Number(e.target.value),
                  }))
                }
                aria-label="Projected seasonal demand growth percentage"
                className="w-full accent-amber-400 cursor-pointer"
              />
            </div>

            <div className="p-3 bg-neutral-950 border border-neutral-800 rounded-lg space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-neutral-400 font-medium">Safety Reserve</span>
                <span className="font-mono font-bold text-sky-400 tabular-nums">
                  +{scenarioConfig.safetyBufferPct}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={25}
                step={5}
                value={scenarioConfig.safetyBufferPct}
                onChange={(e) =>
                  setScenarioConfig((prev) => ({
                    ...prev,
                    safetyBufferPct: Number(e.target.value),
                  }))
                }
                aria-label="Safety spare inventory reserve percentage"
                className="w-full accent-sky-400 cursor-pointer"
              />
            </div>

            <div className="p-3 bg-neutral-950 border border-neutral-800 rounded-lg flex flex-col justify-between">
              <span className="text-[11px] text-neutral-400 font-medium">Quote Dataset</span>
              <button
                type="button"
                onClick={() =>
                  setScenarioConfig((prev) => ({
                    ...prev,
                    includePipelineQuotes: !prev.includePipelineQuotes,
                  }))
                }
                className={`mt-1 px-2.5 py-1.5 rounded text-[11px] font-mono font-semibold border transition-colors cursor-pointer text-left ${
                  scenarioConfig.includePipelineQuotes
                    ? 'bg-sky-950/60 border-sky-700/60 text-sky-300'
                    : 'bg-neutral-900 border-neutral-700 text-neutral-300'
                }`}
              >
                {scenarioConfig.includePipelineQuotes
                  ? 'Approved + Sent/Draft'
                  : 'Confirmed Shows Only'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 4-Column Executive KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-xl space-y-1.5">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Shortfall SKUs</span>
            <ShieldAlert className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-white tabular-nums">
            {report.kpis.shortfallSkuCount}
            <span className="text-xs font-normal text-neutral-500 ml-1.5">
              / {report.kpis.totalCatalogSkus} SKUs
            </span>
          </div>
          <div className="text-[11px] font-mono text-neutral-400 flex items-center gap-2">
            <span className="text-rose-400">{report.kpis.criticalDeficitCount} critical</span>
            <span className="text-neutral-600">·</span>
            <span className="text-amber-400">{report.kpis.tightBufferCount} tight</span>
          </div>
        </div>

        <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-xl space-y-1.5">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Recommended Buy</span>
            <PackagePlus className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-amber-400 tabular-nums">
            {report.kpis.totalRecommendedUnits.toLocaleString()}
            <span className="text-xs font-normal text-neutral-400 ml-1.5">units</span>
          </div>
          <div className="text-[11px] font-mono text-neutral-400">
            {report.kpis.totalInboundAdiUnits > 0 ? (
              <span className="text-emerald-400">
                +{report.kpis.totalInboundAdiUnits} units already inbound (ADI)
              </span>
            ) : (
              <span>Across deficit equipment lines</span>
            )}
          </div>
        </div>

        <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-xl space-y-1.5">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Estimated CapEx</span>
            <TrendingUp className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-white tabular-nums">
            ${report.kpis.totalEstimatedCapEx.toLocaleString()}
          </div>
          <div className="text-[11px] font-mono text-neutral-400">
            At catalog replacement valuation
          </div>
        </div>

        <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-xl space-y-1.5">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Seasonal Uplift Potential</span>
            <ArrowUpRight className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-400 tabular-nums">
            +${report.kpis.projectedSeasonalUplift.toLocaleString()}
          </div>
          <div className="text-[11px] font-mono text-neutral-400">
            {report.kpis.avgPaybackDays !== null
              ? `Avg ${report.kpis.avgPaybackDays} rental days payback`
              : 'Based on historical day rates'}
          </div>
        </div>
      </div>

      {/* Category Demand Chart + Category Drill-down List */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 p-5 bg-neutral-900 border border-neutral-800 rounded-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white tracking-tight">
                Category Capacity vs. Forecasted Season Target
              </h3>
              <p className="text-[11px] text-neutral-400">
                Usable warehouse inventory compared against historical overlapping peaks and {report.seasonMeta.shortLabel} targets
              </p>
            </div>
            <span className="text-[11px] font-mono text-neutral-500">
              Units by Discipline
            </span>
          </div>

          <div className="w-full h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={report.categorySummaries}
                margin={{ top: 10, right: 12, left: 0, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
                <XAxis
                  dataKey="shortName"
                  stroke="#737373"
                  fontSize={11}
                  tickLine={false}
                  axisLine={{ stroke: '#404040' }}
                  fontFamily="monospace"
                />
                <YAxis
                  stroke="#737373"
                  fontSize={11}
                  tickLine={false}
                  axisLine={{ stroke: '#404040' }}
                  fontFamily="monospace"
                  width={44}
                />
                <Tooltip content={<ForecastTooltip />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                <Legend
                  wrapperStyle={{ fontSize: '11px', fontFamily: 'monospace', paddingTop: '8px' }}
                />
                <Bar
                  dataKey="usableFleet"
                  name="Usable Fleet"
                  fill="#52525b"
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  dataKey="historicalPeakUnits"
                  name="Hist. Peak Concurrent"
                  fill="#38bdf8"
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  dataKey="recommendedTargetUnits"
                  name={`${report.seasonMeta.shortLabel} Target`}
                  fill="#f59e0b"
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Category CapEx & Deficit Summary */}
        <div className="p-5 bg-neutral-900 border border-neutral-800 rounded-xl flex flex-col justify-between space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-white tracking-tight">
              Procurement Breakdown by Category
            </h3>
            <p className="text-[11px] text-neutral-400">
              Select a category row to filter the SKU matrix
            </p>
          </div>

          <div className="space-y-2 flex-1 overflow-y-auto max-h-64 pr-1">
            {report.categorySummaries.map((cat) => {
              const isSelected = selectedCategory === cat.category;
              return (
                <button
                  key={cat.category}
                  type="button"
                  onClick={() =>
                    setSelectedCategory(isSelected ? 'All' : cat.category)
                  }
                  className={`w-full p-2.5 rounded-lg border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                    isSelected
                      ? 'bg-neutral-800 border-amber-400/70'
                      : 'bg-neutral-950 border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {cat.category}
                    </div>
                    <div className="text-[11px] font-mono text-neutral-400 tabular-nums">
                      Usable {cat.usableFleet} · Target {cat.recommendedTargetUnits}
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    {cat.recommendedOrderUnits > 0 ? (
                      <>
                        <div className="text-xs font-bold text-amber-400">
                          +{cat.recommendedOrderUnits} buy
                        </div>
                        <div className="text-[11px] text-neutral-400">
                          ${cat.estimatedCapEx.toLocaleString()}
                        </div>
                      </>
                    ) : (
                      <div className="text-[11px] text-emerald-400 font-semibold">
                        Covered
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onNavigateMaintenance}
            className="w-full py-2 px-3 rounded-lg bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-xs text-neutral-300 flex items-center justify-between transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5 text-amber-400" />
              <span>Reclaim repair stock in Service Tickets</span>
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-neutral-500" />
          </button>
        </div>
      </div>

      {/* Filters & SKU Procurement Matrix */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-neutral-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                placeholder="Filter forecast by SKU, equipment name, or model..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                aria-label="Filter forecast by equipment category"
                className="px-2.5 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-neutral-200 focus:outline-none focus:border-amber-400 cursor-pointer"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'All' ? 'All Categories' : cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Risk Tier Segmented Filter */}
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                'Actionable',
                'All',
                'Critical Deficit',
                'Tight Buffer',
                'Balanced',
                'Surplus',
              ] as RiskFilterOption[]
            ).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setRiskFilter(tier)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                  riskFilter === tier
                    ? 'bg-neutral-800 text-amber-400 border-amber-400/50'
                    : 'bg-neutral-950 text-neutral-400 border-neutral-800 hover:text-white'
                }`}
              >
                {tier === 'Actionable' ? 'Needs Procurement' : tier}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-950/80 border-b border-neutral-800 text-neutral-400 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">SKU / Equipment</th>
                <th className="py-3 px-3 text-center">Usable Fleet</th>
                <th className="py-3 px-3 text-center">Hist. Peak</th>
                <th className="py-3 px-3 text-center">Season Target</th>
                <th className="py-3 px-3">Risk Status</th>
                <th className="py-3 px-3 text-center">Order Qty</th>
                <th className="py-3 px-3 text-right">Est. CapEx / ROI</th>
                <th className="py-3 px-4 text-right">ADI Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/70 text-neutral-200">
              {filteredSkus.map((row) => {
                const style = RISK_STYLES[row.riskTier];
                const orderQty = getOrderQtyForRow(row);
                const dynamicCapEx = Math.round(
                  orderQty * (row.item.replacementCost || 0)
                );
                const isQueueing = queueingItemId === row.item.id;

                return (
                  <tr
                    key={row.item.id}
                    className="hover:bg-neutral-800/30 transition-colors"
                  >
                    <td className="py-3.5 px-4 max-w-xs">
                      <div className="font-semibold text-white truncate">
                        {row.item.name}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] font-mono text-neutral-400">
                        <span className="text-amber-400/90">{row.item.sku}</span>
                        <span>·</span>
                        <span>{row.item.category}</span>
                        <span>·</span>
                        <span>{row.bookedProjectCount} proj</span>
                      </div>
                    </td>

                    <td className="py-3.5 px-3 text-center font-mono tabular-nums">
                      <div className="font-semibold text-white">
                        {row.usableFleet}{' '}
                        <span className="text-neutral-500 font-normal">
                          / {row.item.totalQuantity}
                        </span>
                      </div>
                      <div className="text-[10px] space-x-1.5">
                        {row.inRepair > 0 && (
                          <span className="text-rose-400">{row.inRepair} repair</span>
                        )}
                        {row.inboundAdiUnits > 0 && (
                          <span className="text-emerald-400">
                            +{row.inboundAdiUnits} ADI
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-3 text-center font-mono tabular-nums">
                      <div className="font-semibold text-sky-300">
                        {row.historicalPeakConcurrent}
                      </div>
                      <div className="text-[10px] text-neutral-500">
                        {row.totalUnitDaysBooked} unit-days
                      </div>
                    </td>

                    <td className="py-3.5 px-3 text-center font-mono tabular-nums">
                      <div className="font-bold text-amber-300">
                        {row.recommendedFleetTarget}
                      </div>
                      <div className="text-[10px] text-neutral-400">
                        {row.projectedUtilizationPct}% peak load
                      </div>
                    </td>

                    <td className="py-3.5 px-3">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] font-semibold whitespace-nowrap ${style.badgeClass}`}
                      >
                        {style.icon}
                        <span>{style.label}</span>
                      </span>
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      <input
                        type="number"
                        min={0}
                        max={500}
                        value={orderQty}
                        onChange={(e) =>
                          setCustomOrderQty((prev) => ({
                            ...prev,
                            [row.item.id]: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        aria-label={`Recommended procurement quantity for ${row.item.sku}`}
                        className="w-16 px-2 py-1 bg-neutral-950 border border-neutral-800 rounded text-center font-mono text-xs text-white focus:outline-none focus:border-amber-400 tabular-nums"
                      />
                    </td>

                    <td className="py-3.5 px-3 text-right font-mono tabular-nums">
                      <div className="font-semibold text-white">
                        ${dynamicCapEx.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-neutral-400">
                        {row.paybackDays !== null
                          ? `${row.paybackDays}d payback`
                          : `$${row.item.dayRate}/day`}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {orderQty > 0 ? (
                          <button
                            type="button"
                            onClick={() => handleQueueSingleSku(row)}
                            disabled={isQueueing}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-neutral-950 font-bold text-[11px] transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <PackagePlus className="w-3.5 h-3.5" />
                            <span>
                              {isQueueing
                                ? 'Queueing...'
                                : row.inboundAdiUnits > 0
                                ? 'Add ADI Order'
                                : 'Queue ADI'}
                            </span>
                          </button>
                        ) : (
                          <span className="text-[11px] font-mono text-neutral-500">
                            {row.inboundAdiUnits > 0
                              ? `Inbound (${row.inboundAdiUnits})`
                              : 'No Buy Needed'}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredSkus.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 px-4 text-center text-neutral-400">
                    <div className="max-w-md mx-auto space-y-2">
                      <div className="text-sm font-semibold text-white">
                        No equipment lines match current forecast filters
                      </div>
                      <p className="text-xs text-neutral-400">
                        Switch to &ldquo;All&rdquo; tiers or increase seasonal growth assumptions to inspect lower-utilization fleet items.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setRiskFilter('All');
                          setSelectedCategory('All');
                          setSearchQuery('');
                        }}
                        className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs text-amber-400 font-semibold cursor-pointer"
                      >
                        Reset Forecast Filters
                      </button>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
