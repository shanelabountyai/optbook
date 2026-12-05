// Work item 2.4 (exit criterion 9): the tombstone lookup hashes with every kid an active tombstone carries, ignores
// the contact's own tombstones (D-031) and lifted ones.
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { withOrg } from '@/core/db/rls';
import { identifierHash } from '@/lib/consent/identity';
import { OPTBOOK } from '@/lib/optbook/config';
import { orgKey } from '@/lib/optbook/keys';
import { matchingTombstones, tombstoneMatch } from '@/lib/optbook/tombstones';
import { resetAuthTables } from '../helpers/auth';
import { db, newOrg, rawContact } from './helpers/db';

beforeEach(resetAuthTables);

const ADDRESS = 'tomb.stone@example.com';

/** An erasure request for `erasedContactId` holding a tombstone of ADDRESS under `kid`. */
async function tombstone(orgId: string, erasedContactId: string, kid: string, status = 'active') {
  const req = await db.erasureRequest.create({ data: { orgId, contactId: erasedContactId, requestedAt: '2026-11-01T00:00:00Z', dueAt: '2026-12-01T00:00:00Z', ruleSetId: 'RS-STRICT', ruleSetVersion: 1 } });
  await db.tombstone.create({
    data: { orgId, hash: identifierHash(orgKey(orgId, 'tombstone', kid), 'email', ADDRESS), channel: 'email', kid, requestId: req.id, status, ...(status === 'lifted' ? { liftedAt: '2026-11-02T00:00:00Z' } : {}) },
  });
}

describe('2.4 tombstone lookup', () => {
  it('a tombstone written under k1 still matches when the configuration names k2 as current', async () => {
    const { orgId, ctx } = await newOrg();
    expect(OPTBOOK.keys.tombstone).not.toBe('k-old');
    await tombstone(orgId, randomUUID(), 'k-old');
    const found = await withOrg(ctx, (tx) => matchingTombstones(tx, orgId, [{ channel: 'email', value: ADDRESS }]));
    expect(found.map((t) => t.kid)).toEqual(['k-old']);
    const other = await withOrg(ctx, (tx) => matchingTombstones(tx, orgId, [{ channel: 'email', value: 'someone.else@example.com' }]));
    expect(other).toEqual([]);
  });

  it("a tombstone whose request belongs to the same contact is not a match (D-031); another contact's is", async () => {
    const { orgId, ctx } = await newOrg();
    const self = await rawContact(orgId, [{ channel: 'email', value: ADDRESS }]);
    await tombstone(orgId, self, OPTBOOK.keys.tombstone);
    expect(await withOrg(ctx, (tx) => tombstoneMatch(tx, orgId, self))).toBe(false);
    await tombstone(orgId, randomUUID(), OPTBOOK.keys.tombstone);
    expect(await withOrg(ctx, (tx) => tombstoneMatch(tx, orgId, self))).toBe(true);
  });

  it('a lifted tombstone is not a match', async () => {
    const { orgId, ctx } = await newOrg();
    const c = await rawContact(orgId, [{ channel: 'email', value: ADDRESS }]);
    await tombstone(orgId, randomUUID(), OPTBOOK.keys.tombstone, 'lifted');
    expect(await withOrg(ctx, (tx) => tombstoneMatch(tx, orgId, c))).toBe(false);
  });

  it("another org's tombstone is not a match", async () => {
    const a = await newOrg();
    const b = await newOrg();
    const c = await rawContact(a.orgId, [{ channel: 'email', value: ADDRESS }]);
    await tombstone(b.orgId, randomUUID(), OPTBOOK.keys.tombstone);
    expect(await withOrg(a.ctx, (tx) => tombstoneMatch(tx, a.orgId, c))).toBe(false);
  });
});
