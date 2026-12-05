import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../utils/apiClient';
import {
  ClientQuote,
  InventoryCategory,
  QuoteEquipmentItem,
} from '../types';
import {
  Building2,
  CheckCircle2,
  DollarSign,
  ExternalLink,
  Globe,
  Loader2,
  PackagePlus,
  RefreshCw,
  Search,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';

export interface AdiCatalogResult {
  adiPartNumber: string;
  manufacturerSku: string;
  brand: string;
  name: string;
  category: InventoryCategory;
  subcategory: string;
  description: string;
  estimatedUnitCost: number;
  suggestedDayRate: number;
  powerWatts?: number;
  weightLbs?: number;
  availabilityStatus: string;
  sourceMode: 'adi-partner-api' | 'gemini-search-grounding' | string;
  productUrl?: string;
}

interface AdiProposalEquipmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  /**
   * When provided, adding or re-pricing items updates an existing saved ClientQuote
   * in Firestore and recalculates its totals.
   */
  targetQuote?: ClientQuote | null;
  /**
   * When provided (e.g. inside the Create/Edit Quote Builder modal), adding an item
   * appends it directly to the draft equipmentItems array.
   */
  onAddDraftEquipmentItem?: (item: QuoteEquipmentItem) => void;
  /**
   * Default rental duration in days for newly added items.
   */
  defaultRentalDays?: number;
}

const QUICK_INTEGRATION_SEARCHES = [
  'QSC Q-SYS Core 110f v2 DSP Processor',
  'Shure ULXD4Q Quad Digital Wireless Receiver',
  'Extron DTP CrossPoint 84 4K Matrix Switcher',
  'Crestron DM-NVX-360 AV-over-IP Encoder/Decoder',
  'Netgear M4250-26G4F-PoE+ Managed AV Switch',
  'Sennheiser TeamConnect Ceiling 2 Beamforming Mic',
  'Samsung 75" QM75C 4K Commercial Display',
  'Middle Atlantic BGR-45SA 45RU Gangable AV Rack',
];

const CATEGORIES: ('All' | InventoryCategory)[] = [
  'All',
  'Audio',
  'Video',
  'Lighting',
  'Rigging & Power',
  'Staging & Truss',
  'Cables & Comms',
  'Packages & Bundles',
];

function computeQuoteFinancials(
  equipmentItems: QuoteEquipmentItem[],
  quote: Pick<
    ClientQuote,
    'laborItems' | 'logisticsFee' | 'damageWaiverPercent' | 'taxPercent' | 'clientDiscountPercent'
  >
) {
  const equipmentSubtotal = equipmentItems.reduce((sum, i) => sum + i.total, 0);
  const laborSubtotal = (quote.laborItems || []).reduce((sum, l) => sum + l.total, 0);
  const damageWaiverAmount = Number(
    ((equipmentSubtotal * (quote.damageWaiverPercent || 0)) / 100).toFixed(2)
  );
  const taxableBasis = equipmentSubtotal + damageWaiverAmount;
  const taxAmount = Number(((taxableBasis * (quote.taxPercent || 0)) / 100).toFixed(2));
  const discountAmount = Number(
    ((equipmentSubtotal * (quote.clientDiscountPercent || 0)) / 100).toFixed(2)
  );
  const totalAmount = Number(
    (
      equipmentSubtotal +
      laborSubtotal +
      (quote.logisticsFee || 0) +
      damageWaiverAmount +
      taxAmount -
      discountAmount
    ).toFixed(2)
  );

  return {
    equipmentSubtotal: Number(equipmentSubtotal.toFixed(2)),
    laborSubtotal: Number(laborSubtotal.toFixed(2)),
    damageWaiverAmount,
    taxAmount,
    totalAmount,
  };
}

export const AdiProposalEquipmentModal: React.FC<AdiProposalEquipmentModalProps> = ({
  isOpen,
  onClose,
  targetQuote,
  onAddDraftEquipmentItem,
  defaultRentalDays = 2,
}) => {
  const { quotes, inventory, addInventoryItem, updateQuote } = useApp();

  const [selectedQuoteId, setSelectedQuoteId] = useState<string>(targetQuote?.id || '');
  const [searchQuery, setSearchQuery] = useState('QSC Q-SYS Core 110f v2 DSP Processor');
  const [selectedCategory, setSelectedCategory] = useState<'All' | InventoryCategory>('All');
  const [branchZip, setBranchZip] = useState('94107');
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<AdiCatalogResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [syncToFleetOnAdd, setSyncToFleetOnAdd] = useState(true);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [repricingLineId, setRepricingLineId] = useState<string | null>(null);

  // Per-result pricing configuration state
  const [itemConfigMap, setItemConfigMap] = useState<
    Record<
      string,
      {
        pricingMode: 'integration' | 'rental';
        quantity: number;
        days: number;
        unitCost: number;
        markupPercent: number;
        customRate: number;
        discountPercent: number;
      }
    >
  >({});

  useEffect(() => {
    if (targetQuote?.id) {
      setSelectedQuoteId(targetQuote.id);
    } else if (!selectedQuoteId && quotes.length > 0) {
      setSelectedQuoteId(quotes[0].id);
    }
  }, [targetQuote?.id, quotes, selectedQuoteId]);

  const activeProposal: ClientQuote | null =
    targetQuote || quotes.find((q) => q.id === selectedQuoteId) || null;

  const effectiveDefaultDays = activeProposal
    ? Math.max(
        1,
        Math.round(
          (new Date(activeProposal.showEndDate).getTime() -
            new Date(activeProposal.showStartDate).getTime()) /
            (1000 * 60 * 60 * 24)
        ) + 1 || defaultRentalDays
      )
    : defaultRentalDays;

  const initializeResultConfigs = (items: AdiCatalogResult[]) => {
    const nextMap: typeof itemConfigMap = {};
    for (const item of items) {
      const key = item.adiPartNumber || item.manufacturerSku || item.name;
      const baseCost = Math.max(25, Number(item.estimatedUnitCost || 450));
      const markupPct = 28; // Standard 28% integration margin
      const integrationSellPrice = Math.round(baseCost * (1 + markupPct / 100));
      nextMap[key] = {
        pricingMode: 'integration',
        quantity: 1,
        days: 1,
        unitCost: baseCost,
        markupPercent: markupPct,
        customRate: integrationSellPrice,
        discountPercent: 0,
      };
    }
    setItemConfigMap(nextMap);
  };

  const handleRunSearch = async (queryOverride?: string) => {
    const q = (queryOverride ?? searchQuery).trim();
    if (q.length < 2) return;
    setIsSearching(true);
    setSearchError(null);
    try {
      const res = await authFetch('/api/adi/search', {
        method: 'POST',
        body: JSON.stringify({
          query: q,
          category: selectedCategory,
          branchZip,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `ADI Global search returned HTTP ${res.status}`);
      }
      const list: AdiCatalogResult[] = Array.isArray(data?.items) ? data.items : [];
      setResults(list);
      initializeResultConfigs(list);
    } catch (err: any) {
      setSearchError(err?.message || 'Unable to query ADI Global catalog.');
    } finally {
      setIsSearching(false);
    }
  };

  useEffect(() => {
    if (isOpen && results.length === 0 && !isSearching) {
      handleRunSearch('QSC Q-SYS Core 110f v2 DSP Processor');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const updateItemConfig = (
    key: string,
    item: AdiCatalogResult,
    patch: Partial<(typeof itemConfigMap)[string]>
  ) => {
    setItemConfigMap((prev) => {
      const current = prev[key] || {
        pricingMode: 'integration',
        quantity: 1,
        days: 1,
        unitCost: item.estimatedUnitCost || 450,
        markupPercent: 28,
        customRate: Math.round((item.estimatedUnitCost || 450) * 1.28),
        discountPercent: 0,
      };
      const merged = { ...current, ...patch };

      // Automatically recalculate customRate when switching pricingMode or changing markupPercent/unitCost
      if (patch.pricingMode === 'rental') {
        merged.days = effectiveDefaultDays;
        merged.customRate = Math.max(
          25,
          item.suggestedDayRate || Math.round(merged.unitCost * 0.085)
        );
      } else if (patch.pricingMode === 'integration') {
        merged.days = 1;
        merged.customRate = Math.round(merged.unitCost * (1 + merged.markupPercent / 100));
      } else if (
        (patch.unitCost !== undefined || patch.markupPercent !== undefined) &&
        merged.pricingMode === 'integration'
      ) {
        merged.customRate = Math.round(merged.unitCost * (1 + merged.markupPercent / 100));
      }

      return { ...prev, [key]: merged };
    });
  };

  const handleAddItemToProposal = async (item: AdiCatalogResult) => {
    const key = item.adiPartNumber || item.manufacturerSku || item.name;
    const cfg = itemConfigMap[key] || {
      pricingMode: 'integration' as const,
      quantity: 1,
      days: 1,
      unitCost: item.estimatedUnitCost || 450,
      markupPercent: 28,
      customRate: Math.round((item.estimatedUnitCost || 450) * 1.28),
      discountPercent: 0,
    };

    const effectiveDays = cfg.pricingMode === 'integration' ? 1 : Math.max(1, cfg.days);
    const gross = cfg.quantity * effectiveDays * cfg.customRate;
    const netTotal = Number((gross * (1 - (cfg.discountPercent || 0) / 100)).toFixed(2));

    let linkedInventoryId = `adi-${item.adiPartNumber || Date.now()}`;
    const existingFleetItem = inventory.find(
      (inv) =>
        inv.sku.toLowerCase() === (item.adiPartNumber || '').toLowerCase() ||
        inv.name.toLowerCase() === item.name.toLowerCase()
    );

    if (existingFleetItem) {
      linkedInventoryId = existingFleetItem.id;
    } else if (syncToFleetOnAdd) {
      const createdId = `inv-adi-${Date.now().toString().slice(-6)}`;
      linkedInventoryId = createdId;
      await addInventoryItem({
        sku: item.adiPartNumber || item.manufacturerSku || `ADI-${Date.now().toString().slice(-4)}`,
        name: `${item.brand ? `${item.brand} ` : ''}${item.name}`.trim(),
        category: item.category || 'Audio',
        subcategory: item.subcategory || 'ADI Global Integration',
        model: item.manufacturerSku || item.adiPartNumber || 'Pro AV',
        totalQuantity: Math.max(2, cfg.quantity),
        availableQuantity: Math.max(2, cfg.quantity),
        onRentQuantity: 0,
        inRepairQuantity: 0,
        status: 'Available',
        dayRate: Math.max(25, item.suggestedDayRate || Math.round(cfg.unitCost * 0.085)),
        weekRate: Math.max(100, (item.suggestedDayRate || Math.round(cfg.unitCost * 0.085)) * 3.5),
        replacementCost: cfg.unitCost,
        locationBin: 'ADI-INTEGRATION-BAY',
        barcode: `SG-ADI-${(item.adiPartNumber || '001').replace(/[^A-Z0-9]/gi, '').slice(0, 10)}`,
        powerWatts: item.powerWatts || 65,
        weightLbs: item.weightLbs || 8,
        notes: `Sourced via ADI Global Distribution (ADI Part #${item.adiPartNumber}, OEM SKU ${item.manufacturerSku}).`,
      });
    }

    const displayName = `${item.brand && !item.name.toLowerCase().includes(item.brand.toLowerCase()) ? `${item.brand} ` : ''}${item.name}`;

    const newQuoteLine: QuoteEquipmentItem = {
      id: `qe-adi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      inventoryId: linkedInventoryId,
      name: displayName,
      category: item.category || 'Audio',
      quantity: cfg.quantity,
      days: effectiveDays,
      dayRate: cfg.customRate,
      discountPercent: cfg.discountPercent,
      total: netTotal,
      adiPartNumber: item.adiPartNumber,
      manufacturerSku: item.manufacturerSku,
      brand: item.brand,
      adiUnitCost: cfg.unitCost,
      pricingMode: cfg.pricingMode,
      markupPercent: cfg.markupPercent,
      clientApprovalStatus: 'Pending',
    };

    if (onAddDraftEquipmentItem) {
      onAddDraftEquipmentItem(newQuoteLine);
      setFeedbackBanner(
        `Added "${displayName}" (${cfg.pricingMode === 'integration' ? 'ADI Integration Price' : 'ADI Rental Rate'}: $${netTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}) to active proposal draft.`
      );
      return;
    }

    if (activeProposal) {
      const nextEquipment = [...activeProposal.equipmentItems, newQuoteLine];
      const nextTotals = computeQuoteFinancials(nextEquipment, activeProposal);
      await updateQuote(activeProposal.id, {
        equipmentItems: nextEquipment,
        ...nextTotals,
      });
      setFeedbackBanner(
        `Added "${displayName}" ($${netTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}) to Proposal ${activeProposal.quoteNumber}. Updated Grand Total: $${nextTotals.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}.`
      );
    }
  };

  const handleRepriceExistingLineViaAdi = async (
    line: QuoteEquipmentItem,
    mode: 'integration' | 'rental'
  ) => {
    if (!activeProposal) return;
    setRepricingLineId(line.id);
    setFeedbackBanner(null);
    try {
      const res = await authFetch('/api/adi/verify-item', {
        method: 'POST',
        body: JSON.stringify({
          name: line.name,
          sku: line.adiPartNumber || line.manufacturerSku || '',
          model: line.manufacturerSku || line.name,
          category: line.category,
          currentReplacementCost: line.adiUnitCost || line.dayRate * 12,
          currentDayRate: line.dayRate,
        }),
      });
      const data = await res.json().catch(() => ({}));
      const v = data?.verification;
      const verifiedUnitCost = Math.max(
        50,
        Number(v?.verifiedUnitCost || line.adiUnitCost || line.dayRate * 11)
      );
      const suggestedRentalRate = Math.max(
        25,
        Number(v?.suggestedDayRate || Math.round(verifiedUnitCost * 0.085))
      );
      const markupPct = line.markupPercent ?? 28;
      const newRate =
        mode === 'integration'
          ? Math.round(verifiedUnitCost * (1 + markupPct / 100))
          : suggestedRentalRate;
      const newDays = mode === 'integration' ? 1 : Math.max(1, line.days);
      const newTotal = Number(
        (line.quantity * newDays * newRate * (1 - (line.discountPercent || 0) / 100)).toFixed(2)
      );

      const updatedLines = activeProposal.equipmentItems.map((item) =>
        item.id === line.id
          ? {
              ...item,
              days: newDays,
              dayRate: newRate,
              total: newTotal,
              adiPartNumber: v?.adiPartNumber || item.adiPartNumber || 'ADI-VERIFIED',
              manufacturerSku: v?.manufacturerSku || item.manufacturerSku,
              brand: v?.brand || item.brand,
              adiUnitCost: verifiedUnitCost,
              pricingMode: mode,
              markupPercent: markupPct,
            }
          : item
      );

      const nextTotals = computeQuoteFinancials(updatedLines, activeProposal);
      await updateQuote(activeProposal.id, {
        equipmentItems: updatedLines,
        ...nextTotals,
      });

      setFeedbackBanner(
        `Priced "${line.name}" via ADI Global (${v?.adiPartNumber || 'Live Catalog'}): Unit Cost $${verifiedUnitCost.toLocaleString()} → ${
          mode === 'integration' ? `Integration Price $${newRate.toLocaleString()}` : `Rental Day Rate $${newRate.toLocaleString()}/day`
        }.`
      );
    } catch (err: any) {
      setSearchError(err?.message || 'Unable to verify pricing with ADI Global.');
    } finally {
      setRepricingLineId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-6xl w-full overflow-hidden shadow-2xl my-auto flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-4 bg-neutral-950/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400/10 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white">
                  ADI Global Equipment Integration &amp; Proposal Pricer
                </h2>
                <span className="px-2 py-0.5 rounded bg-amber-400/15 border border-amber-400/30 text-amber-300 font-mono text-[10px] font-bold uppercase">
                  /admin/proposals
                </span>
              </div>
              <p className="text-xs text-neutral-400">
                Search live ADI Global Pro AV distribution hardware, calculate dealer cost + integration markup or daily rental rates, and inject directly into proposals.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Target Proposal Selector when not in Draft Builder mode */}
            {!onAddDraftEquipmentItem && quotes.length > 0 && (
              <div className="flex items-center gap-2 bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-1.5">
                <span className="text-[11px] font-mono uppercase text-neutral-400">
                  Target Proposal:
                </span>
                <select
                  value={activeProposal?.id || ''}
                  onChange={(e) => setSelectedQuoteId(e.target.value)}
                  className="bg-transparent text-xs font-bold text-amber-400 focus:outline-none cursor-pointer"
                >
                  {quotes.map((q) => (
                    <option key={q.id} value={q.id} className="bg-neutral-900 text-white">
                      {q.quoteNumber} — {q.eventName} (${q.totalAmount.toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="text-neutral-400 hover:text-white p-1.5 rounded-lg bg-neutral-800/80 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Feedback Banner */}
        {feedbackBanner && (
          <div className="mx-6 mt-4 px-4 py-2.5 bg-emerald-950/70 border border-emerald-500/40 rounded-lg text-xs text-emerald-200 flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{feedbackBanner}</span>
            </span>
            <button
              type="button"
              onClick={() => setFeedbackBanner(null)}
              className="text-emerald-400 hover:text-white font-mono text-[11px] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {searchError && (
          <div className="mx-6 mt-4 px-4 py-2.5 bg-rose-950/70 border border-rose-500/40 rounded-lg text-xs text-rose-200 flex items-center justify-between gap-3">
            <span>{searchError}</span>
            <button
              type="button"
              onClick={() => setSearchError(null)}
              className="text-rose-400 hover:text-white font-mono text-[11px] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Body Content */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* Search Controls */}
          <div className="bg-neutral-950/70 border border-neutral-800 rounded-xl p-4 space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleRunSearch();
              }}
              className="grid grid-cols-1 md:grid-cols-12 gap-3"
            >
              <div className="md:col-span-6 relative">
                <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search ADI Global by OEM model, SKU, or Pro AV system (e.g. Q-SYS Core 110f, Shure ULXD4Q)..."
                  className="w-full pl-10 pr-4 py-2.5 bg-neutral-900 border border-neutral-700 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="md:col-span-2">
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value as 'All' | InventoryCategory)}
                  className="w-full px-3 py-2.5 bg-neutral-900 border border-neutral-700 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat === 'All' ? 'All Categories' : cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <input
                  type="text"
                  value={branchZip}
                  onChange={(e) => setBranchZip(e.target.value)}
                  placeholder="Branch ZIP"
                  title="ADI Global Branch ZIP Code"
                  className="w-full px-3 py-2.5 bg-neutral-900 border border-neutral-700 rounded-lg text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={isSearching}
                  className="w-full py-2.5 px-4 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-neutral-950 font-bold rounded-lg text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {isSearching ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>{isSearching ? 'Pricing...' : 'Search ADI'}</span>
                </button>
              </div>
            </form>

            {/* Quick Pro AV Integration Presets */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] font-mono uppercase text-neutral-500 mr-1">
                Quick Integration Hardware:
              </span>
              {QUICK_INTEGRATION_SEARCHES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setSearchQuery(preset);
                    handleRunSearch(preset);
                  }}
                  className="px-2.5 py-1 rounded bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 hover:border-amber-400/40 text-[11px] text-neutral-300 cursor-pointer transition-colors"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* ADI Catalog Results with Interactive Integration / Rental Pricing Calculator */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-300 flex items-center gap-2">
                <Tag className="w-3.5 h-3.5 text-amber-400" />
                <span>ADI Global Catalog &amp; Proposal Line Pricer ({results.length} items)</span>
              </h3>
              <label className="flex items-center gap-2 text-xs text-neutral-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={syncToFleetOnAdd}
                  onChange={(e) => setSyncToFleetOnAdd(e.target.checked)}
                  className="accent-amber-400"
                />
                <span>Also register new ADI integration SKUs into Warehouse Fleet Inventory</span>
              </label>
            </div>

            {isSearching ? (
              <div className="py-12 bg-neutral-950/50 border border-neutral-800 rounded-xl flex flex-col items-center justify-center gap-3 text-neutral-400">
                <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
                <p className="text-xs font-mono">
                  Querying ADI Global distribution catalog &amp; live Pro AV dealer pricing...
                </p>
              </div>
            ) : results.length === 0 ? (
              <div className="py-10 bg-neutral-950/40 border border-neutral-800 rounded-xl text-center text-xs text-neutral-500">
                Search an AV integration product above to view ADI Global dealer cost and calculate proposal pricing.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {results.map((item) => {
                  const key = item.adiPartNumber || item.manufacturerSku || item.name;
                  const cfg = itemConfigMap[key] || {
                    pricingMode: 'integration' as const,
                    quantity: 1,
                    days: 1,
                    unitCost: item.estimatedUnitCost || 450,
                    markupPercent: 28,
                    customRate: Math.round((item.estimatedUnitCost || 450) * 1.28),
                    discountPercent: 0,
                  };
                  const effectiveDays = cfg.pricingMode === 'integration' ? 1 : Math.max(1, cfg.days);
                  const lineTotal = Number(
                    (
                      cfg.quantity *
                      effectiveDays *
                      cfg.customRate *
                      (1 - (cfg.discountPercent || 0) / 100)
                    ).toFixed(2)
                  );

                  return (
                    <div
                      key={key}
                      className="bg-neutral-950/80 border border-neutral-800 hover:border-neutral-700 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      {/* Product Metadata */}
                      <div className="space-y-1.5 max-w-xl">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-amber-400/15 border border-amber-400/30 text-amber-300 font-mono text-[10px] font-bold">
                            ADI #{item.adiPartNumber}
                          </span>
                          {item.manufacturerSku && (
                            <span className="px-2 py-0.5 rounded bg-neutral-800 text-neutral-300 font-mono text-[10px]">
                              OEM: {item.manufacturerSku}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-neutral-800/80 text-neutral-400 text-[10px]">
                            {item.category}
                          </span>
                          <span className="text-[11px] font-mono text-emerald-400">
                            {item.availabilityStatus}
                          </span>
                        </div>
                        <div className="text-sm font-bold text-white flex items-center gap-2">
                          <span>
                            {item.brand && !item.name.toLowerCase().includes(item.brand.toLowerCase())
                              ? `${item.brand} ${item.name}`
                              : item.name}
                          </span>
                          {item.productUrl && (
                            <a
                              href={item.productUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-neutral-500 hover:text-amber-400"
                              title="View ADI Global Product Reference"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                        <p className="text-xs text-neutral-400 leading-relaxed">
                          {item.description}
                        </p>
                      </div>

                      {/* Interactive Pricing Controls */}
                      <div className="flex flex-wrap sm:flex-nowrap items-end gap-2.5 shrink-0 bg-neutral-900/90 border border-neutral-800 p-3 rounded-xl">
                        {/* Pricing Mode Switch */}
                        <div>
                          <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                            Pricing Mode
                          </label>
                          <select
                            value={cfg.pricingMode}
                            onChange={(e) =>
                              updateItemConfig(key, item, {
                                pricingMode: e.target.value as 'integration' | 'rental',
                              })
                            }
                            className="px-2.5 py-1.5 bg-neutral-950 border border-neutral-700 rounded text-xs text-white font-semibold"
                          >
                            <option value="integration">Integration Sale (Cost + Markup)</option>
                            <option value="rental">Daily Rental Rate</option>
                          </select>
                        </div>

                        {/* ADI Dealer Cost */}
                        <div className="w-24">
                          <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                            ADI Cost ($)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={cfg.unitCost}
                            onChange={(e) =>
                              updateItemConfig(key, item, {
                                unitCost: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full px-2 py-1.5 bg-neutral-950 border border-neutral-700 rounded text-xs font-mono tabular-nums text-neutral-200"
                          />
                        </div>

                        {/* Markup % (if integration) OR Days (if rental) */}
                        {cfg.pricingMode === 'integration' ? (
                          <div className="w-20">
                            <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                              Markup %
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={300}
                              value={cfg.markupPercent}
                              onChange={(e) =>
                                updateItemConfig(key, item, {
                                  markupPercent: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-full px-2 py-1.5 bg-neutral-950 border border-neutral-700 rounded text-xs font-mono tabular-nums text-amber-300"
                            />
                          </div>
                        ) : (
                          <div className="w-16">
                            <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                              Days
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={cfg.days}
                              onChange={(e) =>
                                updateItemConfig(key, item, {
                                  days: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className="w-full px-2 py-1.5 bg-neutral-950 border border-neutral-700 rounded text-xs font-mono tabular-nums text-white"
                            />
                          </div>
                        )}

                        {/* Client Unit Rate */}
                        <div className="w-24">
                          <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                            {cfg.pricingMode === 'integration' ? 'Client Price' : 'Day Rate'}
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={cfg.customRate}
                            onChange={(e) =>
                              updateItemConfig(key, item, {
                                customRate: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full px-2 py-1.5 bg-neutral-950 border border-amber-500/40 rounded text-xs font-mono font-bold tabular-nums text-white"
                          />
                        </div>

                        {/* Qty */}
                        <div className="w-16">
                          <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                            Qty
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={cfg.quantity}
                            onChange={(e) =>
                              updateItemConfig(key, item, {
                                quantity: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="w-full px-2 py-1.5 bg-neutral-950 border border-neutral-700 rounded text-xs font-mono tabular-nums text-white text-center"
                          />
                        </div>

                        {/* Line Total + Add CTA */}
                        <div className="flex items-center gap-3 pl-2 border-l border-neutral-800">
                          <div className="text-right">
                            <span className="block text-[10px] font-mono uppercase text-neutral-500">
                              Line Total
                            </span>
                            <span className="text-sm font-bold font-mono text-amber-400 tabular-nums">
                              ${lineTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleAddItemToProposal(item)}
                            className="px-3.5 py-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold rounded-lg text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <PackagePlus className="w-3.5 h-3.5" />
                            <span>Add to Proposal</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Existing Proposal Equipment Table with 1-Click "Price via ADI Global" */}
          {activeProposal && !onAddDraftEquipmentItem && (
            <div className="bg-neutral-950/70 border border-neutral-800 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2">
                    <Building2 className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      Active Proposal Equipment Manifest — {activeProposal.quoteNumber} ({activeProposal.eventName})
                    </span>
                  </h3>
                  <p className="text-[11px] text-neutral-400">
                    Re-price any existing quote line item through ADI Global live dealer cost + integration markup or rental rate.
                  </p>
                </div>
                <div className="text-xs font-mono text-amber-400 font-bold tabular-nums">
                  Equipment Subtotal: $
                  {activeProposal.equipmentSubtotal.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                  })}{' '}
                  · Proposal Total: $
                  {activeProposal.totalAmount.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                  })}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-900/90 text-neutral-400 font-mono text-[10px] uppercase border-b border-neutral-800">
                    <tr>
                      <th className="py-2.5 px-4">Equipment / Integration Item</th>
                      <th className="py-2.5 px-3">ADI Part / Mode</th>
                      <th className="py-2.5 px-3 text-center">Qty</th>
                      <th className="py-2.5 px-3 text-center">Days</th>
                      <th className="py-2.5 px-3 text-right">ADI Cost</th>
                      <th className="py-2.5 px-3 text-right">Rate / Price</th>
                      <th className="py-2.5 px-3 text-right">Line Total</th>
                      <th className="py-2.5 px-4 text-right">ADI Global Pricing Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800/70">
                    {activeProposal.equipmentItems.map((line) => {
                      const isRepricing = repricingLineId === line.id;
                      return (
                        <tr key={line.id} className="hover:bg-neutral-900/40">
                          <td className="py-2.5 px-4 font-semibold text-white">
                            <div>{line.name}</div>
                            <div className="text-[10px] text-neutral-500">{line.category}</div>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px]">
                            {line.adiPartNumber ? (
                              <span className="text-amber-300">
                                #{line.adiPartNumber} ({line.pricingMode || 'rental'})
                              </span>
                            ) : (
                              <span className="text-neutral-500">Fleet Inventory</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono tabular-nums text-neutral-200">
                            {line.quantity}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono tabular-nums text-neutral-200">
                            {line.days}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-400">
                            {line.adiUnitCost ? `$${line.adiUnitCost.toFixed(2)}` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-white">
                            ${line.dayRate.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-amber-400">
                            ${line.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isRepricing}
                                onClick={() => handleRepriceExistingLineViaAdi(line, 'integration')}
                                className="px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 border border-amber-500/30 rounded text-[11px] font-semibold text-amber-300 cursor-pointer flex items-center gap-1 disabled:opacity-50"
                                title="Verify ADI Global dealer cost and price as integration hardware sale"
                              >
                                {isRepricing ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <DollarSign className="w-3 h-3" />
                                )}
                                <span>ADI Integration Price</span>
                              </button>
                              <button
                                type="button"
                                disabled={isRepricing}
                                onClick={() => handleRepriceExistingLineViaAdi(line, 'rental')}
                                className="px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded text-[11px] font-semibold text-neutral-200 cursor-pointer flex items-center gap-1 disabled:opacity-50"
                                title="Verify ADI Global replacement cost and update daily rental rate"
                              >
                                <RefreshCw className="w-3 h-3 text-emerald-400" />
                                <span>ADI Rental Rate</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
