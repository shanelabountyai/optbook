// Work item 3.4 (exit criteria 2 and 9, PRD §5e rule 14, D-096): held import rows approved with a user actor and
// evidence, or declined with nothing written; AC-a5 after an approval.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { identifierHash } from '@/lib/consent/identity';
import type { ImportMapping } from '@/lib/consent/import';
import { factValue, pairStatus, replay } from '@/lib/consent/ledger';
import { selectRuleSet } from '@/lib/consent/ruleset';
import { OPTBOOK } from '@/lib/optbook/config';
import { resolveHeldRow } from '@/lib/optbook/holds';
import { commitImport, previewImport } from '@/lib/optbook/import';
import { orgKey } from '@/lib/optbook/keys';
import { contactState } from '@/lib/optbook/ledger';
import { requestErasure } from '@/lib/optbook/erasure';
import { runErasureWorker } from '@/lib/optbook/erasure-worker';
import { loadGolden, ROOT } from '../consent/helpers/golden';
import { resetAuthTables } from '../helpers/auth';
import { count, db, insertEvents, newOrg, rawContact, rawEvents } from './helpers/db';
import { ackScripts, deps } from './helpers/erasure';

beforeEach(resetAuthTables);

const f = loadGolden('import');
const CSV = readFileSync(join(ROOT, f.csv), 'utf8');
const T0: string = f.import_time;
const LATER = '2026-11-22T09:00:00Z';

/** The PRD's starting ledger and tombstone, the IM sample previewed at T0 and, unless `commit` is false, committed. */
async function setup(commit = true) {
  const { orgId, ctx } = await newOrg();
  const ada = await rawContact(orgId, [{ channel: 'email', value: f.contacts[0].identifier }]);
  await insertEvents(orgId, ada, f.contacts[0].events);
  const req = await db.erasureRequest.create({ data: { orgId, contactId: randomUUID(), requestedAt: '2026-10-01T00:00:00Z', dueAt: '2026-10-31T00:00:00Z', ruleSetId: 'RS-STRICT', ruleSetVersion: 1 } });
  const kid = OPTBOOK.keys.tombstone;
  await db.tombstone.create({ data: { orgId, hash: identifierHash(orgKey(orgId, 'tombstone', kid), 'email', 'gone@example.com'), channel: 'email', kid, requestId: req.id, status: 'active' } });
  const userId = randomUUID();
  const p = await previewImport(ctx, { csv: CSV, mapping: f.mapping as ImportMapping, userId }, T0);
  if (!p.ok) throw new Error(p.error);
  if (commit) {
    const c = await commitImport(ctx, p.batchId, userId, T0);
    if (!c.ok) throw new Error(c.error);
  }
  const row = (n: number) => db.importRow.findFirstOrThrow({ where: { batchId: p.batchId, rowNumber: n } });
  return { orgId, ctx, ada, userId, batchId: p.batchId, row };
}

describe('3.4 resolveHeldRow', () => {
  it('approving IM-02 appends its held drafts as the user, with one snapshot, and leaves email/newsletter pending', async () => {
    const s = await setup();
    const held = await s.row(2);
    expect(held.outcome).toBe('HOLD_REVIEW');
    const before = await rawEvents(s.orgId, s.ada);
    const r = await resolveHeldRow(s.ctx, { rowId: held.id, decision: 'approve', note: 'Checked the signup form archive, ticket 4471' }, s.userId, LATER);
    expect(r).toMatchObject({ ok: true, resolution: 'approved' });
    const after = await rawEvents(s.orgId, s.ada);
    const added = after.filter((e) => !before.some((b) => b.event_id === e.event_id));
    expect(added.length).toBeGreaterThan(0);
    for (const e of added) {
      expect(e.actor).toEqual({ kind: 'user', id: s.userId });
      expect(e.evidence_ref).toBe(`hold/${held.id}`);
      expect(e.method).toBe('import');
      expect(e.recorded_at).toBe(LATER);
    }
    const snap = await db.evidenceSnapshot.findMany({ where: { orgId: s.orgId, evidenceRef: `hold/${held.id}` } });
    expect(snap).toHaveLength(1);
    expect(snap[0]!.body).toEqual({ batch_id: s.batchId, row: 2, user_id: s.userId, note: 'Checked the signup form archive, ticket 4471' });
    expect(await s.row(2)).toMatchObject({ resolution: 'approved', resolvedById: s.userId, resolvedAt: LATER, resolutionEvidenceRef: `hold/${held.id}` });
    // derived by hand, confirmed here (not a golden value): no region fact, RS-STRICT needs confirmation on email, and
    // the 03-01 confirmation is older than the 09-01 opt-in (D-032)
    const rs = (st: ReturnType<typeof replay>) => {
      const sel = selectRuleSet(OPTBOOK.config, factValue(st, 'region'), LATER);
      if (!sel.ok) throw new Error('no rule set');
      return sel.ruleSet;
    };
    const st = replay(after);
    expect(pairStatus(st, rs(st), 'email', 'newsletter')).toBe('pending');
    // and only because of the appended events
    const without = replay(before);
    expect(pairStatus(without, rs(without), 'email', 'newsletter')).not.toBe('pending');
    // AC-a5
    expect(await contactState(s.ctx, s.ada)).toEqual(replay(after));
  });

  it('a decline sets the resolution columns and appends nothing', async () => {
    const s = await setup();
    const held = await s.row(2);
    const events = await count('ConsentEvent', `"orgId" = $1::uuid`, s.orgId);
    expect(await resolveHeldRow(s.ctx, { rowId: held.id, decision: 'decline' }, s.userId, LATER)).toEqual({ ok: true, appended: 0, resolution: 'declined' });
    expect(await count('ConsentEvent', `"orgId" = $1::uuid`, s.orgId)).toBe(events);
    expect(await s.row(2)).toMatchObject({ resolution: 'declined', resolvedById: s.userId, resolvedAt: LATER, resolutionEvidenceRef: null });
  });

  it('refuses a second resolution, a row that is not held, a previewed batch, an empty note and an unknown row', async () => {
    const s = await setup();
    const held = await s.row(2);
    expect(await resolveHeldRow(s.ctx, { rowId: held.id, decision: 'approve', note: '  ' }, s.userId, LATER)).toEqual({ ok: false, error: 'MISSING_EVIDENCE' });
    await resolveHeldRow(s.ctx, { rowId: held.id, decision: 'decline' }, s.userId, LATER);
    expect(await resolveHeldRow(s.ctx, { rowId: held.id, decision: 'approve', note: 'x' }, s.userId, LATER)).toEqual({ ok: false, error: 'ALREADY_RESOLVED' });
    expect(await resolveHeldRow(s.ctx, { rowId: (await s.row(1)).id, decision: 'approve', note: 'x' }, s.userId, LATER)).toEqual({ ok: false, error: 'NOT_HELD' });
    expect(await resolveHeldRow(s.ctx, { rowId: randomUUID(), decision: 'decline' }, s.userId, LATER)).toEqual({ ok: false, error: 'UNKNOWN_ROW' });
    const p = await setup(false);
    expect(await resolveHeldRow(p.ctx, { rowId: (await p.row(2)).id, decision: 'approve', note: 'x' }, p.userId, LATER)).toEqual({ ok: false, error: 'BATCH_NOT_COMMITTED' });
  });

  it('an approval while an erasure is open, or after it completed, writes nothing', async () => {
    const s = await setup();
    const held = await s.row(2);
    const req = await requestErasure(s.ctx, s.ada, { kind: 'user', id: s.userId }, '2026-11-21T00:00:00Z');
    if (!req.ok) throw new Error(req.error);
    const events = await count('ConsentEvent', `"orgId" = $1::uuid`, s.orgId);
    expect(await resolveHeldRow(s.ctx, { rowId: held.id, decision: 'approve', note: 'x' }, s.userId, '2026-11-21T00:00:30Z')).toEqual({ ok: false, error: 'ERASURE_IN_PROGRESS' });
    await runErasureWorker('2026-11-21T00:01:00Z', deps(ackScripts(5)));
    await runErasureWorker('2026-11-21T00:01:05Z', deps(ackScripts(5)));
    const afterErasure = await count('ConsentEvent', `"orgId" = $1::uuid`, s.orgId);
    expect(afterErasure).toBe(events + 1); // the completion event only
    expect(await resolveHeldRow(s.ctx, { rowId: held.id, decision: 'approve', note: 'x' }, s.userId, LATER)).toEqual({ ok: false, error: 'CONTACT_ERASED' });
    expect(await count('ConsentEvent', `"orgId" = $1::uuid`, s.orgId)).toBe(afterErasure);
    expect((await s.row(2)).resolution).toBeNull();
  });
});
