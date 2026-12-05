// Work item 3.4 (exit criterion 2, D-101, D-107): restrictive facts and region/offset facts recorded by an admin,
// with AC-a5 after each.
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { replay } from '@/lib/consent/ledger';
import { recordRestrictive, setFacts } from '@/lib/optbook/admin';
import { contactState } from '@/lib/optbook/ledger';
import { decisionCase } from '../consent/helpers/golden';
import { resetAuthTables } from '../helpers/auth';
import { count, db, insertEvents, newOrg, rawContact, rawEvents } from './helpers/db';

beforeEach(resetAuthTables);

const AT = '2026-11-21T10:00:00Z';

async function contact() {
  const { orgId, ctx } = await newOrg();
  const cid = await rawContact(orgId, [{ channel: 'email', value: 'admin-w@example.com' }]);
  await insertEvents(orgId, cid, decisionCase('WE-01').input.events);
  return { orgId, ctx, cid, user: randomUUID() };
}

const a5 = async (c: { orgId: string; ctx: { orgId: string }; cid: string }) => expect(await contactState(c.ctx, c.cid)).toEqual(replay(await rawEvents(c.orgId, c.cid)));

describe('3.4 recordRestrictive', () => {
  it('records a global unsubscribe as the user with an admin/<uuid> reference and the note in a snapshot', async () => {
    const c = await contact();
    expect(await recordRestrictive(c.ctx, { contactId: c.cid, kind: 'global_unsubscribe', note: 'Phoned support, ticket 88' }, c.user, AT)).toEqual({ ok: true, appended: 1 });
    const e = (await rawEvents(c.orgId, c.cid)).find((x) => x.type === 'GLOBAL_UNSUBSCRIBE')!;
    expect(e).toMatchObject({ actor: { kind: 'user', id: c.user }, source: 'admin', method: 'form', channel: null, purpose: null });
    expect(e.evidence_ref).toMatch(/^admin\/[0-9a-f-]{36}$/);
    const snap = await db.evidenceSnapshot.findFirstOrThrow({ where: { orgId: c.orgId, evidenceRef: e.evidence_ref! } });
    expect(snap.body).toEqual({ kind: 'global_unsubscribe', user_id: c.user, note: 'Phoned support, ticket 88' });
    expect(await count('AuditEvent', `"orgId" = $1::uuid AND action = 'optbook.event.recorded'`, c.orgId)).toBe(1);
    await a5(c);
  });

  it('refuses an empty note, accepts the same note twice, and refuses a complaint clear', async () => {
    const c = await contact();
    expect(await recordRestrictive(c.ctx, { contactId: c.cid, kind: 'suppression_add', channel: 'email', suppression: 'hard_bounce', note: ' ' }, c.user, AT)).toEqual({ ok: false, error: 'MISSING_EVIDENCE' });
    const add = { contactId: c.cid, kind: 'suppression_add' as const, channel: 'email', suppression: 'hard_bounce' as const, note: 'ticket 9' };
    expect(await recordRestrictive(c.ctx, add, c.user, AT)).toEqual({ ok: true, appended: 1 });
    expect(await recordRestrictive(c.ctx, add, c.user, AT)).toEqual({ ok: true, appended: 1 });
    expect(await recordRestrictive(c.ctx, { ...add, kind: 'suppression_clear', note: 'bounce fixed, ticket 9' }, c.user, '2026-11-21T11:00:00Z')).toEqual({ ok: true, appended: 1 });
    expect(await recordRestrictive(c.ctx, { ...add, kind: 'suppression_clear', suppression: 'complaint' }, c.user, AT)).toEqual({ ok: false, error: 'COMPLAINT_NOT_CLEARABLE' });
    await a5(c);
  });

  it('an unknown contact is a value and writes nothing', async () => {
    const c = await contact();
    const before = await count('EvidenceSnapshot');
    expect(await recordRestrictive(c.ctx, { contactId: randomUUID(), kind: 'global_unsubscribe', note: 'x' }, c.user, AT)).toEqual({ ok: false, error: 'UNKNOWN_CONTACT' });
    expect(await count('EvidenceSnapshot')).toBe(before);
  });
});

describe('3.4 setFacts', () => {
  it('writes FACT_SET events as the user and refuses an offset outside -720..840 with the engine’s code', async () => {
    const c = await contact();
    expect(await setFacts(c.ctx, { contactId: c.cid, region: 'R-NORTH', utcOffsetMinutes: -300 }, c.user, AT)).toEqual({ ok: true, appended: 2 });
    const facts = (await rawEvents(c.orgId, c.cid)).filter((e) => e.type === 'FACT_SET' && e.actor.kind === 'user');
    expect(facts.map((e) => [e.fact, e.value, e.actor.kind, e.method, e.source]).sort()).toEqual([
      ['region', 'R-NORTH', 'user', 'form', 'admin'],
      ['utc_offset_minutes', -300, 'user', 'form', 'admin'],
    ]);
    expect(await setFacts(c.ctx, { contactId: c.cid, utcOffsetMinutes: 900 }, c.user, AT)).toEqual({ ok: false, error: 'BAD_FIELD:value' });
    await a5(c);
  });

  it('no admin service writes an OPT_IN (D-101)', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/lib/optbook/admin.ts', 'utf8');
    expect(src).not.toMatch(/type: 'OPT_IN'/);
  });
});
