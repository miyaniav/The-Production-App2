# StageGrid AV — Production Rental, Inventory & Crew Operations SaaS

Multi-tenant SaaS platform for live event AV production companies featuring workspace RBAC, QR fleet inventory, AI RFP proposal & contract generation, Draw.io stage plots, Google Workspace integrations, US jurisdictional tax calculations, Stripe recurring billing, and HMAC-signed client approval portals.

## Documentation Suite

- **Interactive In-App Docs Hub**: Visit `/docs` (`/docs/user-guide` or `/docs/api`) directly inside the running app (accessible from headers and sign-in screens)
- **[User & Operations Guide](docs/USER_GUIDE.md)**: Workspaces, 6-tier RBAC, all 4 portals, inventory QR workflows, quotes/AI proposals, invoicing, Stripe billing & manual DB sync, and integrations
- **[REST API Reference](docs/API_REFERENCE.md)**: Complete endpoint catalog, Firebase JWT & workspace authorization rules, rate limits, Stripe webhooks, and request/response examples
- **[OpenAPI 3.1.0 Specification](docs/openapi.json)**: Canonical machine-readable API spec (also served live at `GET /api/docs/openapi.json`)
- **[Multi-Tenant Deployment Guide](DEPLOYMENT.md)**: Firebase Admin, Stripe CLI/webhook setup, Neon/PostgreSQL, Docker Compose, and Google Cloud Run instructions

---

## Run Locally

**Prerequisites:** Node.js 22+

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables based on `.env.example` (set `GEMINI_API_KEY`, `STRIPE_SECRET_KEY`, and Firebase credentials in your local secrets environment).
3. Start the full-stack Vite + Express server on port `3000`:
   ```bash
   npm run dev
   ```
4. Optional Stripe CLI local forwarding & product provisioning:
   ```bash
   npm run stripe:setup-products
   npm run stripe:listen
   ```

## Useful Scripts

- `npm run dev` — Start Express API + Vite frontend middleware on port `3000`
- `npm run build` — Build production client bundle to `dist/`
- `npm run lint` — TypeScript strict typecheck (`tsc --noEmit`)
- `npm run db:push` — Push Drizzle ORM PostgreSQL schema
- `npx eslint -c eslint.rules.config.mjs firestore.rules` — Validate Firestore security rules
