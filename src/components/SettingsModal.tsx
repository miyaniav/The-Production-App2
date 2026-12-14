import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { mergePayrollTaxConfig } from '../utils/payrollTax';
import { BillingPanel } from './BillingPanel';
import { Settings, X, RefreshCw, Check, Trash2, AlertTriangle, CreditCard } from 'lucide-react';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'company' | 'billing';
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'company',
}) => {
  const {
    settings,
    activeOrg,
    updateSettings,
    resetAllData,
    clearAllData,
    isClearingData,
    userHasPermission,
    activeRole,
  } = useApp();
  const [modalTab, setModalTab] = useState<'company' | 'billing'>(initialTab);
  const [formData, setFormData] = useState(settings);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'sync' | 'clear' | null>(null);

  useEffect(() => {
    if (isOpen) {
      setModalTab(initialTab);
      setFormData(settings);
      setConfirmAction(null);
      setStatusMessage(null);
    }
  }, [isOpen, settings, initialTab]);

  const canEdit = userHasPermission('canManageCompanySettings');

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    updateSettings(formData);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2000);
  };

  const handleConfirmSync = async () => {
    if (!canEdit) return;
    await resetAllData();
    setConfirmAction(null);
    setStatusMessage('Re-synced records from Cloud Firestore.');
    setTimeout(() => setStatusMessage(null), 3000);
  };

  const handleConfirmClearAll = async () => {
    if (!canEdit || isClearingData) return;
    await clearAllData({ includeTeamAccounts: true });
    setConfirmAction(null);
    setStatusMessage('All operational data has been cleared.');
    setTimeout(() => setStatusMessage(null), 4000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto overscroll-contain p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
          <div className="flex items-center gap-2">
            {modalTab === 'billing' ? (
              <CreditCard className="w-5 h-5 text-amber-400" />
            ) : (
              <Settings className="w-5 h-5 text-amber-400" />
            )}
            <h2 className="text-base font-bold text-white">
              {modalTab === 'billing'
                ? `${activeOrg?.name || 'Workspace'} · Billing & Subscription`
                : 'Company Profile & Operational Defaults'}
            </h2>
          </div>
          <button onClick={onClose} className="text-neutral-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Tab Switcher */}
        <div className="flex bg-neutral-950 p-1 rounded-xl border border-neutral-800 text-xs">
          <button
            type="button"
            onClick={() => setModalTab('company')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg font-semibold transition-colors cursor-pointer ${
              modalTab === 'company'
                ? 'bg-neutral-800 text-white'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Company &amp; Defaults</span>
          </button>
          <button
            type="button"
            onClick={() => setModalTab('billing')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg font-semibold transition-colors cursor-pointer ${
              modalTab === 'billing'
                ? 'bg-neutral-800 text-white'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5 text-amber-400" />
            <span>Billing &amp; Subscription</span>
          </button>
        </div>

        {modalTab === 'billing' ? (
          <BillingPanel />
        ) : (
          <>
            {!canEdit && (
              <div className="p-3 bg-amber-400/10 border border-amber-400/20 rounded-xl text-xs text-amber-300">
                🔒 <strong>View-Only Mode:</strong> Company profile and operational defaults are managed exclusively by Administrators. You are currently viewing as <strong>{activeRole}</strong>.
              </div>
            )}

            {statusMessage && (
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>{statusMessage}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-neutral-300 mb-1 font-medium">Company Name</label>
                  <input
                    type="text"
                    value={formData.companyName}
                    onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
                    placeholder={activeOrg?.name || 'StageGrid AV'}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

            <div className="sm:col-span-2">
              <label className="block text-neutral-300 mb-1">Tagline</label>
              <input
                type="text"
                value={formData.tagline}
                onChange={(e) => setFormData({ ...formData, tagline: e.target.value })}
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-neutral-300 mb-1">Contact Email</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-neutral-300 mb-1">Contact Phone</label>
              <input
                type="text"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-neutral-300 mb-1">Web Address</label>
              <input
                type="url"
                value={formData.website}
                onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                placeholder="https://stagegrid.shop"
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-neutral-300 mb-1">Warehouse & Office Address</label>
              <input
                type="text"
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-neutral-300 mb-1">Default Tax Rate (%)</label>
              <input
                type="number"
                step="0.1"
                value={formData.defaultTaxRate}
                onChange={(e) =>
                  setFormData({ ...formData, defaultTaxRate: Number(e.target.value) })
                }
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white font-mono focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-neutral-300 mb-1">Default Damage Waiver (%)</label>
              <input
                type="number"
                step="0.5"
                value={formData.defaultDamageWaiver}
                onChange={(e) =>
                  setFormData({ ...formData, defaultDamageWaiver: Number(e.target.value) })
                }
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white font-mono focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-neutral-300 mb-1">Standalone Labor-Only Markup (%)</label>
              <input
                type="number"
                step="1"
                min="0"
                value={mergePayrollTaxConfig(formData.payrollTaxConfig).standaloneLaborMarkupPercent}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    payrollTaxConfig: {
                      ...mergePayrollTaxConfig(formData.payrollTaxConfig),
                      standaloneLaborMarkupPercent: Number(e.target.value),
                    },
                  })
                }
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-amber-300 font-mono focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-neutral-300 mb-1">GA SUTA Rate (%) / Workers&apos; Comp (%)</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  value={mergePayrollTaxConfig(formData.payrollTaxConfig).gaSutaRate}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      payrollTaxConfig: {
                        ...mergePayrollTaxConfig(formData.payrollTaxConfig),
                        gaSutaRate: Number(e.target.value),
                      },
                    })
                  }
                  className="w-1/2 px-2.5 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white font-mono focus:outline-none focus:border-amber-400"
                />
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  value={mergePayrollTaxConfig(formData.payrollTaxConfig).workersCompRate}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      payrollTaxConfig: {
                        ...mergePayrollTaxConfig(formData.payrollTaxConfig),
                        workersCompRate: Number(e.target.value),
                      },
                    })
                  }
                  className="w-1/2 px-2.5 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white font-mono focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-neutral-300 mb-1">Standard Rental Agreement Terms & Conditions</label>
              <textarea
                rows={5}
                value={formData.termsAndConditions}
                onChange={(e) => setFormData({ ...formData, termsAndConditions: e.target.value })}
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-white font-mono text-[11px] focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          {confirmAction && (
            <div className="p-3 bg-rose-950/40 border border-rose-800/70 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2 text-rose-200">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>
                  {confirmAction === 'clear'
                    ? 'Permanently delete all inventory, quotes, invoices, shifts, clients, staff, applications, diagrams, and logs from this workspace and Cloud Firestore?'
                    : 'Reload live records from Cloud Firestore and overwrite local cache?'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  disabled={isClearingData}
                  className="px-2.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmAction === 'clear' ? handleConfirmClearAll : handleConfirmSync}
                  disabled={isClearingData}
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {confirmAction === 'clear'
                    ? isClearingData
                      ? 'Clearing...'
                      : 'Confirm Clear All'
                    : 'Confirm Re-sync'}
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-neutral-800">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction('sync')}
                disabled={!canEdit || isClearingData}
                className="flex items-center gap-1.5 px-3 py-2 text-neutral-300 hover:text-white hover:bg-neutral-800 rounded-lg border border-neutral-700 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Re-sync Live Database</span>
              </button>

              <button
                type="button"
                onClick={() => setConfirmAction('clear')}
                disabled={!canEdit || isClearingData}
                className="flex items-center gap-1.5 px-3 py-2 text-rose-400 hover:text-rose-300 hover:bg-rose-950/40 rounded-lg border border-rose-900/60 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isClearingData ? 'Clearing...' : 'Clear All App Data'}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              {savedSuccess && (
                <span className="text-emerald-400 flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  Saved
                </span>
              )}
              <button
                type="submit"
                disabled={!canEdit || isClearingData}
                className="px-5 py-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold rounded-lg transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Save Settings
              </button>
            </div>
          </div>
        </form>
          </>
        )}
      </div>
    </div>
  );
};
