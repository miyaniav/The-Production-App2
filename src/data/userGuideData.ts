import { AppRouteKey } from '../utils/router';

export interface GuideSection {
  id: string;
  heading: string;
  summary: string;
  steps?: string[];
  details?: Array<{ label: string; value: string }>;
  note?: string;
}

export interface UserGuideChapter {
  id: string;
  number: string;
  title: string;
  audience: string;
  readTime: string;
  lead: string;
  quickRoute?: { label: string; route: AppRouteKey };
  sections: GuideSection[];
}

export interface EnvironmentVarDoc {
  name: string;
  category: 'Core & Security' | 'Stripe Billing' | 'Database' | 'ADI Global';
  required: string;
  purpose: string;
}

export const USER_GUIDE_CHAPTERS: UserGuideChapter[] = [
  {
    id: 'getting-started',
    number: '01',
    title: 'Getting Started & Multi-Tenant Workspaces',
    audience: 'Workspace Owners · Operations Leads',
    readTime: '4 min read',
    lead: 'StageGrid AV isolates every production company inside an encrypted multi-tenant workspace backed by Firebase Authentication, Firestore security rules, and optional PostgreSQL/Neon billing tables.',
    quickRoute: { label: 'Open Onboarding (/onboarding)', route: 'onboarding' },
    sections: [
      {
        id: 'create-workspace',
        heading: 'Provision Your First Organization',
        summary:
          'New operators start at Onboarding (/onboarding) to register a company account, select Starter, Studio, or Enterprise, and claim a 14-day full-feature trial.',
        steps: [
          'Sign up with Email/Password or Google SSO from /log in or /onboarding.',
          'Enter your production company name and URL slug to provision an isolated orgId.',
          'Verify your workspace appears in the top-left Header organization switcher.',
          'Configure company branding, tax defaults, and cancellation terms in Settings -> Company.',
        ],
      },
      {
        id: 'switch-orgs',
        heading: 'Switching Workspaces & Custom Domains',
        summary:
          'Hold memberships across multiple staging branches or partner shops without logging out.',
        details: [
          {
            label: 'Workspace Menu',
            value: 'Click your active workspace badge in the top Header to switch organizations instantaneously.',
          },
          {
            label: 'Tenant Isolation',
            value: 'Quotes, inventory fleets, crew rosters, and Stripe billing state are strictly partitioned per orgId.',
          },
          {
            label: 'White-Label Prints',
            value: 'Printable quotes and client contracts automatically render the active workspace logo and legal footer.',
          },
        ],
      },
    ],
  },
  {
    id: 'rbac-teams',
    number: '02',
    title: 'Team Accounts, Invites & 6-Tier RBAC',
    audience: 'Admins · Production Managers · HR',
    readTime: '5 min read',
    lead: 'Least-privilege role enforcement controls module visibility, cost visibility, destructive deletes, and administrative overrides across web UI, Express APIs, and Firestore rules.',
    quickRoute: { label: 'Open Team Accounts', route: 'dashboard' },
    sections: [
      {
        id: 'role-tiers',
        heading: 'Operational Role Hierarchy',
        summary:
          'Every active organization member is assigned one operational role determining module access and API privileges.',
        details: [
          {
            label: 'Admin / Owner',
            value: 'Full workspace control, user role assignment, company settings, Stripe billing, sync, and destructive archive actions.',
          },
          {
            label: 'Production Manager',
            value: 'Creates proposals, approves quotes, schedules crew, views labor margins, and oversees warehouse pull sheets.',
          },
          {
            label: 'Warehouse Lead',
            value: 'Maintains serialized inventory, prints batch QR labels, executes check-out/in scans, and resolves maintenance tickets.',
          },
          {
            label: 'Lead Engineer',
            value: 'Inspects technical gear manifests, Draw.io signal plots, call schedules, and logs site equipment tickets without billing access.',
          },
          {
            label: 'Technician',
            value: 'Focused field view at /techs with personal shifts, pack lists, call notifications, and damage reporting.',
          },
          {
            label: 'Finance & Billing',
            value: 'Generates invoices, records ACH/Wire/Card/Check payments, manages client tax exemptions, and accesses Stripe Checkout/Portal.',
          },
        ],
      },
      {
        id: 'invite-seats',
        heading: 'Inviting Crew & Plan Seat Limits',
        summary:
          'Admins issue single-use invitation codes from Team Accounts. Seat limits (3 on Starter, 15 on Studio, Unlimited on Enterprise) are enforced server-side on POST /api/orgs/{orgId}/members.',
        steps: [
          'Open Team Accounts in the Operations sidebar or /admin/roster.',
          'Submit the crew member email, display name, and operational role.',
          'Share the generated invite link (?org=...&invite=...) or let matching verified Google emails accept directly on login.',
        ],
      },
    ],
  },
  {
    id: 'portals',
    number: '03',
    title: 'All Four Portals & Navigation Architecture',
    audience: 'All Roles · External Clients',
    readTime: '5 min read',
    lead: 'StageGrid AV separates daily production operations, executive administration, field dispatch, and external client sign-offs into purpose-built routes.',
    quickRoute: { label: 'Open Client Portal (/portal)', route: 'client-portal' },
    sections: [
      {
        id: 'ops-dashboard',
        heading: 'Operations Dashboard (/dashboard)',
        summary:
          'The central 12-tab production workspace featuring collapsible left rail navigation, KPI revenue cards, master calendar, Draw.io stage plots, and floating Gemini AI assistant drawer.',
        details: [
          { label: 'Core Modules', value: 'Overview, Gemini AI, Inventory, Maintenance, Crew & Shifts, Quotes, Diagrams' },
          { label: 'Finance & Compliance', value: 'Invoices, Clients CRM, Pull Sheet, Team Accounts, Audit Log' },
        ],
      },
      {
        id: 'tech-portal',
        heading: 'Technician Field Portal (/techs)',
        summary:
          'Streamlined dark field interface for A1/V1/L1 leads and stagehands on site without billing or CRM clutter.',
        steps: [
          'Filter personal call sheets by crew member or shift status.',
          'Inspect assigned gear manifests per shift and acknowledge crew call notifications.',
          'Submit damaged or malfunctioning gear tickets directly into the warehouse Maintenance queue.',
        ],
      },
      {
        id: 'client-portal',
        heading: 'Client Portal (/portal) & HMAC Approval Links (/client-approval)',
        summary:
          'Clients unlock event portals via 6-character Project Codes or tamper-evident HMAC-signed URLs (/client-approval?token=itw1...) to approve individual room/gear lines, inspect AV stage specs, and execute digital canvas or typed signatures.',
      },
      {
        id: 'admin-console',
        heading: 'Admin Console (/admin/*)',
        summary:
          'Dedicated governance routes (/admin, /admin/applications, /admin/proposals, /admin/inventory, /admin/invoices, /admin/roster) for vetting freelance tech applications and auditing workspace data.',
      },
    ],
  },
  {
    id: 'inventory-maintenance',
    number: '04',
    title: 'Inventory, QR Barcoding, Forecasting & Maintenance',
    audience: 'Warehouse Lead · Lead Engineer · Ops',
    readTime: '4 min read',
    lead: 'Track every microphone, console, LED cabinet, and distro rack with serialized SKUs, camera QR scanning, availability conflict math, and repair logs.',
    quickRoute: { label: 'Open Tech Portal (/techs)', route: 'techs' },
    sections: [
      {
        id: 'qr-workflows',
        heading: 'Batch QR Labels & Camera Check-Out / Check-In',
        summary:
          'Print roadcase-ready QR sheets using Batch QR Labels, then scan gear on truck load-out and return via desktop webcam or mobile camera.',
        steps: [
          'Open Inventory and click Batch QR Labels to print printable sticker grids with SKU and bay codes.',
          'Use Quick Scan to deduct available quantities onto an active show pull sheet or mark items Checked In upon strike.',
          'Review Inventory Forecasting to spot multi-show overlap shortages before confirming new quotes.',
        ],
      },
      {
        id: 'maintenance-tickets',
        heading: 'Maintenance Queue & Firmware Servicing',
        summary:
          'Items flagged Broken or Under Repair automatically decrement rentable pool counts until a Warehouse Lead resolves the maintenance ticket and clears QA.',
      },
    ],
  },
  {
    id: 'quotes-pullsheets',
    number: '05',
    title: 'Quotes, AI RFP Proposals, Diagrams & Pull Sheets',
    audience: 'Production Manager · Estimators · Leads',
    readTime: '6 min read',
    lead: 'Build multi-day multi-room quotes complete with itemized equipment pricing, crew calls, damage waivers, jurisdictional tax, AI RFP parsing, and automated warehouse pull sheets.',
    quickRoute: { label: 'Open Admin Proposals (/admin/proposals)', route: 'admin-proposals' },
    sections: [
      {
        id: 'rfp-studio',
        heading: 'AI RFP Proposal Studio & Legal Contracts',
        summary:
          'Upload a PDF, image, CSV, or text RFP via /api/gemini/rfp-proposal to auto-extract venue windows, author formal transmittal/technical sections, and draft a matching itemized quote mapped to your live inventory.',
        steps: [
          'Open Quotes -> AI RFP Studio and upload the client solicitation or paste scope text.',
          'Review the generated Executive Summary, Key Personnel roster, Timeline milestones, and suggested pricing.',
          'Generate the 9-clause AV Equipment Rental & Liability Agreement via /api/gemini/rental-agreement.',
          'Issue a time-limited HMAC Client Approval Link (1-720h TTL) for client sign-off.',
        ],
      },
      {
        id: 'drawio-pullsheets',
        heading: 'Draw.io Stage Plots & Warehouse Pull Sheets',
        summary:
          'Self-hosted Draw.io (/drawio) saves signal-flow and rigging schematics directly into the workspace. Once a quote moves to Approved or Booked, Warehouse Pull Sheets group cases by department bay.',
      },
    ],
  },
  {
    id: 'invoices-billing',
    number: '06',
    title: 'Invoices, Tax Engine, Payroll Burden & Stripe Billing',
    audience: 'Admin · Finance & Billing',
    readTime: '6 min read',
    lead: 'Convert approved quotes to commercial invoices, compute US jurisdictional sales tax and crew payroll burden, and manage SaaS Stripe subscriptions.',
    quickRoute: { label: 'Open Admin Invoices (/admin/invoices)', route: 'admin-invoices' },
    sections: [
      {
        id: 'invoicing-payments',
        heading: 'Commercial Invoicing & Tax Lookup',
        summary:
          'Convert signed proposals in one click, fetch venue sales tax via GET /api/tax/lookup?zip=..., and log partial or full settlements across ACH, Wire, Card, or Check.',
      },
      {
        id: 'stripe-saas-billing',
        heading: 'Stripe Checkout, Portal & Manual Database Sync',
        summary:
          'Manage StageGrid AV workspace subscriptions under Settings -> Billing & Plan with full webhook and manual API reconciliation.',
        details: [
          {
            label: 'Checkout & Portal',
            value: 'POST /api/billing/checkout starts subscriptions (Starter $79, Studio $199, Enterprise $449); POST /api/billing/portal opens self-serve card and plan management.',
          },
          {
            label: 'Signed Webhooks',
            value: 'POST /api/billing/webhook handles checkout completion, subscription updates/cancellations, and invoice paid/failed events.',
          },
          {
            label: 'Admin Stripe Database Sync',
            value: 'Admins can run Sync Current Workspace or Sync All My Workspaces (POST /api/billing/sync) in Billing Settings to reconcile stale local statuses directly against Stripe.',
          },
        ],
      },
    ],
  },
  {
    id: 'integrations',
    number: '07',
    title: 'Google Workspace, ADI Global & Draw.io Integrations',
    audience: 'Admins · Engineers · Developers',
    readTime: '5 min read',
    lead: 'Connect first-party Google Workspace APIs client-side, source hardware specs from ADI Global Distribution, and embed self-hosted diagramming without leaving StageGrid AV.',
    sections: [
      {
        id: 'google-workspace',
        heading: 'Google Workspace Hub (OAuth 2.0 Client-Side)',
        summary:
          'Authenticate once with Google SSO to unlock Calendar sync, Sheets spreadsheet export, Gmail proposal dispatch, People API contact import, and Google Forms technical intake.',
        details: [
          { label: 'Calendar API v3', value: 'Creates or syncs a dedicated "In The Wind AV Productions" calendar with load-in/show/strike calls.' },
          { label: 'Sheets API v4', value: 'Exports formatted quotes, fleet inventory, crew rosters, and invoice ledgers to new Google Sheets.' },
          { label: 'Gmail & Contacts', value: 'Sends RFC 2822 HTML proposal emails and imports client CRM contacts from Google People API.' },
          { label: 'Forms API v1', value: 'Generates reusable technical rider & post-event survey forms and inspects incoming client answers.' },
        ],
      },
      {
        id: 'adi-global',
        heading: 'ADI Global Pro AV Hardware Sourcing',
        summary:
          'Search distributor pricing, rack wattage, weight, and active lifecycle status via /api/adi/search and /api/adi/verify-item. Uses direct ADI Partner API OAuth/key when provisioned plus Gemini Search Grounding fallback.',
      },
    ],
  },
];

export const ENVIRONMENT_VARS_DOC: EnvironmentVarDoc[] = [
  {
    name: 'GEMINI_API_KEY',
    category: 'Core & Security',
    required: 'Yes (for AI & ADI search)',
    purpose: 'Authorizes server-side @google/genai calls on /api/gemini/* and /api/adi/*.',
  },
  {
    name: 'OPENROUTER_API_KEY',
    category: 'Core & Security',
    required: 'Optional (for OpenRouter)',
    purpose: 'Authorizes server-side OpenRouter chat completions (openai/gpt-4o, Claude, Llama) on /api/openrouter/*.',
  },
  {
    name: 'APP_URL',
    category: 'Core & Security',
    required: 'Production',
    purpose: 'Canonical HTTPS origin used for Stripe Checkout and Customer Portal return URLs.',
  },
  {
    name: 'ALLOWED_ORIGINS',
    category: 'Core & Security',
    required: 'Optional',
    purpose: 'Comma-separated HTTPS origins permitted for redirect resolution.',
  },
  {
    name: 'APPROVAL_LINK_HMAC_SECRET',
    category: 'Core & Security',
    required: 'Production (32+ bytes)',
    purpose: 'HMAC-SHA256 signing key for /api/approval-links/generate and /verify.',
  },
  {
    name: 'FIREBASE_SERVICE_ACCOUNT_JSON',
    category: 'Core & Security',
    required: 'Non-GCP VPS deploys',
    purpose: 'Firebase Admin SDK credentials for verifying ID tokens outside Google Cloud Run.',
  },
  {
    name: 'STRIPE_SECRET_KEY',
    category: 'Stripe Billing',
    required: 'Yes (for SaaS billing)',
    purpose: 'Stripe Secret (sk_...) or Restricted (rk_...) key used by /api/billing/*.',
  },
  {
    name: 'STRIPE_WEBHOOK_SECRET',
    category: 'Stripe Billing',
    required: 'Yes (for webhooks)',
    purpose: 'Webhook signing secret (whsec_...) validating raw Stripe-Signature headers.',
  },
  {
    name: 'STRIPE_PRICE_*',
    category: 'Stripe Billing',
    required: 'Recommended (6 vars)',
    purpose: 'Recurring Price IDs for STARTER, STUDIO, ENTERPRISE (MONTHLY & ANNUAL).',
  },
  {
    name: 'DATABASE_URL',
    category: 'Database',
    required: 'Optional',
    purpose: 'PostgreSQL / Neon connection string for relational billing, users, and Drizzle tables.',
  },
  {
    name: 'ADI_GLOBAL_API_BASE_URL',
    category: 'ADI Global',
    required: 'Optional',
    purpose: 'Public HTTPS base URL for direct ADI Global Partner API OAuth/product search.',
  },
];
