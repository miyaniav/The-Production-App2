import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../utils/apiClient';
import {
  AdiCatalogItem,
  AdiProcurementStatus,
  GroundingSource,
  InventoryCategory,
  InventoryItem,
} from '../types';
import { exportToCSV, formatCsvCurrencyNumber, getCsvDateStamp } from '../utils/csvExport';
import {
  X,
  Search,
  Globe,
  PackagePlus,
  ShoppingCart,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Download,
  Trash2,
  AlertCircle,
  Zap,
  ShieldCheck,
  Building2,
} from 'lucide-react';

interface AdiGlobalModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface AdiServiceStatus {
  adiPartnerApiConfigured: boolean;
  searchGroundingConfigured: boolean;
  groundingModel: string;
  maskedAccount: string | null;
}

interface VerificationResult {
  verifiedName: string;
  adiPartNumber: string;
  estimatedReplacementCost: number;
  suggestedDayRate: number;
  powerWatts: number;
  weightLbs: number;
  lifecycleStatus: string;
  technicalNotes: string;
}

const QUICK_SEARCH_PRESETS = [
  'Shure ULXD4Q Wireless',
  'QSC Q-SYS Core 110f',
  'Extron DTP CrossPoint',
  'Belden 1694A SDI Reel',
  'Samsung Commercial 75 4K',
  'Tripp Lite SmartOnline UPS',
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

function isSafeExternalUrl(uri?: string): boolean {
  if (!uri) return false;
  return uri.startsWith('https://') || uri.startsWith('http://');
}

export const AdiGlobalModal: React.FC<AdiGlobalModalProps> = ({ isOpen, onClose }) => {
  const {
    inventory,
    addInventoryItem,
    updateInventoryItem,
    procurementRequests,
    addProcurementRequest,
    updateProcurementRequest,
    deleteProcurementRequest,
    receiveProcurementToInventory,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'search' | 'queue' | 'verify'>('search');
  const [statusInfo, setStatusInfo] = useState<AdiServiceStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);

  // Catalog Search & Grounding State
  const [query, setQuery] = useState('');
  const [categoryHint, setCategoryHint] = useState<'All' | InventoryCategory>('All');
  const [branchZip, setBranchZip] = useState('94107');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchSummary, setSearchSummary] = useState<string | null>(null);
  const [partnerApiUsed, setPartnerApiUsed] = useState(false);
  const [partnerApiNote, setPartnerApiNote] = useState<string | null>(null);
  const [catalogResults, setCatalogResults] = useState<AdiCatalogItem[]>([]);
  const [groundingSources, setGroundingSources] = useState<GroundingSource[]>([]);
  const [reqQuantities, setReqQuantities] = useState<Record<string, number>>({});
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  // Procurement Queue Filter
  const [queueStatusFilter, setQueueStatusFilter] = useState<'All' | AdiProcurementStatus>('All');

  // Verify Fleet SKU State
  const [selectedInventoryId, setSelectedInventoryId] = useState<string>('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verificationData, setVerificationData] = useState<VerificationResult | null>(null);
  const [verifySources, setVerifySources] = useState<GroundingSource[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setStatusLoading(true);
    authFetch('/api/adi/status')
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) setStatusInfo(data);
      })
      .catch(() => {
        if (!cancelled) setStatusInfo(null);
      })
      .finally(() => {
        if (!cancelled) setStatusLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!selectedInventoryId && inventory.length > 0) {
      setSelectedInventoryId(inventory[0].id);
    }
  }, [inventory, selectedInventoryId]);

  useEffect(() => {
    if (!actionFeedback) return;
    const timer = setTimeout(() => setActionFeedback(null), 4500);
    return () => clearTimeout(timer);
  }, [actionFeedback]);

  if (!isOpen) return null;

  const handleCatalogSearch = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? query).trim();
    if (!q || q.length < 2) {
      setSearchError('Enter at least 2 characters to search ADI Global.');
      return;
    }
    if (overrideQuery) setQuery(overrideQuery);

    setSearching(true);
    setSearchError(null);

    try {
      const response = await authFetch('/api/adi/search', {
        method: 'POST',
        body: JSON.stringify({
          query: q,
          category: categoryHint,
          branchZip: branchZip.trim() || '94107',
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || `ADI search failed (${response.status})`);
      }
      setCatalogResults(Array.isArray(data.items) ? data.items : []);
      setGroundingSources(Array.isArray(data.groundingSources) ? data.groundingSources : []);
      setSearchSummary(data.searchSummary || null);
      setPartnerApiUsed(Boolean(data.partnerApiUsed));
      setPartnerApiNote(data.partnerApiNote || null);
    } catch (err: any) {
      setSearchError(err?.message || 'Unable to query ADI Global catalog.');
    } finally {
      setSearching(false);
    }
  };

  const getQtyForItem = (key: string) => Math.max(1, reqQuantities[key] || 1);

  const handleImportToFleet = async (item: AdiCatalogItem) => {
    const qty = getQtyForItem(item.adiPartNumber);
    const barcode = `SG-${Math.floor(10000 + Math.random() * 90000)}`;
    const dayRate = Math.max(15, Math.round(item.suggestedDayRate || (item.estimatedUnitCost || 300) * 0.08));

    await addInventoryItem({
      sku: item.manufacturerSku || item.adiPartNumber,
      name: item.name,
      category: item.category,
      subcategory: item.subcategory || 'ADI Global',
      model: item.manufacturerSku || item.adiPartNumber,
      status: 'Available',
      totalQuantity: qty,
      availableQuantity: qty,
      onRentQuantity: 0,
      inRepairQuantity: 0,
      dayRate,
      weekRate: dayRate * 3,
      replacementCost: item.estimatedUnitCost || 0,
      locationBin: 'Receiving Dock',
      barcode,
      powerWatts: item.powerWatts || 0,
      weightLbs: item.weightLbs || 0,
      notes: `Sourced via ADI Global (${item.brand} · ADI# ${item.adiPartNumber}). ${item.description || ''}`.trim(),
    });

    setActionFeedback(`Added ${qty}x ${item.name} directly to Warehouse Fleet.`);
  };

  const handleCreateRequisition = async (item: AdiCatalogItem) => {
    const qty = getQtyForItem(item.adiPartNumber);
    const unitCost = item.estimatedUnitCost || 0;
    await addProcurementRequest({
      adiPartNumber: item.adiPartNumber,
      manufacturerSku: item.manufacturerSku || item.adiPartNumber,
      productName: item.name,
      brand: item.brand,
      category: item.category,
      quantity: qty,
      unitCost,
      estimatedTotal: Math.round(unitCost * qty * 100) / 100,
      branchLocation: `ZIP ${branchZip || '94107'}`,
      status: 'Requested',
      groundingSources: groundingSources.slice(0, 4),
      notes: item.description,
    });
    setActionFeedback(`Queued ADI requisition for ${qty}x ${item.name}.`);
  };

  const handleVerifyFleetItem = async () => {
    const target: InventoryItem | undefined = inventory.find((i) => i.id === selectedInventoryId);
    if (!target) return;

    setVerifying(true);
    setVerifyError(null);
    setVerificationData(null);

    try {
      const response = await authFetch('/api/adi/verify-item', {
        method: 'POST',
        body: JSON.stringify({
          name: target.name,
          sku: target.sku,
          model: target.model,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || `Verification failed (${response.status})`);
      }
      setVerificationData(data.verification || null);
      setVerifySources(Array.isArray(data.groundingSources) ? data.groundingSources : []);
    } catch (err: any) {
      setVerifyError(err?.message || 'Failed to verify item specs.');
    } finally {
      setVerifying(false);
    }
  };

  const handleApplyVerifiedSpecs = async () => {
    const target = inventory.find((i) => i.id === selectedInventoryId);
    if (!target || !verificationData) return;

    const updates: Partial<InventoryItem> = {};
    if (verificationData.estimatedReplacementCost > 0) {
      updates.replacementCost = verificationData.estimatedReplacementCost;
    }
    if (verificationData.suggestedDayRate > 0) {
      updates.dayRate = verificationData.suggestedDayRate;
      updates.weekRate = verificationData.suggestedDayRate * 3;
    }
    if (verificationData.powerWatts > 0) {
      updates.powerWatts = verificationData.powerWatts;
    }
    if (verificationData.weightLbs > 0) {
      updates.weightLbs = verificationData.weightLbs;
    }

    await updateInventoryItem(target.id, updates);
    setActionFeedback(`Updated ${target.name} pricing and technical specs in fleet inventory.`);
  };

  const filteredRequests = procurementRequests.filter((req) =>
    queueStatusFilter === 'All' ? true : req.status === queueStatusFilter
  );

  const openRequestsCount = procurementRequests.filter(
    (r) => r.status === 'Requested' || r.status === 'Ordered'
  ).length;

  const handleExportQueueCSV = () => {
    if (filteredRequests.length === 0) return;
    const headers = [
      'Requisition ID',
      'ADI Part Number',
      'Manufacturer SKU',
      'Brand',
      'Product Name',
      'Category',
      'Quantity',
      'Unit Cost ($)',
      'Estimated Total ($)',
      'Branch ZIP / Location',
      'Status',
      'Requested By',
      'Created At',
    ];
    const rows = filteredRequests.map((r) => [
      r.id,
      r.adiPartNumber,
      r.manufacturerSku,
      r.brand,
      r.productName,
      r.category,
      r.quantity,
      formatCsvCurrencyNumber(r.unitCost),
      formatCsvCurrencyNumber(r.estimatedTotal),
      r.branchLocation,
      r.status,
      r.requestedBy,
      r.createdAt,
    ]);
    exportToCSV(`adi_procurement_queue_${getCsvDateStamp()}`, headers, rows);
  };

  const selectedFleetItem = inventory.find((i) => i.id === selectedInventoryId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 border-b border-neutral-800 bg-neutral-950/70 shrink-0">
          <div>
            <div className="flex items-center gap-2.5">
              <Building2 className="w-5 h-5 text-amber-400" />
              <h2 className="text-base font-bold text-white tracking-tight">
                ADI Global Distribution · Catalog & Procurement
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[11px] text-neutral-400 font-mono">
              <span>
                Partner API:{' '}
                {statusLoading ? (
                  'Checking...'
                ) : statusInfo?.adiPartnerApiConfigured ? (
                  <span className="text-emerald-400">
                    Connected {statusInfo.maskedAccount ? `(${statusInfo.maskedAccount})` : ''}
                  </span>
                ) : (
                  <span className="text-neutral-300">Web Search Grounded Mode</span>
                )}
              </span>
              <span className="text-neutral-700">·</span>
              <span>
                Search Grounding:{' '}
                {statusInfo?.searchGroundingConfigured ? (
                  <span className="text-emerald-400">
                    Active ({statusInfo.groundingModel})
                  </span>
                ) : (
                  <span className="text-rose-400">Server Key Missing</span>
                )}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="self-end sm:self-auto p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors cursor-pointer"
            aria-label="Close ADI Global Modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 px-6 pt-3 border-b border-neutral-800 bg-neutral-950/40 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('search')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'search'
                ? 'border-amber-400 text-amber-400'
                : 'border-transparent text-neutral-400 hover:text-white'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>Catalog Search & Grounding</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'queue'
                ? 'border-amber-400 text-amber-400'
                : 'border-transparent text-neutral-400 hover:text-white'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>Procurement Queue</span>
            <span className="font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-300 border border-neutral-700">
              {openRequestsCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('verify')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'verify'
                ? 'border-amber-400 text-amber-400'
                : 'border-transparent text-neutral-400 hover:text-white'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Verify Fleet SKUs</span>
          </button>
        </div>

        {/* Action Feedback Banner */}
        {actionFeedback && (
          <div className="mx-6 mt-4 px-4 py-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex items-center justify-between text-xs text-emerald-300 shrink-0">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{actionFeedback}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionFeedback(null)}
              className="text-emerald-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Modal Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {activeTab === 'search' && (
            <>
              {/* Search Form */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleCatalogSearch();
                }}
                className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-3"
              >
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-6 relative">
                    <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search ADI Global SKU, brand, or AV hardware (e.g. QSC Core 110f, Shure ULXD)"
                      className="w-full pl-9 pr-3 py-2 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <select
                      value={categoryHint}
                      onChange={(e) => setCategoryHint(e.target.value as 'All' | InventoryCategory)}
                      className="w-full px-3 py-2 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                    >
                      {CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          Category: {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-1">
                    <input
                      type="text"
                      value={branchZip}
                      onChange={(e) => setBranchZip(e.target.value)}
                      placeholder="ZIP"
                      aria-label="Branch ZIP Code"
                      className="w-full px-2.5 py-2 bg-neutral-900 border border-neutral-800 rounded-lg text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <button
                      type="submit"
                      disabled={searching}
                      className="w-full flex items-center justify-center gap-1.5 px-4 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-neutral-950 font-bold text-xs rounded-lg transition-colors cursor-pointer"
                    >
                      {searching ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Searching...</span>
                        </>
                      ) : (
                        <>
                          <Globe className="w-3.5 h-3.5" />
                          <span>Search ADI</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Quick Search Presets */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] font-mono text-neutral-500 mr-1">Quick lookups:</span>
                  {QUICK_SEARCH_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleCatalogSearch(preset)}
                      disabled={searching}
                      className="px-2.5 py-1 rounded-md bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-[11px] text-neutral-300 hover:text-amber-400 transition-colors cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </form>

              {searchError && (
                <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-xl flex items-start gap-2.5 text-xs text-rose-300">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-rose-200">Catalog Lookup Error</div>
                    <p className="mt-0.5">{searchError}</p>
                  </div>
                </div>
              )}

              {searchSummary && (
                <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-400 mr-2">
                      {partnerApiUsed ? 'ADI Partner API + Search Grounded' : 'Google Search Grounded'}
                    </span>
                    <span>{searchSummary}</span>
                    {partnerApiNote && (
                      <p className="text-[11px] text-neutral-500 mt-1">{partnerApiNote}</p>
                    )}
                  </div>
                </div>
              )}

              {/* Results Grid */}
              {catalogResults.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {catalogResults.map((item, idx) => {
                    const key = `${item.adiPartNumber}-${idx}`;
                    const qty = getQtyForItem(item.adiPartNumber);
                    return (
                      <div
                        key={key}
                        className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-[11px] font-mono text-amber-400">
                                {item.brand} · ADI# {item.adiPartNumber}
                              </div>
                              <h3 className="text-sm font-bold text-white leading-snug mt-0.5">
                                {item.name}
                              </h3>
                            </div>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-neutral-300 shrink-0">
                              {item.category}
                            </span>
                          </div>

                          <p className="text-xs text-neutral-400 leading-relaxed">
                            {item.description}
                          </p>

                          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-neutral-800/80 text-xs">
                            <div>
                              <div className="text-[10px] font-mono text-neutral-500">Est. Unit Cost</div>
                              <div className="font-mono font-bold text-white tabular-nums">
                                ${item.estimatedUnitCost.toLocaleString()}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-mono text-neutral-500">Day Rate</div>
                              <div className="font-mono font-bold text-emerald-400 tabular-nums">
                                ${item.suggestedDayRate.toLocaleString()}/d
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-mono text-neutral-500">Specs</div>
                              <div className="font-mono text-neutral-300 tabular-nums">
                                {item.powerWatts || 0}W · {item.weightLbs || 0}lb
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-neutral-400 pt-1">
                            <span>
                              OEM: <span className="font-mono text-neutral-200">{item.manufacturerSku}</span> ·{' '}
                              <span className="text-emerald-400">{item.availabilityStatus}</span>
                            </span>
                            {isSafeExternalUrl(item.productUrl) && (
                              <a
                                href={item.productUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300"
                              >
                                <span>Source</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>

                        {/* Actions Footer */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-neutral-800">
                          <div className="flex items-center gap-1.5">
                            <label className="text-[11px] text-neutral-400 font-mono">Qty</label>
                            <input
                              type="number"
                              min={1}
                              max={250}
                              value={qty}
                              onChange={(e) =>
                                setReqQuantities((prev) => ({
                                  ...prev,
                                  [item.adiPartNumber]: Math.max(1, Number(e.target.value) || 1),
                                }))
                              }
                              className="w-16 px-2 py-1 bg-neutral-900 border border-neutral-800 rounded text-xs font-mono text-white tabular-nums focus:outline-none focus:border-amber-400"
                            />
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleCreateRequisition(item)}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg text-xs font-medium transition-colors cursor-pointer"
                            >
                              <ShoppingCart className="w-3.5 h-3.5 text-amber-400" />
                              <span>Queue Order</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleImportToFleet(item)}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-neutral-950 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                            >
                              <PackagePlus className="w-3.5 h-3.5" />
                              <span>Import to Fleet</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                !searching && (
                  <div className="p-8 bg-neutral-950 border border-neutral-800 rounded-xl text-center space-y-2">
                    <Globe className="w-7 h-7 text-amber-400 mx-auto" />
                    <div className="text-sm font-semibold text-white">
                      Search ADI Global Catalog & Live Web Specs
                    </div>
                    <p className="text-xs text-neutral-400 max-w-md mx-auto">
                      Query commercial audio, video matrix switchers, displays, cabling reels, and power distribution directly from ADI Global partner APIs and Gemini 4 Hydrogen Search Grounding.
                    </p>
                  </div>
                )
              )}

              {/* Grounding Citations */}
              {groundingSources.length > 0 && (
                <div className="p-4 bg-neutral-950 border border-neutral-800 rounded-xl space-y-2">
                  <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-emerald-400">
                    <Globe className="w-3.5 h-3.5" />
                    <span>Verified Search Grounding Citations ({groundingSources.length})</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {groundingSources.map((src, idx) =>
                      isSafeExternalUrl(src.uri) ? (
                        <a
                          key={`${src.uri}-${idx}`}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-xs text-neutral-300 hover:text-amber-400 transition-colors max-w-xs"
                        >
                          <span className="truncate">{src.title}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ) : null
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'queue' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['All', 'Requested', 'Ordered', 'Received', 'Cancelled'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setQueueStatusFilter(st)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        queueStatusFilter === st
                          ? 'bg-amber-400/15 border-amber-400/50 text-amber-400'
                          : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleExportQueueCSV}
                  disabled={filteredRequests.length === 0}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40 text-xs font-medium text-neutral-200 border border-neutral-700 rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-amber-400" />
                  <span>Export Requisitions CSV</span>
                </button>
              </div>

              {filteredRequests.length === 0 ? (
                <div className="p-8 bg-neutral-950 border border-neutral-800 rounded-xl text-center text-xs text-neutral-400">
                  No ADI Global procurement requisitions match this filter. Search the ADI catalog to queue items for warehouse receiving.
                </div>
              ) : (
                <div className="bg-neutral-950 border border-neutral-800 rounded-xl overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-neutral-800 text-[11px] font-mono uppercase text-neutral-500">
                      <tr>
                        <th className="px-4 py-3">Product / ADI Part #</th>
                        <th className="px-4 py-3">Qty</th>
                        <th className="px-4 py-3">Est. Total</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Workflow Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-800/80">
                      {filteredRequests.map((req) => (
                        <tr key={req.id} className="hover:bg-neutral-900/60">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-white">{req.productName}</div>
                            <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
                              {req.brand} · ADI# {req.adiPartNumber} · {req.branchLocation}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-white">
                            {req.quantity}
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-white">
                            ${req.estimatedTotal.toLocaleString()}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`text-[11px] font-mono font-semibold ${
                                req.status === 'Received'
                                  ? 'text-emerald-400'
                                  : req.status === 'Ordered'
                                  ? 'text-amber-400'
                                  : req.status === 'Cancelled'
                                  ? 'text-neutral-500'
                                  : 'text-cyan-400'
                              }`}
                            >
                              {req.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {req.status === 'Requested' && (
                                <button
                                  type="button"
                                  onClick={() => updateProcurementRequest(req.id, { status: 'Ordered' })}
                                  className="px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded text-[11px] font-medium cursor-pointer"
                                >
                                  Mark Ordered
                                </button>
                              )}
                              {(req.status === 'Requested' || req.status === 'Ordered') && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const item = await receiveProcurementToInventory(req.id);
                                    if (item) {
                                      setActionFeedback(
                                        `Received ${req.quantity}x ${item.name} into Warehouse Inventory.`
                                      );
                                    }
                                  }}
                                  className="px-2.5 py-1 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 rounded text-[11px] font-semibold cursor-pointer"
                                >
                                  Receive to Inventory
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => deleteProcurementRequest(req.id)}
                                className="p-1 text-neutral-500 hover:text-rose-400 rounded cursor-pointer"
                                title="Delete requisition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'verify' && (
            <div className="space-y-4">
              <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-3">
                <div className="text-xs font-semibold text-white">
                  Verify Existing Fleet Equipment via ADI / Manufacturer Search Grounding
                </div>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-9">
                    <select
                      value={selectedInventoryId}
                      onChange={(e) => setSelectedInventoryId(e.target.value)}
                      className="w-full px-3 py-2 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                    >
                      {inventory.map((item) => (
                        <option key={item.id} value={item.id}>
                          [{item.sku}] {item.name} — Current Value: ${item.replacementCost.toLocaleString()}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-3">
                    <button
                      type="button"
                      onClick={handleVerifyFleetItem}
                      disabled={verifying || !selectedInventoryId}
                      className="w-full flex items-center justify-center gap-1.5 px-4 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-neutral-950 font-bold text-xs rounded-lg transition-colors cursor-pointer"
                    >
                      {verifying ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Verifying...</span>
                        </>
                      ) : (
                        <>
                          <Zap className="w-3.5 h-3.5" />
                          <span>Verify Live Specs</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {verifyError && (
                <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{verifyError}</span>
                </div>
              )}

              {verificationData && selectedFleetItem && (
                <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-800 pb-3">
                    <div>
                      <div className="text-[11px] font-mono text-emerald-400">
                        Verified by Gemini 4 Hydrogen Search Grounding · {verificationData.lifecycleStatus}
                      </div>
                      <h3 className="text-sm font-bold text-white mt-0.5">
                        {verificationData.verifiedName}
                      </h3>
                      <div className="text-[11px] font-mono text-neutral-400">
                        ADI / OEM Part #: {verificationData.adiPartNumber}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleApplyVerifiedSpecs}
                      className="px-4 py-2 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                    >
                      Apply Verified Specs to Fleet Asset
                    </button>
                  </div>

                  <p className="text-xs text-neutral-300 leading-relaxed">
                    {verificationData.technicalNotes}
                  </p>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-lg bg-neutral-900 border border-neutral-800">
                      <div className="text-[10px] font-mono text-neutral-500">Replacement Cost</div>
                      <div className="font-mono font-bold text-white tabular-nums mt-0.5">
                        ${verificationData.estimatedReplacementCost.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-neutral-500 mt-0.5">
                        Current: ${selectedFleetItem.replacementCost.toLocaleString()}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-neutral-900 border border-neutral-800">
                      <div className="text-[10px] font-mono text-neutral-500">Suggested Day Rate</div>
                      <div className="font-mono font-bold text-emerald-400 tabular-nums mt-0.5">
                        ${verificationData.suggestedDayRate.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-neutral-500 mt-0.5">
                        Current: ${selectedFleetItem.dayRate.toLocaleString()}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-neutral-900 border border-neutral-800">
                      <div className="text-[10px] font-mono text-neutral-500">Power Draw</div>
                      <div className="font-mono font-bold text-white tabular-nums mt-0.5">
                        {verificationData.powerWatts} W
                      </div>
                      <div className="text-[10px] text-neutral-500 mt-0.5">
                        Current: {selectedFleetItem.powerWatts || 0} W
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-neutral-900 border border-neutral-800">
                      <div className="text-[10px] font-mono text-neutral-500">Unit Weight</div>
                      <div className="font-mono font-bold text-white tabular-nums mt-0.5">
                        {verificationData.weightLbs} lbs
                      </div>
                      <div className="text-[10px] text-neutral-500 mt-0.5">
                        Current: {selectedFleetItem.weightLbs || 0} lbs
                      </div>
                    </div>
                  </div>

                  {verifySources.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-neutral-800">
                      {verifySources.map((src, idx) =>
                        isSafeExternalUrl(src.uri) ? (
                          <a
                            key={`${src.uri}-${idx}`}
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-[11px] text-neutral-300 hover:text-amber-400"
                          >
                            <span className="truncate max-w-[220px]">{src.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ) : null
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
