# StageGrid AV — REST API Reference (OpenAPI 3.1.0)

Authoritative reference for all StageGrid AV backend HTTP endpoints mounted under `/api`.

- **Machine-Readable Spec**: `/docs/openapi.json` (also served live at `GET /api/docs/openapi.json`)
- **Interactive Explorer**: Open `/docs/api` inside the StageGrid AV application
- **Data Format**: JSON (`Content-Type: application/json`), except `POST /api/billing/webhook` which requires an unparsed raw JSON `Buffer` and `POST /api/gemini/chat` (`stream: true`) which emits `text/event-stream` SSE events.

---

## Authentication & Authorization Model

| Scheme | Header / Mechanism | Applies To |
| --- | --- | --- |
| **Firebase Bearer JWT** | `Authorization: Bearer <Firebase_ID_Token>` | All authenticated `/api/*` endpoints |
| **Workspace Membership (`orgId`)** | `orgId` passed in URL path, `?orgId=` query, or JSON body | Organization-scoped routes (`/api/billing/status`, `/api/users`) |
| **Role Enforcement** | Verified Firebase `uid` checked against `ownerUid` or active org member role (`Admin`, `Finance & Billing`) | Admin & billing routes (`/api/orgs/:orgId/members`, `/api/billing/*`) |
| **Stripe Webhook Signature** | `Stripe-Signature` HMAC verified against `STRIPE_WEBHOOK_SECRET` | `POST /api/billing/webhook` |
| **Public Capability Token** | `itw1.<payload>.<hmacSignature>` | `POST /api/approval-links/verify` |

### Standard Error Envelope
```json
{
  "code": "OPTIONAL_MACHINE_CODE",
  "error": "Human-readable explanation",
  "details": "Optional contextual string"
}
```
Common HTTP status codes: `400` Bad Request · `401` Missing/Invalid Firebase ID Token · `403` Insufficient Workspace Role or `SEAT_LIMIT_REACHED` · `404` `ORG_NOT_PROVISIONED` · `429` Per-user rate limit exceeded · `503` Upstream Stripe/Gemini/Config missing.

---

## Endpoint Directory

### Health & Documentation
| Method | Path | Auth | Rate Limit | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/health` | Public | — | API status, storage backend (`PostgreSQL + Firestore` or Firestore-only), `stripeConfigured` flag |
| `GET` | `/api/docs/openapi.json` | Public | — | Returns OpenAPI 3.1.0 JSON (`?download=1` triggers file attachment) |

### Organizations & RBAC (`/api/orgs`)
| Method | Path | Auth | Summary |
| --- | --- | --- | --- |
| `POST` | `/api/orgs/provision` | Bearer | Create a new workspace (`201`) or rename existing workspace (`200`, owner/Admin only) |
| `GET` | `/api/orgs/{orgId}/members` | Bearer + Admin/Owner | List workspace members & invites (`inviteCode` redacted) |
| `POST` | `/api/orgs/{orgId}/members` | Bearer + Admin/Owner | Invite or update a team member with server-side seat-limit enforcement |
| `POST` | `/api/orgs/{orgId}/accept-invite` | Bearer | Activate an `Invited` seat via `inviteCode` or verified matching email |

### Users (`/api/users`)
| Method | Path | Auth | Summary |
| --- | --- | --- | --- |
| `POST` | `/api/users/sync` | Bearer | Sync verified Firebase user into PostgreSQL `users` table (if enabled) |
| `GET` | `/api/users?orgId=...` | Bearer + Org Member | Return active (non-invited) members scoped to caller's organization |

### Billing & Stripe Subscriptions (`/api/billing`)
| Method | Path | Auth | Rate Limit | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/billing/plans` | Public | — | List Starter/Studio/Enterprise plans, `trialDays`, Stripe & webhook readiness flags |
| `GET` | `/api/billing/status?orgId=...` | Bearer + Org Member | — | Fetch org subscription snapshot; optionally pass `&session_id=cs_...` to reconcile checkout |
| `POST` | `/api/billing/sync` | Bearer + Admin/Owner | `10 / 60s` | Reconcile `scope: "current" \| "all"` workspaces against live Stripe API |
| `POST` | `/api/billing/checkout` | Bearer + Admin/Finance | — | Create Stripe Checkout subscription session (`planTier`, `interval`) |
| `POST` | `/api/billing/portal` | Bearer + Admin/Finance | — | Open Stripe Customer Portal URL for self-serve management |
| `POST` | `/api/billing/webhook` | `Stripe-Signature` | — | Raw-body webhook handler with idempotent event deduplication |

**Handled Stripe Webhook Events (`POST /api/billing/webhook`)**:
- `checkout.session.completed` & `checkout.session.async_payment_succeeded`
- `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`
- `invoice.payment_failed` (sets `past_due`) & `invoice.paid` (restores `past_due` → `active`)

### Gemini AI (`/api/gemini`) — *All routes require Bearer Auth + `30 req / 60s` rate limit*
| Method | Path | Summary |
| --- | --- | --- |
| `POST` | `/api/gemini/chat` | Chat completions (`gemini-4-hydrogen`, `gemini-3.1-flash-lite`, `gemini-4-argon`, `gemini-4-neon`, `gemini-4-carbon`), optional `stream: true` SSE & `useSearchGrounding: true` |
| `POST` | `/api/gemini/rfp-proposal` | Multimodal RFP extractor & proposal/quote generator (PDF, PNG/JPG/WEBP, TXT/MD/CSV/JSON/HTML) |
| `POST` | `/api/gemini/rental-agreement` | Generates 9+ clause binding AV Rental, Integration & Production Services Agreement JSON + `formattedText` |

### ADI Global Distribution (`/api/adi`) — *All routes require Bearer Auth + `30 req / 60s` rate limit*
| Method | Path | Summary |
| --- | --- | --- |
| `GET` | `/api/adi/status` | Reports ADI Partner API config, Search Grounding readiness, and masked account number |
| `POST` | `/api/adi/search` | Hybrid hardware catalog search (`query`, `category`, `branchZip`) merging ADI Partner API + Gemini Search Grounding |
| `POST` | `/api/adi/verify-item` | Verifies OEM replacement cost, suggested day rate, wattage, weight, and lifecycle status |

### Jurisdictional Tax, Client Approval Links & Calendar
| Method | Path | Auth | Summary |
| --- | --- | --- | --- |
| `GET` | `/api/tax/lookup?zip=94103` | Bearer | Returns deterministic US state/county/city/district tax rates for valid 5-digit ZIP codes |
| `POST` | `/api/approval-links/generate` | Bearer | Issues HMAC-SHA256 signed `itw1.<payload>.<sig>` approval link token (`ttlHours`: 1–720) |
| `POST` | `/api/approval-links/verify` | Public | Constant-time (`timingSafeEqual`) HMAC & expiration verification |
| `GET` | `/api/calendar/status` | Public | Reports Google Calendar API v3 integration capabilities |

---

## Quick Examples

### Check Health & Billing Plans (Public)
```bash
curl -sS https://your-domain.com/api/health
curl -sS https://your-domain.com/api/billing/plans
```

### Trigger Admin Stripe Database Sync (`POST /api/billing/sync`)
```bash
curl -X POST https://your-domain.com/api/billing/sync \
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"orgId":"org-123","scope":"all"}'
```

### Verify Client Approval Token (`POST /api/approval-links/verify`)
```bash
curl -X POST https://your-domain.com/api/approval-links/verify \
  -H "Content-Type: application/json" \
  -d '{"token":"itw1.<payload>.<signature>"}'
```
