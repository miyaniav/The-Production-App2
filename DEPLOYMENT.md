# StageGrid AV — Multi-Tenant SaaS Deployment Guide

This guide covers provisioning Firebase, Stripe, Postgres/Cloud SQL (optional), Docker Compose (VPS), and Google Cloud Run for selling **StageGrid AV** as a multi-tenant SaaS.

---

## 1. Prerequisites

- Node.js 22+
- Firebase project (`firebase-applet-config.json` configured with Authentication + Firestore enabled)
- Stripe account with 3 recurring products (Starter, Studio, Enterprise — monthly & annual prices)
- Google Gemini API key (`GEMINI_API_KEY`)
- Docker (for VPS or local container test) or `gcloud` CLI (for Cloud Run)

---

## Local Firebase Admin credentials

The backend uses Firebase Admin with Application Default Credentials. For local development, set `GOOGLE_APPLICATION_CREDENTIALS` to the absolute path of a service-account JSON file for the project configured in `firebase-applet-config.json`:

```bash
export GOOGLE_APPLICATION_CREDENTIALS="/absolute/path/to/serviceAccountKey.json"
npm run dev
```

Keep the key outside the repository. Never commit or share it; service-account JSON files matching common Firebase download names are ignored by `.gitignore`. On Google Cloud, use the runtime service account instead of a downloaded key.

---

## 2. Configure Stripe Products & Webhook

1. Authenticate the Stripe CLI (either interactive browser pairing or a **Restricted API Key** `rk_test_...` / `rk_live_...` with least-privilege permissions rather than a full `sk_...` key):
   ```bash
   npm run stripe:whoami
   npm run stripe:login
   ```
2. Provision the 3 separate recurring SaaS products matching `/src/config/plans.ts` (never share a single product across tiers) via the idempotent CLI script, or create them in **Stripe Dashboard → Product Catalog**:
   - **Starter**: `$79/mo` and `$768/yr` (3 seats, 25 quotes, 14-day trial)
   - **Studio**: `$199/mo` and `$1,980/yr` (15 seats, unlimited quotes)
   - **Enterprise**: `$449/mo` and `$4,488/yr` (unlimited seats & quotes)
   ```bash
   npm run stripe:setup-products
   ```
3. Copy the 6 recurring `price_...` IDs printed by the script into Settings → Secrets / `.env`:
   - `STRIPE_PRICE_STARTER_MONTHLY`
   - `STRIPE_PRICE_STARTER_ANNUAL`
   - `STRIPE_PRICE_STUDIO_MONTHLY`
   - `STRIPE_PRICE_STUDIO_ANNUAL`
   - `STRIPE_PRICE_ENTERPRISE_MONTHLY`
   - `STRIPE_PRICE_ENTERPRISE_ANNUAL`
4. In **Stripe Dashboard → Billing → Customer Portal**, enable plan switching, payment method updates, and cancellation so `/api/billing/portal` works seamlessly.
5. Create a **Stripe Webhook** pointing to:
   ```text
   https://<YOUR_DOMAIN>/api/billing/webhook
   ```
   Subscribe to these events:
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_failed`
   - `invoice.paid`
6. Set `STRIPE_WEBHOOK_SECRET="whsec_..."` in your environment.

For local webhook forwarding and test event simulation with the Stripe CLI:
```bash
npm run stripe:listen
npm run stripe:trigger:suite
npm run stripe:trigger -- checkout.session.completed
npm run stripe:logs
```

---

## 3. Deploy Firestore Security Rules

Validate and deploy `/firestore.rules` before accepting production tenants:

```bash
npx eslint -c eslint.rules.config.mjs firestore.rules
firebase deploy --only firestore:rules
```

Make sure **Firebase Authentication** has Email/Password and Google providers enabled, and add your production domain to **Authentication → Settings → Authorized domains**.

---

## 3b. Connect Neon / PostgreSQL (`DATABASE_URL`)

If you are persisting billing, organization workspaces, and user records in Neon (or any hosted PostgreSQL database):

1. Add `DATABASE_URL` to your deployment environment / Secrets (never commit credentials to the repository or `.env.example`):
   ```env
   DATABASE_URL="postgresql://<USER>:<PASSWORD>@<HOST>/<DB>?sslmode=require"
   ```
2. Push the Drizzle schema to create all tables (`organizations`, `organization_members`, `users`, `inventory_items`, `clients`, `quotes`, `invoices`, `labor_shifts`):
   ```bash
   npm run db:push
   ```

---

## 4. Option A — Deploy on VPS with Docker Compose

1. Copy `.env.example` to `.env` and populate all production values (including `APP_URL=https://app.yourdomain.com`, Stripe keys, `GEMINI_API_KEY`, `APPROVAL_LINK_HMAC_SECRET`, and `FIREBASE_SERVICE_ACCOUNT_JSON` if running outside GCP).
2. Build and launch:
   ```bash
   docker compose build
   docker compose up -d
   ```
3. Verify health:
   ```bash
   curl -f http://localhost:3000/api/health
   ```
4. Place Nginx or Caddy in front with TLS (`443 -> 127.0.0.1:3000`) and ensure Stripe webhook `/api/billing/webhook` preserves the raw request body.

---

## 5. Option B — Deploy on Google Cloud Run

Build the container with Cloud Build and deploy on port `3000`:

```bash
gcloud builds submit --tag gcr.io/<PROJECT_ID>/stagegrid-av

gcloud run deploy stagegrid-av \
  --image gcr.io/<PROJECT_ID>/stagegrid-av \
  --platform managed \
  --region us-central1 \
  --port 3000 \
  --allow-unauthenticated \
  --set-env-vars "NODE_ENV=production,APP_URL=https://<SERVICE_URL>,ALLOWED_ORIGINS=https://<SERVICE_URL>" \
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest,STRIPE_SECRET_KEY=STRIPE_SECRET_KEY:latest,STRIPE_WEBHOOK_SECRET=STRIPE_WEBHOOK_SECRET:latest,APPROVAL_LINK_HMAC_SECRET=APPROVAL_LINK_HMAC_SECRET:latest"
```

Add the 6 `STRIPE_PRICE_*` environment variables on Cloud Run, then update your Stripe Webhook URL and Firebase Authorized Domains with the deployed HTTPS URL.

---

## 6. Post-Deploy Smoke Checks

1. Visit `/` → pricing toggle switches cleanly between Monthly and Annual.
2. Visit `/onboarding?plan=studio&interval=annual` → register a new account and provision an organization workspace.
3. Open **Settings → Billing & Plan** → verify Stripe Checkout redirect and Customer Portal return.
4. Create a proposal, generate a read-only client approval link, and sign it in an incognito browser session at `/client-approval?token=...`.
