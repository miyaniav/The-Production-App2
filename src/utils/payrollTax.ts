import {
  EmployeePayrollTaxBreakdown,
  LaborBillingMode,
  LaborShift,
  PayrollTaxConfig,
  PayrollTaxLineItem,
  PayrollTaxSummaryResult,
  QuoteLaborItem,
  StaffMember,
} from '../types';
import { calculateShiftLaborCost } from './laborCostUtils';

export const DEFAULT_PAYROLL_TAX_CONFIG: PayrollTaxConfig = {
  employerSocialSecurityRate: 6.2,
  employerMedicareRate: 1.45,
  socialSecurityWageBase: 184500,
  futaRate: 0.6,
  futaWageBase: 7000,
  gaSutaRate: 2.7,
  gaSutaWageBase: 9500,
  workersCompRate: 2.0,
  healthBenefitsRate: 5.0,
  retirement401kRate: 3.0,
  paidLeavePtoRate: 4.0,
  payrollAdminRate: 1.5,
  employeeSocialSecurityRate: 6.2,
  employeeMedicareRate: 1.45,
  georgiaIncomeTaxRate: 4.99,
  standaloneLaborMarkupPercent: 25.0,
};

export interface PayrollEmployeeInput {
  employeeId: string;
  employeeName: string;
  role: string;
  shiftCount: number;
  hours: number;
  grossWages: number;
}

const round2 = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

export function mergePayrollTaxConfig(partial?: Partial<PayrollTaxConfig> | null): PayrollTaxConfig {
  if (!partial) return { ...DEFAULT_PAYROLL_TAX_CONFIG };
  return {
    employerSocialSecurityRate: Number(
      partial.employerSocialSecurityRate ?? DEFAULT_PAYROLL_TAX_CONFIG.employerSocialSecurityRate
    ),
    employerMedicareRate: Number(
      partial.employerMedicareRate ?? DEFAULT_PAYROLL_TAX_CONFIG.employerMedicareRate
    ),
    socialSecurityWageBase: Number(
      partial.socialSecurityWageBase ?? DEFAULT_PAYROLL_TAX_CONFIG.socialSecurityWageBase
    ),
    futaRate: Number(partial.futaRate ?? DEFAULT_PAYROLL_TAX_CONFIG.futaRate),
    futaWageBase: Number(partial.futaWageBase ?? DEFAULT_PAYROLL_TAX_CONFIG.futaWageBase),
    gaSutaRate: Number(partial.gaSutaRate ?? DEFAULT_PAYROLL_TAX_CONFIG.gaSutaRate),
    gaSutaWageBase: Number(partial.gaSutaWageBase ?? DEFAULT_PAYROLL_TAX_CONFIG.gaSutaWageBase),
    workersCompRate: Number(
      partial.workersCompRate ?? DEFAULT_PAYROLL_TAX_CONFIG.workersCompRate
    ),
    healthBenefitsRate: Number(
      partial.healthBenefitsRate ?? DEFAULT_PAYROLL_TAX_CONFIG.healthBenefitsRate
    ),
    retirement401kRate: Number(
      partial.retirement401kRate ?? DEFAULT_PAYROLL_TAX_CONFIG.retirement401kRate
    ),
    paidLeavePtoRate: Number(
      partial.paidLeavePtoRate ?? DEFAULT_PAYROLL_TAX_CONFIG.paidLeavePtoRate
    ),
    payrollAdminRate: Number(
      partial.payrollAdminRate ?? DEFAULT_PAYROLL_TAX_CONFIG.payrollAdminRate
    ),
    employeeSocialSecurityRate: Number(
      partial.employeeSocialSecurityRate ?? DEFAULT_PAYROLL_TAX_CONFIG.employeeSocialSecurityRate
    ),
    employeeMedicareRate: Number(
      partial.employeeMedicareRate ?? DEFAULT_PAYROLL_TAX_CONFIG.employeeMedicareRate
    ),
    georgiaIncomeTaxRate: Number(
      partial.georgiaIncomeTaxRate ?? DEFAULT_PAYROLL_TAX_CONFIG.georgiaIncomeTaxRate
    ),
    standaloneLaborMarkupPercent: Number(
      partial.standaloneLaborMarkupPercent ?? DEFAULT_PAYROLL_TAX_CONFIG.standaloneLaborMarkupPercent
    ),
  };
}

export function calculatePayrollTaxLiability(
  employeeInputs: PayrollEmployeeInput[],
  rawConfig?: Partial<PayrollTaxConfig> | null
): PayrollTaxSummaryResult {
  const config = mergePayrollTaxConfig(rawConfig);

  const employees: EmployeePayrollTaxBreakdown[] = employeeInputs
    .filter((emp) => emp.grossWages > 0 || emp.shiftCount > 0)
    .map((emp) => {
      const gross = Math.max(0, emp.grossWages);
      const ssTaxable = Math.min(gross, Math.max(0, config.socialSecurityWageBase));
      const futaTaxable = Math.min(gross, Math.max(0, config.futaWageBase));
      const gaSutaTaxable = Math.min(gross, Math.max(0, config.gaSutaWageBase));

      const employerSocialSecurity = round2(
        (ssTaxable * config.employerSocialSecurityRate) / 100
      );
      const employerMedicare = round2((gross * config.employerMedicareRate) / 100);
      const employerFuta = round2((futaTaxable * config.futaRate) / 100);
      const employerGaSuta = round2((gaSutaTaxable * config.gaSutaRate) / 100);
      const employerWorkersComp = round2((gross * config.workersCompRate) / 100);
      const employerStatutoryTaxTotal = round2(
        employerSocialSecurity +
          employerMedicare +
          employerFuta +
          employerGaSuta +
          employerWorkersComp
      );

      const healthBenefitsBurden = round2((gross * config.healthBenefitsRate) / 100);
      const retirement401kBurden = round2((gross * config.retirement401kRate) / 100);
      const paidLeavePtoBurden = round2((gross * config.paidLeavePtoRate) / 100);
      const payrollAdminBurden = round2((gross * config.payrollAdminRate) / 100);
      const employerBurdenTotal = round2(
        healthBenefitsBurden + retirement401kBurden + paidLeavePtoBurden + payrollAdminBurden
      );

      const totalEmployerLaborCost = round2(
        gross + employerStatutoryTaxTotal + employerBurdenTotal
      );

      const employeeSocialSecurity = round2(
        (ssTaxable * config.employeeSocialSecurityRate) / 100
      );
      const employeeMedicare = round2((gross * config.employeeMedicareRate) / 100);
      const employeeGeorgiaIncomeTax = round2((gross * config.georgiaIncomeTaxRate) / 100);
      const employeeWithholdingTotal = round2(
        employeeSocialSecurity + employeeMedicare + employeeGeorgiaIncomeTax
      );

      const estimatedNetPay = round2(Math.max(0, gross - employeeWithholdingTotal));

      return {
        employeeId: emp.employeeId,
        employeeName: emp.employeeName,
        role: emp.role,
        shiftCount: emp.shiftCount,
        hours: round2(emp.hours),
        grossWages: round2(gross),
        ssTaxableWages: round2(ssTaxable),
        futaTaxableWages: round2(futaTaxable),
        gaSutaTaxableWages: round2(gaSutaTaxable),
        employerSocialSecurity,
        employerMedicare,
        employerFuta,
        employerGaSuta,
        employerWorkersComp,
        employerStatutoryTaxTotal,
        healthBenefitsBurden,
        retirement401kBurden,
        paidLeavePtoBurden,
        payrollAdminBurden,
        employerBurdenTotal,
        totalEmployerLaborCost,
        employeeSocialSecurity,
        employeeMedicare,
        employeeGeorgiaIncomeTax,
        employeeWithholdingTotal,
        estimatedNetPay,
      };
    })
    .sort((a, b) => b.grossWages - a.grossWages);

  const totalGrossWages = round2(employees.reduce((s, e) => s + e.grossWages, 0));
  const sumSsTaxable = round2(employees.reduce((s, e) => s + e.ssTaxableWages, 0));
  const sumFutaTaxable = round2(employees.reduce((s, e) => s + e.futaTaxableWages, 0));
  const sumGaSutaTaxable = round2(employees.reduce((s, e) => s + e.gaSutaTaxableWages, 0));

  const totEmpSS = round2(employees.reduce((s, e) => s + e.employerSocialSecurity, 0));
  const totEmpMed = round2(employees.reduce((s, e) => s + e.employerMedicare, 0));
  const totFuta = round2(employees.reduce((s, e) => s + e.employerFuta, 0));
  const totGaSuta = round2(employees.reduce((s, e) => s + e.employerGaSuta, 0));
  const totWC = round2(employees.reduce((s, e) => s + e.employerWorkersComp, 0));

  const totHealth = round2(employees.reduce((s, e) => s + e.healthBenefitsBurden, 0));
  const tot401k = round2(employees.reduce((s, e) => s + e.retirement401kBurden, 0));
  const totPto = round2(employees.reduce((s, e) => s + e.paidLeavePtoBurden, 0));
  const totAdmin = round2(employees.reduce((s, e) => s + e.payrollAdminBurden, 0));

  const totEeSS = round2(employees.reduce((s, e) => s + e.employeeSocialSecurity, 0));
  const totEeMed = round2(employees.reduce((s, e) => s + e.employeeMedicare, 0));
  const totEeGaTax = round2(employees.reduce((s, e) => s + e.employeeGeorgiaIncomeTax, 0));

  const totalEmployerTaxes = round2(totEmpSS + totEmpMed + totFuta + totGaSuta + totWC);
  const totalEmployerBurdens = round2(totHealth + tot401k + totPto + totAdmin);
  const totalEmployerPayrollLoad = round2(totalEmployerTaxes + totalEmployerBurdens);
  const totalEmployerCost = round2(totalGrossWages + totalEmployerPayrollLoad);
  const totalEmployeeWithholding = round2(totEeSS + totEeMed + totEeGaTax);
  const totalEstimatedNetPay = round2(Math.max(0, totalGrossWages - totalEmployeeWithholding));
  const totalCombinedTaxLiability = round2(totalEmployerTaxes + totalEmployeeWithholding);

  const lineItems: PayrollTaxLineItem[] = [
    {
      id: 'emp-ss',
      category: 'employer_tax',
      label: 'Federal Social Security — employer',
      rate: config.employerSocialSecurityRate,
      wageBase: config.socialSecurityWageBase,
      taxableWages: sumSsTaxable,
      amount: totEmpSS,
      editable: false,
      note: 'IRS 2026 employer rate; $184,500 wage base per employee',
    },
    {
      id: 'emp-med',
      category: 'employer_tax',
      label: 'Federal Medicare — employer',
      rate: config.employerMedicareRate,
      taxableWages: totalGrossWages,
      amount: totEmpMed,
      editable: false,
      note: 'IRS 2026 employer rate (no wage cap)',
    },
    {
      id: 'emp-futa',
      category: 'employer_tax',
      label: 'FUTA effective rate',
      rate: config.futaRate,
      wageBase: config.futaWageBase,
      taxableWages: sumFutaTaxable,
      amount: totFuta,
      editable: false,
      note: 'Assumes maximum 5.4% credit; $7,000 federal FUTA wage base per employee',
    },
    {
      id: 'emp-ga-suta',
      category: 'employer_tax',
      label: 'Georgia SUTA rate — new employer',
      rate: config.gaSutaRate,
      wageBase: config.gaSutaWageBase,
      taxableWages: sumGaSutaTaxable,
      amount: totGaSuta,
      editable: true,
      note: 'Editable; Georgia new employers are assigned 2.70% on $9,500 wage base',
    },
    {
      id: 'emp-wc',
      category: 'employer_tax',
      label: "Workers' compensation rate",
      rate: config.workersCompRate,
      taxableWages: totalGrossWages,
      amount: totWC,
      editable: true,
      note: 'Editable estimate; enter your actual class/code rate',
    },
    {
      id: 'burden-health',
      category: 'employer_burden',
      label: 'Health/benefits burden',
      rate: config.healthBenefitsRate,
      taxableWages: totalGrossWages,
      amount: totHealth,
      editable: true,
      note: 'Editable % of gross wages',
    },
    {
      id: 'burden-401k',
      category: 'employer_burden',
      label: 'Retirement/401(k) employer contribution',
      rate: config.retirement401kRate,
      taxableWages: totalGrossWages,
      amount: tot401k,
      editable: true,
      note: 'Editable % of gross wages',
    },
    {
      id: 'burden-pto',
      category: 'employer_burden',
      label: 'Paid leave/PTO burden',
      rate: config.paidLeavePtoRate,
      taxableWages: totalGrossWages,
      amount: totPto,
      editable: true,
      note: 'Editable % of gross wages',
    },
    {
      id: 'burden-admin',
      category: 'employer_burden',
      label: 'Payroll/admin burden',
      rate: config.payrollAdminRate,
      taxableWages: totalGrossWages,
      amount: totAdmin,
      editable: true,
      note: 'Editable % of gross wages',
    },
    {
      id: 'ee-ss',
      category: 'employee_withholding',
      label: 'Employee Social Security rate',
      rate: config.employeeSocialSecurityRate,
      wageBase: config.socialSecurityWageBase,
      taxableWages: sumSsTaxable,
      amount: totEeSS,
      editable: false,
      note: 'Employee FICA withholding ($184,500 wage base)',
    },
    {
      id: 'ee-med',
      category: 'employee_withholding',
      label: 'Employee Medicare rate',
      rate: config.employeeMedicareRate,
      taxableWages: totalGrossWages,
      amount: totEeMed,
      editable: false,
      note: 'Employee FICA withholding',
    },
    {
      id: 'ee-ga-tax',
      category: 'employee_withholding',
      label: 'Georgia income tax rate',
      rate: config.georgiaIncomeTaxRate,
      taxableWages: totalGrossWages,
      amount: totEeGaTax,
      editable: true,
      note: '2026 Georgia flat income tax rate; actual withholding depends on G-4/payroll method',
    },
  ];

  const pct = (part: number): number =>
    totalGrossWages > 0 ? round2((part / totalGrossWages) * 100) : 0;

  return {
    config,
    totalGrossWages,
    totalEmployerTaxes,
    totalEmployerBurdens,
    totalEmployerPayrollLoad,
    totalEmployerCost,
    totalEmployeeWithholding,
    totalEstimatedNetPay,
    totalCombinedTaxLiability,
    totalEmployerTaxRateEffective: pct(totalEmployerTaxes),
    totalEmployerBurdenRateEffective: pct(totalEmployerBurdens),
    totalEmployerLoadRateEffective: pct(totalEmployerPayrollLoad),
    totalEmployeeWithholdingRateEffective: pct(totalEmployeeWithholding),
    lineItems,
    employees,
  };
}

export function calculateSchedulePayrollSummary(
  shifts: LaborShift[],
  staff: StaffMember[],
  rawConfig?: Partial<PayrollTaxConfig> | null,
  options?: { includeStatuses?: LaborShift['status'][] }
): {
  summary: PayrollTaxSummaryResult;
  shiftCount: number;
  totalHours: number;
  employeeCount: number;
} {
  const allowedStatuses = options?.includeStatuses;
  const activeShifts = shifts.filter((s) => {
    if (allowedStatuses && allowedStatuses.length > 0) {
      return allowedStatuses.includes(s.status);
    }
    return s.status !== 'Declined';
  });

  const employeeMap = new Map<string, PayrollEmployeeInput>();
  let totalHours = 0;

  activeShifts.forEach((shift) => {
    const details = calculateShiftLaborCost(shift, staff);
    const key = shift.staffId || `name:${shift.staffName.toLowerCase()}`;
    const existing = employeeMap.get(key);
    totalHours += details.totalHours;

    if (existing) {
      existing.shiftCount += 1;
      existing.hours += details.totalHours;
      existing.grossWages += details.totalEstimatedCost;
    } else {
      employeeMap.set(key, {
        employeeId: key,
        employeeName: shift.staffName,
        role: shift.role,
        shiftCount: 1,
        hours: details.totalHours,
        grossWages: details.totalEstimatedCost,
      });
    }
  });

  const summary = calculatePayrollTaxLiability(Array.from(employeeMap.values()), rawConfig);

  return {
    summary,
    shiftCount: activeShifts.length,
    totalHours: round2(totalHours),
    employeeCount: summary.employees.length,
  };
}

export interface QuoteLaborAnalysisResult {
  billingMode: LaborBillingMode;
  standaloneMarkupPercent: number;
  clientLaborRevenue: number;
  baseCrewWages: number;
  standalonePremiumRevenue: number;
  payrollSummary: PayrollTaxSummaryResult;
  totalBurdenedEmployerLaborCost: number;
  laborNetProfit: number;
  laborNetMarginPercent: number;
  isLaborOnlyWithoutGear: boolean;
  standaloneLaborTaxExemptNote: string;
}

export function getEffectiveQuoteLaborRate(
  baseRate: number,
  billingMode: LaborBillingMode,
  standaloneMarkupPercent: number
): number {
  if (billingMode === 'labor-only') {
    return round2(baseRate * (1 + Math.max(0, standaloneMarkupPercent) / 100));
  }
  return round2(baseRate);
}

export function calculateQuoteLaborPayrollAnalysis(
  laborItems: QuoteLaborItem[],
  staff: StaffMember[],
  equipmentItemsCount: number,
  billingMode: LaborBillingMode,
  standaloneMarkupPercent: number,
  rawConfig?: Partial<PayrollTaxConfig> | null
): QuoteLaborAnalysisResult {
  const clientLaborRevenue = round2(laborItems.reduce((sum, item) => sum + (item.total || 0), 0));

  const crewEmployeeMap = new Map<string, PayrollEmployeeInput>();
  let baseCrewWages = 0;

  laborItems.forEach((item, index) => {
    const matchedStaff = staff.find(
      (s) =>
        (item.staffId && s.id === item.staffId) ||
        (item.staffName && s.name.toLowerCase() === item.staffName.toLowerCase())
    );

    const qty = Math.max(1, item.quantity || 1);
    const units = Math.max(0, item.daysOrHours || 0);
    const staffUnitCost =
      item.rateType === 'Hourly'
        ? matchedStaff?.hourlyRate
        : matchedStaff?.dayRate;

    // Determine underlying employee gross wage paid out by employer:
    // Uses explicit baseRate / staff pay rate (or ~72% of bundled bill rate if custom role without staff match)
    const fallbackUnitWage =
      item.baseRate ??
      staffUnitCost ??
      (billingMode === 'labor-only'
        ? item.rate / (1 + Math.max(0, standaloneMarkupPercent) / 100)
        : item.rate * 0.72);

    const lineGrossWage = round2(fallbackUnitWage * units * qty);
    baseCrewWages += lineGrossWage;

    const key = item.staffId || `${item.staffName || item.role}-${index}`;
    const existing = crewEmployeeMap.get(key);
    const estHours = item.rateType === 'Hourly' ? units * qty : units * 10 * qty;

    if (existing) {
      existing.shiftCount += units * qty;
      existing.hours += estHours;
      existing.grossWages += lineGrossWage;
    } else {
      crewEmployeeMap.set(key, {
        employeeId: key,
        employeeName: item.staffName || item.role,
        role: item.role,
        shiftCount: units * qty,
        hours: estHours,
        grossWages: lineGrossWage,
      });
    }
  });

  baseCrewWages = round2(baseCrewWages);
  const payrollSummary = calculatePayrollTaxLiability(
    Array.from(crewEmployeeMap.values()),
    rawConfig
  );

  const totalBurdenedEmployerLaborCost = payrollSummary.totalEmployerCost;
  const standalonePremiumRevenue =
    billingMode === 'labor-only'
      ? round2(
          Math.max(
            0,
            clientLaborRevenue -
              laborItems.reduce((sum, l) => {
                const b = l.baseRate ?? l.rate / (1 + Math.max(0, standaloneMarkupPercent) / 100);
                return sum + b * (l.daysOrHours || 0) * Math.max(1, l.quantity || 1);
              }, 0)
          )
        )
      : 0;

  const laborNetProfit = round2(clientLaborRevenue - totalBurdenedEmployerLaborCost);
  const laborNetMarginPercent =
    clientLaborRevenue > 0 ? Math.round((laborNetProfit / clientLaborRevenue) * 100) : 0;

  const isLaborOnlyWithoutGear = equipmentItemsCount === 0 && billingMode === 'labor-only';

  return {
    billingMode,
    standaloneMarkupPercent,
    clientLaborRevenue,
    baseCrewWages,
    standalonePremiumRevenue,
    payrollSummary,
    totalBurdenedEmployerLaborCost,
    laborNetProfit,
    laborNetMarginPercent,
    isLaborOnlyWithoutGear,
    standaloneLaborTaxExemptNote:
      billingMode === 'labor-only'
        ? 'Standalone AV labor billed without gear: standalone rate markup (+' +
          standaloneMarkupPercent +
          '%) covers employer payroll tax, workers’ comp & admin burden without gear rental subsidy; separately stated pure labor is 0% sales-taxable in GA/CA/most states unless taxable service override is enabled.'
        : 'Bundled Production Labor: billed alongside AV gear rental; employer payroll taxes & benefits burdens are deducted from gross quote margin.',
  };
}
