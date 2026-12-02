// The only file that maps between database rows and the engines' shapes (ConsentEvent, Send, Task, Tombstone,
// ProofRecord), in both directions, with no logic (work item 2.4). An optional key that is null in the database is
// left out when the engine's type marks it optional, and `undefined` is never set (canonicalJson refuses it).
import type { Prisma } from '@/generated/prisma/client';
import type {
  ConsentEvent as ConsentEventRow,
  DecisionRecord as DecisionRecordRow,
  ErasureTask as ErasureTaskRow,
  SendLog as SendLogRow,
  Tombstone as TombstoneRow,
} from '@/generated/prisma/client';
import type { ProofRecord } from '@/lib/consent/audit';
import type { Decision, Reason } from '@/lib/consent/decide';
import type { Task, TaskState, Tombstone } from '@/lib/consent/erasure';
import type { ConsentEvent, EventDraft, Method, Send } from '@/lib/consent/schema';

type Json = Prisma.InputJsonValue;

// ---- events --------------------------------------------------------------------------------------------------------

/** The insert data for one event. `contact_id` on the event, when present, must equal `contactId`. */
export function eventToRow(orgId: string, contactId: string, e: ConsentEvent): Prisma.ConsentEventCreateManyInput {
  return {
    orgId,
    eventId: e.event_id,
    contactId,
    type: e.type,
    channel: e.channel,
    purpose: e.purpose,
    occurredAt: e.occurred_at,
    recordedAt: e.recorded_at,
    source: e.source,
    method: e.method,
    evidenceRef: e.evidence_ref,
    actorKind: e.actor.kind,
    actorId: e.actor.id ?? null,
    verifiedChannel: e.verified_channel,
    kind: e.kind ?? null,
    choice: e.choice ?? null,
    fact: e.fact ?? null,
    ...(e.value === undefined || e.value === null ? {} : { value: e.value as Json }),
  };
}

export function eventFromRow(r: ConsentEventRow): ConsentEvent {
  return {
    event_id: r.eventId,
    contact_id: r.contactId,
    type: r.type as ConsentEvent['type'],
    channel: r.channel,
    purpose: r.purpose,
    occurred_at: r.occurredAt,
    recorded_at: r.recordedAt,
    source: r.source,
    method: r.method as Method,
    evidence_ref: r.evidenceRef,
    actor: { kind: r.actorKind as ConsentEvent['actor']['kind'], ...(r.actorId === null ? {} : { id: r.actorId }) },
    verified_channel: r.verifiedChannel,
    ...(r.kind === null ? {} : { kind: r.kind as NonNullable<ConsentEvent['kind']> }),
    ...(r.choice === null ? {} : { choice: r.choice }),
    ...(r.fact === null ? {} : { fact: r.fact as NonNullable<ConsentEvent['fact']> }),
    ...(r.value === null ? {} : { value: r.value as string | number }),
  };
}

/** Drafts as JSON for ImportRow.drafts / heldDrafts. */
export const draftsToJson = (drafts: readonly EventDraft[]): Json => drafts as unknown as Json;
export const draftsFromJson = (v: Prisma.JsonValue | null): EventDraft[] => (v ?? []) as unknown as EventDraft[];

// ---- sends ---------------------------------------------------------------------------------------------------------

export function sendFromRow(r: Pick<SendLogRow, 'channel' | 'purpose' | 'sentAt'>): Send {
  return { channel: r.channel, purpose: r.purpose, sent_at: r.sentAt };
}

// ---- erasure tasks and tombstones ----------------------------------------------------------------------------------

export function taskFromRow(r: ErasureTaskRow): Task {
  return {
    system: r.system,
    state: r.state as TaskState,
    attempts: r.attempts,
    requeues: r.requeues,
    last_attempt_at: r.lastAttemptAt,
    next_attempt_at: r.nextAttemptAt,
    acked_at: r.ackedAt,
  };
}

/** The columns a task transition writes. */
export function taskToRow(t: Task): Pick<ErasureTaskRow, 'state' | 'attempts' | 'requeues' | 'lastAttemptAt' | 'nextAttemptAt' | 'ackedAt'> {
  return { state: t.state, attempts: t.attempts, requeues: t.requeues, lastAttemptAt: t.last_attempt_at, nextAttemptAt: t.next_attempt_at, ackedAt: t.acked_at };
}

export function tombstoneFromRow(r: TombstoneRow): Tombstone {
  return { hash: r.hash, channel: r.channel, kid: r.kid, request_id: r.requestId, status: r.status as Tombstone['status'] };
}

export function tombstoneToRow(orgId: string, t: Tombstone): Prisma.TombstoneCreateManyInput {
  return { orgId, hash: t.hash, channel: t.channel, kid: t.kid, requestId: t.request_id, status: t.status };
}

// ---- stored decisions ----------------------------------------------------------------------------------------------

export function proofToRow(orgId: string, contactId: string, p: ProofRecord): Prisma.DecisionRecordUncheckedCreateInput {
  return {
    orgId,
    contactId,
    at: p.inputs.at,
    inputs: p.inputs as unknown as Json,
    fingerprint: p.fingerprint,
    outcome: p.outcome,
    reasons: p.reasons as unknown as Json,
    ruleSetId: p.rule_set?.id ?? null,
    ruleSetVersion: p.rule_set?.version ?? null,
    basis: p.basis as unknown as Json,
  };
}

export function proofFromRow(r: DecisionRecordRow): ProofRecord {
  return {
    inputs: r.inputs as unknown as ProofRecord['inputs'],
    fingerprint: r.fingerprint,
    outcome: r.outcome as Decision['outcome'],
    reasons: r.reasons as unknown as Reason[],
    rule_set: r.ruleSetId === null || r.ruleSetVersion === null ? null : { id: r.ruleSetId, version: r.ruleSetVersion },
    basis: r.basis as unknown as Decision['basis'],
  };
}
