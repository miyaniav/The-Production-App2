# Commercial SaaS Packaging & Multi-Tenant Launch Plan

Transform the existing single-company AV production and rental manager into a sellable, multi-tenant SaaS platform with self-serve Stripe subscriptions, organization-isolated cloud persistence, security-hardened access controls, and production Docker packaging for Cloud Run or VPS hosting.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> The four commercial architecture choices confirmed during clarification define the blueprint below. Two operational gates require configuration before live billing and deployment.

- **Confirmed — Sales & Delivery Model**: Multi-tenant SaaS subscription where multiple independent AV production companies share one hosted platform while keeping their fleet, crew, clients, quotes, and financial records strictly isolated.
- **Confirmed — Payment & Subscription Engine**: Stripe Checkout for plan sign-up, Stripe Customer Portal for upgrades/cancellations/invoices, and verified Stripe webhooks to synchronize plan entitlements automatically.
- **Confirmed — Packaging Scope**: Full multi-tenant SaaS conversion and security hardening (replacing open Firestore read/write rules, removing 1-click demo role bypasses in production, and scoping all client/server operations to verified workspace membership).
- **Confirmed — Hosting Target**: Containerized Node + Express + static Vite runtime packaged via multi-stage Docker for Google Cloud Run or any Docker-capable VPS.
- **Deployment Prerequisites (User Secrets)**: Before turning on live payments and production deployment, you will supply your Stripe secret key, Stripe webhook signing secret, Stripe Price IDs (Starter, Studio, Enterprise), and production app URL in environment secrets, and confirm Firestore security rule deployment.

---

## 1. Overview & Core Concept

- **What It Does**: Packages the AV production suite (equipment inventory & QR pull sheets, crew scheduling & payroll tax burden estimation, client proposals/approvals, diagrams, invoicing, and optional AI/Workspace integrations) as a self-serve commercial SaaS. Prospective AV companies land on a product & pricing storefront, sign in, create an organization workspace, subscribe via Stripe, invite their staff with role-based permissions, and manage productions inside a fully white-labeled tenant workspace.
- **Target Audience / Persona**:
  - **SaaS Buyers / AV Company Owners**: Small-to-midsize AV rental houses, live event production teams, and staging contractors looking for an all-in-one operational platform.
  - **Tenant Crew & Operations Leads**: Production managers, warehouse leads, finance leads, and freelance/staff technicians operating within an assigned company workspace.
- **Key Value**: Converts a bespoke internal tool into recurring SaaS revenue by introducing strict tenant data boundaries, automated subscription gating, self-serve company branding, and repeatable container deployment.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Public SaaS Storefront & Pricing (`/`)**:
   - Visitors see a focused B2B SaaS marketing landing flow: Value Proposition Hero → Core Operational Workflows (Inventory & QR Pull Sheets, Crew Dispatch & Payroll Burden, Proposals & Client Approval Portal) → Transparent Pricing & Plan Comparison Matrix (Starter, Studio, Enterprise with monthly/annual toggle and concrete limits on seats, active quotes, and storage) → Primary `"Start 14-Day Trial"` / `"Subscribe"` CTA.
2. **Account Sign-In & Workspace Onboarding (`/onboarding`)**:
   - Users authenticate via real Firebase Authentication (Google SSO or Email/Password).
   - If the signed-in user does not belong to an organization yet, they enter a guided 2-step workspace setup: Company Name, Logo/Contact Info, Regional Tax/Currency defaults, and Plan Selection, which creates their organization record and redirects to Stripe Checkout (or activates a trial period if configured).
3. **Active Tenant Workspace (`/dashboard`, `/techs`, `/admin`)**:
   - **Workspace Switcher & Plan Status**: Users belonging to multiple companies can switch active organizations from the left sidebar header; the company's own name and branding dynamically replace hardcoded brand labels across quotes, invoices, client portals, and pull sheets.
   - **Subscription & Billing Management**: Admins open a dedicated Billing & Plan tab inside Settings / Admin Console showing current plan tier, seat/quota usage, renewal status, and a `"Manage Billing in Stripe"` button that launches the hosted Stripe Customer Portal.
   - **Seat & Quota Enforcement**: When a plan hits its team seat or monthly proposal limit, clear inline upgrade prompts link directly to Stripe plan upgrade instead of silently failing.
4. **Client-Facing Portals (`/portal`, `/client-approval`)**:
   - Tokenized, read-only client proposal review and e-signature portals stay publicly accessible only via cryptographically hashed approval links, scoped exclusively to the owning tenant's quote without exposing any other tenant's data.

### Visual Identity & Theme

- **Aesthetic Direction**: Utilitarian dark-slate production studio aesthetic tailored for live-event AV engineers, preserving the high-contrast readability of the operational workspace while tightening storefront clarity on the public landing and pricing pages.
- **Color Palette & Mood**:
  - *60% Dominant Canvas*: Deep Obsidian (`#111113` / `--bg`) for low-glare warehouse and show-control usability.
  - *30% Structural Surfaces*: Charcoal Zinc (`#18181b` / `--surface`) with crisp 1px hairline dividers (`rgba(255, 255, 255, 0.08)`) and single-elevation cards (no nested card sandwiches).
  - *10% Accent Budget*: Signal Amber-Orange (`#ff4d00` / `--accent`) reserved strictly for primary CTAs, active navigation states, and focus rings; semantic green/amber/crimson paired with explicit status text labels.
- **Typography & Hierarchy**:
  - *Display*: `Oswald` for bold condensed hero statements and storefront section headers (`text-wrap: balance` to prevent single-word orphans).
  - *Body & Navigation*: `Plus Jakarta Sans` at 13px–16px for crisp scannable tables, forms, and pricing matrices.
  - *Metrics & Ledgers*: `JetBrains Mono` with `tabular-nums` on all prices, tax figures, seat counts, and dates.
- **Interactive Feedback & State Completeness**:
  - All data views (Inventory, Quotes, Invoices, Crew, Billing) support clean empty states with single primary creation actions, loading skeletons during tenant switches and Stripe redirects, and inline two-step confirmations for destructive actions.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Tenant Isolation Structure in Firestore**
  - *Chosen Approach*: Move all tenant-owned operational collections (inventory, staff, shifts, quotes, invoices, clients, maintenance, diagrams, applications, audit logs, settings, team members) under organization-scoped paths (`/organizations/{orgId}/...`) paired with a membership index (`/organizations/{orgId}/members/{uid}` and `/users/{uid}/memberships/{orgId}`).
  - *Why*: Hierarchical scoping makes cross-tenant data leakage structurally impossible when enforced by Firestore Security Rules, and cleanly supports users belonging to more than one AV company.
  - *Alternatives Considered*: Keeping flat root collections with an `orgId` field filter on every document. Rejected because list queries and sub-resource rules are harder to audit and prone to accidental cross-tenant exposure if a client query omits a `where('orgId', '==', ...)` clause.

- **Decision 2: Subscription Lifecycle & Entitlement Verification**
  - *Chosen Approach*: Server-verified Stripe Checkout Sessions + Stripe Customer Portal + idempotent Stripe Webhook listener (`/api/billing/webhook`) writing subscription status (`trialing`, `active`, `past_due`, `canceled`), `planTier`, `seatLimit`, and `currentPeriodEnd` onto the organization billing record.
  - *Why*: Keeps payment secrets strictly on the Express backend, prevents client-side tampering of plan limits, and offloads PCI compliance, card updates, proration, and invoice PDFs to Stripe's hosted UI.
  - *Alternatives Considered*: Custom in-app credit card forms via Stripe Elements or manual license-key verification. Rejected because hosted Checkout + Portal delivers faster launch readiness with far lower maintenance and compliance overhead.

- **Decision 3: Security Hardening for Multi-Tenant Commercial Launch**
  - *Chosen Approach*: Lock down Firestore Security Rules from public read/write (`if true`) to authenticated tenant-member rules (`isOrgMember(orgId)` + role checks for Admin/Finance actions); disable unauthenticated 1-click demo role/account impersonation in production builds; validate Firebase ID tokens and organization membership on every Express API route (`/api/*`); and restrict public access strictly to hash-verified client approval tokens.
  - *Why*: Selling a B2B product requires strict tenant confidentiality, audit integrity, and protection against unauthorized data reads, billing manipulation, or quota abuse.
  - *Alternatives Considered*: Leaving simulated role switching and permissive rules active behind frontend UI checks. Rejected because any user could bypass client UI gates via direct Firestore SDK or API calls.

- **Decision 4: Production Container Packaging & Static Asset Hygiene**
  - *Chosen Approach*: Consolidate into a single clean production Docker build serving the compiled Vite frontend bundle from the Express server (`PORT=3000`), remove legacy duplicate directories and mock demo data fallbacks, configure graceful shutdown, health/readiness probes (`/api/health`), and strict startup environment validation (with `.env.example` documenting all required server variables).
  - *Why*: Produces one deterministic container image runnable identically on Google Cloud Run, Fly.io, Railway, or a Docker Compose VPS without build drift.
  - *Alternatives Considered*: Splitting frontend onto static CDN hosting and backend onto a separate worker. Kept unified for simpler single-service deployment, CORS avoidance, and straightforward webhook routing.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                     Public & Authenticated Browser Client               │
│                                                                         │
│  ┌──────────────────────┐  ┌───────────────────┐  ┌──────────────────┐  │
│  │ Storefront & Pricing │  │ Onboarding Wizard │  │ Client Portal    │  │
│  │ (Plans + Trial CTA)  │  │ (Create Org +     │  │ (Token-Hashed    │  │
│  │                      │  │  Stripe Checkout) │  │  Approval View)  │  │
│  └──────────┬───────────┘  └─────────┬─────────┘  └────────┬─────────┘  │
│             │                        │                     │            │
│             ▼                        ▼                     │            │
│  ┌─────────────────────────────────────────────┐           │            │
│  │      Tenant Workspace Shell (SideNav)       │           │            │
│  │  • Org Switcher & Dynamic White-Label Brand │           │            │
│  │  • Ops Modules (Inventory, Quotes, Crew, AR)│           │            │
│  │  • Billing Settings → Stripe Portal Launch  │           │            │
│  └──────────────────────┬──────────────────────┘           │            │
└─────────────────────────┼──────────────────────────────────┼────────────┘
                          │                                  │
        ┌─────────────────┴─────────────────┐                │
        │ Firebase ID Token (Bearer)        │                │
        ▼                                   ▼                ▼
┌───────────────────────────┐   ┌─────────────────────────────────────────┐
│ Cloud Firestore           │   │ Express Backend Server (Docker :3000)   │
│ (Zero-Trust Tenant Rules) │   │                                         │
│                           │   │  • Auth & Org Membership Middleware     │
│ /organizations/{orgId}    │   │  • /api/billing/checkout  (Stripe SDK)  │
│   ├── billing/status      │◄──┼──• /api/billing/portal    (Stripe SDK)  │
│   ├── settings/company    │   │  • /api/billing/webhook   (Raw Body Sig)│
│   ├── members/{uid}       │   │  • /api/orgs/provision    (Tenant Init) │
│   ├── inventory/*         │   │  • /api/approval-links/*  (Token Verify)│
│   ├── quotes/*            │   │  • /api/gemini/* / /api/adi/* / /api/tax│
│   ├── invoices/*          │   │  • /api/health            (Readiness)   │
│   └── shifts, staff, logs │   └────────────────────┬────────────────────┘
└───────────────────────────┘                        │
                                                     ▼
                                       ┌──────────────────────────┐
                                       │ Stripe Billing Platform  │
                                       │ • Checkout & Subscriptions│
                                       │ • Customer Portal        │
                                       │ • Signed Webhook Events  │
                                       └──────────────────────────┘
```

### Data Model & State

- **Organization (`organizations/{orgId}`)**: Stores `name`, `slug`, `ownerUid`, `branding` (company name, email, phone, address, logo URL, terms), `planTier` (`starter` | `studio` | `enterprise`), `subscriptionStatus` (`trialing` | `active` | `past_due` | `canceled`), `stripeCustomerId`, `stripeSubscriptionId`, `seatLimit`, and `createdAt`.
- **Membership (`organizations/{orgId}/members/{uid}` & `users/{uid}/memberships/{orgId}`)**: Links authenticated Firebase users to one or more organizations with a verified `role` (`Admin`, `Production Manager`, `Warehouse Lead`, `Lead Engineer`, `Technician`, `Finance & Billing`) and `status` (`active` | `invited` | `suspended`).
- **Tenant Operational Collections**: Existing business entities (`inventory`, `staff`, `applications`, `shifts`, `quotes`, `invoices`, `clients`, `maintenance`, `audit_logs`, `chat_sessions`, `diagrams`, `procurement_requests`, `crew_notifications`, `client_approval_links`, `settings`) reside cleanly inside `/organizations/{orgId}/...` so every listener in the app context subscribes strictly to the active `orgId`.
- **Plan Catalog & Quota Config**: Defines clear commercial limits per tier (for example: Starter up to 3 seats / 25 active quotes, Studio up to 15 seats / unlimited quotes / AI & Workspace sync, Enterprise unlimited seats / custom terms).

### Interactive Component & State Mapping

- **Pricing & Checkout Trigger**: Selecting a plan on the landing page or inside Billing Settings checks Firebase Auth state → if signed out, routes to Sign In/Create Account → if signed in without an organization, completes workspace creation → invokes `POST /api/billing/checkout` with verified `Authorization: Bearer` token and `orgId`, redirecting to the Stripe Checkout URL and handling `?checkout=success` / `?checkout=canceled` return states cleanly.
- **Stripe Customer Portal Action**: Clicking `"Manage Subscription & Invoices"` invokes `POST /api/billing/portal`, verifies caller is an `Admin` or `Finance & Billing` member of `orgId`, and opens the returned Stripe Portal session URL.
- **Org Switcher & Seat Gate**: Switching organizations updates `activeOrgId`, detaches previous Firestore listeners, and re-attaches listeners under the new `/organizations/{orgId}/...` path. Inviting a team member checks current member count against `seatLimit` both in the UI and on the server/rules before creating the invite.
- **Production Auth Gate**: Removes simulated role override and 1-click passwordless user switching unless explicitly enabled in local development mode; authenticates every Express API call using `verifyIdToken()` and verifies org membership before executing protected server actions.

### Security & Deployment Safeguards

- **Secrets & Webhook Verification**: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `GEMINI_API_KEY`, and `ADI_GLOBAL_*` secrets remain strictly server-side via `process.env` (never exposed to browser bundles via `VITE_*`). The Stripe webhook route uses raw request body parsing to verify `Stripe-Signature` headers before mutating subscription status.
- **Zero-Trust Firestore Rules**: Every tenant collection checks `request.auth != null` and verifies membership + role in `/organizations/{orgId}/members/{request.auth.uid}`, validates strict field schemas and size limits on creates/updates, and blocks client-side writes to billing fields (`stripeCustomerId`, `subscriptionStatus`, `planTier`) so only verified server webhooks/provisioning can alter entitlements.
- **Container & Reverse Proxy Readiness**: Express enables `trust proxy` for Cloud Run / Nginx reverse proxies, strips legacy dead duplicate frontend code from the Docker image build context, serves compressed static assets with proper cache headers, and exposes `/api/health` for container orchestration liveness checks.
