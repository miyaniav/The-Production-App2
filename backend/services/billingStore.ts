import fs from 'fs';
import path from 'path';
import { EventEmitter } from 'events';
import { eq, and, desc, gte, sql } from 'drizzle-orm';
import { adminDb } from '../lib/firebase-admin.ts';
import { db, isPostgresConfigured } from '../db/index.ts';
import {
  organizations,
  organizationMembers,
  stripeWebhookEvents,
  stripeWebhookLogs,
} from '../db/schema.ts';
import {
  BillingInterval,
  PlanTier,
  SAAS_PLANS,
  SubscriptionStatus,
  TRIAL_PERIOD_DAYS,
  getPlanDefinition,
} from '../../src/config/plans.ts';
import type { UserRole } from '../../src/types/roles.ts';

export interface ServerOrgRecord {
  id: string;
  name: string;
  slug: string;
  ownerUid: string;
  planTier: PlanTier;
  billingInterval: BillingInterval;
  subscriptionStatus: SubscriptionStatus;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  seatLimit: number | null;
  activeQuotesLimit: number | null;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ServerOrgMemberRecord {
  id: string;
  orgId: string;
  uid?: string | null;
  email: string;
  displayName?: string | null;
  role: UserRole;
  status: 'Active' | 'Invited' | 'Suspended';
  inviteCode?: string | null;
  createdAt: string;
}

export type WebhookEventLogStatus = 'processed' | 'failed' | 'deduplicated';

export interface WebhookEventLogEntry {
  id: string;
  eventId: string | null;
  eventType: string;
  status: WebhookEventLogStatus;
  orgId: string | null;
  subscriptionStatus: string | null;
  httpStatus: number;
  latencyMs: number;
  errorMessage: string | null;
  endpointPath: string;
  createdAt: string;
}

export interface WebhookHourlyBucket {
  hourIso: string;
  hourLabel: string;
  processed: number;
  failed: number;
  deduplicated: number;
  total: number;
}

export interface WebhookEventTypeSummary {
  eventType: string;
  processed: number;
  failed: number;
  deduplicated: number;
  total: number;
}

export interface WebhookHealthMetrics {
  windowHours: 24;
  generatedAt: string;
  stripeConfigured: boolean;
  webhookSecretConfigured: boolean;
  healthState: 'healthy' | 'degraded' | 'failing' | 'idle';
  processed24h: number;
  failed24h: number;
  deduplicated24h: number;
  total24h: number;
  successRate24h: number | null;
  avgLatencyMs24h: number;
  lastEventAt: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastErrorMessage: string | null;
  hourlyBuckets24h: WebhookHourlyBucket[];
  eventTypeBreakdown24h: WebhookEventTypeSummary[];
  recentEvents: WebhookEventLogEntry[];
}

export const webhookTelemetryEmitter = new EventEmitter();
webhookTelemetryEmitter.setMaxListeners(100);

interface LocalBillingStorePayload {
  orgs: Record<string, ServerOrgRecord>;
  members: Record<string, ServerOrgMemberRecord[]>;
  processedEvents: Record<string, string>;
  webhookLogs: WebhookEventLogEntry[];
}

const LOCAL_STORE_PATH =
  process.env.BILLING_STORE_PATH || path.join('/tmp', 'stagegrid_billing_store.json');

let memoryStore: LocalBillingStorePayload | null = null;

function loadLocalStore(): LocalBillingStorePayload {
  if (memoryStore) return memoryStore;
  try {
    if (fs.existsSync(LOCAL_STORE_PATH)) {
      const raw = fs.readFileSync(LOCAL_STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      memoryStore = {
        orgs: parsed?.orgs || {},
        members: parsed?.members || {},
        processedEvents: parsed?.processedEvents || {},
        webhookLogs: Array.isArray(parsed?.webhookLogs) ? parsed.webhookLogs : [],
      };
      return memoryStore;
    }
  } catch {
    // ignore corrupted temp store
  }
  memoryStore = { orgs: {}, members: {}, processedEvents: {}, webhookLogs: [] };
  return memoryStore;
}

function saveLocalStore(store: LocalBillingStorePayload) {
  memoryStore = store;
  try {
    fs.writeFileSync(LOCAL_STORE_PATH, JSON.stringify(store), 'utf8');
  } catch {
    // non-fatal if filesystem is read-only
  }
}

function defaultTrialEndIso(): string {
  return new Date(Date.now() + TRIAL_PERIOD_DAYS * 86400 * 1000).toISOString();
}

let billingSchemaReady = false;
let billingSchemaPromise: Promise<boolean> | null = null;
let postgresBackoffUntil = 0;
let loggedPostgresFallback = false;

function handlePostgresBillingError(context: string, err: any) {
  postgresBackoffUntil = Date.now() + 60_000;
  billingSchemaReady = false;
  if (!loggedPostgresFallback) {
    loggedPostgresFallback = true;
    const msg = String(err?.cause?.message || err?.message || err || 'unavailable').split('\n')[0];
    console.info(`[BillingStore] Postgres ${context} unavailable (${msg}); using Firestore/local store.`);
  }
}

async function ensurePostgresBillingReady(): Promise<boolean> {
  if (!isPostgresConfigured()) return false;
  if (Date.now() < postgresBackoffUntil) return false;
  if (billingSchemaReady) return true;
  if (billingSchemaPromise) return billingSchemaPromise;

  billingSchemaPromise = (async () => {
    try {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "organizations" (
          "id" text PRIMARY KEY NOT NULL,
          "name" text NOT NULL,
          "slug" text NOT NULL,
          "owner_uid" text NOT NULL,
          "plan_tier" text DEFAULT 'starter' NOT NULL,
          "billing_interval" text DEFAULT 'monthly' NOT NULL,
          "subscription_status" text DEFAULT 'trialing' NOT NULL,
          "stripe_customer_id" text,
          "stripe_subscription_id" text,
          "seat_limit" integer,
          "active_quotes_limit" integer,
          "trial_ends_at" text,
          "current_period_end" text,
          "cancel_at_period_end" boolean DEFAULT false NOT NULL,
          "created_at" timestamp DEFAULT now(),
          "updated_at" timestamp DEFAULT now()
        );
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "organization_members" (
          "id" text PRIMARY KEY NOT NULL,
          "org_id" text NOT NULL,
          "uid" text,
          "email" text NOT NULL,
          "display_name" text,
          "role" text DEFAULT 'Technician' NOT NULL,
          "status" text DEFAULT 'Active' NOT NULL,
          "invite_code" text,
          "created_at" timestamp DEFAULT now()
        );
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "stripe_webhook_events" (
          "event_id" text PRIMARY KEY NOT NULL,
          "processed_at" timestamp DEFAULT now() NOT NULL
        );
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "stripe_webhook_logs" (
          "id" text PRIMARY KEY NOT NULL,
          "event_id" text,
          "event_type" text NOT NULL,
          "status" text NOT NULL,
          "org_id" text,
          "subscription_status" text,
          "http_status" integer DEFAULT 200 NOT NULL,
          "latency_ms" integer DEFAULT 0 NOT NULL,
          "error_message" text,
          "endpoint_path" text,
          "created_at" timestamp DEFAULT now() NOT NULL
        );
      `);
      billingSchemaReady = true;
      loggedPostgresFallback = false;
      return true;
    } catch (err: any) {
      handlePostgresBillingError('schema init', err);
      return false;
    } finally {
      billingSchemaPromise = null;
    }
  })();

  return billingSchemaPromise;
}

export async function isWebhookEventProcessed(eventId: string): Promise<boolean> {
  if (await ensurePostgresBillingReady()) {
    try {
      const rows = await db
        .select({ eventId: stripeWebhookEvents.eventId })
        .from(stripeWebhookEvents)
        .where(eq(stripeWebhookEvents.eventId, eventId))
        .limit(1);
      if (rows.length > 0) return true;
    } catch (err: any) {
      handlePostgresBillingError('webhook check', err);
    }
  }

  const store = loadLocalStore();
  return Boolean(store.processedEvents[eventId]);
}

export async function markWebhookEventProcessed(eventId: string): Promise<void> {
  if (await ensurePostgresBillingReady()) {
    try {
      await db
        .insert(stripeWebhookEvents)
        .values({ eventId })
        .onConflictDoNothing({ target: stripeWebhookEvents.eventId });
      return;
    } catch (err: any) {
      handlePostgresBillingError('webhook mark', err);
    }
  }

  const store = loadLocalStore();
  store.processedEvents[eventId] = new Date().toISOString();
  // Cap retained processed IDs to 1000
  const keys = Object.keys(store.processedEvents);
  if (keys.length > 1000) {
    delete store.processedEvents[keys[0]];
  }
  saveLocalStore(store);
}

const WEBHOOK_LOG_RETENTION_MS = 48 * 3600 * 1000;

export async function recordWebhookEventLog(input: {
  eventId?: string | null;
  eventType: string;
  status: WebhookEventLogStatus;
  orgId?: string | null;
  subscriptionStatus?: string | null;
  httpStatus: number;
  latencyMs: number;
  errorMessage?: string | null;
  endpointPath?: string | null;
}): Promise<WebhookEventLogEntry> {
  const now = new Date();
  const entry: WebhookEventLogEntry = {
    id: `whlog_${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`,
    eventId: input.eventId || null,
    eventType: input.eventType || 'unknown',
    status: input.status,
    orgId: input.orgId || null,
    subscriptionStatus: input.subscriptionStatus || null,
    httpStatus: Number.isFinite(input.httpStatus) ? Math.round(input.httpStatus) : 200,
    latencyMs: Math.max(0, Math.round(Number.isFinite(input.latencyMs) ? input.latencyMs : 0)),
    errorMessage: input.errorMessage ? String(input.errorMessage).slice(0, 500) : null,
    endpointPath: input.endpointPath || '/api/billing/webhook',
    createdAt: now.toISOString(),
  };

  // Always update local fast cache/file so UI telemetry responds immediately
  const store = loadLocalStore();
  const cutoffMs = Date.now() - WEBHOOK_LOG_RETENTION_MS;
  store.webhookLogs = [
    entry,
    ...(store.webhookLogs || []).filter((item) => {
      const ts = new Date(item.createdAt).getTime();
      return Number.isFinite(ts) && ts >= cutoffMs;
    }),
  ].slice(0, 500);
  saveLocalStore(store);

  if (await ensurePostgresBillingReady()) {
    try {
      await db.insert(stripeWebhookLogs).values({
        id: entry.id,
        eventId: entry.eventId,
        eventType: entry.eventType,
        status: entry.status,
        orgId: entry.orgId,
        subscriptionStatus: entry.subscriptionStatus,
        httpStatus: entry.httpStatus,
        latencyMs: entry.latencyMs,
        errorMessage: entry.errorMessage,
        endpointPath: entry.endpointPath,
        createdAt: now,
      });
    } catch (err: any) {
      handlePostgresBillingError('webhook log insert', err);
    }
  }

  webhookTelemetryEmitter.emit('update', { orgId: entry.orgId, entry });
  return entry;
}

export async function getWebhookHealthMetrics24h(options?: {
  orgId?: string | null;
  stripeConfigured?: boolean;
  webhookSecretConfigured?: boolean;
}): Promise<WebhookHealthMetrics> {
  const now = new Date();
  const nowMs = now.getTime();
  const windowCutoffMs = nowMs - 24 * 3600 * 1000;
  const windowCutoffDate = new Date(windowCutoffMs);

  let logs: WebhookEventLogEntry[] = [];
  let loadedFromPostgres = false;

  if (await ensurePostgresBillingReady()) {
    try {
      const rows = await db
        .select()
        .from(stripeWebhookLogs)
        .where(gte(stripeWebhookLogs.createdAt, windowCutoffDate))
        .orderBy(desc(stripeWebhookLogs.createdAt))
        .limit(1000);

      logs = rows.map((r) => ({
        id: r.id,
        eventId: r.eventId || null,
        eventType: r.eventType,
        status: (r.status as WebhookEventLogStatus) || 'processed',
        orgId: r.orgId || null,
        subscriptionStatus: r.subscriptionStatus || null,
        httpStatus: r.httpStatus ?? 200,
        latencyMs: r.latencyMs ?? 0,
        errorMessage: r.errorMessage || null,
        endpointPath: r.endpointPath || '/api/billing/webhook',
        createdAt: r.createdAt?.toISOString() || now.toISOString(),
      }));
      loadedFromPostgres = true;
    } catch (err: any) {
      handlePostgresBillingError('webhook metrics query', err);
    }
  }

  if (!loadedFromPostgres) {
    const store = loadLocalStore();
    logs = (store.webhookLogs || [])
      .filter((item) => {
        const ts = new Date(item.createdAt).getTime();
        return Number.isFinite(ts) && ts >= windowCutoffMs;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  // Scope to workspace events plus unassigned infrastructure/signature failures (orgId === null)
  // so admins always see invalid-signature attacks or misconfigured deliveries alongside org updates.
  const targetOrgId = options?.orgId || null;
  const scopedLogs = targetOrgId
    ? logs.filter((entry) => entry.orgId === targetOrgId || entry.orgId === null)
    : logs;

  // Build 24 continuous hourly buckets ending at the current UTC hour
  const currentHourDate = new Date(now);
  currentHourDate.setUTCMinutes(0, 0, 0);
  const currentHourStartMs = currentHourDate.getTime();
  const hourlyMap = new Map<string, WebhookHourlyBucket>();
  const hourlyList: WebhookHourlyBucket[] = [];

  for (let i = 23; i >= 0; i--) {
    const bucketDate = new Date(currentHourStartMs - i * 3600 * 1000);
    const hourIso = bucketDate.toISOString().slice(0, 13) + ':00:00.000Z';
    const hourNum = bucketDate.getUTCHours().toString().padStart(2, '0');
    const bucket: WebhookHourlyBucket = {
      hourIso,
      hourLabel: `${hourNum}:00`,
      processed: 0,
      failed: 0,
      deduplicated: 0,
      total: 0,
    };
    hourlyMap.set(hourIso, bucket);
    hourlyList.push(bucket);
  }

  let processed24h = 0;
  let failed24h = 0;
  let deduplicated24h = 0;
  let latencySum = 0;
  let latencyCount = 0;
  let lastEventAt: string | null = scopedLogs[0]?.createdAt || null;
  let lastSuccessAt: string | null = null;
  let lastFailureAt: string | null = null;
  let lastErrorMessage: string | null = null;

  const eventTypeMap = new Map<string, WebhookEventTypeSummary>();

  for (const entry of scopedLogs) {
    if (entry.status === 'processed') {
      processed24h += 1;
      if (!lastSuccessAt) lastSuccessAt = entry.createdAt;
    } else if (entry.status === 'failed') {
      failed24h += 1;
      if (!lastFailureAt) {
        lastFailureAt = entry.createdAt;
        lastErrorMessage = entry.errorMessage || `HTTP ${entry.httpStatus}`;
      }
    } else if (entry.status === 'deduplicated') {
      deduplicated24h += 1;
    }

    if (Number.isFinite(entry.latencyMs) && entry.latencyMs >= 0) {
      latencySum += entry.latencyMs;
      latencyCount += 1;
    }

    const entryDate = new Date(entry.createdAt);
    if (!Number.isNaN(entryDate.getTime())) {
      const hourIso = entryDate.toISOString().slice(0, 13) + ':00:00.000Z';
      const bucket = hourlyMap.get(hourIso);
      if (bucket) {
        bucket[entry.status] += 1;
        bucket.total += 1;
      }
    }

    const existingType = eventTypeMap.get(entry.eventType) || {
      eventType: entry.eventType,
      processed: 0,
      failed: 0,
      deduplicated: 0,
      total: 0,
    };
    existingType[entry.status] += 1;
    existingType.total += 1;
    eventTypeMap.set(entry.eventType, existingType);
  }

  const total24h = scopedLogs.length;
  const authoritativeAttempts = processed24h + failed24h;
  const successRate24h =
    authoritativeAttempts > 0
      ? Number(((processed24h / authoritativeAttempts) * 100).toFixed(1))
      : null;
  const avgLatencyMs24h = latencyCount > 0 ? Math.round(latencySum / latencyCount) : 0;

  let healthState: WebhookHealthMetrics['healthState'] = 'idle';
  if (total24h === 0) {
    healthState = 'idle';
  } else if (failed24h === 0) {
    healthState = 'healthy';
  } else if (successRate24h !== null && successRate24h < 70) {
    healthState = 'failing';
  } else {
    healthState = 'degraded';
  }

  const eventTypeBreakdown24h = Array.from(eventTypeMap.values()).sort(
    (a, b) => b.total - a.total
  );

  return {
    windowHours: 24,
    generatedAt: now.toISOString(),
    stripeConfigured: Boolean(options?.stripeConfigured),
    webhookSecretConfigured: Boolean(options?.webhookSecretConfigured),
    healthState,
    processed24h,
    failed24h,
    deduplicated24h,
    total24h,
    successRate24h,
    avgLatencyMs24h,
    lastEventAt,
    lastSuccessAt,
    lastFailureAt,
    lastErrorMessage,
    hourlyBuckets24h: hourlyList,
    eventTypeBreakdown24h,
    recentEvents: scopedLogs.slice(0, 15),
  };
}

export async function getOrganizationRecord(orgId: string): Promise<ServerOrgRecord | null> {
  // 1. Check PostgreSQL if configured
  if (await ensurePostgresBillingReady()) {
    try {
      const rows = await db
        .select()
        .from(organizations)
        .where(eq(organizations.id, orgId))
        .limit(1);
      if (rows[0]) {
        const r = rows[0];
        return {
          id: r.id,
          name: r.name,
          slug: r.slug,
          ownerUid: r.ownerUid,
          planTier: (r.planTier as PlanTier) || 'starter',
          billingInterval: (r.billingInterval as BillingInterval) || 'monthly',
          subscriptionStatus: (r.subscriptionStatus as SubscriptionStatus) || 'trialing',
          stripeCustomerId: r.stripeCustomerId,
          stripeSubscriptionId: r.stripeSubscriptionId,
          seatLimit: r.seatLimit ?? null,
          activeQuotesLimit: r.activeQuotesLimit ?? null,
          trialEndsAt: r.trialEndsAt || null,
          currentPeriodEnd: r.currentPeriodEnd || null,
          cancelAtPeriodEnd: Boolean(r.cancelAtPeriodEnd),
          createdAt: r.createdAt?.toISOString() || new Date().toISOString(),
          updatedAt: r.updatedAt?.toISOString() || new Date().toISOString(),
        };
      }
    } catch (err: any) {
      handlePostgresBillingError('getOrganization', err);
    }
  }

  // 2. Check Admin Firestore (when IAM allows)
  try {
    const snap = await adminDb.collection('organizations').doc(orgId).get();
    if (snap.exists) {
      const d = snap.data() || {};
      const plan = getPlanDefinition(d.planTier);
      return {
        id: orgId,
        name: String(d.name || 'AV Workspace'),
        slug: String(d.slug || orgId),
        ownerUid: String(d.ownerUid || ''),
        planTier: plan.tier,
        billingInterval: d.billingInterval === 'annual' ? 'annual' : 'monthly',
        subscriptionStatus: (d.subscriptionStatus as SubscriptionStatus) || 'trialing',
        stripeCustomerId: d.stripeCustomerId || null,
        stripeSubscriptionId: d.stripeSubscriptionId || null,
        seatLimit: d.seatLimit !== undefined ? d.seatLimit : plan.seatLimit,
        activeQuotesLimit:
          d.activeQuotesLimit !== undefined ? d.activeQuotesLimit : plan.activeQuotesLimit,
        trialEndsAt: d.trialEndsAt || null,
        currentPeriodEnd: d.currentPeriodEnd || null,
        cancelAtPeriodEnd: Boolean(d.cancelAtPeriodEnd),
        createdAt: String(d.createdAt || new Date().toISOString()),
        updatedAt: String(d.updatedAt || new Date().toISOString()),
      };
    }
  } catch {
    // Expected on Starter Tier projects without IAM — fallback to local store
  }

  // 3. Fallback local store
  const store = loadLocalStore();
  return store.orgs[orgId] || null;
}

export async function upsertOrganizationRecord(record: ServerOrgRecord): Promise<ServerOrgRecord> {
  const store = loadLocalStore();
  store.orgs[record.id] = record;
  saveLocalStore(store);

  if (await ensurePostgresBillingReady()) {
    try {
      await db
        .insert(organizations)
        .values({
          id: record.id,
          name: record.name,
          slug: record.slug,
          ownerUid: record.ownerUid,
          planTier: record.planTier,
          billingInterval: record.billingInterval,
          subscriptionStatus: record.subscriptionStatus,
          stripeCustomerId: record.stripeCustomerId || null,
          stripeSubscriptionId: record.stripeSubscriptionId || null,
          seatLimit: record.seatLimit,
          activeQuotesLimit: record.activeQuotesLimit,
          trialEndsAt: record.trialEndsAt,
          currentPeriodEnd: record.currentPeriodEnd,
          cancelAtPeriodEnd: record.cancelAtPeriodEnd,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: organizations.id,
          set: {
            name: record.name,
            slug: record.slug,
            planTier: record.planTier,
            billingInterval: record.billingInterval,
            subscriptionStatus: record.subscriptionStatus,
            stripeCustomerId: record.stripeCustomerId || null,
            stripeSubscriptionId: record.stripeSubscriptionId || null,
            seatLimit: record.seatLimit,
            activeQuotesLimit: record.activeQuotesLimit,
            trialEndsAt: record.trialEndsAt,
            currentPeriodEnd: record.currentPeriodEnd,
            cancelAtPeriodEnd: record.cancelAtPeriodEnd,
            updatedAt: new Date(),
          },
        });
    } catch (err: any) {
      handlePostgresBillingError('upsertOrganization', err);
    }
  }

  await writeOrgSubscriptionToFirestore(record);

  return record;
}

export async function writeOrgSubscriptionToFirestore(
  record: ServerOrgRecord
): Promise<{ synced: boolean; error?: string }> {
  try {
    await adminDb
      .collection('organizations')
      .doc(record.id)
      .set(
        {
          id: record.id,
          name: record.name,
          slug: record.slug,
          ownerUid: record.ownerUid,
          planTier: record.planTier,
          billingInterval: record.billingInterval,
          subscriptionStatus: record.subscriptionStatus,
          stripeCustomerId: record.stripeCustomerId || null,
          stripeSubscriptionId: record.stripeSubscriptionId || null,
          seatLimit: record.seatLimit,
          activeQuotesLimit: record.activeQuotesLimit,
          trialEndsAt: record.trialEndsAt,
          currentPeriodEnd: record.currentPeriodEnd,
          cancelAtPeriodEnd: record.cancelAtPeriodEnd,
          createdAt: record.createdAt,
          updatedAt: record.updatedAt,
        },
        { merge: true }
      );
    await adminDb
      .collection('organizations')
      .doc(record.id)
      .collection('billing')
      .doc('subscription')
      .set(
        {
          planTier: record.planTier,
          billingInterval: record.billingInterval,
          subscriptionStatus: record.subscriptionStatus,
          seatLimit: record.seatLimit,
          activeQuotesLimit: record.activeQuotesLimit,
          trialEndsAt: record.trialEndsAt,
          currentPeriodEnd: record.currentPeriodEnd,
          cancelAtPeriodEnd: record.cancelAtPeriodEnd,
          hasStripeCustomer: Boolean(record.stripeCustomerId),
          hasActiveSubscription:
            Boolean(record.stripeSubscriptionId) && record.subscriptionStatus !== 'canceled',
          updatedAt: record.updatedAt,
        },
        { merge: true }
      );
    return { synced: true };
  } catch (err: any) {
    const message = String(err?.message || err || 'Firestore sync failed');
    const isPermissionDenied =
      err?.code === 7 || message.includes('PERMISSION_DENIED') || message.includes('Could not load the default credentials');
    if (!isPermissionDenied) {
      console.warn('[BillingStore] Firestore billing sync warning:', message);
    }
    return { synced: false, error: message };
  }
}

export async function findOrganizationByStripeCustomer(
  stripeCustomerId: string
): Promise<ServerOrgRecord | null> {
  if (!stripeCustomerId) return null;

  if (await ensurePostgresBillingReady()) {
    try {
      const rows = await db
        .select()
        .from(organizations)
        .where(eq(organizations.stripeCustomerId, stripeCustomerId))
        .limit(1);
      if (rows[0]) {
        return await getOrganizationRecord(rows[0].id);
      }
    } catch (err: any) {
      handlePostgresBillingError('findOrganizationByStripeCustomer', err);
    }
  }

  try {
    const snap = await adminDb
      .collection('organizations')
      .where('stripeCustomerId', '==', stripeCustomerId)
      .limit(1)
      .get();
    if (!snap.empty) {
      return await getOrganizationRecord(snap.docs[0].id);
    }
  } catch {
    // ignore on Starter Tier
  }

  const store = loadLocalStore();
  return (
    Object.values(store.orgs).find((o) => o.stripeCustomerId === stripeCustomerId) || null
  );
}

export async function listAdminOrganizationsForUid(uid: string): Promise<ServerOrgRecord[]> {
  if (!uid) return [];
  const orgIds = new Set<string>();

  if (await ensurePostgresBillingReady()) {
    try {
      const [ownedRows, adminMemberRows] = await Promise.all([
        db
          .select({ id: organizations.id })
          .from(organizations)
          .where(eq(organizations.ownerUid, uid)),
        db
          .select({ orgId: organizationMembers.orgId })
          .from(organizationMembers)
          .where(
            and(
              eq(organizationMembers.uid, uid),
              eq(organizationMembers.role, 'Admin'),
              eq(organizationMembers.status, 'Active')
            )
          ),
      ]);
      for (const r of ownedRows) orgIds.add(r.id);
      for (const m of adminMemberRows) orgIds.add(m.orgId);
    } catch (err: any) {
      handlePostgresBillingError('listAdminOrganizations', err);
    }
  }

  try {
    const snap = await adminDb
      .collection('organizations')
      .where('ownerUid', '==', uid)
      .limit(50)
      .get();
    for (const docSnap of snap.docs) {
      orgIds.add(docSnap.id);
    }
  } catch {
    // Non-fatal on Starter Tier projects without IAM
  }

  const store = loadLocalStore();
  for (const org of Object.values(store.orgs)) {
    if (org.ownerUid === uid) {
      orgIds.add(org.id);
    }
  }
  for (const [orgId, members] of Object.entries(store.members)) {
    if (members.some((m) => m.uid === uid && m.role === 'Admin' && m.status === 'Active')) {
      orgIds.add(orgId);
    }
  }

  const records = await Promise.all(Array.from(orgIds).map((id) => getOrganizationRecord(id)));
  return records.filter((r): r is ServerOrgRecord => r !== null);
}

export async function upsertOrgMemberRecord(
  member: ServerOrgMemberRecord
): Promise<ServerOrgMemberRecord> {
  const store = loadLocalStore();
  const list = store.members[member.orgId] || [];
  const idx = list.findIndex((m) => m.id === member.id || (member.uid && m.uid === member.uid));
  if (idx >= 0) {
    list[idx] = member;
  } else {
    list.push(member);
  }
  store.members[member.orgId] = list;
  saveLocalStore(store);

  if (await ensurePostgresBillingReady()) {
    try {
      await db
        .insert(organizationMembers)
        .values({
          id: member.id,
          orgId: member.orgId,
          uid: member.uid || null,
          email: member.email.toLowerCase(),
          displayName: member.displayName || null,
          role: member.role,
          status: member.status,
          inviteCode: member.inviteCode || null,
        })
        .onConflictDoUpdate({
          target: organizationMembers.id,
          set: {
            uid: member.uid || null,
            email: member.email.toLowerCase(),
            displayName: member.displayName || null,
            role: member.role,
            status: member.status,
            inviteCode: member.inviteCode || null,
          },
        });
    } catch (err: any) {
      handlePostgresBillingError('upsertOrgMember', err);
    }
  }

  if (member.uid) {
    try {
      await adminDb
        .collection('organizations')
        .doc(member.orgId)
        .collection('members')
        .doc(member.uid)
        .set(
          {
            uid: member.uid,
            email: member.email.toLowerCase(),
            displayName: member.displayName || member.email.split('@')[0],
            role: member.role,
            status: member.status,
            createdAt: member.createdAt,
          },
          { merge: true }
        );
    } catch {
      // Non-fatal on Starter Tier
    }
  }

  return member;
}

export async function getOrgMembers(orgId: string): Promise<ServerOrgMemberRecord[]> {
  if (await ensurePostgresBillingReady()) {
    try {
      const rows = await db
        .select()
        .from(organizationMembers)
        .where(eq(organizationMembers.orgId, orgId));
      if (rows.length > 0) {
        return rows.map((r) => ({
          id: r.id,
          orgId: r.orgId,
          uid: r.uid,
          email: r.email,
          displayName: r.displayName,
          role: (r.role as UserRole) || 'Technician',
          status: (r.status as ServerOrgMemberRecord['status']) || 'Active',
          inviteCode: r.inviteCode,
          createdAt: r.createdAt?.toISOString() || new Date().toISOString(),
        }));
      }
    } catch (err: any) {
      handlePostgresBillingError('getOrgMembers', err);
    }
  }

  try {
    const snap = await adminDb
      .collection('organizations')
      .doc(orgId)
      .collection('members')
      .get();
    if (!snap.empty) {
      return snap.docs.map((d) => {
        const data = d.data() || {};
        return {
          id: `${orgId}:${d.id}`,
          orgId,
          uid: data.uid || d.id,
          email: String(data.email || ''),
          displayName: data.displayName || null,
          role: (data.role as UserRole) || 'Technician',
          status: (data.status as ServerOrgMemberRecord['status']) || 'Active',
          createdAt: String(data.createdAt || new Date().toISOString()),
        };
      });
    }
  } catch {
    // Non-fatal on Starter Tier
  }

  const store = loadLocalStore();
  return store.members[orgId] || [];
}

export async function getOrgMemberByUid(
  orgId: string,
  uid: string
): Promise<ServerOrgMemberRecord | null> {
  if (await ensurePostgresBillingReady()) {
    try {
      const rows = await db
        .select()
        .from(organizationMembers)
        .where(and(eq(organizationMembers.orgId, orgId), eq(organizationMembers.uid, uid)))
        .limit(1);
      if (rows[0]) {
        const r = rows[0];
        return {
          id: r.id,
          orgId: r.orgId,
          uid: r.uid,
          email: r.email,
          displayName: r.displayName,
          role: (r.role as UserRole) || 'Technician',
          status: (r.status as ServerOrgMemberRecord['status']) || 'Active',
          inviteCode: r.inviteCode,
          createdAt: r.createdAt?.toISOString() || new Date().toISOString(),
        };
      }
    } catch (err: any) {
      handlePostgresBillingError('getOrgMemberByUid', err);
    }
  }

  try {
    const snap = await adminDb
      .collection('organizations')
      .doc(orgId)
      .collection('members')
      .doc(uid)
      .get();
    if (snap.exists) {
      const data = snap.data() || {};
      return {
        id: `${orgId}:${uid}`,
        orgId,
        uid,
        email: String(data.email || ''),
        displayName: data.displayName || null,
        role: (data.role as UserRole) || 'Technician',
        status: (data.status as ServerOrgMemberRecord['status']) || 'Active',
        createdAt: String(data.createdAt || new Date().toISOString()),
      };
    }
  } catch {
    // Non-fatal on Starter Tier
  }

  const store = loadLocalStore();
  const list = store.members[orgId] || [];
  return list.find((m) => m.uid === uid) || null;
}

export function createInitialOrgRecord(params: {
  id: string;
  name: string;
  slug: string;
  ownerUid: string;
  planTier?: PlanTier;
  billingInterval?: BillingInterval;
}): ServerOrgRecord {
  const tier = params.planTier && params.planTier in SAAS_PLANS ? params.planTier : 'starter';
  const plan = SAAS_PLANS[tier];
  const nowIso = new Date().toISOString();
  return {
    id: params.id,
    name: params.name,
    slug: params.slug,
    ownerUid: params.ownerUid,
    planTier: tier,
    billingInterval: params.billingInterval === 'annual' ? 'annual' : 'monthly',
    subscriptionStatus: 'trialing',
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    seatLimit: plan.seatLimit,
    activeQuotesLimit: plan.activeQuotesLimit,
    trialEndsAt: defaultTrialEndIso(),
    currentPeriodEnd: defaultTrialEndIso(),
    cancelAtPeriodEnd: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}
