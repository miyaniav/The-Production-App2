export type InventoryCategory =
  | 'Audio'
  | 'Video'
  | 'Lighting'
  | 'Rigging & Power'
  | 'Staging & Truss'
  | 'Cables & Comms'
  | 'Packages & Bundles';

export type ItemStatus = 'Available' | 'In Maintenance' | 'Decommissioned';

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  category: InventoryCategory;
  subcategory: string;
  model: string;
  totalQuantity: number;
  availableQuantity: number;
  onRentQuantity: number;
  inRepairQuantity: number;
  status: ItemStatus; // Overall fleet condition or specific item flag
  dayRate: number;
  weekRate: number;
  replacementCost: number;
  locationBin: string;
  barcode: string;
  powerWatts?: number;
  weightLbs?: number;
  lastServiceDate?: string;
  nextServiceDueDate?: string;
  notes?: string;
  imageUrl?: string;
}

export type CrewRole =
  | 'A1 Audio Lead'
  | 'A2 Audio Assistant'
  | 'V1 Video Lead / Switcher'
  | 'V2 Video Tech / Projection'
  | 'L1 Lighting Designer / Board Op'
  | 'L2 Lighting Tech'
  | 'Rigging Lead'
  | 'Stage Manager'
  | 'General AV Tech'
  | 'Production Manager'
  | 'Logistics & Truck Driver';

export interface StaffMember {
  id: string;
  name: string;
  role: CrewRole;
  email: string;
  phone: string;
  dayRate: number;
  hourlyRate: number;
  skills: string[];
  avatarUrl: string;
  status: 'Available' | 'On Job' | 'Off Duty';
  notes?: string;
}

export interface AssignedShiftEquipment {
  id: string;
  inventoryId: string;
  name: string;
  sku: string;
  category: InventoryCategory;
  quantity: number;
  locationBin?: string;
  barcode?: string;
  stagedStatus: 'Pending Staging' | 'Staged / Checked Out' | 'Returned';
  stagedAt?: string;
  stagedBy?: string;
  notes?: string;
}

export interface LaborShift {
  id: string;
  quoteId?: string;
  eventName: string;
  staffId: string;
  staffName: string;
  role: CrewRole;
  date: string; // YYYY-MM-DD
  startTime: string; // e.g. "07:00"
  endTime: string; // e.g. "17:00"
  callType: 'Load In / Setup' | 'Show Operator' | 'Rehearsal' | 'Strike / Load Out' | 'Warehouse Prep';
  rateType: 'Day Rate' | 'Hourly';
  rate: number;
  hours: number;
  status: 'Draft' | 'Offered' | 'Confirmed' | 'Completed' | 'Declined';
  venue: string;
  notes?: string;
  assignedEquipment?: AssignedShiftEquipment[];
  lastNotifiedStatus?: 'Draft' | 'Offered' | 'Confirmed' | 'Completed' | 'Declined';
  lastNotifiedAt?: string;
}

export type ClientLineApprovalStatus = 'Pending' | 'Approved' | 'Changes Requested';

export interface QuoteEquipmentItem {
  id: string;
  inventoryId: string;
  name: string;
  category: InventoryCategory;
  quantity: number;
  days: number;
  dayRate: number;
  discountPercent: number;
  total: number;
  clientApprovalStatus?: ClientLineApprovalStatus;
  clientComment?: string;
  adiPartNumber?: string;
  manufacturerSku?: string;
  brand?: string;
  adiUnitCost?: number;
  pricingMode?: 'rental' | 'integration';
  markupPercent?: number;
  // Multi-day, Room & Session Breakdown Fields
  eventDayLabel?: string; // e.g. "All Event Days", "Day 1", "Day 2", "Day 3"
  scheduledDate?: string; // YYYY-MM-DD
  roomName?: string; // e.g. "Main Ballroom (General Session)", "Breakout Room 201"
  sessionName?: string; // e.g. "Opening Keynote", "AI Workshop Track A"
  sessionStartTime?: string; // e.g. "08:30"
  sessionEndTime?: string; // e.g. "12:00"
}

export interface ConferenceSessionItem {
  id: string;
  dayLabel: string; // e.g. "Day 1", "Day 2", "Day 3"
  date: string; // YYYY-MM-DD
  roomName: string; // e.g. "Grand Ballroom A", "Breakout Room 202"
  sessionName: string; // e.g. "Opening Keynote & Plenary", "Product Track Breakout"
  startTime: string; // HH:MM (e.g. "08:30")
  endTime: string; // HH:MM (e.g. "10:30")
  roomSetup?: string; // e.g. "Theater (800 pax)", "Classroom (150 pax)", " Crescent Rounds"
  avNotes?: string; // e.g. "Dual 16' LED walls, 6 wireless lavs, DSM confidence monitor"
}

export interface TermsAndCancellationPolicy {
  depositPercent: number; // e.g. 50
  paymentTermsLabel: string; // e.g. "50% Non-Refundable Retainer on Signature · Balance Due Prior to Load-In"
  tier30PlusDaysPercent: number; // e.g. 25 (% of total forfeited if cancelled 30+ days out)
  tier15To29DaysPercent: number; // e.g. 50 (% of total forfeited if cancelled 15-29 days out)
  tierUnder14DaysPercent: number; // e.g. 100 (% of total forfeited if cancelled <14 days out or after truck staging)
  overtimeTerms: string; // e.g. "Standard crew day is 10 hours. 1.5x rate after 10 hrs; 2.0x after 12 hrs or <10 hr turnaround."
  coiAndLiabilityTerms: string; // e.g. "Client must furnish $2M CGL & Inland Marine Rented Equipment COI 7 days prior to load-in."
  termsText: string; // General Rental & Production Terms
  cancellationPolicyText: string; // Full Cancellation, Postponement & Force Majeure Policy
}

export type LaborBillingMode = 'bundled-with-gear' | 'labor-only';

export interface PayrollTaxConfig {
  employerSocialSecurityRate: number; // 6.20% IRS 2026
  employerMedicareRate: number; // 1.45% IRS 2026
  socialSecurityWageBase: number; // $184,500 2026 wage base per employee
  futaRate: number; // 0.60% effective rate (assumes max 5.4% credit)
  futaWageBase: number; // $7,000 federal FUTA wage base per employee
  gaSutaRate: number; // 2.70% Georgia SUTA new employer rate (editable)
  gaSutaWageBase: number; // $9,500 Georgia taxable wage base per employee
  workersCompRate: number; // 2.00% editable estimate
  healthBenefitsRate: number; // 5.00% editable % of gross wages
  retirement401kRate: number; // 3.00% editable % of gross wages
  paidLeavePtoRate: number; // 4.00% editable % of gross wages
  payrollAdminRate: number; // 1.50% editable % of gross wages
  employeeSocialSecurityRate: number; // 6.20% employee FICA withholding
  employeeMedicareRate: number; // 1.45% employee FICA withholding
  georgiaIncomeTaxRate: number; // 4.99% 2026 Georgia flat income tax rate
  standaloneLaborMarkupPercent: number; // Default 25% markup when labor is sold standalone without gear
}

export interface PayrollTaxLineItem {
  id: string;
  category: 'employer_tax' | 'employer_burden' | 'employee_withholding';
  label: string;
  rate: number;
  wageBase?: number;
  taxableWages: number;
  amount: number;
  editable: boolean;
  note: string;
}

export interface EmployeePayrollTaxBreakdown {
  employeeId: string;
  employeeName: string;
  role: string;
  shiftCount: number;
  hours: number;
  grossWages: number;
  ssTaxableWages: number;
  futaTaxableWages: number;
  gaSutaTaxableWages: number;
  employerSocialSecurity: number;
  employerMedicare: number;
  employerFuta: number;
  employerGaSuta: number;
  employerWorkersComp: number;
  employerStatutoryTaxTotal: number;
  healthBenefitsBurden: number;
  retirement401kBurden: number;
  paidLeavePtoBurden: number;
  payrollAdminBurden: number;
  employerBurdenTotal: number;
  totalEmployerLaborCost: number;
  employeeSocialSecurity: number;
  employeeMedicare: number;
  employeeGeorgiaIncomeTax: number;
  employeeWithholdingTotal: number;
  estimatedNetPay: number;
}

export interface PayrollTaxSummaryResult {
  config: PayrollTaxConfig;
  totalGrossWages: number;
  totalEmployerTaxes: number;
  totalEmployerBurdens: number;
  totalEmployerPayrollLoad: number; // Employer Taxes + Employer Burdens
  totalEmployerCost: number; // Gross Wages + Employer Taxes + Employer Burdens
  totalEmployeeWithholding: number;
  totalEstimatedNetPay: number;
  totalCombinedTaxLiability: number; // Employer Taxes + Employee Withholdings
  totalEmployerTaxRateEffective: number; // % of gross
  totalEmployerBurdenRateEffective: number; // % of gross
  totalEmployerLoadRateEffective: number; // % of gross
  totalEmployeeWithholdingRateEffective: number; // % of gross
  lineItems: PayrollTaxLineItem[];
  employees: EmployeePayrollTaxBreakdown[];
}

export interface QuoteLaborItem {
  id: string;
  staffId?: string;
  staffName?: string;
  role: CrewRole;
  callType: string;
  daysOrHours: number;
  rateType: 'Day Rate' | 'Hourly';
  rate: number;
  baseRate?: number;
  billingMode?: LaborBillingMode;
  quantity: number;
  total: number;
  clientApprovalStatus?: ClientLineApprovalStatus;
  clientComment?: string;
  eventDayLabel?: string;
  roomName?: string;
  sessionTimeWindow?: string;
}

export type QuoteStatus = 'Draft' | 'Sent' | 'Approved' | 'Declined' | 'Completed';

export interface ContractSignatureRecord {
  signerName: string;
  signerTitle?: string;
  signerEmail: string;
  signerCompany?: string;
  signatureMode: 'drawn' | 'typed';
  signatureDataUrl?: string;
  typedSignature?: string;
  signedAt: string;
  agreementAccepted: boolean;
  contractHash: string;
  approvedEquipmentIds: string[];
  approvedLaborIds: string[];
  approvedTotalAmount: number;
}

export interface RentalAgreementClause {
  clauseNumber: string;
  title: string;
  body: string;
}

export interface GeneratedRentalAgreement {
  agreementNumber: string;
  title: string;
  effectiveDate: string;
  preamble: string;
  equipmentReplacementValueEstimate: number;
  clauses: RentalAgreementClause[];
  executionAttestation: string;
  formattedText: string;
  generatedAt: string;
  model?: string;
}

export interface QuoteTaxJurisdiction {
  zipCode: string;
  city: string;
  county: string;
  stateCode: string;
  stateName: string;
  stateRate: number;
  countyRate: number;
  cityRate: number;
  specialDistrictRate: number;
  combinedRate: number;
  taxabilityRule: string;
  notes: string;
  source: 'exact-venue-zip' | 'zip-prefix-jurisdiction' | 'state-baseline';
  calculatedAt: string;
  taxExemptOverride?: boolean;
}

export interface ClientApprovalLinkSummary {
  linkId: string;
  tokenHash: string;
  tokenHint: string;
  issuedAt: string;
  expiresAt: string;
  ttlHours: number;
  readOnly: true;
  revoked: boolean;
  recipientEmail: string;
}

export interface ClientApprovalLinkRecord {
  id: string;
  quoteId: string;
  quoteNumber: string;
  eventName: string;
  clientCompany: string;
  recipientEmail: string;
  tokenHash: string;
  tokenHint: string;
  issuedAt: string;
  expiresAt: string;
  ttlHours: number;
  readOnly: true;
  revoked: boolean;
  revokedAt?: string;
  signedAt?: string;
  signedByName?: string;
  signedByEmail?: string;
  createdBy: string;
}

export interface ClientQuote {
  id: string;
  quoteNumber: string;
  projectCode?: string;
  clientId?: string;
  clientName: string;
  clientCompany: string;
  clientEmail: string;
  clientPhone: string;
  eventName: string;
  venueName: string;
  venueAddress: string;
  eventZipCode?: string;
  taxJurisdiction?: QuoteTaxJurisdiction;
  loadInDate: string;
  showStartDate: string;
  showEndDate: string;
  strikeDate: string;
  equipmentItems: QuoteEquipmentItem[];
  laborItems: QuoteLaborItem[];
  conferenceSessions?: ConferenceSessionItem[];
  termsAndCancellationPolicy?: TermsAndCancellationPolicy;
  logisticsFee: number;
  damageWaiverPercent: number;
  taxPercent: number;
  clientDiscountPercent: number;
  equipmentSubtotal: number;
  laborSubtotal: number;
  damageWaiverAmount: number;
  taxAmount: number;
  totalAmount: number;
  estimatedLaborCost: number;
  laborBillingMode?: LaborBillingMode;
  standaloneLaborMarkupPercent?: number;
  laborEmployerBurdenAmount?: number;
  laborEmployeeWithholdingAmount?: number;
  payrollTaxSnapshot?: PayrollTaxSummaryResult;
  status: QuoteStatus;
  termsAccepted: boolean;
  clientNotes?: string;
  internalNotes?: string;
  clientPortalNotes?: string;
  clientLineApprovalsUpdatedAt?: string;
  contractSignature?: ContractSignatureRecord;
  activeApprovalLink?: ClientApprovalLinkSummary;
  rentalAgreementText?: string;
  rentalAgreementGeneratedAt?: string;
  createdAt: string;
  validUntil: string;
  pulledGearStatus?: Record<string, number>;
  convertedToInvoiceId?: string;
  meetingDiagram?: MeetingDiagramData;
  rfpProposal?: RfpProposalDocument;
}

// MEETING & STAGE PLOT DIAGRAM LAYOUT
export type DiagramElementType =
  | 'stage'
  | 'podium'
  | 'led_screen'
  | 'projection_screen'
  | 'foh_console'
  | 'speaker_left'
  | 'speaker_right'
  | 'subwoofer'
  | 'lighting_truss'
  | 'camera'
  | 'theater_seating'
  | 'round_table'
  | 'classroom_table'
  | 'power_drop'
  | 'cable_path'
  | 'custom_shape';

export interface DiagramElement {
  id: string;
  type: DiagramElementType;
  label: string;
  x: number; // percentage (0-100) or pixels
  y: number; // percentage (0-100) or pixels
  width: number; // in pixels or grid units
  height: number;
  rotation?: number; // 0, 45, 90, 180, 270 deg
  color?: string;
  notes?: string;
  equipmentSku?: string;
}

export interface MeetingDiagramData {
  backgroundImageUrl?: string; // Uploaded diagram / floor plan URL (image or PDF preview)
  backgroundOpacity?: number; // 0.1 to 1.0 (default 0.75)
  canvasWidth?: number;
  canvasHeight?: number;
  roomDimensions?: {
    lengthFt: number;
    widthFt: number;
    ceilingHeightFt?: number;
    roomName?: string;
  };
  elements: DiagramElement[];
  notes?: string;
  updatedAt?: string;
  // jgraph/drawio integration fields
  drawioXml?: string;
  drawioSvgDataUrl?: string;
  diagramTitle?: string;
  editorMode?: 'drawio' | 'quick-grid';
}

export type DrawioDiagramCategory =
  | 'Stage Plot'
  | 'Audio Signal Flow'
  | 'Video / LED Routing'
  | 'Lighting Plot'
  | 'Power & Rigging'
  | 'Venue Floorplan'
  | 'General Diagram';

export interface DrawioDiagramRecord {
  id: string;
  title: string;
  category: DrawioDiagramCategory;
  linkedQuoteId?: string;
  linkedQuoteNumber?: string;
  venueName?: string;
  xml: string;
  svgDataUrl?: string;
  updatedAt: string;
  createdAt: string;
  createdBy?: string;
}

// INVOICES & PAYMENTS
export type PaymentStatus = 'paid' | 'pending' | 'overdue' | 'partial';

export type PaymentMethod =
  | 'Credit Card'
  | 'ACH / Wire Transfer'
  | 'Company Check'
  | 'Cash'
  | 'Direct Deposit';

export interface PaymentRecord {
  id: string;
  date: string;
  amount: number;
  paymentMethod: PaymentMethod;
  referenceNumber: string; // e.g. "Check #1042" or "Stripe ch_3N..."
  recordedBy: string;
  notes?: string;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  quoteId?: string;
  quoteNumber?: string;
  clientId?: string;
  clientName: string;
  clientCompany: string;
  clientEmail: string;
  clientPhone?: string;
  eventName: string;
  venueName?: string;
  issueDate: string;
  dueDate: string;
  equipmentSubtotal: number;
  laborSubtotal: number;
  logisticsFee: number;
  damageWaiverAmount: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  paymentStatus: PaymentStatus;
  paymentTerms: 'Due on Receipt' | 'Net 15' | 'Net 30' | 'Net 60';
  payments: PaymentRecord[];
  notes?: string;
  createdAt: string;
}

// CLIENT CRM
export interface Client {
  id: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  address: string;
  billingTerms: 'Due on Receipt' | 'Net 15' | 'Net 30' | 'Net 60';
  taxExempt: boolean;
  taxExemptNumber?: string;
  preferences: string; // Audio preferences, specific technicians requested, coffee order, etc.
  notes: string;
  createdAt: string;
}

// EQUIPMENT MAINTENANCE
export type MaintenanceType =
  | 'Inspection & Testing'
  | 'Repair / Component Fix'
  | 'Routine Cleaning & Service'
  | 'Certification / Load Test'
  | 'Firmware & Calibration';

export type MaintenanceStatus = 'Scheduled' | 'In Progress' | 'Completed' | 'Decommissioned';

export interface MaintenanceRecord {
  id: string;
  inventoryItemId: string;
  inventoryItemName: string;
  sku: string;
  dateLogged: string;
  scheduledDate?: string;
  completedDate?: string;
  type: MaintenanceType;
  status: MaintenanceStatus;
  serviceVendor: string; // In-house or External vendor like "L-Acoustics Factory Service", "Motion Labs", etc.
  technician: string;
  cost: number;
  issueDescription: string;
  resolutionNotes?: string;
  nextServiceDueDate?: string;
}

export interface CompanySettings {
  companyName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  defaultTaxRate: number;
  defaultDamageWaiver: number;
  currencySymbol: string;
  termsAndConditions: string;
  payrollTaxConfig?: PayrollTaxConfig;
}

export type ActiveTab =
  | 'dashboard'
  | 'inventory'
  | 'maintenance'
  | 'staff'
  | 'quotes'
  | 'diagrams'
  | 'invoices'
  | 'clients'
  | 'pullsheet'
  | 'team'
  | 'audit'
  | 'chat'
  | 'decisions'
  | 'doc-analyzer'
  | 'settings';

export * from './roles';
export * from './audit';

export type GeminiModelType =
  | 'gemini-4-hydrogen'
  | 'gemini-3.1-flash-lite'
  | 'gemini-4-neon'
  | 'gemini-4-carbon'
  | 'gemini-4-argon'
  | 'openai/gpt-4o'
  | 'openai/gpt-4o-mini'
  | 'anthropic/claude-sonnet-4'
  | 'meta-llama/llama-3.3-70b-instruct'
  | 'deepseek/deepseek-chat';

export type AiModelType = GeminiModelType;

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface ChatMessageItem {
  id: string;
  role: 'user' | 'model';
  content: string;
  timestamp: string;
  groundingSources?: GroundingSource[];
}

export interface ChatSession {
  id: string;
  userId?: string;
  title: string;
  model: GeminiModelType;
  rolePreset: string;
  systemInstruction: string;
  messages: ChatMessageItem[];
  createdAt: string;
  updatedAt: string;
}

export interface AppUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  role: import('./roles').UserRole;
  department?: string;
  phone?: string;
  status?: 'Active' | 'Suspended' | 'Invited';
  createdAt?: string;
}

export type TechnicianApplicationStatus =
  | 'Pending Review'
  | 'Interview Scheduled'
  | 'Approved'
  | 'Declined';

export interface TechnicianApplication {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  cityState: string;
  primaryRole: CrewRole;
  yearsExperience: number;
  requestedDayRate: number;
  requestedHourlyRate: number;
  certifications: string[];
  availabilityNotes: string;
  portfolioOrResumeSummary: string;
  status: TechnicianApplicationStatus;
  submittedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewerNotes?: string;
  onboardedStaffId?: string;
}

export interface AdiCatalogItem {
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
  sourceMode: 'adi-partner-api' | 'google-search-grounded';
  productUrl?: string;
}

export type AdiProcurementStatus = 'Requested' | 'Ordered' | 'Received' | 'Cancelled';

export interface AdiProcurementRequest {
  id: string;
  adiPartNumber: string;
  manufacturerSku: string;
  productName: string;
  brand: string;
  category: InventoryCategory;
  quantity: number;
  unitCost: number;
  estimatedTotal: number;
  branchLocation: string;
  status: AdiProcurementStatus;
  linkedInventoryId?: string;
  groundingSources?: GroundingSource[];
  requestedBy: string;
  createdAt: string;
  updatedAt?: string;
  notes?: string;
}

export interface RfpExtractedSummary {
  rfpNumber: string;
  rfpTitle: string;
  issuingOrganization: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  submissionDeadline: string;
  eventName: string;
  venueName: string;
  venueAddress: string;
  loadInDate: string;
  showStartDate: string;
  showEndDate: string;
  strikeDate: string;
  estimatedAttendance: string;
  scopeSummary: string;
  keyRequirements: string[];
  mandatoryDeliverables: string[];
  evaluationCriteria: string[];
}

export interface RfpKeyPersonnelEntry {
  staffId?: string;
  name: string;
  role: string;
  responsibilities: string;
  certifications: string[];
  experienceSummary: string;
  dayRate?: number;
}

export interface RfpTimelineMilestone {
  phase: string;
  targetDateOrWindow: string;
  owner: string;
  deliverables: string;
}

export interface RfpProposalDocument {
  sourceFileName: string;
  generatedAt: string;
  extractedRfp: RfpExtractedSummary;
  letterOfTransmittal: string;
  executiveSummary: string;
  keyPersonnelNarrative: string;
  keyPersonnel: RfpKeyPersonnelEntry[];
  companyQualificationsAndCertifications: string;
  certificationsList: string[];
  pricingNarrative: string;
  technicalProposal: string;
  technicalArchitectureHighlights: string[];
  productionTimeline: RfpTimelineMilestone[];
}

export type CrewNotificationChannel = 'push' | 'email' | 'both';

export type CrewNotificationStatus =
  | 'Delivered'
  | 'Email Sent'
  | 'Unread'
  | 'Acknowledged'
  | 'Failed';

export interface CrewNotification {
  id: string;
  shiftId: string;
  staffId: string;
  staffName: string;
  staffEmail: string;
  eventName: string;
  venue: string;
  shiftDate: string;
  startTime: string;
  endTime: string;
  role: CrewRole;
  previousStatus?: string;
  newStatus: LaborShift['status'];
  channel: CrewNotificationChannel;
  status: CrewNotificationStatus;
  emailSent: boolean;
  pushDispatched: boolean;
  gmailMessageId?: string;
  title: string;
  message: string;
  triggeredBy: string;
  createdAt: string;
  acknowledgedAt?: string;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  ownerUid: string;
  planTier: import('../config/plans').PlanTier;
  billingInterval: import('../config/plans').BillingInterval;
  subscriptionStatus: import('../config/plans').SubscriptionStatus;
  seatLimit: number | null;
  activeQuotesLimit: number | null;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface OrgMembership {
  orgId: string;
  orgName: string;
  slug?: string;
  role: import('./roles').UserRole;
  joinedAt: string;
}

export interface OrgBillingStatus {
  orgId: string;
  name: string;
  slug: string;
  ownerUid: string;
  planTier: import('../config/plans').PlanTier;
  billingInterval: import('../config/plans').BillingInterval;
  subscriptionStatus: import('../config/plans').SubscriptionStatus;
  seatLimit: number | null;
  activeQuotesLimit: number | null;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  stripeConfigured: boolean;
  stripeConfigError?: string | null;
  hasStripeCustomer: boolean;
  activeMemberCount: number;
}

export type StripeSyncOutcome = 'updated' | 'unchanged' | 'no_stripe_record' | 'error';

export interface StripeSyncWorkspaceResult {
  orgId: string;
  orgName: string;
  outcome: StripeSyncOutcome;
  previousStatus: import('../config/plans').SubscriptionStatus;
  currentStatus: import('../config/plans').SubscriptionStatus;
  previousPlanTier: import('../config/plans').PlanTier;
  currentPlanTier: import('../config/plans').PlanTier;
  billingInterval: import('../config/plans').BillingInterval;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  message: string;
}

export interface StripeSyncReport {
  syncedAt: string;
  scope: 'current' | 'all';
  summary: {
    total: number;
    updated: number;
    unchanged: number;
    noStripeRecord: number;
    errors: number;
  };
  results: StripeSyncWorkspaceResult[];
}

export interface PublicApprovalRecord {
  tokenHash: string;
  orgId: string;
  quoteId: string;
  expiresAt: string;
  revoked: boolean;
  companyName?: string;
  companyEmail?: string;
  companyPhone?: string;
  signedAt?: string;
  clientPortalNotes?: string;
  clientLineApprovalsUpdatedAt?: string;
  contractSignature?: ContractSignatureRecord;
  quoteSnapshot: ClientQuote;
}
