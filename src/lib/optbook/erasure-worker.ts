// The erasure fan-out worker (work item 2.9, PRD §5d, D-063, D-065). For each org, inside withOrg, for each open
// request under its contact's lock, for each task in system order: (1) a SENT task takes the mock's response if one
// has arrived by `at`, applied at its arrival time; (2) a due acknowledgement timeout is applied; (3) a PENDING task,
// or a RETRY_WAIT task that is due, is attempted at `at`. Responses come before timeouts, so the result does not
// depend on how often the worker runs. When every task is acknowledged the completion step runs once.
// It only ever talks to the mock in adapters/mock-downstream.ts.
import { isDeepStrictEqual } from 'node:util';
import { audit } from '@/core/audit';
import { withOrg, type Tx } from '@/core/db/rls';
import { Prisma } from '@/generated/prisma/client';
import { applyTaskEvent, requestStatus, tick, type Task } from '@/lib/consent/erasure';
import type { FanoutPolicy } from '@/lib/consent/schema';
import { respond } from './adapters/mock-downstream';
import { OPTBOOK, type ScriptStep } from './config';
import { appendDraftsTx, loadEvents } from './ledger';
import { lockContacts } from './lock';
import { listOrgIds } from './orgs';
import { taskFromRow, taskToRow } from './repo';

export type WorkerDeps = { policy: FanoutPolicy; scripts: Readonly<Record<string, readonly ScriptStep[]>> };
export type WorkerReport = { orgs: number; requests: number; responses: number; timeouts: number; attempts: number; completed: number; failedOrgs: string[] };

export const shippedDeps = (): WorkerDeps => ({
  policy: OPTBOOK.fanout,
  scripts: Object.fromEntries(OPTBOOK.downstream.systems.map((s) => [s.system, s.script])),
});

/** One task through steps (1) to (3). Returns the new task and which steps changed it. */
export function stepTask(task: Task, at: string, deps: WorkerDeps): { task: Task; response: boolean; timeout: boolean; attempt: boolean } {
  let t = task;
  let response = false;
  let timeout = false;
  let attempt = false;
  if (t.state === 'SENT') {
    const n = t.requeues * deps.policy.max_attempts + t.attempts;
    const r = respond(deps.scripts[t.system] ?? [], n, t.last_attempt_at!, at);
    if (r) {
      const applied = applyTaskEvent(t, { type: r.outcome === 'ack' ? 'ACK' : 'NACK', at: r.arrives_at }, deps.policy);
      if (applied.ok && applied.changed) [t, response] = [applied.task, true];
    }
  }
  const ticked = tick(t, at, deps.policy);
  if (ticked !== t) [t, timeout] = [ticked, true];
  if (t.state === 'PENDING' || (t.state === 'RETRY_WAIT' && t.next_attempt_at !== null && t.next_attempt_at <= at)) {
    const applied = applyTaskEvent(t, { type: 'ATTEMPT', at }, deps.policy);
    if (applied.ok) [t, attempt] = [applied.task, true];
  }
  return { task: t, response, timeout, attempt };
}

/**
 * The completion step (PRD §5d step 5), in the caller's transaction: append ERASURE_COMPLETED once, delete the contact
 * row (its identifiers cascade) and its evidence snapshots, mark the contact's pending sign-ups `erased` without their
 * identifier (D-206), null every task payload, set completedAt, and null the file
 * of every previewed import batch of the org, marking it stale (D-066: a file can hold the address in a row the plan
 * gave no hash, so batches are not picked).
 */
async function complete(tx: Tx, orgId: string, request: { id: string; contactId: string }, draft: NonNullable<ReturnType<typeof requestStatus>['eventDraft']>, at: string) {
  const events = await loadEvents(tx, orgId, request.contactId);
  if (!events.some((e) => e.type === 'ERASURE_COMPLETED')) {
    const r = await appendDraftsTx(tx, orgId, request.contactId, [draft], at, { requireContact: false });
    if (!r.ok) throw new Error(`erasure completion refused: ${r.error}`);
  }
  // PRD E (D-206): a pending sign-up for one of the contact's identifiers keeps its row for proof, without the identifier
  const ids = await tx.contactIdentifier.findMany({ where: { orgId, contactId: request.contactId }, select: { channel: true, value: true } });
  if (ids.length) {
    const s = await tx.pendingSignup.updateMany({ where: { orgId, status: 'pending', OR: ids.map((i) => ({ channel: i.channel, identifier: i.value })) }, data: { status: 'erased', identifier: null } });
    if (s.count) await audit({ orgId, userId: null }, 'optbook.signup.erased', { targetType: 'erasure_request', targetId: request.id, data: { pendingSignups: s.count } }, tx);
  }
  await tx.contact.deleteMany({ where: { orgId, id: request.contactId } });
  await tx.evidenceSnapshot.deleteMany({ where: { orgId, contactId: request.contactId } });
  await tx.erasureTask.updateMany({ where: { orgId, requestId: request.id }, data: { payload: Prisma.DbNull } });
  await tx.erasureRequest.update({ where: { id: request.id }, data: { completedAt: at } });
  await tx.importBatch.updateMany({ where: { orgId, status: 'previewed' }, data: { status: 'stale', fileText: null } });
}

/**
 * Runs steps (1) to (3) and the completion step for every org, or only for `opts.orgIds` (the Phase 4 demo seed works
 * one org at back-dated times and must not touch any other org's requests, D-166). The cron job passes no `opts`.
 */
export async function runErasureWorker(at: string, deps: WorkerDeps = shippedDeps(), opts: { orgIds?: readonly string[] } = {}): Promise<WorkerReport> {
  const report: WorkerReport = { orgs: 0, requests: 0, responses: 0, timeouts: 0, attempts: 0, completed: 0, failedOrgs: [] };
  for (const orgId of opts.orgIds ? [...opts.orgIds] : await listOrgIds()) {
    report.orgs += 1;
    // one org's failure is reported and does not stop the others (its transaction rolls back) (D-083)
    await withOrg(
      { orgId },
      async (tx) => {
        const open = await tx.erasureRequest.findMany({ where: { orgId, completedAt: null }, orderBy: [{ requestedAt: 'asc' }, { id: 'asc' }], select: { id: true, contactId: true, dueAt: true } });
        await lockContacts(tx, orgId, open.map((r) => r.contactId)); // all at once, in sorted order (D-063)
        for (const req of open) {
          report.requests += 1;
          const rows = await tx.erasureTask.findMany({ where: { orgId, requestId: req.id }, orderBy: { system: 'asc' } });
          const tasks: Task[] = [];
          for (const row of rows) {
            const before = taskFromRow(row);
            const s = stepTask(before, at, deps);
            report.responses += +s.response;
            report.timeouts += +s.timeout;
            report.attempts += +s.attempt;
            if (!isDeepStrictEqual(s.task, before)) {
              await tx.erasureTask.update({ where: { id: row.id }, data: { ...taskToRow(s.task), ...(s.task.state === 'ACKED' ? { payload: Prisma.DbNull } : {}) } });
            }
            tasks.push(s.task);
          }
          const status = requestStatus({ request_id: req.id, due_at: req.dueAt }, tasks, at, deps.policy);
          if (status.state === 'COMPLETED' && status.eventDraft) {
            await complete(tx, orgId, req, status.eventDraft, at);
            report.completed += 1;
          }
        }
      },
    ).catch((e: unknown) => {
      report.failedOrgs.push(`${orgId}: ${e instanceof Error ? e.message : String(e)}`);
    });
  }
  return report;
}
