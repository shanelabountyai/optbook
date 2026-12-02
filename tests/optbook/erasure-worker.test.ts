// Work item 2.9 (exit criteria 1 and 8, PRD §5d ER-02..ER-09 on stored rows, D-065): the worker driven with per-test
// scripts at the golden case's times; late acknowledgements through recordTaskResponse; completion once; a late worker
// run; order independence across requests; the contact lock.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Prisma } from '@/generated/prisma/client';
import { applyTaskEvent } from '@/lib/consent/erasure';
import { replay } from '@/lib/consent/ledger';
import { addSeconds } from '@/lib/consent/time';
import { erasureStatus, recordTaskResponse, requeueTask } from '@/lib/optbook/erasure';
import { contactState } from '@/lib/optbook/ledger';
import { taskFromRow } from '@/lib/optbook/repo';
import { subsetEqual } from '../consent/helpers/golden';
import { resetAuthTables } from '../helpers/auth';
import { count, db, rawConnection, rawEvents, waitingAdvisoryLocks } from './helpers/db';
import { ackScripts, deps, ERASURE, erasureContact, POLICY, requested, runErasureWorker, silentScripts, taskRows, timeline } from './helpers/erasure';

beforeEach(resetAuthTables);
const results: string[] = [];
afterAll(() => console.log(`erasure-worker: erasure ${results.filter((r) => r.endsWith('OK')).length}/9 (${results.join(', ')})`));

const strip = (t: { system: string; state: string; attempts: number; requeues: number; lastAttemptAt: string | null; nextAttemptAt: string | null; ackedAt: string | null }) => ({
  system: t.system,
  state: t.state,
  attempts: t.attempts,
  requeues: t.requeues,
  lastAttemptAt: t.lastAttemptAt,
  nextAttemptAt: t.nextAttemptAt,
  ackedAt: t.ackedAt,
});

describe('2.9 ER-01..ER-09 on stored rows', () => {
  it('ER-01 through requestErasure: one event, two tombstones, four PENDING tasks, due 2026-12-01T00:00:00Z', async () => {
    const c = await erasureContact();
    const r = await requested(c);
    const exp = ERASURE.cases.find((x) => x.id === 'ER-01')!.expected;
    const tasks = await taskRows(c.ctx, r.requestId);
    const events = await rawEvents(c.orgId, c.contactId);
    const actual = {
      due_at: r.dueAt,
      event_drafts: events.filter((e) => e.type.startsWith('ERASURE')).map((e) => e.type),
      tombstones: await count('Tombstone', `"requestId" = $1::uuid`, r.requestId),
      tasks: Object.fromEntries(tasks.map((t) => [t.system, t.state])),
    };
    const ok = subsetEqual(actual, exp);
    results.push(`ER-01 ${ok ? 'OK' : 'DIFF'}`);
    expect(actual).toEqual(exp);
  });

  const runCases = ERASURE.cases.filter((x) => x.input.op === 'run' || x.input.op === 'status_series');
  it.each(runCases.map((x) => [x.id, x] as const))('%s through the worker and recordTaskResponse', async (id, gc) => {
    const c = await erasureContact();
    const req = await requested(c);
    const { scripts, runs, extras } = timeline(gc.input.events);
    const d = deps(scripts);
    let last: string | undefined;
    const times = [...new Set([...runs, ...extras.map((e) => e.at)])].sort();
    for (const t of times) {
      if (runs.includes(t)) await runErasureWorker(t, d);
      for (const e of extras.filter((x) => x.at === t)) {
        const task = (await taskRows(c.ctx, req.requestId)).find((x) => x.system === e.system)!;
        const r = await recordTaskResponse(c.ctx, task.id, e.type as 'ACK' | 'NACK', e.at, POLICY);
        last = r.ok ? (r.changed ? 'changed' : 'unchanged') : r.error;
      }
    }
    const rows = await taskRows(c.ctx, req.requestId);
    let actual: Record<string, unknown>;
    if (gc.input.op === 'status_series') {
      const st = await Promise.all((gc.input.status_at as string[]).map((at) => erasureStatus(c.ctx, req.requestId, at, POLICY)));
      actual = { at_risk: st.map((s) => s!.at_risk), overdue: st.map((s) => s!.overdue) };
    } else {
      const lastEvent = gc.input.events[gc.input.events.length - 1];
      const system = gc.expected.task?.system as string | undefined;
      if (lastEvent.type === 'ATTEMPT') {
        // ER-09: the worker at that second left the row alone; the engine applied to the stored row refuses the early attempt
        const row = rows.find((x) => x.system === lastEvent.system)!;
        const r = applyTaskEvent(taskFromRow(row), { type: 'ATTEMPT', at: lastEvent.at }, POLICY);
        last = r.ok ? (r.changed ? 'changed' : 'unchanged') : r.error;
      }
      const st = (await erasureStatus(c.ctx, req.requestId, gc.input.status_at, POLICY))!;
      actual = {
        state: st.state,
        completed_at: st.completed_at,
        completed_late: st.completed_late,
        event_drafts: st.eventDraft ? [st.eventDraft.type] : [],
        ...(last === undefined ? {} : { last_result: last }),
        ...(system ? { task: st.tasks.find((t) => t.system === system) } : {}),
      };
    }
    const ok = subsetEqual(actual, gc.expected);
    results.push(`${id}${id === 'ER-09' ? ' (engine on stored row)' : ''} ${ok ? 'OK' : 'DIFF'}`);
    expect(ok, JSON.stringify(actual)).toBe(true);
  });
});

describe('2.9 worker behaviour', () => {
  it('ER-09: a worker run one second before next_attempt_at leaves the task row unchanged', async () => {
    const c = await erasureContact();
    const req = await requested(c);
    const scripts = silentScripts();
    scripts.crm_mock = [{ outcome: 'nack', after_seconds: 5 }];
    await runErasureWorker('2026-11-01T00:01:00Z', deps(scripts));
    await runErasureWorker('2026-11-01T00:01:05Z', deps(scripts));
    const before = (await taskRows(c.ctx, req.requestId)).find((t) => t.system === 'crm_mock')!;
    expect([before.state, before.nextAttemptAt]).toEqual(['RETRY_WAIT', '2026-11-01T00:06:05Z']);
    await runErasureWorker('2026-11-01T00:06:04Z', deps(scripts));
    const after = (await taskRows(c.ctx, req.requestId)).find((t) => t.system === 'crm_mock')!;
    expect(strip(after)).toEqual(strip(before));
  });

  it('completion happens once: the worker run twice after completion leaves exactly one ERASURE_COMPLETED; then CONTACT_ERASED', async () => {
    const c = await erasureContact();
    const req = await requested(c);
    const d = deps(ackScripts(5));
    await runErasureWorker('2026-11-01T00:01:00Z', d);
    const r1 = await runErasureWorker('2026-11-01T00:02:00Z', d);
    expect(r1.completed).toBe(1);
    await runErasureWorker('2026-11-01T00:03:00Z', d);
    await runErasureWorker('2026-11-02T00:00:00Z', d);
    const events = await rawEvents(c.orgId, c.contactId);
    expect(events.filter((e) => e.type === 'ERASURE_COMPLETED')).toHaveLength(1);
    expect(events.find((e) => e.type === 'ERASURE_COMPLETED')!.occurred_at).toBe('2026-11-01T00:01:05Z');
    expect(await count('Contact', `id = $1::uuid`, c.contactId)).toBe(0);
    expect(await count('ContactIdentifier', `"contactId" = $1::uuid`, c.contactId)).toBe(0);
    expect((await db.erasureRequest.findUniqueOrThrow({ where: { id: req.requestId } })).completedAt).toBe('2026-11-01T00:02:00Z');
    expect((await taskRows(c.ctx, req.requestId)).every((t) => t.payload === null && t.state === 'ACKED')).toBe(true);
    // AC-a5 for the completion write path: the ledger outlives the contact row and still replays equal
    expect(await contactState(c.ctx, c.contactId)).toEqual(replay(events));
    const { appendDrafts } = await import('@/lib/optbook/ledger');
    const late = await appendDrafts(c.ctx, c.contactId, [{ type: 'GLOBAL_UNSUBSCRIBE', channel: null, purpose: null, occurred_at: '2026-11-03T00:00:00Z', recorded_at: '2026-11-03T00:00:00Z', source: 'api', method: 'api', evidence_ref: null, actor: { kind: 'user' }, verified_channel: null }], '2026-11-03T00:00:00Z');
    expect(late).toEqual({ ok: false, error: 'CONTACT_ERASED' });
  });

  it('late worker: attempted at T, the mock answers ack at T + 5 s, the worker next runs at T + 2 h: ACKED at T + 5 s, not RETRY_WAIT', async () => {
    const c = await erasureContact();
    const req = await requested(c);
    const T = '2026-11-01T00:01:00Z';
    const d = deps(ackScripts(5));
    await runErasureWorker(T, d);
    await runErasureWorker(addSeconds(T, 7200), d);
    const rows = await taskRows(c.ctx, req.requestId);
    expect(rows.map((t) => [t.system, t.state, t.ackedAt])).toEqual(rows.map((t) => [t.system, 'ACKED', '2026-11-01T00:01:05Z']));
  });

  it('order: two requests whose tasks were inserted in opposite system orders end with equal task rows per system', async () => {
    const a = await erasureContact();
    const ra = await requested(a);
    const b = await erasureContact([{ channel: 'email', raw: 'order.b@example.com' }]);
    const rb = await requested(b);
    // re-insert b's tasks in the reverse system order (ErasureTask is the outbox, not an append-only table)
    const tasks = await taskRows(b.ctx, rb.requestId);
    await db.erasureTask.deleteMany({ where: { requestId: rb.requestId } });
    for (const t of [...tasks].reverse()) {
      await db.erasureTask.create({ data: { orgId: t.orgId, requestId: t.requestId, system: t.system, state: t.state, attempts: t.attempts, requeues: t.requeues, payload: t.payload === null ? undefined : (t.payload as Prisma.InputJsonValue) } });
    }
    const scripts = {
      esp_mock: [{ outcome: 'ack' as const, after_seconds: 30 }],
      sms_gateway_mock: [{ outcome: 'nack' as const, after_seconds: 5 }, { outcome: 'ack' as const, after_seconds: 1 }],
      crm_mock: [{ outcome: 'silent' as const, after_seconds: 0 }],
      warehouse_mock: [{ outcome: 'ack' as const, after_seconds: 4000 }],
    };
    for (const t of ['2026-11-01T00:01:00Z', '2026-11-01T00:06:05Z', '2026-11-01T00:06:06Z', '2026-11-01T01:01:00Z', '2026-11-01T01:08:00Z']) await runErasureWorker(t, deps(scripts));
    const pa = (await taskRows(a.ctx, ra.requestId)).map(strip);
    const pb = (await taskRows(b.ctx, rb.requestId)).map(strip);
    expect(pb).toEqual(pa);
    expect(new Set(pa.map((t) => t.state)).size).toBeGreaterThan(1); // the systems really did end in different states
  });

  it('lock: with the contact lock held elsewhere, recordTaskResponse waits; an ACK recorded before a worker pass is still ACKED after it', { timeout: 30_000 }, async () => {
    const c = await erasureContact();
    const req = await requested(c);
    await runErasureWorker('2026-11-01T00:01:00Z', deps(silentScripts()));
    const crm = (await taskRows(c.ctx, req.requestId)).find((t) => t.system === 'crm_mock')!;
    const conn = await rawConnection();
    try {
      await conn.query('BEGIN');
      await conn.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`optbook:${c.orgId}:${c.contactId}`]);
      const pending = recordTaskResponse(c.ctx, crm.id, 'ACK', '2026-11-01T00:02:00Z', POLICY);
      let waiting = 0;
      for (let i = 0; i < 100 && waiting === 0; i += 1) {
        waiting = await waitingAdvisoryLocks();
        if (!waiting) await new Promise((r) => setTimeout(r, 20));
      }
      expect(waiting).toBeGreaterThan(0);
      await conn.query('COMMIT');
      expect(await pending).toEqual({ ok: true, changed: true, state: 'ACKED' });
    } finally {
      await conn.query('ROLLBACK').catch(() => {});
      await conn.end();
    }
    await runErasureWorker('2026-11-01T02:00:00Z', deps(silentScripts()));
    const after = (await taskRows(c.ctx, req.requestId)).find((t) => t.system === 'crm_mock')!;
    expect([after.state, after.ackedAt]).toEqual(['ACKED', '2026-11-01T00:02:00Z']);
  });

  it('requeue: only a user may send a DEAD task back; the mock then counts attempts across rounds', async () => {
    const c = await erasureContact();
    const req = await requested(c);
    const scripts = silentScripts();
    scripts.crm_mock = [{ outcome: 'nack', after_seconds: 1 }, { outcome: 'nack', after_seconds: 1 }, { outcome: 'nack', after_seconds: 1 }, { outcome: 'nack', after_seconds: 1 }, { outcome: 'nack', after_seconds: 1 }, { outcome: 'nack', after_seconds: 1 }, { outcome: 'ack', after_seconds: 1 }];
    let t = '2026-11-01T00:01:00Z';
    for (let i = 0; i < 12; i += 1) {
      await runErasureWorker(t, deps(scripts));
      t = addSeconds(t, 90_000);
    }
    const dead = (await taskRows(c.ctx, req.requestId)).find((x) => x.system === 'crm_mock')!;
    expect([dead.state, dead.attempts]).toEqual(['DEAD', 6]);
    expect(await requeueTask(c.ctx, dead.id, { kind: 'system' }, t, POLICY)).toEqual({ ok: false, error: 'INVALID_TRANSITION' });
    expect(await requeueTask(c.ctx, dead.id, { kind: 'user', id: 'ops' }, t, POLICY)).toEqual({ ok: true, changed: true, state: 'RETRY_WAIT' });
    await runErasureWorker(t, deps(scripts)); // attempt 7 overall
    await runErasureWorker(addSeconds(t, 2), deps(scripts));
    const acked = (await taskRows(c.ctx, req.requestId)).find((x) => x.system === 'crm_mock')!;
    expect([acked.state, acked.requeues, acked.attempts]).toEqual(['ACKED', 1, 1]);
  });
});

describe('2.9 recordTaskResponse refusals', () => {
  it('an unknown task returns UNKNOWN_TASK', async () => {
    const c = await erasureContact();
    expect(await recordTaskResponse(c.ctx, '00000000-0000-4000-8000-000000000000', 'ACK', '2026-11-01T00:00:00Z')).toEqual({ ok: false, error: 'UNKNOWN_TASK' });
  });
});
