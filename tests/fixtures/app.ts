import { createHash, randomUUID } from 'node:crypto';
import { dbSystem as db } from '@/core/db/system'; // fixtures run as the owner role (RLS enforce leg)

// CLONE-OWNED. The INV-01..04 harness seeds these rows in both fixture orgs, so it can drive
// actions whose inputs use ref('<model>') for the clone's own tables. Return { model: id } for
// one row of each model, owned by `org.orgId`. INV-29 (RLS enforce) calls it too, so every org-owned clone table has rows to scope. The template has no app tables, so it seeds none.
// optbook (work item 2.2): one synthetic row of each of the twelve optbook models (PendingSignup added in Phase 3b). Addresses are on example.com.
// Phase 3 (D-126): row ids are derived from (org, key, n), so the same org gets the same ids on every seed. The harness
// re-seeds before every call while the input it generated holds the ids of the first seed; with random ids an action's
// own-org call would name rows that no longer exist. Different orgs still get different ids.
function fixedId(orgId: string, key: 'a' | 'b', n: number): string {
  const h = createHash('sha256').update(`optbook-seed:${orgId}:${key}:${n}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-9${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export async function seedApp(org: { orgId: string; userId: string }, key: 'a' | 'b'): Promise<Record<string, string>> {
  const { orgId, userId } = org;
  const id = (n: number) => ({ id: fixedId(orgId, key, n) });
  const contact = await db.contact.create({ data: { ...id(1), orgId, displayName: `Seed ${key}` } });
  const identifier = await db.contactIdentifier.create({ data: { ...id(2), orgId, contactId: contact.id, channel: 'email', value: `seed-${key}-${orgId.slice(0, 8)}@example.com` } });
  const event = await db.consentEvent.create({
    data: {
      ...id(3),
      orgId,
      eventId: `seed-${key}-${randomUUID()}`,
      contactId: contact.id,
      type: 'OPT_IN',
      channel: 'email',
      purpose: 'newsletter',
      occurredAt: '2026-11-01T00:00:00Z',
      recordedAt: '2026-11-01T00:00:00Z',
      source: 'seed',
      method: 'form',
      evidenceRef: `seed/${key}`,
      actorKind: 'contact',
    },
  });
  const decision = await db.decisionRecord.create({
    data: {
      ...id(4),
      orgId,
      contactId: contact.id,
      at: '2026-11-02T00:00:00Z',
      inputs: { at: '2026-11-02T00:00:00Z', message: { channel: 'email', purpose: 'newsletter' }, recent_sends: [], tombstone_match: false },
      fingerprint: 'seed',
      outcome: 'deny',
      reasons: [],
      basis: { lawful_basis: null, opt_in_event_id: null, confirm_event_id: null },
    },
  });
  const send = await db.sendLog.create({ data: { ...id(5), orgId, contactId: contact.id, channel: 'email', purpose: 'newsletter', sentAt: '2026-11-02T00:00:00Z', decisionId: decision.id, adapter: 'seed' } });
  const evidence = await db.evidenceSnapshot.create({ data: { ...id(6), orgId, contactId: contact.id, evidenceRef: `seed/${key}`, body: { seed: key } } });
  const request = await db.erasureRequest.create({
    data: { ...id(7), orgId, contactId: randomUUID(), requestedAt: '2026-11-01T00:00:00Z', dueAt: '2026-12-01T00:00:00Z', ruleSetId: 'RS-STRICT', ruleSetVersion: 1 },
  });
  const task = await db.erasureTask.create({ data: { ...id(8), orgId, requestId: request.id, system: 'esp_mock', state: 'PENDING', attempts: 0, requeues: 0 } });
  const tombstone = await db.tombstone.create({ data: { ...id(9), orgId, hash: `seed-${key}`, channel: 'email', kid: 't1', requestId: request.id, status: 'active' } });
  const batch = await db.importBatch.create({
    data: { ...id(10), orgId, sourceLabel: 'seed', mapping: {}, importTime: '2026-11-01T00:00:00Z', ledgerFingerprint: 'seed', status: 'committed', summary: {}, createdById: userId },
  });
  const row = await db.importRow.create({ data: { ...id(11), orgId, batchId: batch.id, rowNumber: 1, outcome: 'REJECT', reason: 'UNKNOWN_STATUS', notes: [], drafts: [] } });
  const signup = await db.pendingSignup.create({
    data: { ...id(12), orgId, channel: 'email', purpose: 'newsletter', identifier: `signup-${key}-${orgId.slice(0, 8)}@example.com`, status: 'pending', createdAt: '2026-11-01T00:00:00Z', expiresAt: '2099-01-01T00:00:00Z' },
  });
  return {
    contact: contact.id,
    contactIdentifier: identifier.id,
    consentEvent: event.id,
    decisionRecord: decision.id,
    sendLog: send.id,
    evidenceSnapshot: evidence.id,
    erasureRequest: request.id,
    erasureTask: task.id,
    tombstone: tombstone.id,
    importBatch: batch.id,
    importRow: row.id,
    pendingSignup: signup.id,
  };
}

// CLONE-OWNED. The clone's models with no orgId column, i.e. outside tenancy and RLS on purpose (INV-42, v1.7.0). Name
// each one with a comment saying why; a model without orgId that is not here (or in core's list) fails INV-42.
export const GLOBAL_MODELS: readonly string[] = [];
