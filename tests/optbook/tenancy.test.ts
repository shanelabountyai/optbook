// Work item 2.5 (exit criterion 11): two orgs holding the same event id and the same address do not see or change
// each other's rows. Run with RLS off, as this repository's CI runs, so it is the explicit orgId filters under test.
import { beforeEach, describe, expect, it } from 'vitest';
import type { EventDraft } from '@/lib/consent/schema';
import { createContact } from '@/lib/optbook/contacts';
import { appendDrafts, readEvents } from '@/lib/optbook/ledger';
import { sendMessage } from '@/lib/optbook/send';
import { resetAuthTables } from '../helpers/auth';
import { count, insertEvents, newOrg } from './helpers/db';

beforeEach(resetAuthTables);
const T = '2026-11-20T10:00:00Z';
const ADDRESS = 'shared.person@example.com';
const draft: EventDraft = { type: 'GLOBAL_UNSUBSCRIBE', channel: null, purpose: null, occurred_at: T, recorded_at: T, source: 'api', method: 'api', evidence_ref: null, actor: { kind: 'user' }, verified_channel: null };

describe('2.5 tenancy by explicit orgId filters', () => {
  it('the same address and the same event id in two orgs stay apart', async () => {
    const a = await newOrg();
    const b = await newOrg();
    const ca = await createContact(a.ctx, { identifiers: [{ channel: 'email', raw: ADDRESS }] }, T);
    const cb = await createContact(b.ctx, { identifiers: [{ channel: 'email', raw: ADDRESS }] }, T);
    if (!ca.ok || !cb.ok) throw new Error('setup');
    const e = { ...draft, event_id: 'same-id' };
    await insertEvents(a.orgId, ca.contactId, [e]);
    await insertEvents(b.orgId, cb.contactId, [e]);
    expect(await count('ConsentEvent', `"eventId" = 'same-id'`)).toBe(2);

    expect((await readEvents(a.ctx, ca.contactId)).map((x) => x.contact_id)).toEqual([ca.contactId]);
    expect(await readEvents(a.ctx, cb.contactId)).toEqual([]); // B's contact read through A's context: nothing
    expect(await appendDrafts(a.ctx, cb.contactId, [draft], T)).toEqual({ ok: false, error: 'UNKNOWN_CONTACT' });
    expect(await sendMessage(a.ctx, { contactId: cb.contactId, channel: 'email', purpose: 'newsletter' }, T)).toEqual({ ok: false, error: 'UNKNOWN_CONTACT' });
    expect(await count('ConsentEvent', `"orgId" = $1::uuid`, b.orgId)).toBe(1);
    expect(await count('DecisionRecord')).toBe(0);
  });
});
