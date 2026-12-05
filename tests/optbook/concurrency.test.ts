// Work item 2.7 (exit criterion 10, D-063): a specified interleaving, not a sample. Connection A takes the contact
// lock and inserts the SendLog row that brings the count to the cap; sendMessage on connection B is started and is
// seen waiting in pg_locks; A commits; B's stored decision is a FREQUENCY_CAP deny. Had B not waited, it would have
// allowed (shown by deciding on what B could see before A committed).
import { beforeEach, describe, expect, it } from 'vitest';
import { decide } from '@/lib/consent/decide';
import { OPTBOOK } from '@/lib/optbook/config';
import { sendMessage } from '@/lib/optbook/send';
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
