// Work item 2.5: createContact normalizes and refuses BAD_IDENTIFIER, UNKNOWN_CHANNEL, ERASED_IDENTIFIER (D-068) and
// IDENTIFIER_IN_USE.
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { identifierHash } from '@/lib/consent/identity';
import { OPTBOOK } from '@/lib/optbook/config';
import { createContact } from '@/lib/optbook/contacts';
import { orgKey } from '@/lib/optbook/keys';
import { resetAuthTables } from '../helpers/auth';
import { count, db, newOrg } from './helpers/db';

beforeEach(resetAuthTables);
const T = '2026-11-20T10:00:00Z';

describe('2.5 createContact', () => {
  it('stores normalized identifiers', async () => {
    const { ctx } = await newOrg();
    const r = await createContact(ctx, { displayName: 'Ada Example', identifiers: [{ channel: 'email', raw: '  Ada.Lovelace@Example.COM ' }, { channel: 'sms', raw: '+1 (555) 010-0199' }] }, T);
    if (!r.ok) throw new Error(r.error);
    const ids = await db.contactIdentifier.findMany({ where: { contactId: r.contactId }, orderBy: { channel: 'asc' } });
    expect(ids.map((i) => [i.channel, i.value])).toEqual([
      ['email', 'ada.lovelace@example.com'],
      ['sms', '+15550100199'],
    ]);
  });

  it('refuses a bad identifier, an unknown channel and two identifiers on one channel, writing nothing', async () => {
    const { ctx } = await newOrg();
    expect(await createContact(ctx, { identifiers: [{ channel: 'sms', raw: '555 010 0199' }] }, T)).toEqual({ ok: false, error: 'BAD_IDENTIFIER' });
    expect(await createContact(ctx, { identifiers: [{ channel: 'fax', raw: '+15550100199' }] }, T)).toEqual({ ok: false, error: 'UNKNOWN_CHANNEL' });
    expect(await createContact(ctx, { identifiers: [{ channel: 'email', raw: 'a@example.com' }, { channel: 'email', raw: 'b@example.com' }] }, T)).toEqual({ ok: false, error: 'BAD_IDENTIFIER' });
    expect(await count('Contact')).toBe(0);
  });

  it('refuses IDENTIFIER_IN_USE when another contact in the org holds the address', async () => {
    const { ctx } = await newOrg();
    expect((await createContact(ctx, { identifiers: [{ channel: 'email', raw: 'taken@example.com' }] }, T)).ok).toBe(true);
    expect(await createContact(ctx, { identifiers: [{ channel: 'email', raw: 'TAKEN@example.com' }] }, T)).toEqual({ ok: false, error: 'IDENTIFIER_IN_USE' });
    expect(await count('Contact')).toBe(1);
  });

  it('refuses ERASED_IDENTIFIER when the address matches an active tombstone', async () => {
    const { orgId, ctx } = await newOrg();
    const req = await db.erasureRequest.create({ data: { orgId, contactId: randomUUID(), requestedAt: T, dueAt: '2026-12-20T10:00:00Z', ruleSetId: 'RS-STRICT', ruleSetVersion: 1 } });
    const kid = OPTBOOK.keys.tombstone;
    await db.tombstone.create({ data: { orgId, hash: identifierHash(orgKey(orgId, 'tombstone', kid), 'email', 'gone@example.com'), channel: 'email', kid, requestId: req.id, status: 'active' } });
    expect(await createContact(ctx, { identifiers: [{ channel: 'email', raw: 'Gone@example.com' }] }, T)).toEqual({ ok: false, error: 'ERASED_IDENTIFIER' });
    expect(await count('Contact')).toBe(0);
  });
});
