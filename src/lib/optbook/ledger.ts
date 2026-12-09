// Append and read the consent ledger (work item 2.5, PRD §5a). Each service call is one withOrg transaction that also
// filters by orgId explicitly (with RLS off, withOrg scopes nothing). recorded_at is set here, never by the caller
// (D-074); event ids are random uuids (D-060); state is always a replay, never stored (D-062, L-3).
import { randomUUID } from 'node:crypto';
import { audit, type AuditTarget } from '@/core/audit';
import { withOrg, type Tx } from '@/core/db/rls';
import { checkAppend, replay, type ContactState } from '@/lib/consent/ledger';
import type { ConsentEvent, EventDraft, EventError } from '@/lib/consent/schema';
import { addSeconds, toEpoch } from '@/lib/consent/time';
import type { Prisma } from '@/generated/prisma/client';
import { OPTBOOK } from './config';
import { lockContacts } from './lock';
import { eventFromRow, eventToRow } from './repo';

export type Ctx = { orgId: string };

/** An org-scoped audit row written inside withOrg, as the v1.7.0 AuditEvent insert policy requires under RLS (D-156). */
export function orgAudit(actor: { orgId: string; userId: string | null }, action: string, target: AuditTarget = {}) {
  return withOrg(actor, (tx) => audit(actor, action, target, tx), { atomic: false });
}
export type Fail<E extends string> = { ok: false; error: E };
export type ServiceCode = 'UNKNOWN_CONTACT' | 'IDENTIFIER_IN_USE' | 'UNKNOWN_BATCH' | 'BATCH_NOT_PREVIEWED' | 'UNKNOWN_TASK' | 'UNKNOWN_DECISION';

/** Thrown inside a transaction to roll it back and return the code as a value (see `asValue`). */
export class Refusal extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/**
 * A time, or a clock to read when called (D-207). A write path reads it after taking the contact lock, so every fact
 * committed before the lock was granted is recorded at or before the time it decides at.
 */
export type When = string | (() => string);
export const timeOf = (w: When): string => (typeof w === 'string' ? w : w());

/** Runs `fn`; a `Refusal` thrown inside (after a rollback) becomes `{ ok: false, error }`. Anything else propagates. */
export async function asValue<T, E extends string>(fn: () => Promise<T>): Promise<T | Fail<E>> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Refusal) return { ok: false, error: e.code as E };
    throw e;
  }
}

export async function loadEvents(tx: Tx, orgId: string, contactId: string): Promise<ConsentEvent[]> {
  return (await tx.consentEvent.findMany({ where: { orgId, contactId }, orderBy: { eventId: 'asc' } })).map(eventFromRow);
}

export async function contactExists(tx: Tx, orgId: string, contactId: string): Promise<boolean> {
  return (await tx.contact.count({ where: { orgId, id: contactId } })) > 0;
}

/**
 * The time the ledger learns of an append at `at` (D-074): `at`, or one second after the contact's latest stored
 * decision when `at` is not already later, so an append never changes what a stored decision knew.
 */
export async function recordTime(tx: Tx, orgId: string, contactId: string, at: string): Promise<string> {
  const last = await tx.decisionRecord.findFirst({ where: { orgId, contactId }, orderBy: { at: 'desc' }, select: { at: true } });
  return last && toEpoch(last.at) >= toEpoch(at) ? addSeconds(last.at, 1) : at;
}

export type AppendError = EventError | 'UNKNOWN_CONTACT';
export type Appended = { ok: true; events: ConsentEvent[] };
export type Evidence = { evidenceRef: string; body: Prisma.InputJsonValue };

/**
 * Inside an open transaction that already holds the contact lock: stamps, checks and inserts all drafts or none.
 * `requireContact: false` is for the erasure completion step, which appends before it deletes the contact row.
 */
export async function appendDraftsTx(
  tx: Tx,
  orgId: string,
  contactId: string,
  drafts: readonly EventDraft[],
  at: string,
  opts: { evidence?: Evidence; requireContact?: boolean } = {},
): Promise<Appended | Fail<AppendError>> {
  const existing = await loadEvents(tx, orgId, contactId);
  if (opts.requireContact !== false && !(await contactExists(tx, orgId, contactId))) {
    return { ok: false, error: existing.some((e) => e.type === 'ERASURE_COMPLETED') ? 'CONTACT_ERASED' : 'UNKNOWN_CONTACT' };
  }
  const recorded = await recordTime(tx, orgId, contactId, at);
  const accepted: ConsentEvent[] = [];
  for (const d of drafts) {
    const candidate: ConsentEvent = { ...d, recorded_at: recorded, event_id: randomUUID(), contact_id: contactId };
    const r = checkAppend([...existing, ...accepted], candidate, OPTBOOK.config.catalog, OPTBOOK.config.region_map);
    if (!r.ok) return r;
    accepted.push(candidate);
  }
  if (accepted.length) await tx.consentEvent.createMany({ data: accepted.map((e) => eventToRow(orgId, contactId, e)) });
  if (opts.evidence) await tx.evidenceSnapshot.create({ data: { orgId, contactId, evidenceRef: opts.evidence.evidenceRef, body: opts.evidence.body } });
  return { ok: true, events: accepted };
}

/** Appends `drafts` for one contact, all or none, under the contact lock (D-063). */
export async function appendDrafts(ctx: Ctx, contactId: string, drafts: readonly EventDraft[], at: string, evidence?: Evidence): Promise<Appended | Fail<AppendError>> {
  return asValue<Appended, AppendError>(() =>
    withOrg(ctx, async (tx) => {
      await lockContacts(tx, ctx.orgId, [contactId]);
      const r = await appendDraftsTx(tx, ctx.orgId, contactId, drafts, at, { evidence });
      if (!r.ok) throw new Refusal(r.error);
      return r;
    }),
  );
}

export async function readEvents(ctx: Ctx, contactId: string): Promise<ConsentEvent[]> {
  return withOrg(ctx, (tx) => loadEvents(tx, ctx.orgId, contactId));
}

/** A fresh replay of the contact's stored events. There is no cache (D-062). */
export async function contactState(ctx: Ctx, contactId: string): Promise<ContactState> {
  return replay(await readEvents(ctx, contactId));
}
