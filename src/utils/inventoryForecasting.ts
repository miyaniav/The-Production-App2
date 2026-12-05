import {
  AdiProcurementRequest,
  ClientQuote,
  InventoryCategory,
  InventoryItem,
  LaborShift,
  MaintenanceRecord,
} from '../types';
import { addDaysYmd, getQuoteActiveDateRange, parseYmd } from './resourceBooking';

export type SeasonKey = 'winter-q1' | 'spring' | 'summer' | 'fall' | 'next-90-days';

export type ForecastRiskTier = 'Critical Deficit' | 'Tight Buffer' | 'Balanced' | 'Surplus';

export interface SeasonMetadata {
  key: SeasonKey;
  label: string;
  shortLabel: string;
  windowLabel: string;
  description: string;
  categoryMultipliers: Record<InventoryCategory, number>;
}

export interface ForecastScenarioConfig {
  season: SeasonKey;
  growthRatePct: number; // e.g. 18 => +18% expected YoY / seasonal growth
  safetyBufferPct: number; // e.g. 10 => +10% spare unit buffer
  includePipelineQuotes: boolean; // Include Draft & Sent quotes in historical/active demand
}

export interface SkuForecastResult {
  item: InventoryItem;
  usableFleet: number;
  inRepair: number;
  openMaintenanceTickets: number;
  inboundAdiUnits: number;
  effectiveCapacity: number;
  bookedProjectCount: number;
  totalUnitDaysBooked: number;
  avgBookingSize: number;
  historicalPeakConcurrent: number;
  historicalProjectRevenue: number;
  seasonMultiplier: number;
  projectedPeakDemand: number;
  recommendedFleetTarget: number;
  netDeltaUnits: number; // negative => deficit, positive => surplus headroom
  recommendedOrderQty: number;
  projectedUtilizationPct: number;
  riskTier: ForecastRiskTier;
  estimatedCapEx: number;
  paybackDays: number | null;
  projectedSeasonalUplift: number;
}

export interface CategoryForecastSummary {
  category: InventoryCategory;
  shortName: string;
  skuCount: number;
  totalFleet: number;
  usableFleet: number;
  inboundAdiUnits: number;
  historicalPeakUnits: number;
  forecastedSeasonDemand: number;
  recommendedTargetUnits: number;
  recommendedOrderUnits: number;
  estimatedCapEx: number;
  shortfallSkus: number;
}

export interface ForecastSummaryKpis {
  totalCatalogSkus: number;
  shortfallSkuCount: number;
  criticalDeficitCount: number;
  tightBufferCount: number;
  totalRecommendedUnits: number;
  totalInboundAdiUnits: number;
  totalEstimatedCapEx: number;
  projectedSeasonalUplift: number;
  avgPaybackDays: number | null;
  analyzedProjectsCount: number;
  analyzedUnitDays: number;
}

export interface InventoryForecastReport {
  seasonMeta: SeasonMetadata;
  skuForecasts: SkuForecastResult[];
  categorySummaries: CategoryForecastSummary[];
  kpis: ForecastSummaryKpis;
}

export const SEASON_METADATA: Record<SeasonKey, SeasonMetadata> = {
  'winter-q1': {
    key: 'winter-q1',
    label: 'Winter Galas & Q1 Keynotes',
    shortLabel: 'Winter / Q1',
    windowLabel: 'Dec – Feb',
    description: 'Corporate holiday galas, annual sales kickoffs, and Q1 keynote stage builds.',
    categoryMultipliers: {
      Audio: 1.15,
      Video: 1.22,
      Lighting: 1.2,
      'Rigging & Power': 1.12,
      'Staging & Truss': 1.1,
      'Cables & Comms': 1.15,
      'Packages & Bundles': 1.15,
    },
  },
  spring: {
    key: 'spring',
    label: 'Spring Corporate & Trade',
    shortLabel: 'Spring',
    windowLabel: 'Mar – May',
    description: 'Multi-room trade conferences, biotech symposiums, and breakout-heavy expos.',
    categoryMultipliers: {
      Audio: 1.12,
      Video: 1.18,
      Lighting: 1.08,
      'Rigging & Power': 1.08,
      'Staging & Truss': 1.12,
      'Cables & Comms': 1.14,
      'Packages & Bundles': 1.16,
    },
  },
  summer: {
    key: 'summer',
    label: 'Summer Festivals & Touring',
    shortLabel: 'Summer',
    windowLabel: 'Jun – Aug',
    description: 'Outdoor amphitheater runs, high-wattage PA line arrays, and heavy truss rigging.',
    categoryMultipliers: {
      Audio: 1.28,
      Video: 1.16,
      Lighting: 1.26,
      'Rigging & Power': 1.3,
      'Staging & Truss': 1.25,
      'Cables & Comms': 1.22,
      'Packages & Bundles': 1.18,
    },
  },
  fall: {
    key: 'fall',
    label: 'Fall Tech Summits & Launches',
    shortLabel: 'Fall',
    windowLabel: 'Sep – Nov',
    description: 'Flagship convention center LED walls, 4K switching, and dense wireless RF deployments.',
    categoryMultipliers: {
      Audio: 1.2,
      Video: 1.28,
      Lighting: 1.18,
      'Rigging & Power': 1.16,
      'Staging & Truss': 1.15,
      'Cables & Comms': 1.2,
      'Packages & Bundles': 1.2,
    },
  },
  'next-90-days': {
    key: 'next-90-days',
    label: 'Rolling 90-Day Horizon',
    shortLabel: 'Next 90 Days',
    windowLabel: 'Immediate Quarter',
    description: 'Immediate next-90-day capacity projection weighted by active show velocity.',
    categoryMultipliers: {
      Audio: 1.14,
      Video: 1.18,
      Lighting: 1.15,
      'Rigging & Power': 1.12,
      'Staging & Truss': 1.12,
      'Cables & Comms': 1.14,
      'Packages & Bundles': 1.14,
    },
  },
};

export function getUpcomingSeasonKey(referenceDate: Date = new Date()): SeasonKey {
  const month = referenceDate.getMonth() + 1; // 1-12
  if (month === 11 || month === 12 || month === 1) return 'winter-q1';
  if (month >= 2 && month <= 4) return 'spring';
  if (month >= 5 && month <= 7) return 'summer';
  return 'fall';
}

const CATEGORY_SHORT_LABELS: Record<InventoryCategory, string> = {
  Audio: 'Audio',
  Video: 'Video & LED',
  Lighting: 'Lighting',
  'Rigging & Power': 'Rigging',
  'Staging & Truss': 'Staging',
  'Cables & Comms': 'Cables',
  'Packages & Bundles': 'Bundles',
};

function enumerateDateWindow(startYmd: string, endYmd: string, maxDays = 45): string[] {
  if (!startYmd) return [];
  const effectiveEnd = endYmd && endYmd >= startYmd ? endYmd : startYmd;
  const startDate = parseYmd(startYmd);
  const endDate = parseYmd(effectiveEnd);
  const diffDays = Math.max(
    0,
    Math.min(maxDays, Math.round((endDate.getTime() - startDate.getTime()) / 86400000))
  );
  const dates: string[] = [];
  for (let i = 0; i <= diffDays; i += 1) {
    dates.push(addDaysYmd(startYmd, i));
  }
  return dates;
}

export function generateInventoryForecastReport(params: {
  inventory: InventoryItem[];
  quotes: ClientQuote[];
  shifts: LaborShift[];
  maintenanceRecords: MaintenanceRecord[];
  procurementRequests: AdiProcurementRequest[];
  config: ForecastScenarioConfig;
}): InventoryForecastReport {
  const { inventory, quotes, shifts, maintenanceRecords, procurementRequests, config } = params;
  const seasonMeta = SEASON_METADATA[config.season];

  // Filter relevant historical + active quotes
  const eligibleQuotes = quotes.filter((q) => {
    if (q.status === 'Declined') return false;
    if (!config.includePipelineQuotes && (q.status === 'Draft' || q.status === 'Sent')) {
      return false;
    }
    return true;
  });

  // Pre-index open maintenance tickets per SKU
  const openTicketsByItemId = new Map<string, number>();
  for (const ticket of maintenanceRecords) {
    if (ticket.status === 'Scheduled' || ticket.status === 'In Progress') {
      openTicketsByItemId.set(
        ticket.inventoryItemId,
        (openTicketsByItemId.get(ticket.inventoryItemId) || 0) + 1
      );
    }
  }

  // Pre-index inbound open ADI procurement quantities
  const openProcurement = procurementRequests.filter(
    (req) => req.status === 'Requested' || req.status === 'Ordered'
  );

  // Build daily event-deduplicated demand map per inventory item ID
  // Map<inventoryId, Map<dateStr, Map<eventKey, { quoteQty: number; shiftQty: number }>>>
  const dailyItemEventDemand = new Map<
    string,
    Map<string, Map<string, { quoteQty: number; shiftQty: number }>>
  >();
  const projectSetByItemId = new Map<string, Set<string>>();
  const totalUnitDaysByItemId = new Map<string, number>();
  const revenueByItemId = new Map<string, number>();
  const bookingSizesByItemId = new Map<string, number[]>();

  // Helper to resolve inventory item ID from quote line or shift gear
  const inventoryById = new Map<string, InventoryItem>();
  const inventoryBySku = new Map<string, InventoryItem>();
  const inventoryByName = new Map<string, InventoryItem>();
  for (const item of inventory) {
    inventoryById.set(item.id, item);
    if (item.sku) inventoryBySku.set(item.sku.trim().toLowerCase(), item);
    if (item.name) inventoryByName.set(item.name.trim().toLowerCase(), item);
  }

  const resolveInventoryItemId = (inventoryId?: string, name?: string, sku?: string): string | null => {
    if (inventoryId && inventoryById.has(inventoryId)) return inventoryId;
    if (sku) {
      const bySku = inventoryBySku.get(sku.trim().toLowerCase());
      if (bySku) return bySku.id;
    }
    if (name) {
      const byName = inventoryByName.get(name.trim().toLowerCase());
      if (byName) return byName.id;
    }
    return null;
  };

  const recordDailyAllocation = (
    itemId: string,
    dateStr: string,
    eventKey: string,
    source: 'quote' | 'shift',
    qty: number
  ) => {
    if (qty <= 0 || !dateStr) return;
    let dateMap = dailyItemEventDemand.get(itemId);
    if (!dateMap) {
      dateMap = new Map();
      dailyItemEventDemand.set(itemId, dateMap);
    }
    let eventMap = dateMap.get(dateStr);
    if (!eventMap) {
      eventMap = new Map();
      dateMap.set(dateStr, eventMap);
    }
    const prev = eventMap.get(eventKey) || { quoteQty: 0, shiftQty: 0 };
    if (source === 'quote') {
      prev.quoteQty += qty;
    } else {
      prev.shiftQty += qty;
    }
    eventMap.set(eventKey, prev);
  };

  // 1. Process eligible quotes
  const analyzedProjectKeys = new Set<string>();
  for (const q of eligibleQuotes) {
    const { startDate, endDate } = getQuoteActiveDateRange(q);
    const activeDates = enumerateDateWindow(startDate, endDate);
    const eventKey = `q:${q.id}`;
    analyzedProjectKeys.add(eventKey);

    // Aggregate per SKU within this quote in case multiple lines point to the same SKU
    const quoteSkuTotals = new Map<string, { qty: number; days: number; revenue: number }>();

    for (const line of q.equipmentItems || []) {
      const resolvedId = resolveInventoryItemId(line.inventoryId, line.name);
      if (!resolvedId) continue;

      const qty = Math.max(0, Number(line.quantity) || 0);
      if (qty === 0) continue;

      const durationDays = Math.max(1, activeDates.length || Number(line.days) || 1);
      const prevLine = quoteSkuTotals.get(resolvedId) || { qty: 0, days: durationDays, revenue: 0 };
      prevLine.qty += qty;
      prevLine.days = Math.max(prevLine.days, durationDays);
      prevLine.revenue += Number(line.total) || qty * (Number(line.dayRate) || 0) * durationDays;
      quoteSkuTotals.set(resolvedId, prevLine);
    }

    for (const [itemId, agg] of quoteSkuTotals.entries()) {
      for (const dateStr of activeDates) {
        recordDailyAllocation(itemId, dateStr, eventKey, 'quote', agg.qty);
      }

      if (!projectSetByItemId.has(itemId)) projectSetByItemId.set(itemId, new Set());
      projectSetByItemId.get(itemId)!.add(eventKey);

      totalUnitDaysByItemId.set(
        itemId,
        (totalUnitDaysByItemId.get(itemId) || 0) + agg.qty * agg.days
      );
      revenueByItemId.set(itemId, (revenueByItemId.get(itemId) || 0) + agg.revenue);

      if (!bookingSizesByItemId.has(itemId)) bookingSizesByItemId.set(itemId, []);
      bookingSizesByItemId.get(itemId)!.push(agg.qty);
    }
  }

  // 2. Process shifts (avoid double-counting equipment already booked on a quote on the same day)
  for (const shift of shifts) {
    if (shift.status === 'Declined') continue;
    if (!shift.assignedEquipment || shift.assignedEquipment.length === 0) continue;

    const matchedQuote = eligibleQuotes.find(
      (q) =>
        (shift.quoteId && q.id === shift.quoteId) ||
        q.eventName.trim().toLowerCase() === (shift.eventName || '').trim().toLowerCase()
    );
    const eventKey = matchedQuote
      ? `q:${matchedQuote.id}`
      : `e:${(shift.eventName || shift.id).trim().toLowerCase()}`;
    analyzedProjectKeys.add(eventKey);

    for (const eq of shift.assignedEquipment) {
      const resolvedId = resolveInventoryItemId(eq.inventoryId, eq.name, eq.sku);
      if (!resolvedId) continue;
      const qty = Math.max(0, Number(eq.quantity) || 0);
      if (qty === 0) continue;

      recordDailyAllocation(resolvedId, shift.date, eventKey, 'shift', qty);

      if (!matchedQuote) {
        if (!projectSetByItemId.has(resolvedId)) projectSetByItemId.set(resolvedId, new Set());
        projectSetByItemId.get(resolvedId)!.add(eventKey);
        totalUnitDaysByItemId.set(
          resolvedId,
          (totalUnitDaysByItemId.get(resolvedId) || 0) + qty
        );
        if (!bookingSizesByItemId.has(resolvedId)) bookingSizesByItemId.set(resolvedId, []);
        bookingSizesByItemId.get(resolvedId)!.push(qty);
      }
    }
  }

  const growthFactor = 1 + Math.max(-25, config.growthRatePct) / 100;
  const safetyBufferFactor = 1 + Math.max(0, config.safetyBufferPct) / 100;

  let totalAnalyzedUnitDays = 0;

  // 3. Evaluate forecast metrics per inventory SKU
  const skuForecasts: SkuForecastResult[] = inventory.map((item) => {
    const totalFleet = Math.max(0, item.totalQuantity || 0);
    const inRepair = Math.max(0, item.inRepairQuantity || 0);
    const usableFleet = Math.max(0, totalFleet - inRepair);
    const openMaintenanceTickets = openTicketsByItemId.get(item.id) || 0;

    // Sum open ADI procurement units for this item
    const itemSkuLower = (item.sku || '').trim().toLowerCase();
    const itemNameLower = (item.name || '').trim().toLowerCase();
    const inboundAdiUnits = openProcurement.reduce((sum, req) => {
      const reqSku = (req.manufacturerSku || '').trim().toLowerCase();
      const reqAdi = (req.adiPartNumber || '').trim().toLowerCase();
      const reqName = (req.productName || '').trim().toLowerCase();
      const matches =
        req.linkedInventoryId === item.id ||
        (itemSkuLower && (reqSku === itemSkuLower || reqAdi === itemSkuLower)) ||
        (itemNameLower && reqName === itemNameLower);
      return matches ? sum + (Number(req.quantity) || 0) : sum;
    }, 0);

    const effectiveCapacity = usableFleet + inboundAdiUnits;

    // Calculate peak concurrent units committed on any single historical day
    let maxDailyCommitted = 0;
    const dateMap = dailyItemEventDemand.get(item.id);
    if (dateMap) {
      for (const eventMap of dateMap.values()) {
        let daySum = 0;
        for (const pair of eventMap.values()) {
          daySum += Math.max(pair.quoteQty, pair.shiftQty);
        }
        if (daySum > maxDailyCommitted) {
          maxDailyCommitted = daySum;
        }
      }
    }

    const onRentFloor = Math.max(0, item.onRentQuantity || 0);
    const historicalPeakConcurrent = Math.max(maxDailyCommitted, onRentFloor);

    const bookedProjectCount = projectSetByItemId.get(item.id)?.size || (onRentFloor > 0 ? 1 : 0);
    const rawUnitDays = totalUnitDaysByItemId.get(item.id) || 0;
    const totalUnitDaysBooked = rawUnitDays > 0 ? rawUnitDays : onRentFloor;
    totalAnalyzedUnitDays += totalUnitDaysBooked;

    const bookingSizes = bookingSizesByItemId.get(item.id) || [];
    const avgBookingSize =
      bookingSizes.length > 0
        ? Math.round(
            (bookingSizes.reduce((s, n) => s + n, 0) / bookingSizes.length) * 10
          ) / 10
        : onRentFloor;

    const historicalProjectRevenue = Math.round(
      revenueByItemId.get(item.id) || onRentFloor * (item.dayRate || 0)
    );

    const seasonMultiplier = seasonMeta.categoryMultipliers[item.category] ?? 1.12;

    // Forecast upcoming season peak demand
    const projectedPeakDemand =
      historicalPeakConcurrent > 0
        ? Math.ceil(historicalPeakConcurrent * seasonMultiplier * growthFactor)
        : 0;

    // Add repair downtime reserve when high-demand items have broken units out of circulation
    const repairReserve =
      projectedPeakDemand > 0 && (inRepair > 0 || openMaintenanceTickets > 0)
        ? Math.max(inRepair, openMaintenanceTickets > 0 ? 1 : 0)
        : 0;

    const recommendedFleetTarget =
      projectedPeakDemand > 0
        ? Math.ceil(projectedPeakDemand * safetyBufferFactor) + repairReserve
        : 0;

    const netDeltaUnits = effectiveCapacity - recommendedFleetTarget;
    const recommendedOrderQty =
      item.status === 'Decommissioned' ? 0 : Math.max(0, recommendedFleetTarget - effectiveCapacity);

    const projectedUtilizationPct =
      usableFleet > 0
        ? Math.round((projectedPeakDemand / usableFleet) * 100)
        : projectedPeakDemand > 0
        ? 100
        : 0;

    let riskTier: ForecastRiskTier = 'Surplus';
    if (item.status === 'Decommissioned') {
      riskTier = 'Surplus';
    } else if (projectedPeakDemand > effectiveCapacity) {
      riskTier = 'Critical Deficit';
    } else if (recommendedOrderQty > 0 || projectedUtilizationPct >= 85) {
      riskTier = 'Tight Buffer';
    } else if (projectedUtilizationPct >= 45 || bookedProjectCount > 0) {
      riskTier = 'Balanced';
    } else {
      riskTier = 'Surplus';
    }

    const unitCost = Math.max(0, item.replacementCost || 0);
    const estimatedCapEx = Math.round(recommendedOrderQty * unitCost);
    const paybackDays =
      item.dayRate > 0 && unitCost > 0 ? Math.ceil(unitCost / item.dayRate) : null;

    // Estimated seasonal rental days captured per added unit based on observed velocity (clamped 4–18 days)
    const avgShowDaysPerUnit =
      historicalPeakConcurrent > 0
        ? Math.max(4, Math.min(18, Math.round((totalUnitDaysBooked / historicalPeakConcurrent) * 3)))
        : 6;
    const projectedSeasonalUplift =
      recommendedOrderQty > 0 ? Math.round(recommendedOrderQty * (item.dayRate || 0) * avgShowDaysPerUnit) : 0;

    return {
      item,
      usableFleet,
      inRepair,
      openMaintenanceTickets,
      inboundAdiUnits,
      effectiveCapacity,
      bookedProjectCount,
      totalUnitDaysBooked,
      avgBookingSize,
      historicalPeakConcurrent,
      historicalProjectRevenue,
      seasonMultiplier,
      projectedPeakDemand,
      recommendedFleetTarget,
      netDeltaUnits,
      recommendedOrderQty,
      projectedUtilizationPct,
      riskTier,
      estimatedCapEx,
      paybackDays,
      projectedSeasonalUplift,
    };
  });

  // Sort SKUs by urgency: Critical Deficit -> Tight Buffer -> higher recommended order / utilization -> Balanced -> Surplus
  const riskPriority: Record<ForecastRiskTier, number> = {
    'Critical Deficit': 0,
    'Tight Buffer': 1,
    Balanced: 2,
    Surplus: 3,
  };
  skuForecasts.sort((a, b) => {
    const tierDiff = riskPriority[a.riskTier] - riskPriority[b.riskTier];
    if (tierDiff !== 0) return tierDiff;
    if (b.recommendedOrderQty !== a.recommendedOrderQty) {
      return b.recommendedOrderQty - a.recommendedOrderQty;
    }
    if (b.projectedUtilizationPct !== a.projectedUtilizationPct) {
      return b.projectedUtilizationPct - a.projectedUtilizationPct;
    }
    return b.historicalPeakConcurrent - a.historicalPeakConcurrent;
  });

  // 4. Category summaries
  const categoryOrder: InventoryCategory[] = [
    'Audio',
    'Video',
    'Lighting',
    'Rigging & Power',
    'Staging & Truss',
    'Cables & Comms',
    'Packages & Bundles',
  ];

  const categorySummaries: CategoryForecastSummary[] = categoryOrder
    .map((cat) => {
      const catSkus = skuForecasts.filter((s) => s.item.category === cat);
      return {
        category: cat,
        shortName: CATEGORY_SHORT_LABELS[cat],
        skuCount: catSkus.length,
        totalFleet: catSkus.reduce((sum, s) => sum + s.item.totalQuantity, 0),
        usableFleet: catSkus.reduce((sum, s) => sum + s.usableFleet, 0),
        inboundAdiUnits: catSkus.reduce((sum, s) => sum + s.inboundAdiUnits, 0),
        historicalPeakUnits: catSkus.reduce((sum, s) => sum + s.historicalPeakConcurrent, 0),
        forecastedSeasonDemand: catSkus.reduce((sum, s) => sum + s.projectedPeakDemand, 0),
        recommendedTargetUnits: catSkus.reduce((sum, s) => sum + s.recommendedFleetTarget, 0),
        recommendedOrderUnits: catSkus.reduce((sum, s) => sum + s.recommendedOrderQty, 0),
        estimatedCapEx: catSkus.reduce((sum, s) => sum + s.estimatedCapEx, 0),
        shortfallSkus: catSkus.filter((s) => s.recommendedOrderQty > 0).length,
      };
    })
    .filter((summary) => summary.skuCount > 0);

  // 5. KPI totals
  const deficitSkus = skuForecasts.filter((s) => s.recommendedOrderQty > 0);
  const criticalDeficitCount = skuForecasts.filter((s) => s.riskTier === 'Critical Deficit').length;
  const tightBufferCount = skuForecasts.filter((s) => s.riskTier === 'Tight Buffer').length;
  const paybackValues = deficitSkus
    .map((s) => s.paybackDays)
    .filter((v): v is number => v !== null && v > 0);

  const kpis: ForecastSummaryKpis = {
    totalCatalogSkus: skuForecasts.length,
    shortfallSkuCount: deficitSkus.length,
    criticalDeficitCount,
    tightBufferCount,
    totalRecommendedUnits: deficitSkus.reduce((sum, s) => sum + s.recommendedOrderQty, 0),
    totalInboundAdiUnits: skuForecasts.reduce((sum, s) => sum + s.inboundAdiUnits, 0),
    totalEstimatedCapEx: deficitSkus.reduce((sum, s) => sum + s.estimatedCapEx, 0),
    projectedSeasonalUplift: deficitSkus.reduce((sum, s) => sum + s.projectedSeasonalUplift, 0),
    avgPaybackDays:
      paybackValues.length > 0
        ? Math.round(paybackValues.reduce((s, v) => s + v, 0) / paybackValues.length)
        : null,
    analyzedProjectsCount: analyzedProjectKeys.size,
    analyzedUnitDays: totalAnalyzedUnitDays,
  };

  return {
    seasonMeta,
    skuForecasts,
    categorySummaries,
    kpis,
  };
}
