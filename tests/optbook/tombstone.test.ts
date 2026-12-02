// Work item 2.9 acceptance 8 (exit criterion 9, PRD §5d, D-068): after a request the address cannot be re-created;
// after completion, re-subscribing by the person lifts (never deletes) the tombstone and starts a new contact with an
// empty ledger and exactly two new events.
import { beforeEach, describe, expect, it } from 'vitest';
import { withOrg } from '@/core/db/rls';
import { replay } from '@/lib/consent/ledger';
import { createContact } from '@/lib/optbook/contacts';
import { resubscribeAfterErasure } from '@/lib/optbook/erasure';
import { contactState } from '@/lib/optbook/ledger';
import { tombstoneMatch } from '@/lib/optbook/tombstones';
import { resetAuthTables } from '../helpers/auth';
import { count, db, rawEvents } from './helpers/db';
import { ackScripts, deps, erasureContact, requested, runErasureWorker } from './helpers/erasure';

beforeEach(resetAuthTables);
const ADDRESS = 'ada@example.com';

describe('2.9 tombstones', () => {
  it('createContact with the same address after the request returns ERASED_IDENTIFIER', async () => {
    const c = await erasureContact();
    await requested(c);
    expect(await createContact(c.ctx, { identifiers: [{ channel: 'email', raw: ADDRESS }] }, '2026-11-01T00:00:10Z')).toEqual({ ok: false, error: 'ERASED_IDENTIFIER' });
  });

  it('resubscribeAfterErasure lifts the tombstone (the row stays), creates a new contact with exactly two events, and no longer matches', async () => {
    const c = await erasureContact();
    const req = await requested(c);
    await runErasureWorker('2026-11-01T00:01:00Z', deps(ackScripts(5)));
    await runErasureWorker('2026-11-01T00:02:00Z', deps(ackScripts(5)));
    expect((await db.erasureRequest.findUniqueOrThrow({ where: { id: req.requestId } })).completedAt).not.toBeNull();

    const args = { channel: 'email', identifier: ' Ada@Example.com', purpose: 'newsletter', evidenceRef: 'ev/form/resubscribe-1', verifiedChannel: 'email' };
    expect(await resubscribeAfterErasure(c.ctx, { ...args, verifiedChannel: 'sms' }, '2026-11-10T00:00:00Z')).toEqual({ ok: false, error: 'NOT_VERIFIED' });
    expect(await count('Tombstone', `status = 'lifted'`)).toBe(0);
    expect(await count('Contact')).toBe(0);

    const r = await resubscribeAfterErasure(c.ctx, args, '2026-11-10T00:00:00Z');
    if (!r.ok) throw new Error(r.error);
    expect(r.lifted).toBe(1);
    const stones = await db.tombstone.findMany({ where: { requestId: req.requestId }, orderBy: { channel: 'asc' } });
    expect(stones.map((t) => [t.channel, t.status, t.liftedAt])).toEqual([
      ['email', 'lifted', '2026-11-10T00:00:00Z'],
      ['sms', 'active', null],
    ]);
    const events = await rawEvents(c.orgId, r.contactId);
    expect(events.map((e) => [e.type, e.channel, e.purpose, e.actor.kind])).toEqual(
      expect.arrayContaining([
        ['OPT_IN', 'email', 'newsletter', 'contact'],
        ['OPT_IN_CONFIRM', 'email', 'newsletter', 'contact'],
      ]),
    );
    expect(events).toHaveLength(2);
    expect(await withOrg(c.ctx, (tx) => tombstoneMatch(tx, c.orgId, r.contactId))).toBe(false);
    expect(await contactState(c.ctx, r.contactId)).toEqual(replay(events)); // AC-a5 for this write path
  });
});
