import React, { useMemo, useState, useEffect } from 'react';
import {
  Landmark,
  Users,
  SlidersHorizontal,
  Download,
  RotateCcw,
  Check,
  ChevronDown,
  ChevronUp,
  Briefcase,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PayrollTaxConfig } from '../types';
import {
  calculateSchedulePayrollSummary,
  DEFAULT_PAYROLL_TAX_CONFIG,
  mergePayrollTaxConfig,
} from '../utils/payrollTax';
import { exportToCSV } from '../utils/csvExport';

export const PayrollTaxSummaryPanel: React.FC = () => {
  const { shifts, staff, settings, updateSettings } = useApp();

  const [scope, setScope] = useState<'active' | 'confirmed'>('active');
  const [activeView, setActiveView] = useState<'breakdown' | 'employees' | 'rates'>('breakdown');
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<boolean>(false);

  const activeConfig = useMemo(
    () => mergePayrollTaxConfig(settings.payrollTaxConfig),
    [settings.payrollTaxConfig]
  );

  const [draftConfig, setDraftConfig] = useState<PayrollTaxConfig>(activeConfig);

  useEffect(() => {
    setDraftConfig(activeConfig);
  }, [activeConfig]);

  const activeScheduleShiftsCount = useMemo(
    () => shifts.filter((s) => s.status !== 'Declined').length,
    [shifts]
  );
  const confirmedShiftsCount = useMemo(
    () => shifts.filter((s) => s.status === 'Confirmed').length,
    [shifts]
  );

  const effectiveConfigForCalc = activeView === 'rates' ? draftConfig : activeConfig;

  const scheduleResult = useMemo(() => {
    return calculateSchedulePayrollSummary(shifts, staff, effectiveConfigForCalc, {
      includeStatuses:
        scope === 'confirmed'
          ? ['Confirmed']
          : ['Draft', 'Offered', 'Confirmed', 'Completed'],
    });
  }, [shifts, staff, effectiveConfigForCalc, scope]);

  const { summary, shiftCount, totalHours, employeeCount } = scheduleResult;

  const employerTaxItems = summary.lineItems.filter((i) => i.category === 'employer_tax');
  const employerBurdenItems = summary.lineItems.filter((i) => i.category === 'employer_burden');
  const employeeWithholdingItems = summary.lineItems.filter(
    (i) => i.category === 'employee_withholding'
  );

  const handleSaveRates = async () => {
    await updateSettings({ payrollTaxConfig: mergePayrollTaxConfig(draftConfig) });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2400);
  };

  const handleResetDefaults = async () => {
    const reset = { ...DEFAULT_PAYROLL_TAX_CONFIG };
    setDraftConfig(reset);
    await updateSettings({ payrollTaxConfig: reset });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2400);
  };

  const handleExportCsv = () => {
    const headers = [
      'Category',
      'Tax / Burden Item',
      'Rate (%)',
      'Per-Employee Wage Base ($)',
      'Schedule Taxable Wages ($)',
      'Calculated Liability ($)',
      'Notes',
    ];
    const rows = summary.lineItems.map((item) => [
      item.category === 'employer_tax'
        ? 'Employer Statutory Tax'
        : item.category === 'employer_burden'
        ? 'Employer Benefits & Admin Burden'
        : 'Employee Withholding',
      item.label,
      item.rate.toFixed(2),
      item.wageBase !== undefined ? item.wageBase.toFixed(2) : 'Uncapped',
      item.taxableWages.toFixed(2),
      item.amount.toFixed(2),
      item.note,
    ]);
    rows.push([
      'SUMMARY',
      'Active Schedule Gross Wages',
      '100.00',
      'N/A',
      summary.totalGrossWages.toFixed(2),
      summary.totalGrossWages.toFixed(2),
      `${shiftCount} shifts, ${totalHours.toFixed(1)} hrs, ${employeeCount} technicians`,
    ]);
    rows.push([
      'SUMMARY',
      'Total Employer Tax Liability (SS + Med + FUTA + GA SUTA + WC)',
      summary.totalEmployerTaxRateEffective.toFixed(2),
      'Per-Employee Caps Applied',
      summary.totalGrossWages.toFixed(2),
      summary.totalEmployerTaxes.toFixed(2),
      'Statutory employer payroll taxes',
    ]);
    rows.push([
      'SUMMARY',
      'Total Employer Benefits & Admin Burdens',
      summary.totalEmployerBurdenRateEffective.toFixed(2),
      'Uncapped',
      summary.totalGrossWages.toFixed(2),
      summary.totalEmployerBurdens.toFixed(2),
      'Health, 401(k), Paid Leave/PTO, Admin',
    ]);
    rows.push([
      'SUMMARY',
      'Total Employee Withholding Tax (SS + Med + GA 4.99%)',
      summary.totalEmployeeWithholdingRateEffective.toFixed(2),
      'Per-Employee Caps Applied',
      summary.totalGrossWages.toFixed(2),
      summary.totalEmployeeWithholding.toFixed(2),
      'Withheld from gross employee wages',
    ]);
    rows.push([
      'SUMMARY',
      'Combined Total Tax Liability (Employer Taxes + Employee Withholding)',
      '',
      '',
      '',
      summary.totalCombinedTaxLiability.toFixed(2),
      'Total tax remittance across employer & employee',
    ]);

    exportToCSV(
      `payroll_tax_summary_${scope}_${new Date().toISOString().split('T')[0]}`,
      headers,
      rows
    );
  };

  const formatCurrency = (val: number) =>
    `$${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <section
      aria-label="Payroll Tax Summary"
      className="bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden"
    >
      {/* Header Bar */}
      <div className="px-5 py-4 border-b border-neutral-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-amber-400/10 border border-amber-400/25 text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
            <Landmark className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white tracking-tight">
              Payroll Tax Summary
            </h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              2026 IRS FICA, FUTA, Georgia SUTA (2.70%), Workers&apos; Comp, Employer Burdens &amp; Employee Withholding (GA 4.99% flat) across the active labor schedule
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          {/* Active Schedule Scope Switch */}
          <div className="flex items-center bg-neutral-950 p-1 rounded-lg border border-neutral-800 text-[11px]">
            <button
              type="button"
              onClick={() => setScope('active')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                scope === 'active'
                  ? 'bg-neutral-800 text-white'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              Active Schedule ({activeScheduleShiftsCount})
            </button>
            <button
              type="button"
              onClick={() => setScope('confirmed')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                scope === 'confirmed'
                  ? 'bg-neutral-800 text-white'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              Confirmed Only ({confirmedShiftsCount})
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-amber-400" />
            <span>Export Tax CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setIsCollapsed((prev) => !prev)}
            className="flex items-center gap-1 px-2.5 py-1.5 bg-neutral-950 hover:bg-neutral-800 text-neutral-400 hover:text-white border border-neutral-800 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="font-mono text-[11px]">{isCollapsed ? 'Expand' : 'Collapse'}</span>
            {isCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Top 5 KPI Summary Strip (Always visible) */}
      <div className="p-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
        <div className="p-3.5 bg-neutral-950/70 border border-neutral-800 rounded-lg">
          <div className="text-[11px] uppercase tracking-wider text-neutral-400 font-semibold">
            Active Gross Wages
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono text-white tabular-nums">
            {formatCurrency(summary.totalGrossWages)}
          </div>
          <div className="mt-1 text-[11px] text-neutral-400 font-mono tabular-nums">
            {shiftCount} shifts · {totalHours.toFixed(1)}h · {employeeCount} crew
          </div>
        </div>

        <div className="p-3.5 bg-neutral-950/70 border border-neutral-800 rounded-lg">
          <div className="text-[11px] uppercase tracking-wider text-neutral-400 font-semibold">
            Employer Tax Liability
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono text-amber-400 tabular-nums">
            {formatCurrency(summary.totalEmployerTaxes)}
          </div>
          <div className="mt-1 text-[11px] text-neutral-400 font-mono tabular-nums">
            {summary.totalEmployerTaxRateEffective.toFixed(2)}% eff. (FICA, FUTA, SUTA, WC)
          </div>
        </div>

        <div className="p-3.5 bg-neutral-950/70 border border-neutral-800 rounded-lg">
          <div className="text-[11px] uppercase tracking-wider text-neutral-400 font-semibold">
            Employee Withholding
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono text-sky-400 tabular-nums">
            {formatCurrency(summary.totalEmployeeWithholding)}
          </div>
          <div className="mt-1 text-[11px] text-neutral-400 font-mono tabular-nums">
            {summary.totalEmployeeWithholdingRateEffective.toFixed(2)}% (FICA + GA {summary.config.georgiaIncomeTaxRate.toFixed(2)}%)
          </div>
        </div>

        <div className="p-3.5 bg-neutral-950/70 border border-neutral-800 rounded-lg">
          <div className="text-[11px] uppercase tracking-wider text-neutral-400 font-semibold">
            Combined Tax Liability
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono text-rose-300 tabular-nums">
            {formatCurrency(summary.totalCombinedTaxLiability)}
          </div>
          <div className="mt-1 text-[11px] text-neutral-400 font-mono tabular-nums">
            Employer + Employee Remittance
          </div>
        </div>

        <div className="p-3.5 bg-neutral-950/70 border border-neutral-800 rounded-lg">
          <div className="text-[11px] uppercase tracking-wider text-neutral-400 font-semibold">
            Fully Burdened Labor Cost
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono text-emerald-400 tabular-nums">
            {formatCurrency(summary.totalEmployerCost)}
          </div>
          <div className="mt-1 text-[11px] text-neutral-400 font-mono tabular-nums">
            +{formatCurrency(summary.totalEmployerBurdens)} benefits/admin (+{summary.totalEmployerLoadRateEffective.toFixed(2)}%)
          </div>
        </div>
      </div>

      {!isCollapsed && (
        <div className="px-5 pb-5 space-y-4">
          {/* Navigation Tabs */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-neutral-800 pt-4">
            <div className="flex items-center gap-1 bg-neutral-950 p-1 rounded-lg border border-neutral-800 text-xs self-start">
              <button
                type="button"
                onClick={() => setActiveView('breakdown')}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeView === 'breakdown'
                    ? 'bg-amber-400 text-neutral-950 font-bold'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                Tax &amp; Burden Breakdown
              </button>
              <button
                type="button"
                onClick={() => setActiveView('employees')}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  activeView === 'employees'
                    ? 'bg-amber-400 text-neutral-950 font-bold'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Per-Employee Wage Caps ({employeeCount})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('rates')}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  activeView === 'rates'
                    ? 'bg-amber-400 text-neutral-950 font-bold'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Edit 2026 Rates &amp; Standalone Markup</span>
              </button>
            </div>

            <div className="text-[11px] font-mono text-neutral-400 tabular-nums">
              Est. Net Employee Pay: <span className="text-white font-semibold">{formatCurrency(summary.totalEstimatedNetPay)}</span>
              {' · '}Standalone Labor Markup: <span className="text-amber-300 font-semibold">+{summary.config.standaloneLaborMarkupPercent.toFixed(1)}%</span>
            </div>
          </div>

          {/* VIEW 1: Full Tax & Burden Rate Schedule Table */}
          {activeView === 'breakdown' && (
            <div className="border border-neutral-800 rounded-xl overflow-hidden bg-neutral-950/60">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-900/90 text-neutral-400 text-[11px] uppercase tracking-wider border-b border-neutral-800">
                    <tr>
                      <th className="py-2.5 px-3">Tax / Burden Component</th>
                      <th className="py-2.5 px-3 text-right">Rate</th>
                      <th className="py-2.5 px-3 text-right">Wage Base / Employee</th>
                      <th className="py-2.5 px-3 text-right">Schedule Taxable Wages</th>
                      <th className="py-2.5 px-3 text-right">Calculated Liability</th>
                      <th className="py-2.5 px-3">Basis &amp; Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800/70 text-neutral-200">
                    {/* Group 1: Employer Statutory Taxes */}
                    <tr className="bg-neutral-900/50">
                      <td colSpan={6} className="py-2 px-3 text-[11px] font-bold uppercase tracking-wider text-amber-400">
                        Employer Statutory Payroll Taxes &amp; Workers&apos; Comp
                      </td>
                    </tr>
                    {employerTaxItems.map((item) => (
                      <tr key={item.id} className="hover:bg-neutral-900/40">
                        <td className="py-2.5 px-3 font-medium text-white">
                          {item.label}
                          {item.editable && (
                            <span className="ml-2 text-[10px] font-mono text-amber-300/80">
                              [Editable]
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-300 font-semibold">
                          {item.rate.toFixed(2)}%
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-400">
                          {item.wageBase !== undefined ? `$${item.wageBase.toLocaleString()}` : 'Uncapped'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-300">
                          {formatCurrency(item.taxableWages)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-white">
                          {formatCurrency(item.amount)}
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-neutral-400">{item.note}</td>
                      </tr>
                    ))}
                    <tr className="bg-neutral-900/70 font-semibold">
                      <td className="py-2 px-3 text-amber-300" colSpan={4}>
                        Subtotal — Employer Statutory Tax Liability ({summary.totalEmployerTaxRateEffective.toFixed(2)}% effective)
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-400">
                        {formatCurrency(summary.totalEmployerTaxes)}
                      </td>
                      <td className="py-2 px-3 text-[11px] text-neutral-500">Employer tax obligation</td>
                    </tr>

                    {/* Group 2: Employer Benefits & Admin Burdens */}
                    <tr className="bg-neutral-900/50">
                      <td colSpan={6} className="py-2 px-3 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                        Employer Fringe Benefits &amp; Payroll Admin Burdens (% of Gross Wages)
                      </td>
                    </tr>
                    {employerBurdenItems.map((item) => (
                      <tr key={item.id} className="hover:bg-neutral-900/40">
                        <td className="py-2.5 px-3 font-medium text-white">
                          {item.label}
                          <span className="ml-2 text-[10px] font-mono text-amber-300/80">[Editable]</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-300 font-semibold">
                          {item.rate.toFixed(2)}%
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-400">
                          Uncapped
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-300">
                          {formatCurrency(item.taxableWages)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-white">
                          {formatCurrency(item.amount)}
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-neutral-400">{item.note}</td>
                      </tr>
                    ))}
                    <tr className="bg-neutral-900/70 font-semibold">
                      <td className="py-2 px-3 text-emerald-300" colSpan={4}>
                        Subtotal — Employer Benefits &amp; Admin Burdens ({summary.totalEmployerBurdenRateEffective.toFixed(2)}%) · Total Employer Load {summary.totalEmployerLoadRateEffective.toFixed(2)}%
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-400">
                        {formatCurrency(summary.totalEmployerBurdens)}
                      </td>
                      <td className="py-2 px-3 text-[11px] text-neutral-500">
                        Full Cost: {formatCurrency(summary.totalEmployerCost)}
                      </td>
                    </tr>

                    {/* Group 3: Employee Withholdings */}
                    <tr className="bg-neutral-900/50">
                      <td colSpan={6} className="py-2 px-3 text-[11px] font-bold uppercase tracking-wider text-sky-400">
                        Employee FICA &amp; Georgia State Income Tax Withholding
                      </td>
                    </tr>
                    {employeeWithholdingItems.map((item) => (
                      <tr key={item.id} className="hover:bg-neutral-900/40">
                        <td className="py-2.5 px-3 font-medium text-white">
                          {item.label}
                          {item.editable && (
                            <span className="ml-2 text-[10px] font-mono text-amber-300/80">[Editable]</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sky-300 font-semibold">
                          {item.rate.toFixed(2)}%
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-400">
                          {item.wageBase !== undefined ? `$${item.wageBase.toLocaleString()}` : 'Uncapped'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-300">
                          {formatCurrency(item.taxableWages)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-white">
                          {formatCurrency(item.amount)}
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-neutral-400">{item.note}</td>
                      </tr>
                    ))}
                    <tr className="bg-neutral-900/70 font-semibold">
                      <td className="py-2 px-3 text-sky-300" colSpan={4}>
                        Subtotal — Employee Withholding Liability ({summary.totalEmployeeWithholdingRateEffective.toFixed(2)}%)
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-sky-400">
                        {formatCurrency(summary.totalEmployeeWithholding)}
                      </td>
                      <td className="py-2 px-3 text-[11px] text-neutral-400">
                        Est. Net Pay: {formatCurrency(summary.totalEstimatedNetPay)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* VIEW 2: Per-Employee Wage Base Caps & Liability Breakdown */}
          {activeView === 'employees' && (
            <div className="border border-neutral-800 rounded-xl overflow-hidden bg-neutral-950/60">
              {summary.employees.length === 0 ? (
                <div className="py-8 text-center text-xs text-neutral-400">
                  No active shifts scheduled under the current filter. Add crew calls in Crew &amp; Labor Scheduling to compute payroll tax liabilities.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-neutral-900/90 text-neutral-400 text-[11px] uppercase tracking-wider border-b border-neutral-800">
                      <tr>
                        <th className="py-2.5 px-3">Technician</th>
                        <th className="py-2.5 px-3 text-center">Shifts / Hrs</th>
                        <th className="py-2.5 px-3 text-right">Gross Wages</th>
                        <th className="py-2.5 px-3 text-right">FUTA ($7k Cap)</th>
                        <th className="py-2.5 px-3 text-right">GA SUTA ($9.5k Cap)</th>
                        <th className="py-2.5 px-3 text-right">Employer Taxes</th>
                        <th className="py-2.5 px-3 text-right">Employer Burdens</th>
                        <th className="py-2.5 px-3 text-right">Employee Withholding</th>
                        <th className="py-2.5 px-3 text-right">Est. Net Pay</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-800/70 text-neutral-200">
                      {summary.employees.map((emp) => (
                        <tr key={emp.employeeId} className="hover:bg-neutral-900/40">
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-white">{emp.employeeName}</div>
                            <div className="text-[11px] text-neutral-400">{emp.role}</div>
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono tabular-nums text-neutral-300">
                            {emp.shiftCount} / {emp.hours.toFixed(1)}h
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-white">
                            {formatCurrency(emp.grossWages)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-300">
                            <div>{formatCurrency(emp.employerFuta)}</div>
                            <div className="text-[10px] text-neutral-500">
                              on ${emp.futaTaxableWages.toLocaleString()}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-300">
                            <div>{formatCurrency(emp.employerGaSuta)}</div>
                            <div className="text-[10px] text-neutral-500">
                              on ${emp.gaSutaTaxableWages.toLocaleString()}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-amber-400">
                            {formatCurrency(emp.employerStatutoryTaxTotal)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-400">
                            {formatCurrency(emp.employerBurdenTotal)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sky-400">
                            {formatCurrency(emp.employeeWithholdingTotal)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-white">
                            {formatCurrency(emp.estimatedNetPay)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* VIEW 3: Live Rate & Wage Base Editor */}
          {activeView === 'rates' && (
            <div className="p-4 bg-neutral-950/70 border border-neutral-800 rounded-xl space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800 pb-3">
                <div className="flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-amber-400" />
                  <div>
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                      Configure Employer/Employee Rates &amp; Standalone Labor-Only Markup
                    </h3>
                    <p className="text-[11px] text-neutral-400">
                      Changes recalculate both this Payroll Tax Summary and new/edited Quote labor burden projections immediately.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetDefaults}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 rounded-lg font-medium cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset 2026 Defaults</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveRates}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-neutral-950 rounded-lg font-bold cursor-pointer whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{savedNotice ? 'Saved to Settings' : 'Save Payroll Rates'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] text-neutral-400 mb-1">
                    Georgia SUTA Rate — New Employer (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={draftConfig.gaSutaRate}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({ ...prev, gaSutaRate: Number(e.target.value) }))
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-neutral-400 mb-1">
                    Georgia SUTA Wage Base ($/emp)
                  </label>
                  <input
                    type="number"
                    step="100"
                    min="0"
                    value={draftConfig.gaSutaWageBase}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        gaSutaWageBase: Number(e.target.value),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-neutral-400 mb-1">
                    Workers&apos; Compensation Rate (%)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    value={draftConfig.workersCompRate}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        workersCompRate: Number(e.target.value),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-amber-300 font-semibold mb-1">
                    Labor-Only Standalone Markup (%)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={draftConfig.standaloneLaborMarkupPercent}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        standaloneLaborMarkupPercent: Number(e.target.value),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-amber-400/50 rounded-lg font-mono text-amber-300 font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-neutral-400 mb-1">
                    Health / Benefits Burden (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={draftConfig.healthBenefitsRate}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        healthBenefitsRate: Number(e.target.value),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-neutral-400 mb-1">
                    Retirement / 401(k) Employer (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={draftConfig.retirement401kRate}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        retirement401kRate: Number(e.target.value),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-neutral-400 mb-1">
                    Paid Leave / PTO Burden (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={draftConfig.paidLeavePtoRate}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        paidLeavePtoRate: Number(e.target.value),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-neutral-400 mb-1">
                    Payroll / Admin Burden (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={draftConfig.payrollAdminRate}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        payrollAdminRate: Number(e.target.value),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg font-mono text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-neutral-400 mb-1">
                    Employer Social Security (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={draftConfig.employerSocialSecurityRate}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        employerSocialSecurityRate: Number(e.target.value),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-neutral-400 mb-1">
                    Social Security Wage Base ($/emp)
                  </label>
                  <input
                    type="number"
                    step="500"
                    min="0"
                    value={draftConfig.socialSecurityWageBase}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        socialSecurityWageBase: Number(e.target.value),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-neutral-400 mb-1">
                    FUTA Effective Rate (%) / Base ($7k)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      value={draftConfig.futaRate}
                      onChange={(e) =>
                        setDraftConfig((prev) => ({ ...prev, futaRate: Number(e.target.value) }))
                      }
                      className="w-1/2 px-2 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg font-mono text-white"
                    />
                    <input
                      type="number"
                      step="100"
                      min="0"
                      value={draftConfig.futaWageBase}
                      onChange={(e) =>
                        setDraftConfig((prev) => ({ ...prev, futaWageBase: Number(e.target.value) }))
                      }
                      className="w-1/2 px-2 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg font-mono text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-neutral-400 mb-1">
                    Georgia Income Tax Flat Rate (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={draftConfig.georgiaIncomeTaxRate}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        georgiaIncomeTaxRate: Number(e.target.value),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg font-mono text-white"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
