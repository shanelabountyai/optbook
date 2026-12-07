// Work item 4.1 (Phase 4 exit criterion 1): the optbook demo seed, run after the template's demo seed as `seed:demo`
// runs it. At the fixed demo time the eligibility checker reports every reason code at least once, each for the contact
// of its source golden case (NO_RULE_SET_IN_FORCE at the second fixed time, D-167); the held import row, the overdue
// erasure request with a task that gave up, the completed erasure with its tombstone and both report rows exist; and a
// second run writes nothing (row counts and contents equal). Synthetic data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { REASON_ORDER } from '@/lib/consent/schema';
import { checkAudience, erasureQueue, exemptionUse, lateOptOuts } from '@/lib/optbook/views';
import { seedDemo } from '../../scripts/seed-demo';
import { DEMO_AT, DEMO_EARLY_AT, DEMO_ORG, demoEmail, demoName, demoSummary, MARKER_CASE, OVERDUE_NAME, REASON_SOURCES, seedOptbookDemo } from '../../scripts/seed-optbook-demo';
import { resetAuthTables } from '../helpers/auth';
import { db } from './helpers/db';

const TABLES = ['Contact', 'ContactIdentifier', 'ConsentEvent', 'DecisionRecord', 'SendLog', 'EvidenceSnapshot', 'ErasureRequest', 'ErasureTask', 'Tombstone', 'ImportBatch', 'ImportRow', 'AuditEvent'];

let orgId = '';
let first: Awaited<ReturnType<typeof seedOptbookDemo>>;

/** Every row of every optbook table (and AuditEvent) for the org, ordered by id, as JSON. */
async function snapshot(org: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const t of TABLES) {
    const rows = await db.$queryRawUnsafe<Record<string, unknown>[]>(`SELECT * FROM "${t}" WHERE "orgId" = $1::uuid ORDER BY id`, org);
    out[t] = JSON.stringify(rows, (_k, v: unknown) => (typeof v === 'bigint' ? v.toString() : v));
  }
  return out;
}

async function contactId(caseId: string): Promise<string> {
  if (caseId === 'WE-29') {
    // the person who re-subscribed after the demo time (D-168); createContact gives them no display name
    const i = await db.contactIdentifier.findFirstOrThrow({ where: { orgId, channel: 'email', value: demoEmail('WE-29') } });
    return i.contactId;
  }
  return (await db.contact.findFirstOrThrow({ where: { orgId, displayName: demoName(caseId) } })).id;
}

beforeAll(async () => {
  await resetAuthTables();
  await seedDemo();
  first = await seedOptbookDemo();
  orgId = first.orgId;
  console.log(first.lines.join('\n'));
}, 240_000);
afterAll(resetAuthTables);

describe('4.1 the optbook demo seed', () => {
  it('seeds the acme demo org on the first run', async () => {
    expect(first.seeded).toBe(true);
    expect((await db.org.findUniqueOrThrow({ where: { slug: DEMO_ORG } })).id).toBe(orgId);
  });

  it('every reason code appears in the checker, each for its source case, at the fixed demo time (D-165, D-167)', async () => {
    const found: string[] = [];
    for (const code of REASON_ORDER) {
      const src = REASON_SOURCES[code]!;
      const expected = await contactId(src.caseId);
      const r = await checkAudience({ orgId }, { message: src.message, at: src.at });
      if (!r.ok) throw new Error(r.error);
      expect(r.reasons[code] ?? [], `${code} for ${src.caseId} at ${src.at}`).toContain(expected);
      found.push(code);
    }
    expect(found).toEqual([...REASON_ORDER]);
    const s = await demoSummary(orgId);
    expect(s.reasonsAtDemo).toEqual(REASON_ORDER.filter((c) => c !== 'NO_RULE_SET_IN_FORCE'));
    expect(s.reasonsAtEarly).toEqual(['NO_RULE_SET_IN_FORCE']);
    expect(REASON_SOURCES.NO_RULE_SET_IN_FORCE!.at).toBe(DEMO_EARLY_AT);
    console.log(`demo-seed: reason codes ${found.length}/${REASON_ORDER.length} (${s.reasonsAtDemo.length} at ${DEMO_AT}, NO_RULE_SET_IN_FORCE at ${DEMO_EARLY_AT})`);
  });

  it('IM-02 is still held, unresolved, in the committed import of the PRD sample', async () => {
    const batch = await db.importBatch.findFirstOrThrow({ where: { orgId, status: 'committed' } });
    const held = await db.importRow.findMany({ where: { orgId, batchId: batch.id, outcome: 'HOLD_REVIEW' } });
    expect(held.map((r) => [r.rowNumber, r.resolution])).toEqual([[2, null]]);
    expect(await db.importRow.count({ where: { orgId, batchId: batch.id } })).toBe(19);
  });

  it('one erasure request is overdue at the demo time with a task that gave up; one completed erasure keeps an active tombstone', async () => {
    const overdueContact = await db.contact.findFirstOrThrow({ where: { orgId, displayName: OVERDUE_NAME } });
    const queue = await erasureQueue({ orgId }, DEMO_AT);
    const overdue = queue.filter((q) => q.status.overdue);
    expect(overdue.map((q) => q.contactId)).toEqual([overdueContact.id]);
    expect(overdue[0]!.tasks.filter((t) => t.state === 'DEAD').map((t) => t.system)).toEqual(['warehouse_mock']);
    const marker = await contactId(MARKER_CASE);
    expect(queue.find((q) => q.contactId === marker)?.status.state).toBe('IN_PROGRESS');

    const completed = await db.erasureRequest.findMany({ where: { orgId, completedAt: { not: null } }, include: { tombstones: true } });
    expect(completed).toHaveLength(2);
    expect(completed.some((r) => r.tombstones.some((t) => t.status === 'active'))).toBe(true);
    expect(completed.some((r) => r.tombstones.some((t) => t.status === 'lifted'))).toBe(true);
    for (const r of completed) expect(await db.contact.count({ where: { id: r.contactId } })).toBe(0);
  });

  it('both reports have rows: WE-20 in the exemption-use report, AU-03 in the late-opt-out report', async () => {
    const we20 = await contactId('WE-20');
    const ex = (await exemptionUse({ orgId })).filter((r) => r.contactId === we20);
    expect(ex.map((r) => [r.channel, r.purpose, r.outcome, r.exempted])).toEqual([['email', 'transactional', 'allow', ['GLOBAL_UNSUBSCRIBE']]]);
    const we27 = await contactId('WE-27');
    const late = (await lateOptOuts({ orgId })).filter((r) => r.contactId === we27);
    expect(late.map((r) => [r.send.sent_at, r.hindsight_reasons])).toEqual([['2026-11-20T15:00:00Z', ['PURPOSE_OPT_OUT']]]);
  });

  it('a second run writes nothing: row counts and contents are equal', async () => {
    const before = await snapshot(orgId);
    const again = await seedOptbookDemo();
    expect(again.seeded).toBe(false);
    expect(await snapshot(orgId)).toEqual(before);
    console.log(`demo-seed: second run wrote nothing (${TABLES.map((t) => `${t} ${JSON.parse(before[t]!).length}`).join(', ')})`);
  }, 120_000);
});
