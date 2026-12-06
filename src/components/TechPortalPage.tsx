import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { LaborShift, MaintenanceType } from '../types';
import { ShiftGearAssignmentModal } from './ShiftGearAssignmentModal';
import { APP_ROUTES, navigateToPath } from '../utils/router';
import {
  ArrowRight,
  BellRing,
  Calendar,
  CheckCircle2,
  Clock,
  Layers,
  Mail,
  MapPin,
  Package,
  UserCheck,
  Wrench,
} from 'lucide-react';

export const TechPortalPage: React.FC = () => {
  const {
    staff,
    shifts,
    inventory,
    maintenanceRecords,
    crewNotifications,
    currentUser,
    updateShift,
    acknowledgeCrewNotification,
    addMaintenanceRecord,
    setActiveTab,
    settings,
    activeOrg,
  } = useApp();

  const workspaceName = settings.companyName || activeOrg?.name || 'StageGrid AV';
  const workspaceInitials =
    workspaceName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 3)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || 'SG';

  // Match signed-in user to staff roster if possible, else default to first staff member or 'All'
  const matchedStaffId = useMemo(() => {
    if (!currentUser?.email) return staff[0]?.id || 'all';
    const match = staff.find(
      (s) => s.email.toLowerCase().trim() === currentUser.email?.toLowerCase().trim()
    );
    return match ? match.id : 'all';
  }, [currentUser, staff]);

  const [selectedStaffId, setSelectedStaffId] = useState<string>(matchedStaffId);
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [selectedShiftForGear, setSelectedShiftForGear] = useState<LaborShift | null>(null);

  // Field Maintenance Quick Report Form
  const [reportItemId, setReportItemId] = useState<string>(inventory[0]?.id || '');
  const [reportType, setReportType] = useState<MaintenanceType>('Repair / Component Fix');
  const [reportNotes, setReportNotes] = useState('');
  const [reportSubmittedMsg, setReportSubmittedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (selectedStaffId !== 'all' && !staff.some((s) => s.id === selectedStaffId)) {
      setSelectedStaffId('all');
    }
  }, [staff, selectedStaffId]);

  const activeTech = useMemo(
    () => staff.find((s) => s.id === selectedStaffId) || null,
    [staff, selectedStaffId]
  );

  const visibleShifts = useMemo(() => {
    return shifts
      .filter((s) => (selectedStaffId === 'all' ? true : s.staffId === selectedStaffId))
      .filter((s) => (statusFilter === 'All' ? true : s.status === statusFilter))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [shifts, selectedStaffId, statusFilter]);

  const currentShiftForModal = useMemo(() => {
    if (!selectedShiftForGear) return null;
    return shifts.find((s) => s.id === selectedShiftForGear.id) || selectedShiftForGear;
  }, [shifts, selectedShiftForGear]);

  const visibleNotifications = useMemo(() => {
    return crewNotifications
      .filter((n) => (selectedStaffId === 'all' ? true : n.staffId === selectedStaffId))
      .slice(0, 6);
  }, [crewNotifications, selectedStaffId]);

  const unreadNotificationCount = useMemo(
    () => visibleNotifications.filter((n) => n.status !== 'Acknowledged').length,
    [visibleNotifications]
  );

  const metrics = useMemo(() => {
    const totalHours = visibleShifts.reduce((sum, s) => sum + (s.hours || 10), 0);
    const estPay = visibleShifts.reduce((sum, s) => {
      return sum + (s.rateType === 'Hourly' ? s.rate * (s.hours || 10) : s.rate);
    }, 0);
    const stagedGearUnits = visibleShifts.reduce(
      (sum, s) =>
        sum +
        (s.assignedEquipment || []).reduce(
          (gSum, eq) => gSum + (eq.stagedStatus === 'Staged / Checked Out' ? eq.quantity : 0),
          0
        ),
      0
    );
    return {
      shiftCount: visibleShifts.length,
      totalHours,
      estPay,
      stagedGearUnits,
    };
  }, [visibleShifts]);

  const handleFieldReport = async (e: React.FormEvent) => {
    e.preventDefault();
    const item = inventory.find((i) => i.id === reportItemId);
    if (!item || !reportNotes.trim()) return;

    await addMaintenanceRecord({
      inventoryItemId: item.id,
      inventoryItemName: item.name,
      sku: item.sku,
      scheduledDate: new Date().toISOString().split('T')[0],
      type: reportType,
      status: 'In Progress',
      serviceVendor: 'In-House Bench (Field Escalation)',
      technician: activeTech?.name || currentUser?.displayName || 'Field Technician',
      cost: 0,
      issueDescription: reportNotes.trim(),
    });

    setReportNotes('');
    setReportSubmittedMsg(`Logged field service ticket for ${item.name} (${item.sku}).`);
    setTimeout(() => setReportSubmittedMsg(null), 4000);
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col font-sans selection:bg-amber-500/20 selection:text-amber-200">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 h-16 bg-neutral-900/95 backdrop-blur-md border-b border-neutral-800">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.home)}
              className="flex items-center gap-2 cursor-pointer group"
            >
              <div className="w-8 h-8 rounded-[4px] bg-amber-400 text-neutral-950 font-display font-semibold text-xs flex items-center justify-center">
                {workspaceInitials}
              </div>
              <span className="font-display text-lg font-semibold uppercase tracking-tight text-white group-hover:text-amber-400 transition-colors whitespace-nowrap">
                {workspaceName} Crew Portal
              </span>
            </button>
            <span className="hidden sm:inline text-xs font-mono text-neutral-500">/techs</span>
          </div>

          <nav className="hidden md:flex items-center gap-1">
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.home)}
              className="px-3 py-1.5 text-xs font-medium text-neutral-300 hover:text-white rounded-md hover:bg-neutral-800 cursor-pointer"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('dashboard');
                navigateToPath(APP_ROUTES.dashboard);
              }}
              className="px-3 py-1.5 text-xs font-medium text-neutral-300 hover:text-white rounded-md hover:bg-neutral-800 cursor-pointer"
            >
              Production Dashboard
            </button>
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.admin)}
              className="px-3 py-1.5 text-xs font-medium text-neutral-300 hover:text-white rounded-md hover:bg-neutral-800 cursor-pointer"
            >
              Admin Console
            </button>
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.docs)}
              className="px-3 py-1.5 text-xs font-medium text-neutral-300 hover:text-white rounded-md hover:bg-neutral-800 cursor-pointer"
            >
              Docs
            </button>
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.login)}
              className="px-3 py-1.5 text-xs font-medium text-neutral-300 hover:text-white rounded-md hover:bg-neutral-800 cursor-pointer"
            >
              Switch Account
            </button>
          </nav>

          <button
            type="button"
            onClick={() => {
              setActiveTab('staff');
              navigateToPath(APP_ROUTES.dashboard);
            }}
            className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
          >
            <span>Full Scheduler</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Identity Switcher & Call Filter Bar */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-wider text-amber-400">
              Field Technician Workspace
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold uppercase text-white tracking-tight">
              {activeTech ? `${activeTech.name} — ${activeTech.role}` : 'All Production Crew Calls'}
            </h1>
            <p className="text-xs text-neutral-400">
              {activeTech
                ? `${activeTech.email} · ${activeTech.phone} · Rate: $${activeTech.dayRate}/day ($${activeTech.hourlyRate}/hr)`
                : `Showing live calls across all ${staff.length} active production technicians.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedStaffId}
              onChange={(e) => setSelectedStaffId(e.target.value)}
              aria-label="Filter by technician"
              className="px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
            >
              <option value="all">All Technicians ({staff.length})</option>
              {staff.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.role})
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by shift status"
              className="px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
            >
              <option value="All">All Call Statuses</option>
              <option value="Confirmed">Confirmed</option>
              <option value="Offered">Offered</option>
              <option value="Draft">Draft</option>
              <option value="Completed">Completed</option>
            </select>
          </div>
        </div>

        {/* Hairline 4-KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4">
            <div className="text-[11px] font-mono uppercase text-neutral-400">Assigned Shifts</div>
            <div className="mt-1 text-2xl font-bold text-white tabular-nums">
              {metrics.shiftCount}
            </div>
            <div className="mt-0.5 text-xs text-neutral-500">Active schedule items</div>
          </div>
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4">
            <div className="text-[11px] font-mono uppercase text-neutral-400">Scheduled Hours</div>
            <div className="mt-1 text-2xl font-bold text-white tabular-nums">
              {metrics.totalHours.toFixed(1)}h
            </div>
            <div className="mt-0.5 text-xs text-neutral-500">Across selected calls</div>
          </div>
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4">
            <div className="text-[11px] font-mono uppercase text-neutral-400">Est. Shift Pay</div>
            <div className="mt-1 text-2xl font-bold text-amber-400 tabular-nums">
              ${metrics.estPay.toLocaleString()}
            </div>
            <div className="mt-0.5 text-xs text-neutral-500">Before overtime adjustments</div>
          </div>
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4">
            <div className="text-[11px] font-mono uppercase text-neutral-400">Staged Gear Units</div>
            <div className="mt-1 text-2xl font-bold text-emerald-400 tabular-nums">
              {metrics.stagedGearUnits}
            </div>
            <div className="mt-0.5 text-xs text-neutral-500">Checked out to crew calls</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Shift Call Sheet List & Dispatch Push Feed */}
          <div className="lg:col-span-8 space-y-5">
            {visibleNotifications.length > 0 && (
              <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-neutral-800 pb-2.5">
                  <div className="flex items-center gap-2">
                    <BellRing className="w-4 h-4 text-amber-400" />
                    <h2 className="text-sm font-bold text-white">
                      Dispatch Notifications &amp; Status Alerts
                    </h2>
                  </div>
                  <span className="text-[11px] font-mono text-amber-400 tabular-nums">
                    {unreadNotificationCount} unacknowledged
                  </span>
                </div>

                <div className="space-y-2">
                  {visibleNotifications.map((notif) => {
                    const isAck = notif.status === 'Acknowledged';
                    return (
                      <div
                        key={notif.id}
                        className={`p-3 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          isAck
                            ? 'bg-neutral-950/60 border-neutral-800/80 opacity-80'
                            : 'bg-neutral-950 border-amber-400/40'
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-white">{notif.title}</span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-700 text-amber-300">
                              {notif.previousStatus
                                ? `${notif.previousStatus} → ${notif.newStatus}`
                                : notif.newStatus}
                            </span>
                            {notif.emailSent && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-mono text-sky-400">
                                <Mail className="w-3 h-3" />
                                Emailed
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-neutral-300 leading-relaxed">
                            {notif.message}
                          </p>
                          <div className="text-[10px] font-mono text-neutral-500">
                            Dispatched by {notif.triggeredBy} ·{' '}
                            {new Date(notif.createdAt).toLocaleString()}
                          </div>
                        </div>

                        <div className="shrink-0">
                          {isAck ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-950/60 border border-emerald-700/50 text-emerald-300 text-[11px] font-mono">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Acknowledged</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => acknowledgeCrewNotification(notif.id)}
                              className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                            >
                              Acknowledge Alert
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">Upcoming Show &amp; Warehouse Calls</h2>
              <span className="text-xs font-mono text-neutral-400 tabular-nums">
                {visibleShifts.length} call{visibleShifts.length === 1 ? '' : 's'}
              </span>
            </div>

            {visibleShifts.length === 0 ? (
              <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-8 text-center space-y-2">
                <Calendar className="w-8 h-8 text-neutral-600 mx-auto" />
                <div className="text-sm font-semibold text-white">No shifts match this filter</div>
                <p className="text-xs text-neutral-400">
                  Try switching to All Technicians or dispatch a shift from the Production Dashboard.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {visibleShifts.map((shift) => {
                  const gearList = shift.assignedEquipment || [];
                  const stagedCount = gearList.filter(
                    (g) => g.stagedStatus === 'Staged / Checked Out'
                  ).length;

                  return (
                    <div
                      key={shift.id}
                      className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 space-y-4"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                            <span className="text-amber-400 font-semibold tabular-nums">
                              {shift.date}
                            </span>
                            <span className="text-neutral-600">·</span>
                            <span className="text-neutral-300 tabular-nums">
                              {shift.startTime}–{shift.endTime} ({shift.hours}h)
                            </span>
                            <span className="text-neutral-600">·</span>
                            <span
                              className={
                                shift.status === 'Confirmed'
                                  ? 'text-emerald-400 font-semibold'
                                  : shift.status === 'Completed'
                                  ? 'text-sky-400 font-semibold'
                                  : shift.status === 'Offered'
                                  ? 'text-amber-300 font-semibold'
                                  : 'text-neutral-400'
                              }
                            >
                              {shift.status}
                            </span>
                          </div>

                          <h3 className="text-base font-bold text-white">{shift.eventName}</h3>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-400">
                            <span className="flex items-center gap-1">
                              <UserCheck className="w-3.5 h-3.5 text-neutral-500" />
                              <span>
                                {shift.staffName} · {shift.role}
                              </span>
                            </span>
                            <span className="flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-neutral-500" />
                              <span>{shift.venue}</span>
                            </span>
                            <span className="flex items-center gap-1 font-mono tabular-nums">
                              <Clock className="w-3.5 h-3.5 text-neutral-500" />
                              <span>
                                {shift.callType} · ${shift.rate}/
                                {shift.rateType === 'Hourly' ? 'hr' : 'day'}
                              </span>
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {shift.status !== 'Confirmed' && shift.status !== 'Completed' && (
                            <button
                              type="button"
                              onClick={() => updateShift(shift.id, { status: 'Confirmed' })}
                              className="px-3 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                            >
                              Confirm Call
                            </button>
                          )}
                          {shift.status === 'Confirmed' && (
                            <button
                              type="button"
                              onClick={() => updateShift(shift.id, { status: 'Completed' })}
                              className="px-3 py-1.5 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                            >
                              Mark Completed
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedShiftForGear(shift)}
                            className="px-3 py-1.5 bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5"
                          >
                            <Package className="w-3.5 h-3.5 text-amber-400" />
                            <span>
                              Gear ({stagedCount}/{gearList.length})
                            </span>
                          </button>
                        </div>
                      </div>

                      {shift.notes && (
                        <p className="text-xs text-neutral-300 bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2">
                          {shift.notes}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Sidebar: Field Damage/Service Escalation & Onboarding Link */}
          <div className="lg:col-span-4 space-y-5">
            <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-amber-400" />
                <h2 className="text-sm font-bold text-white">Log Field Hardware Issue</h2>
              </div>
              <p className="text-xs text-neutral-400">
                Flag damaged wireless packs, dead LED diodes, or cable faults directly to the warehouse repair bench ({maintenanceRecords.filter((m) => m.status === 'In Progress').length} active).
              </p>

              {reportSubmittedMsg && (
                <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-xs text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{reportSubmittedMsg}</span>
                </div>
              )}

              <form onSubmit={handleFieldReport} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">
                    Equipment Item
                  </label>
                  <select
                    value={reportItemId}
                    onChange={(e) => setReportItemId(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    {inventory.slice(0, 60).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.sku} — {item.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">
                    Service Classification
                  </label>
                  <select
                    value={reportType}
                    onChange={(e) => setReportType(e.target.value as MaintenanceType)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value="Repair / Component Fix">Repair / Component Fix</option>
                    <option value="Inspection & Testing">Inspection &amp; Testing</option>
                    <option value="Firmware & Calibration">Firmware &amp; Calibration</option>
                    <option value="Routine Cleaning & Service">Routine Cleaning &amp; Service</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">
                    Fault Details *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={reportNotes}
                    onChange={(e) => setReportNotes(e.target.value)}
                    placeholder="Describe unit # / channel fault or missing accessory..."
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-2 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-lg transition-colors cursor-pointer"
                >
                  Flag Item for Shop Maintenance
                </button>
              </form>
            </div>

            <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Layers className="w-4 h-4 text-amber-400" />
                <span>Crew Referrals &amp; Admin Links</span>
              </div>
              <p className="text-xs text-neutral-400">
                Refer an audio, lighting, or video freelancer to join the roster or jump to warehouse pull sheets.
              </p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => navigateToPath(APP_ROUTES['admin-applications'])}
                  className="w-full px-3 py-2 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-xs font-medium text-neutral-200 text-left cursor-pointer"
                >
                  Open Crew Applications (/admin/applications) →
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('pullsheet');
                    navigateToPath(APP_ROUTES.dashboard);
                  }}
                  className="w-full px-3 py-2 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-xs font-medium text-neutral-200 text-left cursor-pointer"
                >
                  Open Warehouse Pull Sheets (/dashboard) →
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      {currentShiftForModal && (
        <ShiftGearAssignmentModal
          shift={currentShiftForModal}
          onClose={() => setSelectedShiftForGear(null)}
        />
      )}
    </div>
  );
};
