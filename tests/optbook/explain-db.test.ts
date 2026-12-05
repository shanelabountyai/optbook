// Work item 3.2 (exit criterion 8, AC-f4, D-099): explainAt and lateOptOuts through the database. AU-01 and AU-02 on
// WE-27's stored ledger, AU-03 through lateOptOuts, and every golden decision through explainAt as known.
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { identifierHash } from '@/lib/consent/identity';
import { OPTBOOK } from '@/lib/optbook/config';
import { orgKey } from '@/lib/optbook/keys';
import { explainAt, lateOptOuts } from '@/lib/optbook/views';
import { decisionCase, loadGolden, subsetEqual } from '../consent/helpers/golden';
import { resetAuthTables } from '../helpers/auth';
import { db, insertEvents, newOrg, rawContact } from './helpers/db';

beforeEach(resetAuthTables);

let golden = [0, 0];
afterAll(() => console.log(`explain-db: decisions ${golden[0]}/${golden[1]} (explainAt as known)`));

const audit = loadGolden('audit');
const au = (id: string) => audit.cases.find((c) => c.id === id)!;

async function stored(caseId: string, sends: { channel: string; purpose: string; sent_at: string }[] = [], identifiers: { channel: string; value: string }[] = []) {
  const { orgId, ctx } = await newOrg();
  const wc = decisionCase(caseId);
  const contactId = await rawContact(orgId, identifiers);
  await insertEvents(orgId, contactId, wc.input.events);
  for (const s of sends) await db.sendLog.create({ data: { orgId, contactId, channel: s.channel, purpose: s.purpose, sentAt: s.sent_at, adapter: 'golden' } });
  return { orgId, ctx, contactId, wc };
}

describe('3.2 explainAt: AU-01 and AU-02 on WE-27 stored', () => {
  it('as known at 2026-11-20T15:00:00Z: allow, with the opt-out listed as not yet known', async () => {
    const s = await stored('WE-27');
    const r = await explainAt(s.ctx, s.contactId, s.wc.input.message, s.wc.input.at, 'as_known');
    if (!r.ok) throw new Error(r.error);
    expect(subsetEqual({ outcome: r.decision.outcome, not_yet_known: r.trace.not_yet_known }, au('AU-01').expected)).toBe(true);
    expect(r.notYetKnown.map((x) => x.eventId)).toEqual(['WE-27-e5']);
    const ids = new Set(s.wc.input.events.map((e: { event_id: string }) => e.event_id));
    for (const x of [...r.sentences, ...r.notYetKnown]) if (x.eventId) expect(ids.has(x.eventId), x.text).toBe(true);
  });

  it('in hindsight: deny PURPOSE_OPT_OUT, the sentence naming the event it rests on', async () => {
    const s = await stored('WE-27');
    const r = await explainAt(s.ctx, s.contactId, s.wc.input.message, s.wc.input.at, 'hindsight');
    if (!r.ok) throw new Error(r.error);
    expect(subsetEqual({ outcome: r.decision.outcome, reason_codes: r.decision.reasons.map((x) => x.code) }, au('AU-02').expected)).toBe(true);
    const opt = r.sentences.find((x) => x.key === 'PURPOSE_OPT_OUT')!;
    expect(opt.eventId).toBe(r.decision.reasons[0]!.detail && 'event_id' in r.decision.reasons[0]!.detail ? r.decision.reasons[0]!.detail.event_id : null);
    expect(opt.eventId).not.toBeNull();
  });

  it('an unknown contact, channel or purpose is a value, not a throw', async () => {
    const s = await stored('WE-27');
    expect(await explainAt(s.ctx, randomUUID(), s.wc.input.message, s.wc.input.at, 'as_known')).toEqual({ ok: false, error: 'UNKNOWN_CONTACT' });
    expect(await explainAt(s.ctx, s.contactId, { channel: 'fax', purpose: 'newsletter' }, s.wc.input.at, 'as_known')).toEqual({ ok: false, error: 'UNKNOWN_CHANNEL' });
  });
});

describe('3.2 lateOptOuts: AU-03', () => {
  it('lists the send that was allowed on what was known and denied on what was true', async () => {
    const c = au('AU-03');
    const s = await stored('WE-27', c.input.sends);
    const rows = await lateOptOuts(s.ctx);
    expect(rows.map((r) => r.contactId)).toEqual([s.contactId]);
    expect(subsetEqual({ exposures: rows.map((x) => ({ send: x.send, hindsight_reasons: x.hindsight_reasons, late_events: x.late_events })) }, c.expected)).toBe(true);
  });
});

describe('3.2 every golden decision through explainAt as known', () => {
  const decisions = loadGolden('decisions');
  it.each(decisions.cases.map((c) => [c.id, c] as const))('%s', async (id, c) => {
    const tombstoned = id === 'WE-29';
    const address = `${id.toLowerCase()}@example.com`;
    const s = await stored(id, c.input.recent_sends, tombstoned ? [{ channel: 'email', value: address }] : []);
    if (tombstoned) {
      // a tombstone of the same address written for another contact, whose request precedes T (D-099)
      const req = await db.erasureRequest.create({ data: { orgId: s.orgId, contactId: randomUUID(), requestedAt: '2026-11-01T00:00:00Z', dueAt: '2026-12-01T00:00:00Z', ruleSetId: 'RS-STRICT', ruleSetVersion: 1 } });
      const kid = OPTBOOK.keys.tombstone;
      await db.tombstone.create({ data: { orgId: s.orgId, hash: identifierHash(orgKey(s.orgId, 'tombstone', kid), 'email', address), channel: 'email', kid, requestId: req.id, status: 'active' } });
    }
    const r = await explainAt(s.ctx, s.contactId, c.input.message, c.input.at, 'as_known');
    if (!r.ok) throw new Error(r.error);
    const ok = isDeepStrictEqual(r.decision, c.expected);
    golden = [golden[0]! + (ok ? 1 : 0), golden[1]! + 1];
    expect(r.decision).toStrictEqual(c.expected);
  });
});
