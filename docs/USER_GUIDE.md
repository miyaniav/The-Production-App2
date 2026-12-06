# StageGrid AV — User & Operations Guide

Comprehensive operator manual covering workspace onboarding, 6-tier Role-Based Access Control (RBAC), all four web portals, inventory & maintenance operations, quoting & AI proposals, invoicing & Stripe billing, and external integrations.

> You can also browse this guide interactively inside the app at `/docs` (`/docs/user-guide`).

---

## 01. Getting Started & Multi-Tenant Workspaces

StageGrid AV isolates each production company inside a dedicated multi-tenant workspace (`orgId`) backed by Firebase Authentication, Firestore security rules, and optional PostgreSQL/Neon billing tables.

### Provisioning a Workspace
1. Open `/onboarding` (or click **Start 14-Day Trial** on `/`) and sign in with Email/Password or Google SSO.
2. Enter your company name and slug, select **Starter** (`$79/mo`), **Studio** (`$199/mo`), or **Enterprise** (`$449/mo`), and choose monthly or annual billing.
3. Verify your active organization badge in the top Header switcher.
4. Configure branding, logo, default tax/damage waiver rates, and cancellation policy text in **Settings → Company**.

### Switching Between Workspaces
- Multi-branch shops and freelance leads holding multiple workspace memberships can switch active organizations from the **Header → Workspace Switcher** without logging out.
- Printable PDF views (`QuotePrintView`, `InvoicePrintView`) and Client Portals inherit the active workspace's name, contact details, and logo automatically.

---

## 02. Team Accounts, Invites & 6-Tier RBAC

Role permissions are enforced across the client UI, Express middleware (`requireOrgAccess`), and `firestore.rules`.

| Role | Department | Quotes | Invoices & Payments | Inventory Edit | Audit Logs | Manage Team |
| --- | --- | --- | --- | --- | --- | --- |
| **Admin / Owner** | Executive Operations | Full | Full + Overrides | Full + Delete | Read & Export | Full |
| **Production Manager** | Live Event Operations | Create / Approve | View Totals / Create | Create / Edit | Read & Export | No |
| **Warehouse Lead** | Fleet & Shop Operations | View | No Access | Full + Delete | Read & Export | No |
| **Lead Engineer** | Technical Engineering | View Technical | No Access | Read Only | Read Only | No |
| **Technician** | Event Production Crew | No Access | No Access | Read Only | No Access | No |
| **Finance & Billing** | Finance & Accounts | Create / Approve | Full + Record Payments | Read Only | Read & Export | No |

### Inviting Team Members & Seat Limits
- Seat limits (**3** on Starter, **15** on Studio, **Unlimited** on Enterprise) are enforced server-side when creating invites (`POST /api/orgs/{orgId}/members`).
- Admins generate invite links (`?org=<orgId>&invite=<inviteId>`) from **Team Accounts** (`/dashboard` → **Team Accounts** or `/admin/roster`). Invited users can activate seats using the invite code or by signing in with a verified matching Google email.

---

## 03. All Four Portals & Navigation Architecture

1. **Operations Dashboard (`/dashboard`)**  
   12-module workspace (`Overview`, `Gemini AI`, `Inventory`, `Maintenance`, `Crew & Shifts`, `Quotes`, `Diagrams`, `Invoices`, `Clients CRM`, `Pull Sheet`, `Team Accounts`, `Audit Log`) plus a collapsible left navigation rail and floating Gemini AI drawer.
2. **Technician Field Portal (`/techs`)**  
   Distraction-free field interface for technicians and leads to filter personal shift calls, inspect assigned gear manifests, acknowledge dispatch alerts, and escalate equipment maintenance tickets without financial clutter.
3. **Client Portal (`/portal` & `/portal/<CODE>`) + Approval Links (`/client-approval?token=...`)**  
   Clients unlock an event portal with their 6-character Project Code (e.g., `AV-841`) or open a time-limited HMAC-signed approval link (`1–720h` expiration). Clients can approve/reject individual equipment or labor rooms/lines, inspect technical specifications, and sign contracts using a digital signature canvas or typed attestation.
4. **Admin Console (`/admin/*`)**  
   Dedicated administration routes (`/admin`, `/admin/applications`, `/admin/proposals`, `/admin/inventory`, `/admin/invoices`, `/admin/roster`) for reviewing technician applications, promoting candidates onto the active roster, auditing logs, and managing billing.

---

## 04. Inventory, QR Barcoding, Forecasting & Maintenance

- **Batch QR Labels**: Generate printable case and rack labels from **Inventory → Batch QR Labels**.
- **Camera Check-Out / Check-In**: Scan roadcases during truck load-out and strike via webcam/mobile camera (`html5-qrcode`) to update checked-out counts against pull sheets.
- **Utilization Forecasting**: Open **Inventory Forecasting** to detect date-range equipment shortages across overlapping shows before locking quotes.
- **Maintenance Queue**: Logging a `Broken` or `In Progress` maintenance ticket automatically deducts damaged units from rentable stock until the Warehouse Lead resolves the ticket.

---

## 05. Quotes, AI RFP Proposals, Diagrams & Pull Sheets

- **Multi-Room / Conference Quotes**: Assign line items by event day label, date, ballroom/breakout room, and session window (`Start` – `End`).
- **AI RFP Proposal Studio (`/api/gemini/rfp-proposal`)**: Upload PDFs, images, CSVs, or text RFPs to extract solicitation metadata, generate formal proposal narratives (Letter of Transmittal, Executive Summary, Key Personnel, Certifications, Production Timeline), and auto-populate an itemized quote from your live fleet and crew roster.
- **AI Rental & Liability Agreement (`/api/gemini/rental-agreement`)**: Draft a 9+ clause binding agreement covering Care/Custody/Control, Damage Waiver exclusions, `$2M CGL` & Inland Marine COI endorsements, ETCP rigging/power safety, and cancellation tiers.
- **Draw.io Stage Plots (`/drawio`)**: Self-hosted jgraph/drawio studio embedded inside the **Diagrams** tab for creating signal flow schematics and stage plots saved to the active organization.
- **Warehouse Pull Sheets**: Quotes marked `Approved` or `Booked` flow automatically into grouped case/bay pull sheets for truck prep.

---

## 06. Invoices, Tax Engine, Payroll Burden & Stripe Billing

- **Invoices & Payments**: Convert approved quotes into commercial invoices, apply venue sales tax via **Jurisdictional Tax Lookup** (`GET /api/tax/lookup?zip=...`), and log partial or full settlements across ACH, Wire, Card, or Check.
- **Crew Payroll Burden Calculator**: Estimates employer FICA, FUTA/SUTA, Workers’ Compensation, and overtime rules (`1.5x` >10h, `2.0x` >12h) alongside staff day-rate calls.
- **SaaS Stripe Subscriptions (`Settings → Billing & Plan`)**:
  - **Upgrade / Checkout** (`POST /api/billing/checkout`): Redirects Finance/Admin leads to Stripe Checkout (preserving 14-day trial on first subscription).
  - **Customer Portal** (`POST /api/billing/portal`): Self-serve plan switching, card updates, and invoice PDFs.
  - **Stripe Database Sync** (`POST /api/billing/sync`): Admin utility in Billing Settings to reconcile either the active workspace (`current`) or all owned/administered workspaces (`all`) directly from live Stripe Subscriptions and Customer records.

---

## 07. Google Workspace, ADI Global & Server Configuration

### Google Workspace Hub (Client-Side OAuth 2.0)
Connect Google SSO once to use first-party Workspace integrations directly from the browser:
- **Google Calendar v3**: Creates/syncs a dedicated `"In The Wind AV Productions"` calendar for load-in, show dates, and crew calls.
- **Google Sheets v4**: Exports quotes, fleet inventory, crew rosters, and invoice ledgers into formatted spreadsheets.
- **Gmail API**: Dispatches HTML proposals, pull notices, and crew calls via RFC 2822 raw messages.
- **People API (Contacts)**: Imports CRM client records from Google Contacts.
- **Google Forms API v1**: Creates technical rider intake forms and post-show surveys, and reads client submissions.

### ADI Global Pro AV Sourcing (`/api/adi/*`)
Search commercial AV hardware SKUs, wholesale unit pricing, suggested daily rental rates (`~8–12%`), power draw (Watts), weight, and lifecycle status using either configured **ADI Partner API** credentials or **Gemini Google Search Grounding**.

### Required Server Environment Variables (Names Only)
| Variable | Scope | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Server AI & ADI | Authenticates server-side `@google/genai` calls |
| `STRIPE_SECRET_KEY` | Billing API | Secret (`sk_...`) or Restricted (`rk_...`) key |
| `STRIPE_WEBHOOK_SECRET` | Webhook | Verifies `Stripe-Signature` (`whsec_...`) on raw body |
| `STRIPE_PRICE_*` (6 vars) | Billing Plans | Recurring `price_...` IDs for Starter, Studio, Enterprise (Monthly/Annual) |
| `APP_URL` & `ALLOWED_ORIGINS` | Redirects | Canonical HTTPS origins for Stripe Checkout & Portal |
| `APPROVAL_LINK_HMAC_SECRET` | Security | 32+ byte secret signing `itw1.*` client approval URLs |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Auth / Rules | Service account JSON for non-GCP Docker deployments |
| `DATABASE_URL` | Persistence | Optional PostgreSQL / Neon connection string |
| `ADI_GLOBAL_*` | Hardware API | Optional ADI Global Partner API OAuth / key settings |
