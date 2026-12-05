import { randomUUID } from 'node:crypto';
import { dbSystem as db } from '@/core/db/system'; // fixtures run as the owner role (RLS enforce leg)

// CLONE-OWNED. The INV-01..04 harness seeds these rows in both fixture orgs, so it can drive
// actions whose inputs use ref('<model>') for the clone's own tables. Return { model: id } for
// one row of each model, owned by `org.orgId`. INV-29 (RLS enforce) calls it too, so every org-owned clone table has rows to scope. The template has no app tables, so it seeds none.
// optbook (work item 2.2): one synthetic row of each of the eleven optbook models. Addresses are on example.com.
export async function seedApp(org: { orgId: string; userId: string }, key: 'a' | 'b'): Promise<Record<string, string>> {
  const { orgId, userId } = org;
  const contact = await db.contact.create({ data: { orgId, displayName: `Seed ${key}` } });
  const identifier = await db.contactIdentifier.create({ data: { orgId, contactId: contact.id, channel: 'email', value: `seed-${key}-${orgId.slice(0, 8)}@example.com` } });
  const event = await db.consentEvent.create({
    data: {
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
  const send = await db.sendLog.create({ data: { orgId, contactId: contact.id, channel: 'email', purpose: 'newsletter', sentAt: '2026-11-02T00:00:00Z', decisionId: decision.id, adapter: 'seed' } });
  const evidence = await db.evidenceSnapshot.create({ data: { orgId, contactId: contact.id, evidenceRef: `seed/${key}`, body: { seed: key } } });
  const request = await db.erasureRequest.create({
    data: { orgId, contactId: randomUUID(), requestedAt: '2026-11-01T00:00:00Z', dueAt: '2026-12-01T00:00:00Z', ruleSetId: 'RS-STRICT', ruleSetVersion: 1 },
  });
  const task = await db.erasureTask.create({ data: { orgId, requestId: request.id, system: 'esp_mock', state: 'PENDING', attempts: 0, requeues: 0 } });
  const tombstone = await db.tombstone.create({ data: { orgId, hash: `seed-${key}`, channel: 'email', kid: 't1', requestId: request.id, status: 'active' } });
  const batch = await db.importBatch.create({
    data: { orgId, sourceLabel: 'seed', mapping: {}, importTime: '2026-11-01T00:00:00Z', ledgerFingerprint: 'seed', status: 'committed', summary: {}, createdById: userId },
  });
  const row = await db.importRow.create({ data: { orgId, batchId: batch.id, rowNumber: 1, outcome: 'REJECT', reason: 'UNKNOWN_STATUS', notes: [], drafts: [] } });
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
  };
}

// CLONE-OWNED. The clone's models with no orgId column, i.e. outside tenancy and RLS on purpose (INV-42, v1.7.0). Name
// each one with a comment saying why; a model without orgId that is not here (or in core's list) fails INV-42.
export const GLOBAL_MODELS: readonly string[] = [];
