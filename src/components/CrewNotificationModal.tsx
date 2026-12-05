import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  Send,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CrewNotificationChannel, LaborShift } from '../types';
import {
  BrowserPushPermissionState,
  getBrowserPushPermission,
  requestBrowserPushPermission,
} from '../utils/crewNotifications';

interface CrewNotificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  preselectedShiftId?: string | null;
  defaultChannel: CrewNotificationChannel;
  onChannelChange: (channel: CrewNotificationChannel) => void;
  onOpenGmailComposerForShift: (shiftId: string) => void;
}

type ShiftFilterScope = 'pending' | 'Confirmed' | 'Offered' | 'All';

export const CrewNotificationModal: React.FC<CrewNotificationModalProps> = ({
  isOpen,
  onClose,
  preselectedShiftId,
  defaultChannel,
  onChannelChange,
  onOpenGmailComposerForShift,
}) => {
  const {
    shifts,
    staff,
    crewNotifications,
    googleCalendarToken,
    connectGoogleCalendar,
    notifyCrewForShifts,
    clearCrewNotifications,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'dispatch' | 'ledger'>('dispatch');
  const [scopeFilter, setScopeFilter] = useState<ShiftFilterScope>('pending');
  const [selectedShiftIds, setSelectedShiftIds] = useState<Set<string>>(new Set());
  const [customNote, setCustomNote] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isConnectingGmail, setIsConnectingGmail] = useState(false);
  const [pushPermission, setPushPermission] = useState<BrowserPushPermissionState>(() =>
    getBrowserPushPermission()
  );
  const [dispatchResult, setDispatchResult] = useState<{
    total: number;
    emailsSent: number;
    pushAlertsSent: number;
    browserPushesFired: number;
    emailRequiresOAuthCount: number;
    errors: string[];
  } | null>(null);

  // Shifts whose status changed since last notification, or never notified
  const unnotifiedShifts = useMemo(
    () =>
      shifts.filter(
        (s) => !s.lastNotifiedAt || s.lastNotifiedStatus !== s.status
      ),
    [shifts]
  );

  // Initialize selection when modal opens
  useEffect(() => {
    if (!isOpen) {
      setDispatchResult(null);
      return;
    }
    setPushPermission(getBrowserPushPermission());
    setActiveTab('dispatch');

    if (preselectedShiftId) {
      setScopeFilter('All');
      setSelectedShiftIds(new Set([preselectedShiftId]));
      return;
    }

    if (unnotifiedShifts.length > 0) {
      setScopeFilter('pending');
      setSelectedShiftIds(new Set(unnotifiedShifts.map((s) => s.id)));
    } else {
      setScopeFilter('All');
      setSelectedShiftIds(new Set(shifts.slice(0, 6).map((s) => s.id)));
    }
  }, [isOpen, preselectedShiftId]);

  const visibleShifts = useMemo(() => {
    if (scopeFilter === 'pending') return unnotifiedShifts;
    if (scopeFilter === 'Confirmed') return shifts.filter((s) => s.status === 'Confirmed');
    if (scopeFilter === 'Offered') return shifts.filter((s) => s.status === 'Offered');
    return shifts;
  }, [scopeFilter, shifts, unnotifiedShifts]);

  const selectedShiftsList: LaborShift[] = useMemo(
    () => shifts.filter((s) => selectedShiftIds.has(s.id)),
    [shifts, selectedShiftIds]
  );

  if (!isOpen) return null;

  const toggleShiftSelection = (shiftId: string) => {
    setSelectedShiftIds((prev) => {
      const next = new Set(prev);
      if (next.has(shiftId)) next.delete(shiftId);
      else next.add(shiftId);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedShiftIds(new Set(visibleShifts.map((s) => s.id)));
  };

  const clearSelection = () => {
    setSelectedShiftIds(new Set());
  };

  const handleEnableBrowserPush = async () => {
    const nextPerm = await requestBrowserPushPermission();
    setPushPermission(nextPerm);
  };

  const handleConnectGmail = async () => {
    setIsConnectingGmail(true);
    try {
      await connectGoogleCalendar();
    } catch {
      // ignore cancelled popup
    } finally {
      setIsConnectingGmail(false);
    }
  };

  const handleDispatchNotifications = async () => {
    if (selectedShiftsList.length === 0) return;
    setIsSending(true);
    setDispatchResult(null);
    try {
      const result = await notifyCrewForShifts({
        targetShifts: selectedShiftsList,
        channel: defaultChannel,
        customNote: customNote.trim() || undefined,
      });
      setDispatchResult({
        total: result.notifications.length,
        emailsSent: result.emailsSent,
        pushAlertsSent: result.pushAlertsSent,
        browserPushesFired: result.browserPushesFired,
        emailRequiresOAuthCount: result.emailRequiresOAuthCount,
        errors: result.errors,
      });
      setCustomNote('');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Top Header */}
        <div className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-amber-400/10 border border-amber-400/30 flex items-center justify-center text-amber-400">
              <BellRing className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold uppercase tracking-tight text-white">
                Notify Crew — Shift Status Dispatch
              </h2>
              <p className="text-xs text-neutral-400">
                Send automated Gmail call alerts, browser push notifications &amp; live Tech Portal updates
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-neutral-400 hover:text-white p-1.5 rounded-lg hover:bg-neutral-800 transition-colors cursor-pointer"
            aria-label="Close Notify Crew modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-Tabs: Dispatch vs Delivery Ledger */}
        <div className="px-5 pt-3 border-b border-neutral-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('dispatch')}
              className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                activeTab === 'dispatch'
                  ? 'border-amber-400 text-amber-400'
                  : 'border-transparent text-neutral-400 hover:text-white'
              }`}
            >
              Dispatch Shift Alerts ({unnotifiedShifts.length} pending)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ledger')}
              className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                activeTab === 'ledger'
                  ? 'border-amber-400 text-amber-400'
                  : 'border-transparent text-neutral-400 hover:text-white'
              }`}
            >
              Delivery Ledger ({crewNotifications.length})
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeTab === 'dispatch' ? (
            <>
              {/* Delivery Transport & Readiness Row */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Gmail OAuth Status */}
                <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-lg flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      <Mail className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>Gmail Automated Email</span>
                    </div>
                    <div className="text-[11px] font-mono text-neutral-400 mt-0.5 truncate">
                      {googleCalendarToken
                        ? 'Google Workspace OAuth ready for instant send'
                        : 'Connect Google to auto-send without opening composer'}
                    </div>
                  </div>
                  {googleCalendarToken ? (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-950/70 border border-emerald-700/60 text-emerald-300 text-[11px] font-mono shrink-0">
                      <ShieldCheck className="w-3 h-3" />
                      <span>Connected</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleConnectGmail}
                      disabled={isConnectingGmail}
                      className="px-2.5 py-1.5 rounded bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-xs font-semibold text-amber-400 transition-colors cursor-pointer shrink-0 flex items-center gap-1"
                    >
                      {isConnectingGmail ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Mail className="w-3 h-3" />
                      )}
                      <span>Connect Gmail</span>
                    </button>
                  )}
                </div>

                {/* Push Notification Status */}
                <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-lg flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      <Bell className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span>Push &amp; Crew Portal Stream</span>
                    </div>
                    <div className="text-[11px] font-mono text-neutral-400 mt-0.5 truncate">
                      {pushPermission === 'granted'
                        ? 'Browser Push + Live /techs Portal Feed active'
                        : pushPermission === 'denied'
                        ? 'Browser push blocked; Live /techs Portal Feed active'
                        : 'Live /techs Portal active; enable desktop push alerts'}
                    </div>
                  </div>
                  {pushPermission === 'granted' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-950/70 border border-sky-700/60 text-sky-300 text-[11px] font-mono shrink-0">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Push Enabled</span>
                    </span>
                  ) : pushPermission === 'default' ? (
                    <button
                      type="button"
                      onClick={handleEnableBrowserPush}
                      className="px-2.5 py-1.5 rounded bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-xs font-semibold text-sky-400 transition-colors cursor-pointer shrink-0"
                    >
                      Enable Push
                    </button>
                  ) : (
                    <span className="px-2 py-1 rounded bg-neutral-900 border border-neutral-700 text-neutral-400 text-[11px] font-mono shrink-0">
                      Portal Feed On
                    </span>
                  )}
                </div>
              </div>

              {/* Channel Selector */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-neutral-400">
                  Delivery Channel
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      {
                        key: 'both',
                        label: 'Email + Push',
                        desc: 'Gmail call alert + Push',
                      },
                      {
                        key: 'push',
                        label: 'Push Alert Only',
                        desc: 'Browser & /techs feed',
                      },
                      {
                        key: 'email',
                        label: 'Email Only',
                        desc: 'Automated Gmail RFC',
                      },
                    ] as { key: CrewNotificationChannel; label: string; desc: string }[]
                  ).map((opt) => {
                    const active = defaultChannel === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => onChannelChange(opt.key)}
                        className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-neutral-800 border-amber-400 text-white'
                            : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                        }`}
                      >
                        <div className="text-xs font-semibold">{opt.label}</div>
                        <div className="text-[11px] text-neutral-400 mt-0.5">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Result Banner */}
              {dispatchResult && (
                <div className="p-3.5 rounded-lg bg-emerald-950/50 border border-emerald-700/60 text-xs space-y-1.5">
                  <div className="flex items-center gap-2 font-semibold text-emerald-200">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>
                      Dispatched {dispatchResult.total} crew notification
                      {dispatchResult.total === 1 ? '' : 's'}: {dispatchResult.emailsSent} Gmail email
                      {dispatchResult.emailsSent === 1 ? '' : 's'} sent,{' '}
                      {dispatchResult.pushAlertsSent} live portal push alert
                      {dispatchResult.pushAlertsSent === 1 ? '' : 's'} queued
                      {dispatchResult.browserPushesFired > 0
                        ? ` (${dispatchResult.browserPushesFired} browser push fired)`
                        : ''}
                      .
                    </span>
                  </div>
                  {dispatchResult.emailRequiresOAuthCount > 0 && (
                    <div className="text-[11px] text-amber-300 font-mono">
                      Note: {dispatchResult.emailRequiresOAuthCount} recipient(s) saved to the Crew Portal feed, but Gmail OAuth was not connected for silent email send. Connect Gmail above or use per-row Email composer.
                    </div>
                  )}
                  {dispatchResult.errors.length > 0 && (
                    <div className="text-[11px] text-rose-300 font-mono">
                      {dispatchResult.errors.join(' · ')}
                    </div>
                  )}
                </div>
              )}

              {/* Scope Filter & Bulk Selection */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { key: 'pending', label: `Pending Changes (${unnotifiedShifts.length})` },
                      { key: 'Confirmed', label: 'Confirmed' },
                      { key: 'Offered', label: 'Offered' },
                      { key: 'All', label: `All Shifts (${shifts.length})` },
                    ] as { key: ShiftFilterScope; label: string }[]
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setScopeFilter(tab.key)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                        scopeFilter === tab.key
                          ? 'bg-neutral-800 text-amber-400 border-amber-400/50'
                          : 'bg-neutral-950 text-neutral-400 border-neutral-800 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={selectAllVisible}
                    className="text-amber-400 hover:underline cursor-pointer"
                  >
                    Select All ({visibleShifts.length})
                  </button>
                  <span className="text-neutral-700">|</span>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="text-neutral-400 hover:text-white cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              {/* Selectable Shifts List */}
              <div className="border border-neutral-800 rounded-lg divide-y divide-neutral-800 max-h-60 overflow-y-auto bg-neutral-950">
                {visibleShifts.map((shift) => {
                  const tech = staff.find((s) => s.id === shift.staffId);
                  const isChecked = selectedShiftIds.has(shift.id);
                  const needsNotify =
                    !shift.lastNotifiedAt || shift.lastNotifiedStatus !== shift.status;

                  return (
                    <label
                      key={shift.id}
                      className={`p-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                        isChecked ? 'bg-neutral-900/90' : 'hover:bg-neutral-900/40'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleShiftSelection(shift.id)}
                          className="mt-1 accent-amber-400 cursor-pointer"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-white">
                              {shift.staffName}
                            </span>
                            <span className="text-[11px] font-mono text-neutral-400">
                              {tech?.email || 'No email'}
                            </span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-700 text-amber-400">
                              {shift.status}
                            </span>
                            {needsNotify && (
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-950/70 border border-amber-700/60 text-amber-300">
                                {shift.lastNotifiedStatus
                                  ? `Changed from ${shift.lastNotifiedStatus}`
                                  : 'Unnotified'}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-neutral-400 truncate mt-0.5">
                            {shift.eventName} · {shift.role} ·{' '}
                            <span className="font-mono">
                              {shift.date} ({shift.startTime}–{shift.endTime})
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          onClose();
                          onOpenGmailComposerForShift(shift.id);
                        }}
                        title="Open custom email draft in Gmail Composer"
                        className="px-2 py-1 rounded bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-[11px] text-neutral-300 hover:text-white shrink-0 cursor-pointer"
                      >
                        Composer
                      </button>
                    </label>
                  );
                })}

                {visibleShifts.length === 0 && (
                  <div className="p-6 text-center text-xs text-neutral-400">
                    <Users className="w-6 h-6 mx-auto mb-1.5 text-neutral-600" />
                    <div>All assigned technicians are up to date for this filter.</div>
                  </div>
                )}
              </div>

              {/* Optional Custom Dispatch Note */}
              <div className="space-y-1.5">
                <label
                  htmlFor="crew-dispatch-note"
                  className="block text-[11px] font-mono uppercase tracking-wider text-neutral-400"
                >
                  Optional Dispatch Note (Dock access, parking, PPE or schedule change details)
                </label>
                <textarea
                  id="crew-dispatch-note"
                  rows={2}
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  placeholder="e.g. Call time confirmed for South Loading Dock Ramp 4. High-vis vest required."
                  className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
                />
              </div>
            </>
          ) : (
            /* Delivery Ledger Tab */
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-neutral-400">
                  Real-time log of email and push dispatch alerts synced with Cloud Firestore
                </p>
                {crewNotifications.length > 0 && (
                  <button
                    type="button"
                    onClick={() => clearCrewNotifications()}
                    className="flex items-center gap-1 px-2.5 py-1 rounded bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-[11px] text-neutral-400 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear Log</span>
                  </button>
                )}
              </div>

              <div className="border border-neutral-800 rounded-lg divide-y divide-neutral-800 bg-neutral-950 max-h-96 overflow-y-auto">
                {crewNotifications.map((item) => (
                  <div key={item.id} className="p-3.5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-white">{item.staffName}</span>
                        <span className="text-[11px] font-mono text-neutral-400">
                          {item.staffEmail || 'Portal only'}
                        </span>
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                            item.status === 'Acknowledged'
                              ? 'bg-emerald-950/70 border-emerald-700/60 text-emerald-300'
                              : item.emailSent
                              ? 'bg-sky-950/70 border-sky-700/60 text-sky-300'
                              : 'bg-amber-950/70 border-amber-700/60 text-amber-300'
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-neutral-500 flex items-center gap-1 tabular-nums">
                        <Clock className="w-3 h-3" />
                        {new Date(item.createdAt).toLocaleString()}
                      </span>
                    </div>

                    <div className="text-xs text-neutral-200 font-medium">{item.title}</div>
                    <p className="text-[11px] text-neutral-400 leading-relaxed">{item.message}</p>

                    <div className="flex flex-wrap items-center gap-3 pt-1 text-[10px] font-mono text-neutral-500">
                      <span>Channel: {item.channel.toUpperCase()}</span>
                      <span>Email: {item.emailSent ? 'Sent via Gmail' : 'Portal / Not Emailed'}</span>
                      <span>Push: {item.pushDispatched ? 'Dispatched' : 'No'}</span>
                      {item.acknowledgedAt && (
                        <span className="text-emerald-400">
                          Ack: {new Date(item.acknowledgedAt).toLocaleTimeString()}
                        </span>
                      )}
                    </div>
                  </div>
                ))}

                {crewNotifications.length === 0 && (
                  <div className="p-8 text-center text-xs text-neutral-400">
                    <Bell className="w-7 h-7 mx-auto mb-2 text-neutral-600" />
                    <div>No crew shift notifications dispatched yet.</div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-neutral-800 flex items-center justify-between gap-3 shrink-0 bg-neutral-900">
          <span className="text-[11px] font-mono text-neutral-400 tabular-nums">
            {activeTab === 'dispatch'
              ? `${selectedShiftsList.length} technician shift${selectedShiftsList.length === 1 ? '' : 's'} selected`
              : `${crewNotifications.length} logged alert${crewNotifications.length === 1 ? '' : 's'}`}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-neutral-400 hover:text-white cursor-pointer"
            >
              Close
            </button>
            {activeTab === 'dispatch' && (
              <button
                type="button"
                onClick={handleDispatchNotifications}
                disabled={selectedShiftsList.length === 0 || isSending}
                className="px-4 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed text-neutral-950 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5"
              >
                {isSending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>
                  {isSending
                    ? 'Sending...'
                    : `Send Notifications (${selectedShiftsList.length})`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
