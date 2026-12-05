// Work item 3.1 (exit criterion 1, D-092, D-107): resolveToken turns a raw token into an org, contact and scope, or
// into the one neutral result. Database test.
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { issueToken } from '@/lib/consent/tokens';
import { orgKey } from '@/lib/optbook/keys';
import { resolveToken } from '@/lib/optbook/public';
import { resetAuthTables } from '../helpers/auth';
import { decisionCase } from '../consent/helpers/golden';
import { insertEvents, newOrg, rawContact } from './helpers/db';
import { ackScripts, deps, erasureContact, requested, REQUEST_AT, runErasureWorker } from './helpers/erasure';
import { mint, tamper } from './helpers/tokens';

beforeEach(resetAuthTables);

const AT = '2026-11-21T10:00:00Z';

async function contact() {
  const { orgId, ctx } = await newOrg();
  const cid = await rawContact(orgId, [
    { channel: 'email', value: `r-${orgId.slice(0, 8)}@example.com` },
    { channel: 'sms', value: '+15550100101' },
  ]);
  await insertEvents(orgId, cid, decisionCase('WE-01').input.events);
  return { orgId, ctx, cid };
}

describe('3.1 resolveToken', () => {
  it('a token issued with the org key for a live contact resolves with its scope and identifier channels', async () => {
    const c = await contact();
    const r = await resolveToken(mint({ org: c.orgId, cid: c.cid, scope: 'preferences' }, AT), AT);
    expect(r).toMatchObject({ kind: 'ok', ctx: { orgId: c.orgId }, contactId: c.cid, status: 'VALID', allows: ['view', 'edit', 'unsubscribe'], identifierChannels: ['email', 'sms'] });
  });

  it('an expired preferences token resolves with unsubscribe only (D-020)', async () => {
    const c = await contact();
    const r = await resolveToken(mint({ org: c.orgId, cid: c.cid, scope: 'preferences', iat: 1_700_000_000, exp: 1_700_000_100 }), AT);
    expect(r).toMatchObject({ kind: 'ok', status: 'EXPIRED', allows: ['unsubscribe'] });
  });

  it('is neutral for every case D-092 and D-107 list', async () => {
    const c = await contact();
    const other = await contact();
    const good = mint({ org: c.orgId, cid: c.cid, scope: 'preferences' }, AT);
    const neutral: [string, string][] = [
      ['TK-06 shape: signature changed', tamper(good)],
      ['TK-08 shape: two parts', 'v1.abc'],
      ['a kid other than keys.json', mint({ org: c.orgId, cid: c.cid, scope: 'preferences', kid: 'k2' }, AT)],
      ['an org that does not exist', mint({ org: randomUUID(), cid: c.cid, scope: 'preferences' }, AT)],
      ['a non-uuid org', issueToken({ v: 1, kid: 'k1', org: 'org_demo', cid: c.cid, scope: 'preferences', ch: 'email', pur: null, mid: 'm', iat: 1795186800, exp: 1797778800 }, orgKey('org_demo', 'token', 'k1'))],
      ['a non-uuid cid', mint({ org: c.orgId, cid: 'c_0001', scope: 'preferences' }, AT)],
      ['signed with another org key', mint({ org: c.orgId, cid: c.cid, scope: 'preferences' }, AT, orgKey(other.orgId, 'token', 'k1'))],
      ['a contact id from another org', mint({ org: c.orgId, cid: other.cid, scope: 'preferences' }, AT)],
      ['a contact that never existed', mint({ org: c.orgId, cid: randomUUID(), scope: 'preferences' }, AT)],
      ['iat in the future', mint({ org: c.orgId, cid: c.cid, scope: 'preferences', iat: 1_900_000_000, exp: 1_900_000_100 }, AT)],
      ['an expired confirm token', mint({ org: c.orgId, cid: c.cid, scope: 'confirm', pur: 'newsletter', iat: 1_700_000_000, exp: 1_700_000_100 }, AT)],
      ['a channel not in the catalog', mint({ org: c.orgId, cid: c.cid, scope: 'preferences', ch: 'fax' }, AT)],
      ['garbage', 'not-a-token'],
    ];
    for (const [what, token] of neutral) expect(await resolveToken(token, AT), what).toEqual({ kind: 'neutral' });
  });

  it('is neutral for a contact with an open erasure request and for an erased contact (D-107, LR-14)', async () => {
    const open = await erasureContact();
    await requested(open);
    const t = mint({ org: open.orgId, cid: open.contactId, scope: 'unsubscribe' }, REQUEST_AT);
    expect(await resolveToken(t, '2026-11-01T00:00:30Z')).toEqual({ kind: 'neutral' });
    // completed: the worker attempts at 00:01:00 and every mock acknowledges five seconds later
    await runErasureWorker('2026-11-01T00:01:00Z', deps(ackScripts(5)));
    await runErasureWorker('2026-11-01T00:01:05Z', deps(ackScripts(5)));
    expect(await resolveToken(t, '2026-11-01T00:02:00Z')).toEqual({ kind: 'neutral' });
  });
});
