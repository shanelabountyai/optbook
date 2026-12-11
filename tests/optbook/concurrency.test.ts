// Work item 2.7 (exit criterion 10, D-063): a specified interleaving, not a sample. Connection A takes the contact
// lock and inserts the SendLog row that brings the count to the cap; sendMessage on connection B is started and is
// seen waiting in pg_locks; A commits; B's stored decision is a FREQUENCY_CAP deny. Had B not waited, it would have
// allowed (shown by deciding on what B could see before A committed).
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { decide } from '@/lib/consent/decide';
import { recordRestrictive } from '@/lib/optbook/admin';
import { OPTBOOK } from '@/lib/optbook/config';
import { verifyStoredDecision } from '@/lib/optbook/proof';
import { inboundStop, sendMessage } from '@/lib/optbook/send';
import { loadGolden } from '../consent/helpers/golden';
import { resetAuthTables } from '../helpers/auth';
import { db, insertEvents, newOrg, rawConnection, rawContact, waitingAdvisoryLocks } from './helpers/db';

beforeEach(resetAuthTables);

const AT = '2026-11-20T15:00:00Z';
const we01 = loadGolden('decisions').cases.find((c) => c.id === 'WE-01')!;

describe('2.7 concurrency on the contact lock', () => {
  it('B waits for A and then denies on the frequency cap', { timeout: 30_000 }, async () => {
    const { orgId, ctx } = await newOrg();
    const contactId = await rawContact(orgId, [{ channel: 'email', value: 'lock.test@example.com' }]);
    await insertEvents(orgId, contactId, we01.input.events);
    for (const t of ['2026-11-20T09:00:00Z', '2026-11-20T10:00:00Z']) {
      await db.sendLog.create({ data: { orgId, contactId, channel: 'email', purpose: 'newsletter', sentAt: t, adapter: 'test' } });
    }
    // what B would see without waiting: two sends under a cap of three, so allow
    const before = [
      { channel: 'email', purpose: 'newsletter', sent_at: '2026-11-20T09:00:00Z' },
      { channel: 'email', purpose: 'newsletter', sent_at: '2026-11-20T10:00:00Z' },
    ];
    expect(decide({ at: AT, message: { channel: 'email', purpose: 'newsletter' }, events: we01.input.events, recent_sends: before, tombstone_match: false }, OPTBOOK.config).outcome).toBe('allow');

    const a = await rawConnection();
    try {
      await a.query('BEGIN');
      await a.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`optbook:${orgId}:${contactId}`]);
      await a.query(
        `INSERT INTO "SendLog" (id, "orgId", "contactId", channel, purpose, "sentAt", adapter) VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 'email', 'newsletter', '2026-11-20T11:00:00Z', 'test')`,
        [orgId, contactId],
      );
      const b = sendMessage(ctx, { contactId, channel: 'email', purpose: 'newsletter' }, AT);
      let waiting = 0;
      for (let i = 0; i < 100 && waiting === 0; i += 1) {
        waiting = await waitingAdvisoryLocks();
        if (!waiting) await new Promise((r) => setTimeout(r, 20));
      }
      expect(waiting).toBeGreaterThan(0);
      await a.query('COMMIT');
      const r = await b;
      if (!r.ok) throw new Error(r.error);
      expect(r.decision.outcome).toBe('deny');
      expect(r.decision.reasons.map((x) => x.code)).toEqual(['FREQUENCY_CAP']);
      const stored = await db.decisionRecord.findUniqueOrThrow({ where: { id: r.decisionId } });
      expect(stored.outcome).toBe('deny');
    } finally {
      await a.query('ROLLBACK').catch(() => {});
      await a.end();
    }
  });
});

// PRD H item 15 (D-207): an opt-out that commits while a send waits on the contact lock, recorded one minute after
// the send's caller read the clock. The send's decision time is read after the lock, so the opt-out is known.
describe('PRD H 15: the send decides at a time read after the contact lock', () => {
  it('an opt-out committed while B waits denies B', { timeout: 30_000 }, async () => {
    const { orgId, ctx } = await newOrg();
    const contactId = await rawContact(orgId, [{ channel: 'email', value: 'late.optout@example.com' }]);
    await insertEvents(orgId, contactId, we01.input.events);
    const optOut = { ...we01.input.events[2]!, event_id: 'H15-e5', type: 'OPT_OUT' as const, occurred_at: '2026-11-20T15:01:00Z', recorded_at: '2026-11-20T15:01:00Z', method: 'form' as const, evidence_ref: null };
    const a = await rawConnection();
    try {
      await a.query('BEGIN');
      await a.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`optbook:${orgId}:${contactId}`]);
      // B's caller read the clock at AT; the clock B reads under the lock says two minutes later
      const clock = () => '2026-11-20T15:02:00Z';
      const b = sendMessage(ctx, { contactId, channel: 'email', purpose: 'newsletter' }, clock);
      let waiting = 0;
      for (let i = 0; i < 100 && waiting === 0; i += 1) {
        waiting = await waitingAdvisoryLocks();
        if (!waiting) await new Promise((r) => setTimeout(r, 20));
      }
      expect(waiting).toBeGreaterThan(0);
      await insertEvents(orgId, contactId, [optOut]); // committed before A releases the lock B waits on
      await a.query('COMMIT');
      const r = await b;
      if (!r.ok) throw new Error(r.error);
      expect(r.decision.outcome).toBe('deny');
      expect(r.sendLogId).toBeNull();
    } finally {
      await a.query('ROLLBACK').catch(() => {});
      await a.end();
    }
  });
});

// D-209: the D-207 known limit, reverse interleaving. An admin read its clock one minute before a send's decision
// time, then waited on the contact lock until the send committed `allow`. Commit order is all that matters, so the
// test runs them in that order. The opt-out is recorded one second after the decision (D-074), and proof still matches.
describe('D-209: a writer that read its clock before a committed send', () => {
  it('records after the decision; the stored allow still verifies MATCH', { timeout: 30_000 }, async () => {
    const { orgId, ctx } = await newOrg();
    const contactId = await rawContact(orgId, [{ channel: 'email', value: 'early.clock@example.com' }]);
    await insertEvents(orgId, contactId, we01.input.events);
    const s = await sendMessage(ctx, { contactId, channel: 'email', purpose: 'newsletter' }, AT);
    if (!s.ok) throw new Error(s.error);
    expect(s.decision.outcome).toBe('allow');
    const early = '2026-11-20T14:59:00Z';
    expect(await recordRestrictive(ctx, { contactId, kind: 'global_unsubscribe', note: 'Phoned support' }, randomUUID(), early)).toEqual({ ok: true, appended: 1 });
    const e = (await db.consentEvent.findMany({ where: { orgId, contactId, type: 'GLOBAL_UNSUBSCRIBE' } }))[0]!;
    expect([e.occurredAt, e.recordedAt]).toEqual([early, '2026-11-20T15:00:01Z']);
    expect(await verifyStoredDecision(ctx, s.decisionId)).toEqual({ ok: true, result: 'MATCH' });
  });
});

// PRD H item 24 (D-207): two inbound STOPs for one number not on file. A holds the number's lock and has inserted
// the contact and identifier, uncommitted, as a first inboundStop would. B must wait, then find A's contact.
describe('PRD H 24: two inbound STOPs for one unknown number', () => {
  it('the second waits for the first and appends to its contact; no raw unique-index error', { timeout: 30_000 }, async () => {
    const { orgId, ctx } = await newOrg();
    const number = '+15550100888';
    const a = await rawConnection();
    try {
      await a.query('BEGIN');
      await a.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`optbook:${orgId}:id:sms:${number}`]);
      const { rows } = await a.query(`INSERT INTO "Contact" (id, "orgId") VALUES (gen_random_uuid(), $1::uuid) RETURNING id`, [orgId]);
      const first = rows[0].id as string;
      await a.query(`INSERT INTO "ContactIdentifier" (id, "orgId", "contactId", channel, value) VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 'sms', $3)`, [orgId, first, number]);
      const b = inboundStop(ctx, number, AT);
      let waiting = 0; // B must be waiting on the number's lock, so it cannot have looked the number up yet
      for (let i = 0; i < 100 && waiting === 0; i += 1) {
        waiting = await waitingAdvisoryLocks();
        if (!waiting) await new Promise((r) => setTimeout(r, 20));
      }
      expect(waiting).toBeGreaterThan(0);
      await a.query('COMMIT');
      const r = await b;
      expect(r).toMatchObject({ ok: true, contactId: first, created: false, appended: 1 });
    } finally {
      await a.query('ROLLBACK').catch(() => {});
      await a.end();
    }
  });
});
