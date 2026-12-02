// Work item 2.7 (exit criterion 7, D-064, D-047): one DecisionRecord per well-formed send attempt, a SendLog row only
// on allow and only from a mock adapter, nothing stored for a malformed message, the decided message never in its own
// recent_sends, and the inbound STOP path.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { withOrg } from '@/core/db/rls';
import { decide } from '@/lib/consent/decide';
import type { ConsentEvent } from '@/lib/consent/schema';
import { OPTBOOK } from '@/lib/optbook/config';
import { contactState, loadEvents } from '@/lib/optbook/ledger';
import { inboundStop, recentSends, sendMessage } from '@/lib/optbook/send';
import { loadGolden } from '../consent/helpers/golden';
import { resetAuthTables } from '../helpers/auth';
import { count, db, insertEvents, newOrg, rawContact, rawEvents } from './helpers/db';
import { replay } from '@/lib/consent/ledger';

beforeEach(resetAuthTables);

const golden = loadGolden('decisions');
const WE = (id: string) => golden.cases.find((c) => c.id === id)!;
const AT = '2026-11-20T15:00:00Z';

/** A contact with an email and SMS identifier holding a golden case's ledger. */
async function contactWith(events: readonly ConsentEvent[]) {
  const { orgId, ctx } = await newOrg();
  const contactId = await rawContact(orgId, [
    { channel: 'email', value: `send-${randomUUID().slice(0, 8)}@example.com` },
    { channel: 'sms', value: '+15550100123' },
  ]);
  await insertEvents(orgId, contactId, events);
  return { orgId, ctx, contactId };
}

describe('2.7 sendMessage', () => {
  it('an allowed send writes exactly one DecisionRecord and one SendLog row linked by decisionId', async () => {
    const { ctx, contactId } = await contactWith(WE('WE-01').input.events);
    const r = await sendMessage(ctx, { contactId, channel: 'email', purpose: 'newsletter', messageId: 'm-1' }, AT);
    if (!r.ok) throw new Error(r.error);
    expect(r.decision.outcome).toBe('allow');
    const decisions = await db.decisionRecord.findMany();
    const sends = await db.sendLog.findMany();
    expect(decisions).toHaveLength(1);
    expect(sends).toHaveLength(1);
    expect(sends[0]!.decisionId).toBe(decisions[0]!.id);
    expect(sends[0]!.adapter).toBe('mock-email');
  });

  it('a denied send writes one DecisionRecord and no SendLog row', async () => {
    const { ctx, contactId } = await contactWith(WE('WE-05').input.events);
    const r = await sendMessage(ctx, { contactId, channel: 'email', purpose: 'newsletter' }, AT);
    if (!r.ok) throw new Error(r.error);
    expect(r.decision.outcome).toBe('deny');
    expect([await count('DecisionRecord'), await count('SendLog')]).toEqual([1, 0]);
  });

  it('an unknown purpose, an unknown channel, an unknown contact and a channel with no identifier write neither', async () => {
    const { orgId, ctx, contactId } = await contactWith(WE('WE-01').input.events);
    const noSms = await rawContact(orgId, [{ channel: 'email', value: 'email.only@example.com' }]);
    expect(await sendMessage(ctx, { contactId, channel: 'email', purpose: 'raffle' }, AT)).toEqual({ ok: false, error: 'UNKNOWN_PURPOSE' });
    expect(await sendMessage(ctx, { contactId, channel: 'fax', purpose: 'newsletter' }, AT)).toEqual({ ok: false, error: 'UNKNOWN_CHANNEL' });
    expect(await sendMessage(ctx, { contactId: randomUUID(), channel: 'email', purpose: 'newsletter' }, AT)).toEqual({ ok: false, error: 'UNKNOWN_CONTACT' });
    expect(await sendMessage(ctx, { contactId: noSms, channel: 'sms', purpose: 'transactional' }, AT)).toEqual({ ok: false, error: 'NO_IDENTIFIER' });
    expect([await count('DecisionRecord'), await count('SendLog')]).toEqual([0, 0]);
  });

  it('a transactional send that uses an exemption has TRANSACTIONAL_EXEMPTION in the stored reasons', async () => {
    const c = golden.cases.find(
      (x) => x.expected.outcome === 'allow' && x.expected.reasons.some((r: { code: string }) => r.code === 'TRANSACTIONAL_EXEMPTION') && !x.input.recent_sends.length && !x.input.tombstone_match,
    )!;
    const { ctx, contactId } = await contactWith(c.input.events);
    const r = await sendMessage(ctx, { contactId, ...c.input.message }, c.input.at);
    if (!r.ok) throw new Error(r.error);
    const stored = await db.decisionRecord.findUniqueOrThrow({ where: { id: r.decisionId } });
    expect((stored.reasons as { code: string }[]).map((x) => x.code)).toContain('TRANSACTIONAL_EXEMPTION');
    expect(stored.outcome).toBe('allow');
    expect(await count('SendLog')).toBe(1);
  });

  it('the message being decided is not in its own recent_sends: under a cap of 3, four sends at one time give allow x3, deny', async () => {
    const rs = OPTBOOK.config.rule_sets.find((r) => r.id === 'RS-STRICT' && r.version === 1)!;
    expect(rs.frequency.max_marketing_sends.email).toBe(3);
    const { ctx, contactId } = await contactWith(WE('WE-01').input.events);
    const outcomes: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      const r = await sendMessage(ctx, { contactId, channel: 'email', purpose: 'newsletter' }, AT);
      if (!r.ok) throw new Error(r.error);
      outcomes.push(`${r.decision.outcome}${r.decision.reasons.map((x) => `:${x.code}`).join('')}`);
    }
    expect(outcomes).toEqual(['allow', 'allow', 'allow', 'deny:FREQUENCY_CAP']);
    expect([await count('DecisionRecord'), await count('SendLog')]).toEqual([4, 3]);
  });

  it('the 35 golden decisions are equal with the full send log and with the trimmed one', async () => {
    const { orgId, ctx } = await newOrg();
    for (const c of golden.cases) {
      const contactId = await rawContact(orgId);
      await insertEvents(orgId, contactId, c.input.events);
      // an old send outside every window, so the trimmed log really is shorter than the full one
      const all = [...c.input.recent_sends, { channel: 'email', purpose: 'newsletter', sent_at: '2025-01-01T00:00:00Z' }];
      for (const s of all) await db.sendLog.create({ data: { orgId, contactId, channel: s.channel, purpose: s.purpose, sentAt: s.sent_at, adapter: 'golden' } });
      const { events, trimmed } = await withOrg(ctx, async (tx) => ({ events: await loadEvents(tx, orgId, contactId), trimmed: await recentSends(tx, orgId, contactId, c.input.at) }));
      expect(trimmed.length).toBeLessThan(all.length);
      const base = { at: c.input.at, message: c.input.message, events, tombstone_match: c.input.tombstone_match };
      expect(decide({ ...base, recent_sends: all }, OPTBOOK.config), c.id).toStrictEqual(c.expected);
      expect(decide({ ...base, recent_sends: trimmed }, OPTBOOK.config), c.id).toStrictEqual(c.expected);
    }
  });
});

describe('2.7 inboundStop (PRD §5c, D-076; exit criterion 3 for this write path)', () => {
  it('twice for a number on file appends one OPT_OUT(sms, null) with method api', async () => {
    const { ctx, contactId } = await contactWith(WE('WE-01').input.events);
    const first = await inboundStop(ctx, '+1 555 010 0123', AT);
    const second = await inboundStop(ctx, '+15550100123', '2026-11-20T15:00:05Z');
    expect(first).toMatchObject({ ok: true, contactId, appended: 1, created: false });
    expect(second).toMatchObject({ ok: true, contactId, appended: 0, created: false });
    const stops = (await rawEvents(ctx.orgId, contactId)).filter((e) => e.type === 'OPT_OUT');
    expect(stops.map((e) => [e.channel, e.purpose, e.method])).toEqual([['sms', null, 'api']]);
    expect(await contactState(ctx, contactId)).toEqual(replay(await rawEvents(ctx.orgId, contactId)));
  });

  it('for a number not on file creates one contact with one event; a second call creates nothing more', async () => {
    const { ctx } = await newOrg();
    const first = await inboundStop(ctx, '+15550100777', AT);
    const second = await inboundStop(ctx, '+15550100777', '2026-11-20T15:01:00Z');
    if (!first.ok || !second.ok) throw new Error('refused');
    expect([first.created, first.appended, second.created, second.appended]).toEqual([true, 1, false, 0]);
    expect(second.contactId).toBe(first.contactId);
    expect([await count('Contact'), await count('ConsentEvent')]).toEqual([1, 1]);
    expect(await contactState(ctx, first.contactId)).toEqual(replay(await rawEvents(ctx.orgId, first.contactId)));
  });

  it('a number without a country prefix is refused and nothing is written', async () => {
    const { ctx } = await newOrg();
    expect(await inboundStop(ctx, '555 010 0199', AT)).toEqual({ ok: false, error: 'BAD_IDENTIFIER' });
    expect(await count('Contact')).toBe(0);
  });
});

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? (n === 'generated' ? [] : walk(p)) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });

describe('2.7 only the mock adapters write SendLog, always with decisionId', () => {
  it('sendLog.create appears only in the two adapters, each passing decisionId', () => {
    const hits = walk('src').filter((f) => /sendLog\s*\.\s*(create|createMany)\b/.test(readFileSync(f, 'utf8')));
    expect(hits.sort()).toEqual(['src/lib/optbook/adapters/mock-email.ts', 'src/lib/optbook/adapters/mock-sms.ts']);
    for (const f of hits) expect(readFileSync(f, 'utf8')).toMatch(/decisionId: s\.decisionId/);
  });
});
