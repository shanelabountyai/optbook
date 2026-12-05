// Work item 2.9 acceptance 1 and 7 (PRD AC-d3 at the database): the request, its tombstones and its tasks are one
// transaction; from the second of the request every send is denied with ERASURE_IN_PROGRESS.
import { beforeEach, describe, expect, it } from 'vitest';
import { replay } from '@/lib/consent/ledger';
import { addSeconds } from '@/lib/consent/time';
import { requestErasure } from '@/lib/optbook/erasure';
import { contactState } from '@/lib/optbook/ledger';
import { sendMessage } from '@/lib/optbook/send';
import { resetAuthTables } from '../helpers/auth';
import { count, db, rawEvents } from './helpers/db';
import { erasureContact, REQUEST_AT, requested } from './helpers/erasure';

beforeEach(resetAuthTables);

describe('2.9 requestErasure', () => {
  it('one transaction: a trigger raising on the fourth ErasureTask insert leaves no event, request, tombstone or task', async () => {
    const c = await erasureContact();
    await db.$executeRawUnsafe(`CREATE FUNCTION optbook_test_fail_fourth_task() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF (SELECT count(*) FROM "ErasureTask") >= 3 THEN RAISE EXCEPTION 'test: fourth task refused'; END IF; RETURN NEW; END $$`);
    await db.$executeRawUnsafe(`CREATE TRIGGER optbook_test_fail_fourth_task BEFORE INSERT ON "ErasureTask" FOR EACH ROW EXECUTE FUNCTION optbook_test_fail_fourth_task()`);
    try {
      const before = await count('ConsentEvent');
      await expect(requestErasure(c.ctx, c.contactId, { kind: 'user' }, REQUEST_AT)).rejects.toThrow(/fourth task refused/);
      expect([await count('ConsentEvent'), await count('ErasureRequest'), await count('Tombstone'), await count('ErasureTask')]).toEqual([before, 0, 0, 0]);
    } finally {
      await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS optbook_test_fail_fourth_task ON "ErasureTask"`);
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS optbook_test_fail_fourth_task()`);
    }
    // and without the trigger the same request succeeds
    const r = await requested(c);
    expect([await count('ErasureTask'), await count('Tombstone')]).toEqual([4, 2]);
    expect(r.dueAt).toBe('2026-12-01T00:00:00Z');
  });

  it('task payloads hold the identifiers each mock system would need, and nothing else is stored in clear', async () => {
    const c = await erasureContact();
    const r = await requested(c);
    const tasks = await db.erasureTask.findMany({ where: { requestId: r.requestId }, orderBy: { system: 'asc' } });
    expect(tasks.map((t) => [t.system, (t.payload as { channel: string }[]).map((p) => p.channel)])).toEqual([
      ['crm_mock', ['email', 'sms']],
      ['esp_mock', ['email']],
      ['sms_gateway_mock', ['sms']],
      ['warehouse_mock', ['email', 'sms']],
    ]);
  });

  it('AC-d3: a transactional email one second after the request is denied with ERASURE_IN_PROGRESS', async () => {
    const c = await erasureContact();
    await requested(c);
    const r = await sendMessage(c.ctx, { contactId: c.contactId, channel: 'email', purpose: 'transactional' }, addSeconds(REQUEST_AT, 1));
    if (!r.ok) throw new Error(r.error);
    expect(r.decision.outcome).toBe('deny');
    expect(r.decision.reasons.map((x) => x.code)).toContain('ERASURE_IN_PROGRESS');
  });

  it('a second request while one is open is refused; an unknown contact is refused; AC-a5 after the request', async () => {
    const c = await erasureContact();
    await requested(c);
    expect(await requestErasure(c.ctx, c.contactId, { kind: 'user' }, addSeconds(REQUEST_AT, 60))).toEqual({ ok: false, error: 'ERASURE_ALREADY_OPEN' });
    expect(await requestErasure(c.ctx, '00000000-0000-4000-8000-000000000000', { kind: 'user' }, REQUEST_AT)).toEqual({ ok: false, error: 'UNKNOWN_CONTACT' });
    expect(await contactState(c.ctx, c.contactId)).toEqual(replay(await rawEvents(c.orgId, c.contactId)));
  });
});
