// Work item 3.2 (exit criteria 6 and 8): the erasure queue order and flags (AC-d6, ER-06's four times) and the
// eligibility checker over stored golden contacts, which writes nothing (D-100).
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { checkAudience, erasureQueue } from '@/lib/optbook/views';
import { decisionCase, loadGolden } from '../consent/helpers/golden';
import { resetAuthTables } from '../helpers/auth';
import { OPTBOOK_MODELS } from './helpers/models';
import { count, db, insertEvents, newOrg, rawContact } from './helpers/db';

beforeEach(resetAuthTables);

type TaskSpec = { system: string; state: string; attempts?: number; ackedAt?: string | null; nextAttemptAt?: string | null; lastAttemptAt?: string | null };

async function request(orgId: string, requestedAt: string, dueAt: string, tasks: TaskSpec[]) {
  const r = await db.erasureRequest.create({ data: { orgId, contactId: randomUUID(), requestedAt, dueAt, ruleSetId: 'RS-STRICT', ruleSetVersion: 1 } });
  for (const t of tasks) {
    await db.erasureTask.create({
      data: { orgId, requestId: r.id, system: t.system, state: t.state, attempts: t.attempts ?? 1, requeues: 0, ackedAt: t.ackedAt ?? null, nextAttemptAt: t.nextAttemptAt ?? null, lastAttemptAt: t.lastAttemptAt ?? null },
    });
  }
  return r.id;
}

const acked = (system: string): TaskSpec => ({ system, state: 'ACKED', ackedAt: '2026-11-01T00:05:00Z', lastAttemptAt: '2026-11-01T00:01:00Z' });
const er06 = (): TaskSpec[] => [acked('esp_mock'), acked('sms_gateway_mock'), acked('warehouse_mock'), { system: 'crm_mock', state: 'RETRY_WAIT', nextAttemptAt: '2026-11-01T00:06:05Z', lastAttemptAt: '2026-11-01T00:01:00Z' }];

describe('3.2 erasureQueue', () => {
  it('gives ER-06’s flags at its four times', async () => {
    const { ctx, orgId } = await newOrg();
    await request(orgId, '2026-11-01T00:00:00Z', '2026-12-01T00:00:00Z', er06());
    const c = loadGolden('erasure').cases.find((x) => x.id === 'ER-06')!;
    const flags = { at_risk: [] as boolean[], overdue: [] as boolean[] };
    for (const t of c.input.status_at as string[]) {
      const [row] = await erasureQueue(ctx, t);
      flags.at_risk.push(row!.status.at_risk);
      flags.overdue.push(row!.status.overdue);
    }
    expect(flags).toEqual(c.expected);
  });

  it('puts an overdue request before an at-risk one before an in-progress one', async () => {
    const { ctx, orgId } = await newOrg();
    const at = '2026-11-28T00:00:00Z';
    const inProgress = await request(orgId, '2026-11-20T00:00:00Z', '2026-12-20T00:00:00Z', er06());
    const atRisk = await request(orgId, '2026-11-01T00:00:00Z', '2026-12-01T00:00:00Z', er06());
    const overdue = await request(orgId, '2026-10-01T00:00:00Z', '2026-10-31T00:00:00Z', er06());
    const rows = await erasureQueue(ctx, at);
    expect(rows.map((r) => r.requestId)).toEqual([overdue, atRisk, inProgress]);
    expect(rows.map((r) => [r.status.overdue, r.status.at_risk])).toEqual([[true, true], [false, true], [false, false]]);
    expect(rows[0]!.tasks.map((t) => [t.system, t.state])).toEqual([
      ['crm_mock', 'RETRY_WAIT'],
      ['esp_mock', 'ACKED'],
      ['sms_gateway_mock', 'ACKED'],
      ['warehouse_mock', 'ACKED'],
    ]);
  });
});

describe('3.2 checkAudience', () => {
  it('over four stored golden contacts gives the counts the golden expectations imply, and writes nothing', async () => {
    const { ctx, orgId } = await newOrg();
    const ids: Record<string, string> = {};
    for (const id of ['WE-01', 'WE-02', 'WE-05', 'WE-12']) {
      ids[id] = await rawContact(orgId, [{ channel: 'email', value: `${id.toLowerCase()}@example.com` }]);
      await insertEvents(orgId, ids[id]!, decisionCase(id).input.events);
    }
    const smsOnly = await rawContact(orgId, [{ channel: 'sms', value: '+15550100102' }]);
    const tables = [...OPTBOOK_MODELS, 'AuditEvent'];
    const before = await Promise.all(tables.map((t) => count(t)));
    const r = await checkAudience(ctx, { message: { channel: 'email', purpose: 'newsletter' }, at: '2026-11-20T15:00:00Z' });
    expect(await Promise.all(tables.map((t) => count(t)))).toEqual(before);
    if (!r.ok) throw new Error(r.error);
    const sorted = (xs: string[]) => [...xs].sort();
    expect(r.checked).toBe(5);
    expect(sorted(r.outcomes.allow)).toEqual([ids['WE-01']]);
    expect(sorted(r.outcomes.deny)).toEqual(sorted([ids['WE-02']!, ids['WE-05']!, ids['WE-12']!]));
    expect(r.noIdentifier).toEqual([smsOnly]);
    expect(Object.fromEntries(Object.entries(r.reasons).map(([k, v]) => [k, v.length]))).toEqual({ PENDING_DOUBLE_OPT_IN: 1, PURPOSE_OPT_OUT: 2, GLOBAL_UNSUBSCRIBE: 1, CHANNEL_OPT_OUT: 1 });
  });

  it('a pasted list checks only those ids; unknown and non-uuid ids are listed, not queried', async () => {
    const { ctx, orgId } = await newOrg();
    const a = await rawContact(orgId, [{ channel: 'email', value: 'list-a@example.com' }]);
    const stranger = randomUUID();
    const r = await checkAudience(ctx, { contactIds: [a, stranger, 'not-a-uuid'], message: { channel: 'email', purpose: 'newsletter' }, at: '2026-11-20T15:00:00Z' });
    if (!r.ok) throw new Error(r.error);
    expect(r.checked).toBe(1);
    expect(r.unknown.sort()).toEqual([stranger, 'not-a-uuid'].sort());
  });
});
