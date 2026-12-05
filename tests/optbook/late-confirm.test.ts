// Work item 3b.7 (D-147, D-151): a confirm link confirms only a pending opt-in with occurred_at <= iat and
// recorded_at <= iat. A later one gets the neutral response and nothing is appended. **[legal review]**
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ConsentEvent } from '@/lib/consent/schema';
import { issueLink } from '@/lib/optbook/links';
import { confirmOptIn } from '@/lib/optbook/public';
import { decisionCase } from '../consent/helpers/golden';
import { resetAuthTables } from '../helpers/auth';
import { count, insertEvents, newOrg, rawContact } from './helpers/db';

beforeEach(resetAuthTables);

const ev = (id: string, type: 'OPT_IN' | 'OPT_OUT', occurred: string, recorded = occurred): ConsentEvent => ({
  event_id: id,
  type,
  channel: 'sms',
  purpose: 'promotional',
  occurred_at: occurred,
  recorded_at: recorded,
  method: type === 'OPT_IN' ? 'form' : 'preference_center',
  source: 'web_form',
  actor: { kind: 'contact' },
  evidence_ref: type === 'OPT_IN' ? `ev/${id}` : null,
  verified_channel: null,
});

async function setup(events: ConsentEvent[]) {
  const { orgId, ctx } = await newOrg();
  const cid = await rawContact(orgId, [{ channel: 'sms', value: '+15550100177' }]);
  await insertEvents(orgId, cid, [...decisionCase('WE-01').input.events.filter((e: ConsentEvent) => e.type === 'FACT_SET'), ...events]);
  return { orgId, ctx, cid };
}

async function link(c: { ctx: { orgId: string }; cid: string }, at: string) {
  const r = await issueLink(c.ctx, { contactId: c.cid, scope: 'confirm', channel: 'sms', purpose: 'promotional' }, randomUUID(), at);
  if (!r.ok) throw new Error(r.error);
  return r.url.split('/').at(-1)!;
}

const confirms = (orgId: string) => count('ConsentEvent', `"orgId" = $1::uuid AND type = 'OPT_IN_CONFIRM'`, orgId);

describe('3b.7 late-confirm check', () => {
  it('a link issued, then an opt-out, then a new opt-in, then the old link used: neutral, nothing appended', async () => {
    const c = await setup([ev('o1', 'OPT_IN', '2026-11-10T09:00:00Z')]);
    const token = await link(c, '2026-11-10T10:00:00Z');
    await insertEvents(c.orgId, c.cid, [ev('x1', 'OPT_OUT', '2026-11-11T09:00:00Z'), ev('o2', 'OPT_IN', '2026-11-12T09:00:00Z')]);
    expect(await confirmOptIn(token, '2026-11-12T10:00:00Z')).toEqual({ kind: 'neutral' });
    expect(await confirms(c.orgId)).toBe(0);
  });

  it('an opt-in that occurred before iat but was recorded (imported) after it: neutral, nothing appended', async () => {
    const c = await setup([]);
    const token = await link(c, '2026-11-10T10:00:00Z');
    await insertEvents(c.orgId, c.cid, [ev('o1', 'OPT_IN', '2026-11-10T09:00:00Z', '2026-11-10T11:00:00Z')]);
    expect(await confirmOptIn(token, '2026-11-10T12:00:00Z')).toEqual({ kind: 'neutral' });
    expect(await confirms(c.orgId)).toBe(0);
  });

  it('occurred_at == recorded_at == iat: confirms', async () => {
    const c = await setup([ev('o1', 'OPT_IN', '2026-11-10T10:00:00Z')]);
    const token = await link(c, '2026-11-10T10:00:00Z');
    const r = await confirmOptIn(token, '2026-11-10T10:05:00Z');
    expect(r).toMatchObject({ ok: true, appended: 1 });
    expect(await confirms(c.orgId)).toBe(1);
  });
});
