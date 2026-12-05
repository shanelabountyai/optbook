// Work item 3.2 (D-099): tombstoneMatchAt answers "did a tombstone stand against this contact at T".
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { withOrg } from '@/core/db/rls';
import { identifierHash } from '@/lib/consent/identity';
import { OPTBOOK } from '@/lib/optbook/config';
import { orgKey } from '@/lib/optbook/keys';
import { tombstoneMatch, tombstoneMatchAt } from '@/lib/optbook/tombstones';
import { resetAuthTables } from '../helpers/auth';
import { db, newOrg, rawContact } from './helpers/db';

beforeEach(resetAuthTables);

const R = '2026-11-01T00:00:00Z';
const L = '2026-11-10T00:00:00Z';

async function setup(lifted: boolean, ownRequest = false) {
  const { orgId, ctx } = await newOrg();
  const address = 'tomb@example.com';
  const contactId = await rawContact(orgId, [{ channel: 'email', value: address }]);
  const req = await db.erasureRequest.create({ data: { orgId, contactId: ownRequest ? contactId : randomUUID(), requestedAt: R, dueAt: '2026-12-01T00:00:00Z', ruleSetId: 'RS-STRICT', ruleSetVersion: 1 } });
  const kid = OPTBOOK.keys.tombstone;
  await db.tombstone.create({
    data: { orgId, hash: identifierHash(orgKey(orgId, 'tombstone', kid), 'email', address), channel: 'email', kid, requestId: req.id, status: lifted ? 'lifted' : 'active', liftedAt: lifted ? L : null },
  });
  const at = (t: string) => withOrg(ctx, (tx) => tombstoneMatchAt(tx, orgId, contactId, t));
  return { at, now: () => withOrg(ctx, (tx) => tombstoneMatch(tx, orgId, contactId)) };
}

describe('3.2 tombstoneMatchAt', () => {
  it('is false before the other contact’s requestedAt and true from it on while active', async () => {
    const s = await setup(false);
    expect(await s.at('2026-10-31T23:59:59Z')).toBe(false);
    expect(await s.at(R)).toBe(true);
    expect(await s.at('2027-01-01T00:00:00Z')).toBe(true);
    expect(await s.now()).toBe(true);
  });

  it('is false at and after liftedAt, true before it', async () => {
    const s = await setup(true);
    expect(await s.at('2026-11-09T23:59:59Z')).toBe(true);
    expect(await s.at(L)).toBe(false);
    expect(await s.at('2026-12-01T00:00:00Z')).toBe(false);
    expect(await s.now()).toBe(false);
  });

  it('a tombstone written for the same contact is not a match (D-031)', async () => {
    const s = await setup(false, true);
    expect(await s.at('2027-01-01T00:00:00Z')).toBe(false);
  });
});
