import { SAAS_PLAN_LIST, TRIAL_PERIOD_DAYS } from '../config/plans';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type ApiAuthType =
  | 'public'
  | 'bearer'
  | 'bearer_org'
  | 'bearer_org_admin'
  | 'bearer_org_billing'
  | 'stripe_webhook';

export interface ApiEndpointGuide {
  id: string;
  tag: string;
  method: HttpMethod;
  path: string;
  summary: string;
  description: string;
  auth: ApiAuthType;
  authDetail: string;
  rateLimit?: string;
  publicTryIt?: boolean;
  queryParams?: Array<{ name: string; required: boolean; type: string; description: string }>;
  pathParams?: Array<{ name: string; required: boolean; type: string; description: string }>;
  requestBodyExample?: string;
  responseExample: string;
  statusCodes: Array<{ code: number; meaning: string }>;
  curlExample: string;
  tsExample: string;
}

export const OPENAPI_SERVER_URL = 'https://app.stagegridav.com';

export const API_ENDPOINT_GUIDES: ApiEndpointGuide[] = [
  {
    id: 'health-check',
    tag: 'Health & Diagnostics',
    method: 'GET',
    path: '/api/health',
    summary: 'Service health & storage diagnostics',
    description:
      'Returns API readiness, active persistence backend (PostgreSQL + Firestore or Firestore Multi-Tenant Store), Stripe configuration boolean, and server UTC timestamp.',
    auth: 'public',
    authDetail: 'No authentication required',
    publicTryIt: true,
    responseExample: JSON.stringify(
      {
        status: 'healthy',
        service: 'StageGrid AV SaaS - Backend API',
        storage: 'PostgreSQL + Firestore',
        stripeConfigured: true,
        timestamp: '2026-12-05T16:40:00.000Z',
      },
      null,
      2
    ),
    statusCodes: [{ code: 200, meaning: 'API server healthy and responsive' }],
    curlExample: `curl -sS https://your-domain.com/api/health`,
    tsExample: `const res = await fetch('/api/health');\nconst health = await res.json();`,
  },
  {
    id: 'docs-openapi',
    tag: 'Health & Diagnostics',
    method: 'GET',
    path: '/api/docs/openapi.json',
    summary: 'Fetch OpenAPI 3.1.0 specification',
    description:
      'Serves the machine-readable OpenAPI 3.1.0 schema covering all StageGrid AV REST routes, authentication schemes, and JSON models. Pass ?download=1 to force a file download header.',
    auth: 'public',
    authDetail: 'No authentication required',
    publicTryIt: true,
    queryParams: [
      {
        name: 'download',
        required: false,
        type: 'string ("1")',
        description: 'Optional. Sets Content-Disposition attachment header for file export.',
      },
    ],
    responseExample: JSON.stringify(
      {
        openapi: '3.1.0',
        info: {
          title: 'StageGrid AV SaaS REST API',
          version: '1.0.0',
        },
        paths: { '/api/health': '...' },
      },
      null,
      2
    ),
    statusCodes: [{ code: 200, meaning: 'Returns OpenAPI 3.1.0 JSON document' }],
    curlExample: `curl -sS https://your-domain.com/api/docs/openapi.json -o stagegrid-openapi.json`,
    tsExample: `const res = await fetch('/api/docs/openapi.json');\nconst spec = await res.json();`,
  },
  {
    id: 'orgs-provision',
    tag: 'Organizations & RBAC',
    method: 'POST',
    path: '/api/orgs/provision',
    summary: 'Provision or update a tenant workspace',
    description:
      'Creates a new multi-tenant organization workspace and assigns the caller as owner & active Admin, or updates an existing workspace name/slug when called by the workspace owner or an active Admin.',
    auth: 'bearer',
    authDetail: 'Firebase ID Token (Authorization: Bearer <idToken>)',
    requestBodyExample: JSON.stringify(
      {
        name: 'Apex Live Staging',
        orgId: 'org-apex-staging',
        slug: 'apex-live-staging',
        planTier: 'studio',
        billingInterval: 'annual',
      },
      null,
      2
    ),
    responseExample: JSON.stringify(
      {
        created: true,
        organization: {
          id: 'org-apex-staging',
          name: 'Apex Live Staging',
          slug: 'apex-live-staging',
          ownerUid: 'firebase-uid-123',
          planTier: 'studio',
          billingInterval: 'annual',
          subscriptionStatus: 'trialing',
          seatLimit: 15,
          activeQuotesLimit: null,
        },
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'Existing organization metadata updated' },
      { code: 201, meaning: 'New workspace provisioned with 14-day trial' },
      { code: 400, meaning: 'Invalid workspace name length (must be 2-128 chars)' },
      { code: 401, meaning: 'Missing or invalid Firebase ID token' },
      { code: 403, meaning: 'Caller is not owner or active Admin on existing orgId' },
    ],
    curlExample: `curl -X POST https://your-domain.com/api/orgs/provision \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"name":"Apex Live Staging","planTier":"studio","billingInterval":"annual"}'`,
    tsExample: `const res = await fetch('/api/orgs/provision', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${idToken}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    name: 'Apex Live Staging',
    planTier: 'studio',
    billingInterval: 'annual',
  }),
});`,
  },
  {
    id: 'orgs-list-members',
    tag: 'Organizations & RBAC',
    method: 'GET',
    path: '/api/orgs/{orgId}/members',
    summary: 'List workspace members and pending invites',
    description:
      'Returns all members and pending invitations in the specified organization. Sensitive inviteCode strings are stripped from list responses.',
    auth: 'bearer_org_admin',
    authDetail: 'Firebase ID Token + Workspace Admin or Owner',
    pathParams: [
      { name: 'orgId', required: true, type: 'string', description: 'Target organization ID' },
    ],
    responseExample: JSON.stringify(
      {
        members: [
          {
            id: 'org-123:uid-1',
            orgId: 'org-123',
            uid: 'uid-1',
            email: 'lead@company.com',
            displayName: 'Alex Rivera',
            role: 'Admin',
            status: 'Active',
          },
        ],
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'Member roster returned' },
      { code: 401, meaning: 'Unauthorized' },
      { code: 403, meaning: 'Requires workspace Admin or owner' },
      { code: 404, meaning: 'Workspace not provisioned' },
    ],
    curlExample: `curl -sS https://your-domain.com/api/orgs/org-123/members \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN"`,
    tsExample: `const res = await fetch(\`/api/orgs/\${orgId}/members\`, {
  headers: { Authorization: \`Bearer \${idToken}\` },
});`,
  },
  {
    id: 'orgs-add-member',
    tag: 'Organizations & RBAC',
    method: 'POST',
    path: '/api/orgs/{orgId}/members',
    summary: 'Invite or update a team member with seat enforcement',
    description:
      'Creates a workspace invitation (or updates an existing member role). Enforces SaaS plan seat limits server-side before allocating a new seat.',
    auth: 'bearer_org_admin',
    authDetail: 'Firebase ID Token + Workspace Admin or Owner',
    pathParams: [
      { name: 'orgId', required: true, type: 'string', description: 'Target organization ID' },
    ],
    requestBodyExample: JSON.stringify(
      {
        email: 'a1@company.com',
        displayName: 'Jordan Lee',
        role: 'Lead Engineer',
      },
      null,
      2
    ),
    responseExample: JSON.stringify(
      {
        member: {
          id: 'org-123:invite-8f91a2',
          orgId: 'org-123',
          uid: null,
          email: 'a1@company.com',
          displayName: 'Jordan Lee',
          role: 'Lead Engineer',
          status: 'Invited',
        },
        inviteCode: 'k8L9pQ2xT7vM',
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'Existing member updated' },
      { code: 201, meaning: 'New member invite created with single-use inviteCode' },
      { code: 400, meaning: 'Invalid email or unsupported UserRole' },
      { code: 403, meaning: 'Forbidden or SEAT_LIMIT_REACHED for current plan tier' },
    ],
    curlExample: `curl -X POST https://your-domain.com/api/orgs/org-123/members \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"email":"a1@company.com","displayName":"Jordan Lee","role":"Lead Engineer"}'`,
    tsExample: `const res = await fetch(\`/api/orgs/\${orgId}/members\`, {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${idToken}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    email: 'a1@company.com',
    displayName: 'Jordan Lee',
    role: 'Lead Engineer',
  }),
});`,
  },
  {
    id: 'orgs-accept-invite',
    tag: 'Organizations & RBAC',
    method: 'POST',
    path: '/api/orgs/{orgId}/accept-invite',
    summary: 'Accept a workspace invitation',
    description:
      'Activates an invited membership using either a matching inviteCode or a verified Firebase email address matching the invited email.',
    auth: 'bearer',
    authDetail: 'Firebase ID Token (requires verified email if no inviteCode)',
    pathParams: [
      { name: 'orgId', required: true, type: 'string', description: 'Target organization ID' },
    ],
    requestBodyExample: JSON.stringify({ inviteCode: 'k8L9pQ2xT7vM' }, null, 2),
    responseExample: JSON.stringify(
      {
        member: {
          id: 'org-123:invite-8f91a2',
          orgId: 'org-123',
          uid: 'firebase-uid-999',
          status: 'Active',
          role: 'Lead Engineer',
        },
        organization: { id: 'org-123', name: 'Apex Live Staging' },
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'Invite accepted and membership activated' },
      { code: 403, meaning: 'No matching pending invitation for caller account/code' },
      { code: 404, meaning: 'Workspace not found' },
    ],
    curlExample: `curl -X POST https://your-domain.com/api/orgs/org-123/accept-invite \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"inviteCode":"k8L9pQ2xT7vM"}'`,
    tsExample: `const res = await fetch(\`/api/orgs/\${orgId}/accept-invite\`, {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${idToken}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ inviteCode }),
});`,
  },
  {
    id: 'users-sync',
    tag: 'Users',
    method: 'POST',
    path: '/api/users/sync',
    summary: 'Synchronize Firebase user profile with PostgreSQL',
    description:
      'Upserts the authenticated Firebase user into PostgreSQL when DATABASE_URL is enabled, or echoes normalized identity fields when running on Firestore alone.',
    auth: 'bearer',
    authDetail: 'Firebase ID Token',
    responseExample: JSON.stringify(
      {
        uid: 'firebase-uid-123',
        email: 'ops@stagegridav.com',
        displayName: 'Alex Rivera',
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'User profile synchronized' },
      { code: 401, meaning: 'Missing or invalid token' },
    ],
    curlExample: `curl -X POST https://your-domain.com/api/users/sync \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN"`,
    tsExample: `await fetch('/api/users/sync', {
  method: 'POST',
  headers: { Authorization: \`Bearer \${idToken}\` },
});`,
  },
  {
    id: 'users-list',
    tag: 'Users',
    method: 'GET',
    path: '/api/users',
    summary: 'List active organization users',
    description:
      'Fetches active (non-invited) users belonging strictly to the requested workspace.',
    auth: 'bearer_org',
    authDetail: 'Firebase ID Token + Active Org Membership',
    queryParams: [
      { name: 'orgId', required: true, type: 'string', description: 'Authorized organization ID' },
    ],
    responseExample: JSON.stringify(
      [
        {
          id: 'org-123:uid-1',
          orgId: 'org-123',
          uid: 'uid-1',
          email: 'ops@company.com',
          displayName: 'Alex Rivera',
          role: 'Admin',
          status: 'Active',
        },
      ],
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'Authorized workspace users returned' },
      { code: 400, meaning: 'Missing or invalid orgId' },
      { code: 403, meaning: 'Caller does not belong to orgId' },
    ],
    curlExample: `curl -sS "https://your-domain.com/api/users?orgId=org-123" \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN"`,
    tsExample: `const res = await fetch(\`/api/users?orgId=\${encodeURIComponent(orgId)}\`, {
  headers: { Authorization: \`Bearer \${idToken}\` },
});`,
  },
  {
    id: 'billing-plans',
    tag: 'Billing & Stripe',
    method: 'GET',
    path: '/api/billing/plans',
    summary: 'List SaaS pricing plans and Stripe readiness',
    description:
      'Returns canonical Starter ($79/mo), Studio ($199/mo), and Enterprise ($449/mo) plan definitions, trial window days, and boolean Stripe API/webhook configuration state.',
    auth: 'public',
    authDetail: 'No authentication required',
    publicTryIt: true,
    responseExample: JSON.stringify(
      {
        plans: SAAS_PLAN_LIST,
        trialDays: TRIAL_PERIOD_DAYS,
        stripeConfigured: true,
        stripeConfigError: null,
        webhookConfigured: true,
      },
      null,
      2
    ),
    statusCodes: [{ code: 200, meaning: 'Plan catalog returned' }],
    curlExample: `curl -sS https://your-domain.com/api/billing/plans`,
    tsExample: `const res = await fetch('/api/billing/plans');\nconst catalog = await res.json();`,
  },
  {
    id: 'billing-status',
    tag: 'Billing & Stripe',
    method: 'GET',
    path: '/api/billing/status',
    summary: 'Get workspace subscription status & optional checkout reconciliation',
    description:
      'Returns the workspace billing state, seat/quote limits, and feature flags. Optionally pass session_id after returning from Stripe Checkout to reconcile subscription activation immediately.',
    auth: 'bearer_org',
    authDetail: 'Firebase ID Token + Active Org Membership',
    queryParams: [
      { name: 'orgId', required: true, type: 'string', description: 'Organization ID' },
      {
        name: 'session_id',
        required: false,
        type: 'string (cs_...)',
        description: 'Optional Stripe Checkout Session ID to reconcile immediately.',
      },
    ],
    responseExample: JSON.stringify(
      {
        organization: {
          id: 'org-123',
          name: 'Apex Live Staging',
          planTier: 'studio',
          planName: 'Studio',
          billingInterval: 'monthly',
          subscriptionStatus: 'active',
          seatLimit: 15,
          activeQuotesLimit: null,
          hasStripeCustomer: true,
          hasActiveSubscription: true,
        },
        stripeConfigured: true,
        stripeConfigError: null,
        webhookConfigured: true,
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'Workspace billing snapshot returned' },
      { code: 403, meaning: 'Caller lacks membership in orgId' },
      { code: 404, meaning: 'ORG_NOT_PROVISIONED' },
    ],
    curlExample: `curl -sS "https://your-domain.com/api/billing/status?orgId=org-123" \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN"`,
    tsExample: `const res = await fetch(\`/api/billing/status?orgId=\${encodeURIComponent(orgId)}\`, {
  headers: { Authorization: \`Bearer \${idToken}\` },
});`,
  },
  {
    id: 'billing-sync',
    tag: 'Billing & Stripe',
    method: 'POST',
    path: '/api/billing/sync',
    summary: 'Admin manual reconciliation with Stripe Subscriptions API',
    description:
      'Queries live Stripe Subscriptions and Customer records to reconcile local database subscription statuses, plan tiers, and period dates for the active workspace or all workspaces owned/administered by the caller.',
    auth: 'bearer_org_admin',
    authDetail: 'Firebase ID Token + Workspace Admin or Owner',
    rateLimit: '10 req / 60s per user',
    requestBodyExample: JSON.stringify(
      {
        orgId: 'org-123',
        scope: 'all',
      },
      null,
      2
    ),
    responseExample: JSON.stringify(
      {
        syncedAt: '2026-12-05T16:40:00.000Z',
        scope: 'all',
        summary: {
          total: 2,
          updated: 1,
          unchanged: 1,
          noStripeRecord: 0,
          errors: 0,
        },
        organization: { id: 'org-123', subscriptionStatus: 'active', planTier: 'studio' },
        results: [
          {
            orgId: 'org-123',
            orgName: 'Apex Live Staging',
            outcome: 'updated',
            previousStatus: 'trialing',
            currentStatus: 'active',
            previousPlanTier: 'starter',
            currentPlanTier: 'studio',
            billingInterval: 'monthly',
            message: 'Reconciled from Stripe (status trialing → active, plan starter → studio).',
          },
        ],
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'Stripe reconciliation report returned' },
      { code: 400, meaning: 'Invalid scope (must be "current" or "all")' },
      { code: 403, meaning: 'Requires workspace Admin or owner' },
      { code: 429, meaning: 'Rate limit exceeded (10/min)' },
      { code: 503, meaning: 'STRIPE_NOT_CONFIGURED or STRIPE_KEY_INVALID' },
    ],
    curlExample: `curl -X POST https://your-domain.com/api/billing/sync \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"orgId":"org-123","scope":"current"}'`,
    tsExample: `const res = await fetch('/api/billing/sync', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${idToken}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ orgId, scope: 'all' }),
});`,
  },
  {
    id: 'billing-checkout',
    tag: 'Billing & Stripe',
    method: 'POST',
    path: '/api/billing/checkout',
    summary: 'Create Stripe Checkout subscription session',
    description:
      'Creates a hosted Stripe Checkout session in subscription mode for Starter, Studio, or Enterprise (monthly or annual). Automatically reuses or provisions the org Stripe Customer and honors a 14-day trial for first-time trialing orgs.',
    auth: 'bearer_org_billing',
    authDetail: 'Firebase ID Token + Admin, Owner, or Finance & Billing',
    requestBodyExample: JSON.stringify(
      {
        orgId: 'org-123',
        planTier: 'studio',
        interval: 'annual',
      },
      null,
      2
    ),
    responseExample: JSON.stringify(
      {
        url: 'https://checkout.stripe.com/c/pay/cs_test_a1b2c3',
        sessionId: 'cs_test_a1b2c3',
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'Checkout session URL generated' },
      { code: 400, meaning: 'Invalid planTier or billing interval' },
      { code: 403, meaning: 'Requires Admin or Finance & Billing role' },
      { code: 503, meaning: 'Stripe or APP_URL not configured' },
    ],
    curlExample: `curl -X POST https://your-domain.com/api/billing/checkout \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"orgId":"org-123","planTier":"studio","interval":"annual"}'`,
    tsExample: `const res = await fetch('/api/billing/checkout', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${idToken}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ orgId, planTier: 'studio', interval: 'annual' }),
});`,
  },
  {
    id: 'billing-portal',
    tag: 'Billing & Stripe',
    method: 'POST',
    path: '/api/billing/portal',
    summary: 'Open Stripe Customer Portal session',
    description:
      'Generates a single-use Stripe Billing Portal URL allowing workspace Finance/Admin leads to switch plans, update payment cards, or download invoices.',
    auth: 'bearer_org_billing',
    authDetail: 'Firebase ID Token + Admin, Owner, or Finance & Billing',
    requestBodyExample: JSON.stringify({ orgId: 'org-123' }, null, 2),
    responseExample: JSON.stringify(
      {
        url: 'https://billing.stripe.com/p/session/test_YWNjdF8x',
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'Customer portal URL created' },
      { code: 400, meaning: 'No Stripe customer linked to org yet' },
      { code: 503, meaning: 'STRIPE_PORTAL_NOT_CONFIGURED or Stripe key invalid' },
    ],
    curlExample: `curl -X POST https://your-domain.com/api/billing/portal \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"orgId":"org-123"}'`,
    tsExample: `const res = await fetch('/api/billing/portal', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${idToken}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ orgId }),
});`,
  },
  {
    id: 'billing-webhook',
    tag: 'Billing & Stripe',
    method: 'POST',
    path: '/api/billing/webhook',
    summary: 'Stripe signed webhook receiver (raw body)',
    description:
      'Mounted before JSON parsing to verify Stripe-Signature HMAC on raw request Buffer. Processes checkout.session.completed, checkout.session.async_payment_succeeded, customer.subscription.{created,updated,deleted}, invoice.payment_failed, and invoice.paid with idempotent event deduplication.',
    auth: 'stripe_webhook',
    authDetail: 'Stripe-Signature header + STRIPE_WEBHOOK_SECRET + raw Buffer body',
    requestBodyExample: JSON.stringify(
      {
        id: 'evt_1Q...',
        type: 'customer.subscription.updated',
        data: { object: { id: 'sub_1Q...', status: 'active' } },
      },
      null,
      2
    ),
    responseExample: JSON.stringify({ received: true }, null, 2),
    statusCodes: [
      { code: 200, meaning: 'Webhook verified and applied (or deduplicated)' },
      { code: 400, meaning: 'Missing/invalid Stripe-Signature or parsed non-Buffer body' },
      { code: 503, meaning: 'STRIPE_WEBHOOK_SECRET not configured' },
    ],
    curlExample: `# Forward live Stripe CLI events locally:\nstripe listen --forward-to http://localhost:3000/api/billing/webhook`,
    tsExample: `// Configure in Stripe Dashboard -> Developers -> Webhooks:\n// Endpoint URL: https://your-domain.com/api/billing/webhook`,
  },
  {
    id: 'billing-webhook-metrics',
    tag: 'Billing & Stripe',
    method: 'GET',
    path: '/api/billing/webhook-metrics',
    summary: 'Real-time 24h Stripe webhook health metrics & SSE stream',
    description:
      'Returns aggregated 24-hour Stripe webhook counts (processed vs. failed vs. deduplicated), delivery success rate, hourly breakdown buckets, average processing latency, and recent delivery logs. Append /stream for live Server-Sent Events.',
    auth: 'bearer',
    authDetail: 'Firebase ID Token (Admin / Production Manager / Finance & Billing)',
    queryParams: [
      {
        name: 'orgId',
        type: 'string',
        required: true,
        description: 'Active organization workspace ID',
      },
    ],
    responseExample: JSON.stringify(
      {
        windowHours: 24,
        healthState: 'healthy',
        processed24h: 18,
        failed24h: 1,
        deduplicated24h: 2,
        total24h: 21,
        successRate24h: 94.7,
        avgLatencyMs24h: 42,
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: '24h webhook metrics payload or SSE stream returned' },
      { code: 401, meaning: 'Missing or invalid Firebase ID token' },
      { code: 403, meaning: 'User lacks Admin, Production Manager, or Finance role' },
    ],
    curlExample: `curl -sS "https://your-domain.com/api/billing/webhook-metrics?orgId=org-123" \\\n  -H "Authorization: Bearer $FIREBASE_ID_TOKEN"`,
    tsExample: `const res = await fetch(\`/api/billing/webhook-metrics/stream?orgId=\${encodeURIComponent(orgId)}\`, {\n  headers: { Authorization: \`Bearer \${idToken}\` },\n});`,
  },
  {
    id: 'gemini-chat',
    tag: 'Gemini AI',
    method: 'POST',
    path: '/api/gemini/chat',
    summary: 'Production AI assistant chat (standard or SSE stream)',
    description:
      'Routes chat completions server-side via @google/genai using GEMINI_API_KEY. Supports multi-turn history, custom systemInstruction, optional SSE token streaming (stream: true), and Google Search web grounding (useSearchGrounding: true).',
    auth: 'bearer',
    authDetail: 'Firebase ID Token',
    rateLimit: '30 req / 60s per user',
    requestBodyExample: JSON.stringify(
      {
        messages: [{ role: 'user', content: 'Recommend PA distribution for a 600-seat ballroom.' }],
        model: 'gemini-4-hydrogen',
        stream: false,
        useSearchGrounding: true,
      },
      null,
      2
    ),
    responseExample: JSON.stringify(
      {
        text: 'For a 600-seat ballroom, deploy dual left/right compact line arrays with front fills and delayed fill zones...',
        model: 'gemini-4-hydrogen',
        sources: [{ title: 'Ballroom Acoustic Guidelines', uri: 'https://example.com/guide' }],
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'JSON response or text/event-stream SSE chunks' },
      { code: 400, meaning: 'Empty or missing messages array' },
      { code: 429, meaning: 'Rate limit exceeded (30/min)' },
    ],
    curlExample: `curl -X POST https://your-domain.com/api/gemini/chat \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"messages":[{"role":"user","content":"Calculate 3-phase load for 12 moving heads."}],"stream":false}'`,
    tsExample: `const res = await fetch('/api/gemini/chat', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${idToken}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    messages: [{ role: 'user', content: prompt }],
    model: 'gemini-4-hydrogen',
    stream: false,
  }),
});`,
  },
  {
    id: 'gemini-decide',
    tag: 'Gemini AI',
    method: 'POST',
    path: '/api/gemini/decide',
    summary: 'Calibrated yes/no, categorization & rubric scoring (Gemini Decision 1)',
    description:
      'Invokes ai.decisions.create with bare model "gemini-decision-1" (v1beta client) to return calibrated noul (Yes/No probability), choice (single-select probabilities), and score (ordered rubric) answers with zero output tokens.',
    auth: 'bearer',
    authDetail: 'Firebase ID Token',
    rateLimit: '30 req / 60s per user',
    requestBodyExample: JSON.stringify(
      {
        inputText: 'Venue ballroom inquiry with 24ft LED wall and 12h turnaround.',
        questions: {
          go_bid: {
            type: 'noul',
            instructions: 'Should we bid on this production?',
          },
        },
      },
      null,
      2
    ),
    responseExample: JSON.stringify(
      {
        model: 'gemini-decision-1',
        answers: {
          go_bid: { type: 'noul', noul: 0.91, confidence: 0.91 },
        },
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'Calibrated Decisions API probabilities returned' },
      { code: 400, meaning: 'Missing input or invalid question schema' },
      { code: 401, meaning: 'Missing Firebase token or GEMINI_API_KEY' },
    ],
    curlExample: `curl -X POST https://your-domain.com/api/gemini/decide \\\n  -H "Authorization: Bearer $FIREBASE_ID_TOKEN" \\\n  -H "Content-Type: application/json" \\\n  -d '{"inputText":"...","questions":{"go_bid":{"type":"noul","instructions":"Should we bid?"}}}'`,
    tsExample: `const res = await fetch('/api/gemini/decide', {\n  method: 'POST',\n  headers: { Authorization: \`Bearer \${idToken}\`, 'Content-Type': 'application/json' },\n  body: JSON.stringify({ inputText, questions }),\n});`,
  },
  {
    id: 'gemini-analyze-document',
    tag: 'Gemini AI',
    method: 'POST',
    path: '/api/gemini/analyze-document',
    summary: 'Document & Office file analysis + grounded Q&A (gemini-4-hydrogen)',
    description:
      'Accepts PDF (.pdf), Word (.docx), Excel (.xlsx), and PowerPoint (.pptx) files via inlineData (or Gemini Files API for large uploads), returning executive summaries, key points, structured entity extraction, metrics, action items, and grounded Q&A.',
    auth: 'bearer',
    authDetail: 'Firebase ID Token',
    rateLimit: '30 req / 60s per user',
    requestBodyExample: JSON.stringify(
      {
        mode: 'analyze',
        fileName: 'keynote_tech_spec.pdf',
        mimeType: 'application/pdf',
        fileBase64: '<base64>',
      },
      null,
      2
    ),
    responseExample: JSON.stringify(
      {
        model: 'gemini-4-hydrogen',
        uploadMethod: 'inlineData',
        analysis: {
          documentTitle: 'Keynote AV Tech Spec',
          documentCategory: 'Production Spec',
          executiveSummary: 'Multi-room corporate summit AV specification...',
          keyPoints: ['Dual 24ft LED walls', 'Dante 64ch audio backbone'],
        },
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'Structured extraction or grounded Q&A answer returned' },
      { code: 400, meaning: 'Unsupported file type or missing document payload' },
      { code: 401, meaning: 'Missing Firebase token or GEMINI_API_KEY' },
    ],
    curlExample: `curl -X POST https://your-domain.com/api/gemini/analyze-document \\\n  -H "Authorization: Bearer $FIREBASE_ID_TOKEN" \\\n  -H "Content-Type: application/json" \\\n  -d '{"mode":"analyze","fileName":"spec.docx","mimeType":"application/vnd.openxmlformats-officedocument.wordprocessingml.document","fileBase64":"..."}'`,
    tsExample: `const res = await fetch('/api/gemini/analyze-document', {\n  method: 'POST',\n  headers: { Authorization: \`Bearer \${idToken}\`, 'Content-Type': 'application/json' },\n  body: JSON.stringify({ mode: 'analyze', fileName, mimeType, fileBase64 }),\n});`,
  },
  {
    id: 'openrouter-chat',
    tag: 'Gemini AI',
    method: 'POST',
    path: '/api/openrouter/chat',
    summary: 'OpenRouter multi-provider chat completion (standard or SSE stream)',
    description:
      'Proxies chat completions server-side to https://openrouter.ai/api/v1/chat/completions using OPENROUTER_API_KEY, forwarding HTTP-Referer and X-Title headers. Supports openai/gpt-4o, anthropic/claude-sonnet-4, Llama 3.3, DeepSeek, and SSE streaming.',
    auth: 'bearer',
    authDetail: 'Firebase ID Token',
    rateLimit: '30 req / 60s per user',
    requestBodyExample: JSON.stringify(
      {
        model: 'openai/gpt-4o',
        messages: [{ role: 'user', content: 'Draft a run-of-show for a 500-seat corporate keynote.' }],
        stream: false,
      },
      null,
      2
    ),
    responseExample: JSON.stringify(
      {
        text: '07:00 Load-in & power distro check...',
        model: 'openai/gpt-4o',
        provider: 'openrouter',
        sources: [],
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'JSON response or text/event-stream SSE chunks' },
      { code: 400, meaning: 'Empty or missing messages array' },
      { code: 401, meaning: 'Missing Firebase token or OPENROUTER_API_KEY not configured' },
      { code: 429, meaning: 'Rate limit exceeded (30/min)' },
    ],
    curlExample: `curl -X POST https://your-domain.com/api/openrouter/chat \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"openai/gpt-4o","messages":[{"role":"user","content":"What is the meaning of life?"}],"stream":false}'`,
    tsExample: `const res = await fetch('/api/openrouter/chat', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${idToken}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    model: 'openai/gpt-4o',
    messages: [{ role: 'user', content: prompt }],
    stream: false,
  }),
});`,
  },
  {
    id: 'openrouter-status',
    tag: 'Gemini AI',
    method: 'GET',
    path: '/api/openrouter/status',
    summary: 'Check OpenRouter configuration and supported models',
    description:
      'Returns whether OPENROUTER_API_KEY is configured server-side along with the default model (openai/gpt-4o) and curated OpenRouter model presets.',
    auth: 'bearer',
    authDetail: 'Firebase ID Token',
    responseExample: JSON.stringify(
      {
        configured: true,
        defaultModel: 'openai/gpt-4o',
        models: [{ id: 'openai/gpt-4o', label: 'OpenAI GPT-4o (OpenRouter)', speed: 'Balanced' }],
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'OpenRouter status and model catalog returned' },
      { code: 401, meaning: 'Missing or invalid Firebase ID Token' },
    ],
    curlExample: `curl https://your-domain.com/api/openrouter/status \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN"`,
    tsExample: `const res = await fetch('/api/openrouter/status', {
  headers: { Authorization: \`Bearer \${idToken}\` },
});`,
  },
  {
    id: 'gemini-rfp-proposal',
    tag: 'Gemini AI',
    method: 'POST',
    path: '/api/gemini/rfp-proposal',
    summary: 'Analyze uploaded RFP and generate proposal + itemized quote',
    description:
      'Extracts solicitation requirements, schedule windows, and evaluation criteria from PDF/image/text RFPs using structured Gemini JSON output, then builds a client-ready proposal and itemized gear/labor quote matched against your fleet.',
    auth: 'bearer',
    authDetail: 'Firebase ID Token',
    rateLimit: '30 req / 60s per user',
    requestBodyExample: JSON.stringify(
      {
        fileName: 'annual-summit-rfp.txt',
        mimeType: 'text/plain',
        rfpText: 'Annual Leadership Summit requiring 16ft LED wall, 8 wireless mics, and 3 breakout rooms.',
        additionalNotes: 'Client prefers L-Acoustics PA where available.',
      },
      null,
      2
    ),
    responseExample: JSON.stringify(
      {
        model: 'gemini-4-hydrogen',
        rfpProposal: {
          sourceFileName: 'annual-summit-rfp.txt',
          extractedRfp: {
            rfpNumber: 'RFP-2026-01',
            eventName: 'Annual Leadership Summit',
            venueName: 'Primary Event Venue',
          },
          executiveSummary: 'End-to-end redundant AV production architecture...',
        },
        suggestedQuote: {
          totalAmount: 28450,
          equipmentItems: [],
          laborItems: [],
        },
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'Structured RFP analysis & suggested quote returned' },
      { code: 400, meaning: 'Missing RFP file/text or unsupported MIME type' },
      { code: 429, meaning: 'Rate limit exceeded (30/min)' },
      { code: 502, meaning: 'Empty upstream model response' },
    ],
    curlExample: `curl -X POST https://your-domain.com/api/gemini/rfp-proposal \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"rfpText":"3-day conference requiring main stage LED wall & 4 breakouts."}'`,
    tsExample: `const res = await fetch('/api/gemini/rfp-proposal', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${idToken}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ fileName, mimeType, fileBase64, rfpText, inventoryCatalog, staffRoster }),
});`,
  },
  {
    id: 'gemini-rental-agreement',
    tag: 'Gemini AI',
    method: 'POST',
    path: '/api/gemini/rental-agreement',
    summary: 'Generate 9-clause binding AV Rental & Production Agreement',
    description:
      'Produces a formal, PDF-ready AV Equipment Rental, Integration & Production Services Agreement containing 9+ commercial liability clauses (risk of loss, damage waiver exclusions, COI endorsements, ETCP rigging/power, and Force Majeure).',
    auth: 'bearer',
    authDetail: 'Firebase ID Token',
    rateLimit: '30 req / 60s per user',
    requestBodyExample: JSON.stringify(
      {
        quote: {
          quoteNumber: 'QT-2026-104',
          clientName: 'Morgan Vance',
          clientCompany: 'Keynote Events Inc.',
          eventName: 'Global Partner Keynote',
          venueName: 'Moscone West',
          totalAmount: 18500,
        },
        companySettings: { companyName: 'StageGrid AV' },
      },
      null,
      2
    ),
    responseExample: JSON.stringify(
      {
        agreement: {
          agreementNumber: 'AGR-QT-2026-104',
          title: 'MASTER PROFESSIONAL AV EQUIPMENT RENTAL, INTEGRATION & PRODUCTION SERVICES AGREEMENT',
          equipmentReplacementValueEstimate: 142500,
          clauses: [{ clauseNumber: 'SECTION 1', title: 'Scope of Equipment Rental', body: '...' }],
          formattedText: '...',
        },
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'Structured legal agreement returned' },
      { code: 400, meaning: 'Active quote object is required' },
      { code: 429, meaning: 'Rate limit exceeded (30/min)' },
    ],
    curlExample: `curl -X POST https://your-domain.com/api/gemini/rental-agreement \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"quote":{"quoteNumber":"QT-2026-104","eventName":"Global Partner Keynote"}}'`,
    tsExample: `const res = await fetch('/api/gemini/rental-agreement', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${idToken}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ quote, companySettings, customInstructions }),
});`,
  },
  {
    id: 'adi-status',
    tag: 'ADI Global Sourcing',
    method: 'GET',
    path: '/api/adi/status',
    summary: 'Inspect ADI Global Partner API & Search Grounding readiness',
    description:
      'Reports whether direct ADI Partner API credentials are configured on the server and whether Gemini Search Grounding is active for wholesale Pro AV lookups.',
    auth: 'bearer',
    authDetail: 'Firebase ID Token',
    rateLimit: '30 req / 60s per user',
    responseExample: JSON.stringify(
      {
        adiPartnerApiConfigured: false,
        searchGroundingConfigured: true,
        groundingModel: 'gemini-4-hydrogen',
        maskedAccount: '••••4812',
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'ADI integration capability flags returned' },
      { code: 401, meaning: 'Unauthorized' },
    ],
    curlExample: `curl -sS https://your-domain.com/api/adi/status \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN"`,
    tsExample: `const res = await fetch('/api/adi/status', {
  headers: { Authorization: \`Bearer \${idToken}\` },
});`,
  },
  {
    id: 'adi-search',
    tag: 'ADI Global Sourcing',
    method: 'POST',
    path: '/api/adi/search',
    summary: 'Search ADI Global Pro AV catalog & branch availability',
    description:
      'Queries the ADI Global Partner REST API (when configured) and supplements results via Gemini Search Grounding to return SKUs, estimated wholesale unit cost, suggested daily rental rate, power wattage, weight, and datasheet links.',
    auth: 'bearer',
    authDetail: 'Firebase ID Token',
    rateLimit: '30 req / 60s per user',
    requestBodyExample: JSON.stringify(
      {
        query: 'Shure ULXD4Q quad wireless receiver',
        category: 'Audio',
        branchZip: '94107',
      },
      null,
      2
    ),
    responseExample: JSON.stringify(
      {
        items: [
          {
            adiPartNumber: 'SH-ULXD4QG50',
            manufacturerSku: 'ULXD4Q=-G50',
            brand: 'Shure',
            name: 'Shure ULXD4Q Quad-Channel Digital Wireless Receiver',
            category: 'Audio',
            estimatedUnitCost: 5690,
            suggestedDayRate: 450,
            powerWatts: 34,
            weightLbs: 7.6,
            sourceMode: 'google-search-grounded',
          },
        ],
        groundingSources: [{ title: 'Shure ULXD4Q Specs', uri: 'https://www.shure.com' }],
        partnerApiUsed: false,
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'Catalog matches & grounding sources returned' },
      { code: 400, meaning: 'Query shorter than 2 characters' },
      { code: 429, meaning: 'Rate limit exceeded (30/min)' },
    ],
    curlExample: `curl -X POST https://your-domain.com/api/adi/search \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"query":"Shure ULXD4Q","category":"Audio","branchZip":"94107"}'`,
    tsExample: `const res = await fetch('/api/adi/search', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${idToken}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ query: 'Shure ULXD4Q', category: 'Audio', branchZip: '94107' }),
});`,
  },
  {
    id: 'adi-verify-item',
    tag: 'ADI Global Sourcing',
    method: 'POST',
    path: '/api/adi/verify-item',
    summary: 'Verify OEM pricing, wattage, weight & lifecycle status',
    description:
      'Verifies current replacement cost, suggested daily rental rate, rack power draw, physical weight, and Active/Discontinued lifecycle status for an inventory item.',
    auth: 'bearer',
    authDetail: 'Firebase ID Token',
    rateLimit: '30 req / 60s per user',
    requestBodyExample: JSON.stringify(
      {
        name: 'QSC Q-SYS Core 110f',
        model: 'Core 110f v2',
        sku: 'QSC-110F',
      },
      null,
      2
    ),
    responseExample: JSON.stringify(
      {
        verification: {
          verifiedName: 'QSC Q-SYS Core 110f v2 Unified Series Processor',
          adiPartNumber: 'QSC-110F',
          estimatedReplacementCost: 3450,
          suggestedDayRate: 275,
          powerWatts: 60,
          weightLbs: 11.0,
          lifecycleStatus: 'Active Production',
          technicalNotes: '1RU DSP matrix processor with 128x128 network audio channels.',
        },
        groundingSources: [],
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'Item technical verification returned' },
      { code: 400, meaning: 'Provide at least name, sku, or model' },
    ],
    curlExample: `curl -X POST https://your-domain.com/api/adi/verify-item \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"name":"QSC Q-SYS Core 110f","sku":"QSC-110F"}'`,
    tsExample: `const res = await fetch('/api/adi/verify-item', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${idToken}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ name: 'QSC Q-SYS Core 110f', sku: 'QSC-110F' }),
});`,
  },
  {
    id: 'tax-lookup',
    tag: 'Tax & Compliance',
    method: 'GET',
    path: '/api/tax/lookup',
    summary: 'Look up US jurisdictional sales tax rate by 5-digit ZIP',
    description:
      'Resolves deterministic state, county, city, and special district tax percentages for event venues across US ZIP codes, enriched with live USPS city/state metadata when reachable.',
    auth: 'bearer',
    authDetail: 'Firebase ID Token',
    queryParams: [
      { name: 'zip', required: true, type: 'string (5 digits)', description: 'US 5-digit ZIP code' },
    ],
    responseExample: JSON.stringify(
      {
        jurisdiction: {
          zip: '94103',
          city: 'San Francisco',
          stateCode: 'CA',
          stateName: 'California',
          stateRate: 6.0,
          localRate: 2.625,
          combinedRate: 8.625,
          source: 'exact-venue-zip',
        },
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'Tax jurisdiction calculated' },
      { code: 400, meaning: 'Invalid 5-digit US ZIP format' },
      { code: 404, meaning: 'ZIP jurisdiction not found' },
    ],
    curlExample: `curl -sS "https://your-domain.com/api/tax/lookup?zip=94103" \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN"`,
    tsExample: `const res = await fetch('/api/tax/lookup?zip=94103', {
  headers: { Authorization: \`Bearer \${idToken}\` },
});`,
  },
  {
    id: 'approval-generate',
    tag: 'Client Approval Links',
    method: 'POST',
    path: '/api/approval-links/generate',
    summary: 'Generate HMAC-signed read-only client approval link token',
    description:
      'Issues a tamper-evident itw1.<payload>.<signature> token bound to a quoteId, optional orgId, and expiration TTL (1-720 hours) using APPROVAL_LINK_HMAC_SECRET.',
    auth: 'bearer',
    authDetail: 'Firebase ID Token',
    requestBodyExample: JSON.stringify(
      {
        quoteId: 'qt-2026-104',
        orgId: 'org-123',
        ttlHours: 168,
        recipientEmail: 'client@keynote.com',
      },
      null,
      2
    ),
    responseExample: JSON.stringify(
      {
        token: 'itw1.eyJ2IjoxLCJxIjoicXQtMjAyNi0xMDQifQ.sig...',
        tokenHash: '9e8c3f2a...',
        tokenHint: 'itw1_...sig999',
        issuedAt: '2026-12-05T16:40:00.000Z',
        expiresAt: '2026-12-12T16:40:00.000Z',
        ttlHours: 168,
        readOnly: true,
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'Signed token & SHA-256 hash generated' },
      { code: 400, meaning: 'Invalid quoteId, orgId, or ttlHours outside 1-720' },
      { code: 401, meaning: 'Unauthorized' },
    ],
    curlExample: `curl -X POST https://your-domain.com/api/approval-links/generate \\
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"quoteId":"qt-2026-104","orgId":"org-123","ttlHours":168}'`,
    tsExample: `const res = await fetch('/api/approval-links/generate', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${idToken}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ quoteId, orgId, ttlHours: 168 }),
});`,
  },
  {
    id: 'approval-verify',
    tag: 'Client Approval Links',
    method: 'POST',
    path: '/api/approval-links/verify',
    summary: 'Verify HMAC signature & expiration of client approval token',
    description:
      'Public endpoint used by /client-approval to perform constant-time cryptographic verification of itw1.* links without exposing raw client credentials.',
    auth: 'public',
    authDetail: 'No login required (HMAC signature serves as capability token)',
    requestBodyExample: JSON.stringify(
      {
        token: 'itw1.eyJ2IjoxLCJxIjoicXQtMjAyNi0xMDQifQ.sig...',
      },
      null,
      2
    ),
    responseExample: JSON.stringify(
      {
        validFormat: true,
        hmacVerified: true,
        expired: false,
        tokenHash: '9e8c3f2a...',
        quoteId: 'qt-2026-104',
        orgId: 'org-123',
        expiresAt: '2026-12-12T16:40:00.000Z',
      },
      null,
      2
    ),
    statusCodes: [
      { code: 200, meaning: 'Verification check completed (inspect hmacVerified & expired booleans)' },
      { code: 400, meaning: 'Malformed token string' },
    ],
    curlExample: `curl -X POST https://your-domain.com/api/approval-links/verify \\
  -H "Content-Type: application/json" \\
  -d '{"token":"itw1...."}'`,
    tsExample: `const res = await fetch('/api/approval-links/verify', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ token }),
});`,
  },
  {
    id: 'calendar-status',
    tag: 'Google Workspace',
    method: 'GET',
    path: '/api/calendar/status',
    summary: 'Google Calendar integration capability status',
    description:
      'Confirms client-side Google Calendar API v3 integration readiness and supported production sync capabilities.',
    auth: 'public',
    authDetail: 'No authentication required',
    publicTryIt: true,
    responseExample: JSON.stringify(
      {
        enabled: true,
        provider: 'Google Calendar API v3',
        features: ['Events sync', 'Shift call dispatch', 'Dedicated AV secondary calendar'],
      },
      null,
      2
    ),
    statusCodes: [{ code: 200, meaning: 'Calendar capability flags returned' }],
    curlExample: `curl -sS https://your-domain.com/api/calendar/status`,
    tsExample: `const res = await fetch('/api/calendar/status');\nconst status = await res.json();`,
  },
];

export function buildOpenApi31Spec(serverUrl = OPENAPI_SERVER_URL) {
  const paths: Record<string, Record<string, any>> = {};

  for (const ep of API_ENDPOINT_GUIDES) {
    const openApiPath = ep.path;
    const methodKey = ep.method.toLowerCase();
    if (!paths[openApiPath]) paths[openApiPath] = {};

    const security =
      ep.auth === 'public'
        ? []
        : ep.auth === 'stripe_webhook'
        ? [{ StripeWebhookSignature: [] }]
        : [{ FirebaseBearerAuth: [] }];

    const parameters: any[] = [];
    for (const p of ep.pathParams || []) {
      parameters.push({
        name: p.name,
        in: 'path',
        required: p.required,
        description: p.description,
        schema: { type: 'string' },
      });
    }
    for (const q of ep.queryParams || []) {
      parameters.push({
        name: q.name,
        in: 'query',
        required: q.required,
        description: q.description,
        schema: { type: 'string' },
      });
    }

    const responses: Record<string, any> = {};
    for (const sc of ep.statusCodes) {
      responses[String(sc.code)] = {
        description: sc.meaning,
        ...(sc.code >= 200 && sc.code < 300
          ? {
              content: {
                'application/json': {
                  example: safeParseJson(ep.responseExample),
                },
              },
            }
          : {
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ApiError' },
                },
              },
            }),
      };
    }

    paths[openApiPath][methodKey] = {
      operationId: ep.id,
      tags: [ep.tag],
      summary: ep.summary,
      description: ep.description,
      ...(ep.rateLimit ? { 'x-rate-limit': ep.rateLimit } : {}),
      'x-auth-policy': ep.authDetail,
      security,
      ...(parameters.length ? { parameters } : {}),
      ...(ep.requestBodyExample
        ? {
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  example: safeParseJson(ep.requestBodyExample),
                },
              },
            },
          }
        : {}),
      responses,
    };
  }

  return {
    openapi: '3.1.0',
    jsonSchemaDialect: 'https://spec.openapis.org/oas/3.1/dialect/base',
    info: {
      title: 'StageGrid AV SaaS REST API',
      version: '1.0.0',
      summary: 'Multi-tenant live event AV rental, labor scheduling, Stripe billing, and AI estimation API.',
      description:
        'Authoritative REST API powering StageGrid AV workspaces, Firebase Auth + role-based org access control, Stripe recurring billing & reconciliation, Gemini 4 multimodal RFP/contract generation, ADI Global Pro AV sourcing, jurisdictional US tax lookup, and HMAC-signed client approval links.',
    },
    servers: [
      { url: serverUrl, description: 'Production / Cloud Run HTTPS Origin' },
      { url: 'http://localhost:3000', description: 'Local Development Server' },
    ],
    tags: Array.from(new Set(API_ENDPOINT_GUIDES.map((e) => e.tag))).map((name) => ({ name })),
    components: {
      securitySchemes: {
        FirebaseBearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'Firebase ID Token (JWT)',
          description: 'Obtain via Firebase Auth getIdToken() and send as Authorization: Bearer <token>.',
        },
        StripeWebhookSignature: {
          type: 'apiKey',
          in: 'header',
          name: 'Stripe-Signature',
          description: 'HMAC signature generated by Stripe webhooks over the raw request body.',
        },
      },
      schemas: {
        ApiError: {
          type: 'object',
          required: ['error'],
          properties: {
            code: { type: 'string' },
            error: { type: 'string' },
            details: { type: 'string' },
          },
        },
        OrganizationBilling: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            slug: { type: 'string' },
            planTier: { type: 'string', enum: ['starter', 'studio', 'enterprise'] },
            planName: { type: 'string' },
            billingInterval: { type: 'string', enum: ['monthly', 'annual'] },
            subscriptionStatus: {
              type: 'string',
              enum: ['trialing', 'active', 'past_due', 'canceled'],
            },
            seatLimit: { type: ['integer', 'null'] },
            activeQuotesLimit: { type: ['integer', 'null'] },
            trialEndsAt: { type: ['string', 'null'], format: 'date-time' },
            currentPeriodEnd: { type: ['string', 'null'], format: 'date-time' },
            cancelAtPeriodEnd: { type: 'boolean' },
            hasStripeCustomer: { type: 'boolean' },
            hasActiveSubscription: { type: 'boolean' },
          },
        },
        StripeSyncReport: {
          type: 'object',
          properties: {
            syncedAt: { type: 'string', format: 'date-time' },
            scope: { type: 'string', enum: ['current', 'all'] },
            summary: {
              type: 'object',
              properties: {
                total: { type: 'integer' },
                updated: { type: 'integer' },
                unchanged: { type: 'integer' },
                noStripeRecord: { type: 'integer' },
                errors: { type: 'integer' },
              },
            },
            organization: { $ref: '#/components/schemas/OrganizationBilling' },
            results: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  orgId: { type: 'string' },
                  orgName: { type: 'string' },
                  outcome: {
                    type: 'string',
                    enum: ['updated', 'unchanged', 'no_stripe_record', 'error'],
                  },
                  previousStatus: { type: 'string' },
                  currentStatus: { type: 'string' },
                  message: { type: 'string' },
                },
              },
            },
          },
        },
        JurisdictionalTaxResult: {
          type: 'object',
          properties: {
            zip: { type: 'string' },
            city: { type: 'string' },
            stateCode: { type: 'string' },
            stateName: { type: 'string' },
            stateRate: { type: 'number' },
            localRate: { type: 'number' },
            combinedRate: { type: 'number' },
            source: { type: 'string' },
          },
        },
        ApprovalTokenVerification: {
          type: 'object',
          properties: {
            validFormat: { type: 'boolean' },
            hmacVerified: { type: 'boolean' },
            expired: { type: 'boolean' },
            tokenHash: { type: 'string' },
            quoteId: { type: 'string' },
            orgId: { type: 'string' },
            expiresAt: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
    paths,
  };
}

function safeParseJson(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}
