import fs from 'fs';
import path from 'path';
import { eq, and } from 'drizzle-orm';
import { adminDb } from '../lib/firebase-admin.ts';
import { db, isPostgresConfigured } from '../db/index.ts';
import { organizations, organizationMembers, stripeWebhookEvents } from '../db/schema.ts';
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

interface LocalBillingStorePayload {
  orgs: Record<string, ServerOrgRecord>;
  members: Record<string, ServerOrgMemberRecord[]>;
  processedEvents: Record<string, string>;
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
      };
      return memoryStore;
    }
  } catch {
    // ignore corrupted temp store
  }
  memoryStore = { orgs: {}, members: {}, processedEvents: {} };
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

export async function isWebhookEventProcessed(eventId: string): Promise<boolean> {
  if (isPostgresConfigured()) {
    try {
      const rows = await db
        .select({ eventId: stripeWebhookEvents.eventId })
        .from(stripeWebhookEvents)
        .where(eq(stripeWebhookEvents.eventId, eventId))
        .limit(1);
      if (rows.length > 0) return true;
    } catch (err: any) {
      console.warn('[BillingStore] Postgres webhook check fallback:', err?.message || err);
    }
  }

  const store = loadLocalStore();
  return Boolean(store.processedEvents[eventId]);
}

export async function markWebhookEventProcessed(eventId: string): Promise<void> {
  if (isPostgresConfigured()) {
    try {
      await db
        .insert(stripeWebhookEvents)
        .values({ eventId })
        .onConflictDoNothing({ target: stripeWebhookEvents.eventId });
      return;
    } catch (err: any) {
      console.warn('[BillingStore] Postgres webhook mark fallback:', err?.message || err);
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

export async function getOrganizationRecord(orgId: string): Promise<ServerOrgRecord | null> {
  // 1. Check PostgreSQL if configured
  if (isPostgresConfigured()) {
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
      console.warn('[BillingStore] Postgres getOrganization fallback:', err?.message || err);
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

  if (isPostgresConfigured()) {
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
      console.warn('[BillingStore] Postgres upsertOrganization non-fatal:', err?.message || err);
    }
  }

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
          updatedAt: record.updatedAt,
        },
        { merge: true }
      );
  } catch {
    // Non-fatal on Starter Tier projects without IAM
  }

  return record;
}

export async function findOrganizationByStripeCustomer(
  stripeCustomerId: string
): Promise<ServerOrgRecord | null> {
  if (!stripeCustomerId) return null;

  if (isPostgresConfigured()) {
    try {
      const rows = await db
        .select()
        .from(organizations)
        .where(eq(organizations.stripeCustomerId, stripeCustomerId))
        .limit(1);
      if (rows[0]) {
        return await getOrganizationRecord(rows[0].id);
      }
    } catch {
      // ignore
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

  if (isPostgresConfigured()) {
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
      console.warn('[BillingStore] Postgres listAdminOrganizations fallback:', err?.message || err);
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

  if (isPostgresConfigured()) {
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
      console.warn('[BillingStore] Postgres upsertOrgMember non-fatal:', err?.message || err);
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
  if (isPostgresConfigured()) {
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
    } catch {
      // ignore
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
  if (isPostgresConfigured()) {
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
    } catch {
      // ignore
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
