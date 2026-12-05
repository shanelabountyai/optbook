// Erasure requests (work item 2.9, PRD §5d): the request with its tombstones and tasks in one transaction, the one
// inbound path for a downstream system's answer, a person's requeue, and re-subscribing after erasure (D-068). Every
// downstream system is a mock (D-065). The worker is erasure-worker.ts.
import { randomUUID } from 'node:crypto';
import { withOrg, type Tx } from '@/core/db/rls';
import { Prisma } from '@/generated/prisma/client';
import { applyTaskEvent, planErasure, requestStatus, type RequestStatus } from '@/lib/consent/erasure';
import { factValue, knownAt, replay } from '@/lib/consent/ledger';
import { selectRuleSet } from '@/lib/consent/ruleset';
import type { Actor, EventDraft, FanoutPolicy } from '@/lib/consent/schema';
import { OPTBOOK, registry } from './config';
import { createContactTx, normalizeAll } from './contacts';
import { orgKey } from './keys';
import { appendDraftsTx, asValue, contactExists, loadEvents, recordTime, Refusal, type Ctx, type Fail } from './ledger';
import { lockContacts } from './lock';
import { taskFromRow, taskToRow, tombstoneToRow } from './repo';
import { matchingTombstones } from './tombstones';

export type RequestErasureError = 'UNKNOWN_CONTACT' | 'CONTACT_ERASED' | 'ERASURE_ALREADY_OPEN' | 'NO_RULE_SET_IN_FORCE' | 'BAD_IDENTIFIER';

/** Which identifiers each mock system would need. CRM and warehouse hold both; the gateways hold their own channel. */
const NEEDS: Readonly<Record<string, readonly string[]>> = { esp_mock: ['email'], sms_gateway_mock: ['sms'] };
const payloadFor = (system: string, ids: { channel: string; value: string }[]) => ids.filter((i) => !NEEDS[system] || NEEDS[system]!.includes(i.channel));

export async function requestErasure(
  ctx: Ctx,
  contactId: string,
  actor: Actor,
  at: string,
): Promise<{ ok: true; requestId: string; dueAt: string } | Fail<RequestErasureError>> {
  return asValue<{ ok: true; requestId: string; dueAt: string }, RequestErasureError>(() =>
    withOrg(ctx, async (tx) => {
      const { orgId } = ctx;
      await lockContacts(tx, orgId, [contactId]);
      const events = await loadEvents(tx, orgId, contactId);
      if (!(await contactExists(tx, orgId, contactId))) throw new Refusal(events.some((e) => e.type === 'ERASURE_COMPLETED') ? 'CONTACT_ERASED' : 'UNKNOWN_CONTACT');
      const ids = await tx.contactIdentifier.findMany({ where: { orgId, contactId }, select: { channel: true, value: true }, orderBy: { channel: 'asc' } });
      const requestId = randomUUID();
      const requestedAt = await recordTime(tx, orgId, contactId, at); // requested_at is the event's recorded_at
      const kid = OPTBOOK.keys.tombstone;
      const planned = planErasure({
        events,
        config: OPTBOOK.config,
        registry: registry(),
        identifiers: ids.map((i) => ({ channel: i.channel, raw: i.value })),
        key: { kid, secret: orgKey(orgId, 'tombstone', kid) },
        request: { request_id: requestId, at: requestedAt },
        actor,
      });
      if (!planned.ok) throw new Refusal(planned.error);
      const { plan } = planned;
      const sel = selectRuleSet(OPTBOOK.config, factValue(replay(knownAt(events, requestedAt)), 'region'), requestedAt);
      if (!sel.ok) throw new Refusal('NO_RULE_SET_IN_FORCE');
      const appended = await appendDraftsTx(tx, orgId, contactId, [plan.eventDraft], requestedAt);
      if (!appended.ok) throw new Refusal(appended.error);
      await tx.erasureRequest.create({
        data: { id: requestId, orgId, contactId, requestedAt, dueAt: plan.due_at, ruleSetId: sel.ruleSet.id, ruleSetVersion: sel.ruleSet.version },
      });
      if (plan.tombstones.length) await tx.tombstone.createMany({ data: plan.tombstones.map((t) => tombstoneToRow(orgId, t)) });
      for (const t of plan.tasks) {
        await tx.erasureTask.create({ data: { orgId, requestId, system: t.system, ...taskToRow(t), payload: payloadFor(t.system, ids) as unknown as Prisma.InputJsonValue } });
      }
      return { ok: true as const, requestId, dueAt: plan.due_at };
    }),
  );
}

/** Loads a task with its request, inside the caller's transaction, or null. */
export async function findTask(tx: Tx, orgId: string, taskId: string) {
  return tx.erasureTask.findFirst({ where: { orgId, id: taskId }, include: { request: { select: { id: true, contactId: true, dueAt: true } } } });
}

export type TaskEventResult = { ok: true; changed: boolean; state: string } | Fail<'UNKNOWN_TASK' | 'INVALID_TRANSITION'>;

async function applyToTask(ctx: Ctx, taskId: string, event: { type: 'ACK' | 'NACK' | 'REQUEUE'; at: string; actor?: Actor }, policy: FanoutPolicy): Promise<TaskEventResult> {
  return withOrg(ctx, async (tx) => {
    const { orgId } = ctx;
    const first = await findTask(tx, orgId, taskId);
    if (!first) return { ok: false as const, error: 'UNKNOWN_TASK' as const };
    await lockContacts(tx, orgId, [first.request.contactId]);
    const row = (await findTask(tx, orgId, taskId))!; // re-read under the lock
    const r = applyTaskEvent(taskFromRow(row), event, policy);
    if (!r.ok) return { ok: false as const, error: r.error };
    if (r.changed) {
      await tx.erasureTask.update({
        where: { id: row.id },
        data: { ...taskToRow(r.task), ...(r.task.state === 'ACKED' ? { payload: Prisma.DbNull } : {}) },
      });
    }
    return { ok: true as const, changed: r.changed, state: r.task.state };
  });
}

/** The one inbound path for a downstream system's answer (D-065); a late acknowledgement arrives here too. */
export function recordTaskResponse(ctx: Ctx, taskId: string, response: 'ACK' | 'NACK', at: string, policy: FanoutPolicy = OPTBOOK.fanout): Promise<TaskEventResult> {
  return applyToTask(ctx, taskId, { type: response, at }, policy);
}

/** A person sends a DEAD task back for another round of attempts. Only a user actor may (D-050). */
export function requeueTask(ctx: Ctx, taskId: string, actor: Actor, at: string, policy: FanoutPolicy = OPTBOOK.fanout): Promise<TaskEventResult> {
  return applyToTask(ctx, taskId, { type: 'REQUEUE', at, actor }, policy);
}

/** The request's status at `at`, computed from the stored tasks (never stored itself). */
export async function erasureStatus(ctx: Ctx, requestId: string, at: string, policy: FanoutPolicy = OPTBOOK.fanout): Promise<RequestStatus | null> {
  return withOrg(ctx, async (tx) => {
    const req = await tx.erasureRequest.findFirst({ where: { orgId: ctx.orgId, id: requestId }, include: { tasks: { orderBy: { system: 'asc' } } } });
    if (!req) return null;
    return requestStatus({ request_id: req.id, due_at: req.dueAt }, req.tasks.map(taskFromRow), at, policy);
  });
}

export type ResubscribeError = 'UNKNOWN_CHANNEL' | 'BAD_IDENTIFIER' | 'UNKNOWN_PURPOSE' | 'PURPOSE_NOT_CONSENTABLE' | 'NOT_VERIFIED' | 'MISSING_EVIDENCE' | 'IDENTIFIER_IN_USE' | 'NO_TOMBSTONE';

/**
 * Re-subscribing after erasure (PRD §5d, D-068). Refused unless the person proved control of the same channel
 * (`verifiedChannel === channel`) and an evidence reference is given; the matching active tombstones are marked lifted
 * (never deleted), a new contact starts with an empty ledger, and an OPT_IN (actor contact) and OPT_IN_CONFIRM are
 * appended. Like every Phase 2 service it trusts its caller: the Phase 3 route must establish the proof of control.
 * **[legal review]** (LR-7).
 */
export async function resubscribeAfterErasure(
  ctx: Ctx,
  args: { channel: string; identifier: string; purpose: string; evidenceRef: string; verifiedChannel: string },
  at: string,
): Promise<{ ok: true; contactId: string; lifted: number } | Fail<ResubscribeError | string>> {
  if (args.verifiedChannel !== args.channel) return { ok: false, error: 'NOT_VERIFIED' };
  if (!args.evidenceRef) return { ok: false, error: 'MISSING_EVIDENCE' };
  const cls = OPTBOOK.config.catalog.purposes[args.purpose]?.class;
  if (!cls) return { ok: false, error: 'UNKNOWN_PURPOSE' };
  if (cls !== 'marketing') return { ok: false, error: 'PURPOSE_NOT_CONSENTABLE' };
  const n = normalizeAll([{ channel: args.channel, raw: args.identifier }]);
  if (!n.ok) return n;
  return asValue<{ ok: true; contactId: string; lifted: number }, ResubscribeError | string>(() => withOrg(ctx, (tx) => resubscribeTx(tx, ctx.orgId, { ...args, identifier: n.value[0]!.value }, at)));
}

/**
 * Inside an open transaction (D-160): `resubscribeAfterErasure` after its argument checks, with the identifier already
 * normalized. Throws a Refusal on NO_TOMBSTONE or a failed create or append, so the caller's transaction rolls back.
 * `confirmSignup` calls it so the lift, the contact and the sign-up row commit together.
 */
export async function resubscribeTx(
  tx: Tx,
  orgId: string,
  args: { channel: string; identifier: string; purpose: string; evidenceRef: string; verifiedChannel: string },
  at: string,
): Promise<{ ok: true; contactId: string; lifted: number }> {
  const ids = [{ channel: args.channel, value: args.identifier }];
  const matches = await matchingTombstones(tx, orgId, ids);
  if (!matches.length) throw new Refusal('NO_TOMBSTONE'); // an ordinary sign-up goes through createContact (D-081)
  await tx.tombstone.updateMany({ where: { orgId, id: { in: matches.map((m) => m.id) }, status: 'active' }, data: { status: 'lifted', liftedAt: at } });
  const c = await createContactTx(tx, orgId, { identifiers: ids }, at, { skipTombstoneCheck: true });
  if (!c.ok) throw new Refusal(c.error);
  await lockContacts(tx, orgId, [c.contactId]);
  const base = { channel: args.channel, purpose: args.purpose, occurred_at: at, recorded_at: at, source: 'resubscribe', evidence_ref: args.evidenceRef, actor: { kind: 'contact' as const } };
  const drafts: EventDraft[] = [
    { ...base, type: 'OPT_IN', method: 'form', verified_channel: args.verifiedChannel },
    { ...base, type: 'OPT_IN_CONFIRM', method: 'double_opt_in_confirm', verified_channel: null },
  ];
  const r = await appendDraftsTx(tx, orgId, c.contactId, drafts, at);
  if (!r.ok) throw new Refusal(r.error);
  return { ok: true as const, contactId: c.contactId, lifted: matches.length };
}
