// Work items 3b.8 and 3b.10 (D-136, D-097, D-137, D-152, D-153): public sign-up services. Synthetic identifiers only.
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ConsentEvent } from '@/lib/consent/schema';
import { createContact } from '@/lib/optbook/contacts';
import { confirmSignup, createSignup, expireSignups, issueSignupLink, maskIdentifier, pendingSignups } from '@/lib/optbook/signup';
import { allTables, resetAuthTables } from '../helpers/auth';
import { count, db, insertEvents, newOrg, rawContact, rawEvents } from './helpers/db';
import { ackScripts, deps, erasureContact, requested, runErasureWorker } from './helpers/erasure';

beforeEach(resetAuthTables);

const T = '2026-11-20T10:00:00Z';
const LATER = '2026-11-20T11:00:00Z';
const ADDR = 'signup.person@example.com';
const user = randomUUID();

async function signup(ctx: { orgId: string }, identifier = ADDR, at = T, channel = 'email') {
  expect(await createSignup(ctx, { channel, identifier, purpose: 'newsletter' }, at)).toEqual({ ok: true });
  const row = await db.pendingSignup.findFirstOrThrow({ where: { orgId: ctx.orgId, status: 'pending' }, orderBy: { createdAt: 'desc' } });
  return row.id;
}
async function link(ctx: { orgId: string }, id: string, at = T) {
  const r = await issueSignupLink(ctx, id, user, at);
  if (!r.ok) throw new Error(r.error);
  return r.url.split('/').at(-1)!;
}
const suppression = (kind: 'complaint' | 'hard_bounce'): ConsentEvent => ({
  event_id: `sup-${kind}`, type: 'SUPPRESSION_ADD', channel: 'email', purpose: null, occurred_at: '2026-11-15T00:00:00Z', recorded_at: '2026-11-15T00:00:00Z',
  method: 'api', source: 'esp_mock', actor: { kind: 'system' }, evidence_ref: null, verified_channel: null, kind,
});
async function completedErasure() {
  const c = await erasureContact();
  await requested(c);
  await runErasureWorker('2026-11-01T00:01:00Z', deps(ackScripts(5)));
  await runErasureWorker('2026-11-01T00:02:00Z', deps(ackScripts(5)));
  return c;
}

describe('3b.8 createSignup', () => {
  it('gives the same result for unknown, known and tombstoned identifiers, and stores one pending row each', async () => {
    const c = await completedErasure(); // tombstones ada@example.com
    await rawContact(c.orgId, [{ channel: 'email', value: 'known@example.com' }]);
    for (const id of ['nobody@example.com', 'known@example.com', ' Ada@Example.com']) {
      expect(await createSignup(c.ctx, { channel: 'email', identifier: id, purpose: 'newsletter' }, T)).toEqual({ ok: true });
    }
    const rows = await db.pendingSignup.findMany({ where: { orgId: c.orgId }, orderBy: { identifier: 'asc' } });
    expect(rows.map((r) => [r.identifier, r.status])).toEqual([['ada@example.com', 'pending'], ['known@example.com', 'pending'], ['nobody@example.com', 'pending']]);
    expect(rows[0]!.expiresAt).toBe('2026-11-27T10:00:00Z'); // token-policy confirm lifetime, 604800 s
  });
  it('refuses a transactional purpose, an unknown purpose and a bad address, storing nothing', async () => {
    const { ctx, orgId } = await newOrg();
    expect(await createSignup(ctx, { channel: 'email', identifier: ADDR, purpose: 'transactional' }, T)).toEqual({ ok: false, error: 'PURPOSE_NOT_CONSENTABLE' });
    expect(await createSignup(ctx, { channel: 'email', identifier: ADDR, purpose: 'nope' }, T)).toEqual({ ok: false, error: 'UNKNOWN_PURPOSE' });
    expect(await createSignup(ctx, { channel: 'email', identifier: 'not-an-email', purpose: 'newsletter' }, T)).toEqual({ ok: false, error: 'BAD_IDENTIFIER' });
    expect(await count('PendingSignup', `"orgId" = $1::uuid`, orgId)).toBe(0);
  });
});

describe('3b.11 review fixes', () => {
  it('a repeat sign-up for the same channel, address and topic extends the one pending row instead of adding another', async () => {
    const { ctx, orgId } = await newOrg();
    await signup(ctx, ADDR, T);
    await signup(ctx, ` ${ADDR.toUpperCase()}`, '2026-11-22T10:00:00Z');
    const rows = await db.pendingSignup.findMany({ where: { orgId } });
    expect(rows.map((r) => [r.createdAt, r.expiresAt])).toEqual([[T, '2026-11-29T10:00:00Z']]);
    expect(await createSignup(ctx, { channel: 'email', identifier: ADDR, purpose: 'promotional' }, T)).toEqual({ ok: true });
    expect(await count('PendingSignup', `"orgId" = $1::uuid`, orgId)).toBe(2); // another topic is its own row
  });
  it('two confirmations of one new address at once: one contact, both rows confirmed, no error', async () => {
    const { ctx, orgId } = await newOrg();
    await createSignup(ctx, { channel: 'email', identifier: ADDR, purpose: 'newsletter' }, T);
    await createSignup(ctx, { channel: 'email', identifier: ADDR, purpose: 'promotional' }, T);
    const ids = (await db.pendingSignup.findMany({ where: { orgId }, orderBy: { purpose: 'asc' } })).map((r) => r.id);
    const tokens = await Promise.all(ids.map((id) => link(ctx, id)));
    const results = await Promise.all(tokens.map((t) => confirmSignup(t, LATER)));
    expect(results.map((r) => ('branch' in r ? r.branch : 'neutral')).sort()).toEqual(['created', 'existing']);
    expect(await count('Contact', `"orgId" = $1::uuid`, orgId)).toBe(1);
    expect(await count('PendingSignup', `"orgId" = $1::uuid AND status = 'confirmed'`, orgId)).toBe(2);
  });
});

describe('3b.8 issueSignupLink', () => {
  it.each(['complaint', 'hard_bounce'] as const)('refuses SIGNUP_SUPPRESSED for a live contact with a %s on the channel', async (kind) => {
    const { ctx, orgId } = await newOrg();
    const cid = await rawContact(orgId, [{ channel: 'email', value: ADDR }]);
    await insertEvents(orgId, cid, [suppression(kind)]);
    expect(await issueSignupLink(ctx, await signup(ctx), user, T)).toEqual({ ok: false, error: 'SIGNUP_SUPPRESSED' });
    expect(await count('AuditEvent', `"orgId" = $1::uuid AND action = 'optbook.link.issued'`, orgId)).toBe(0);
  });
  it('refuses SIGNUP_SUPPRESSED for a live contact with an open erasure', async () => {
    const c = await erasureContact();
    await requested(c);
    expect(await issueSignupLink(c.ctx, await signup(c.ctx, 'ada@example.com'), user, T)).toEqual({ ok: false, error: 'SIGNUP_SUPPRESSED' });
  });
  it('allows a tombstoned identifier with no live contact (D-152), writing the mock-send and link audit rows and no SendLog row', async () => {
    const c = await completedErasure();
    const r = await issueSignupLink(c.ctx, await signup(c.ctx, 'ada@example.com'), user, T);
    expect(r.ok).toBe(true);
    expect(await count('AuditEvent', `"orgId" = $1::uuid AND action IN ('optbook.send.mock', 'optbook.link.issued') AND "targetType" = 'pending_signup'`, c.orgId)).toBe(2);
    expect(await count('SendLog', `"orgId" = $1::uuid`, c.orgId)).toBe(0);
  });
  it('refuses UNKNOWN_SIGNUP for an expired, unknown or non-uuid id; no table holds the token afterwards', async () => {
    const { ctx } = await newOrg();
    const id = await signup(ctx);
    expect(await issueSignupLink(ctx, id, user, '2026-11-27T10:00:00Z')).toEqual({ ok: false, error: 'UNKNOWN_SIGNUP' });
    expect(await issueSignupLink(ctx, randomUUID(), user, T)).toEqual({ ok: false, error: 'UNKNOWN_SIGNUP' });
    expect(await issueSignupLink(ctx, 'x', user, T)).toEqual({ ok: false, error: 'UNKNOWN_SIGNUP' });
    const token = await link(ctx, id);
    for (const t of await allTables()) {
      const [row] = await db.$queryRawUnsafe<{ j: string }[]>(`SELECT coalesce(json_agg(x)::text, '') AS j FROM "${t}" x`);
      expect(row!.j.includes(token.split('.')[2]!), t).toBe(false);
    }
  });
});

describe('3b.8 confirmSignup', () => {
  it('unknown identifier: creates a contact with an own OPT_IN and OPT_IN_CONFIRM, nulls the identifier, marks the row confirmed', async () => {
    const { ctx, orgId } = await newOrg();
    const id = await signup(ctx);
    const token = await link(ctx, id);
    const r = await confirmSignup(token, LATER);
    if (!('ok' in r)) throw new Error('neutral');
    expect(r.branch).toBe('created');
    const events = (await rawEvents(orgId, r.contactId)).sort((a, b) => a.type.localeCompare(b.type));
    expect(events.map((e) => [e.type, e.channel, e.purpose, e.method, e.source, e.actor.kind])).toEqual([
      ['OPT_IN', 'email', 'newsletter', 'form', 'signup', 'contact'],
      ['OPT_IN_CONFIRM', 'email', 'newsletter', 'double_opt_in_confirm', 'signup', 'contact'],
    ]);
    expect(await db.pendingSignup.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'confirmed', identifier: null, confirmedAt: LATER, contactId: r.contactId });
    expect(await confirmSignup(token, LATER)).toEqual({ kind: 'neutral' }); // used once
  });
  it('a live contact holding the identifier gets the two events on that contact', async () => {
    const { ctx, orgId } = await newOrg();
    const cid = await rawContact(orgId, [{ channel: 'email', value: ADDR }]);
    const r = await confirmSignup(await link(ctx, await signup(ctx)), LATER);
    expect(r).toEqual({ ok: true, contactId: cid, branch: 'existing' });
    expect((await rawEvents(orgId, cid)).map((e) => e.type).sort()).toEqual(['OPT_IN', 'OPT_IN_CONFIRM']);
    expect(await count('Contact', `"orgId" = $1::uuid`, orgId)).toBe(1);
  });
  it('an erased identifier is lifted only through the token: createContact is refused, confirmSignup resubscribes', async () => {
    const c = await completedErasure();
    expect(await createContact(c.ctx, { identifiers: [{ channel: 'email', raw: 'ada@example.com' }] }, T)).toEqual({ ok: false, error: 'ERASED_IDENTIFIER' });
    const id = await signup(c.ctx, 'ada@example.com');
    const r = await confirmSignup(await link(c.ctx, id), LATER);
    if (!('ok' in r)) throw new Error('neutral');
    expect(r.branch).toBe('resubscribed');
    expect(await count('Tombstone', `"orgId" = $1::uuid AND channel = 'email' AND status = 'lifted'`, c.orgId)).toBe(1);
    const events = (await rawEvents(c.orgId, r.contactId)).sort((a, b) => a.type.localeCompare(b.type)); // same second: order by type
    expect(events.map((e) => [e.type, e.evidence_ref?.startsWith('token/confirm/')])).toEqual([['OPT_IN', true], ['OPT_IN_CONFIRM', true]]);
    expect(events[0]!.verified_channel).toBe('email');
    expect((await db.pendingSignup.findUniqueOrThrow({ where: { id } })).identifier).toBeNull();
  });
  it('a live contact with an open erasure: neutral, nothing appended (D-153)', async () => {
    const c = await erasureContact();
    const token = await link(c.ctx, await signup(c.ctx, 'ada@example.com', '2026-10-31T00:00:00Z'), '2026-10-31T00:00:00Z');
    await requested(c);
    const before = (await rawEvents(c.orgId, c.contactId)).length;
    expect(await confirmSignup(token, '2026-11-01T00:00:30Z')).toEqual({ kind: 'neutral' });
    expect((await rawEvents(c.orgId, c.contactId)).length).toBe(before);
    expect(await count('PendingSignup', `"orgId" = $1::uuid AND status = 'pending'`, c.orgId)).toBe(1);
  });
  it('expired row, or a token for another channel: neutral, nothing written', async () => {
    const { ctx, orgId } = await newOrg();
    const token = await link(ctx, await signup(ctx));
    expect(await confirmSignup(token, '2026-11-27T10:00:00Z')).toEqual({ kind: 'neutral' });
    const smsId = await signup(ctx, '+15550100188', T, 'sms');
    const { signFor } = await import('@/lib/optbook/links');
    const wrong = signFor(orgId, { contactId: smsId, scope: 'confirm', channel: 'email', purpose: 'newsletter', messageId: randomUUID() }, T);
    expect(await confirmSignup(wrong, LATER)).toEqual({ kind: 'neutral' });
    expect(await count('Contact', `"orgId" = $1::uuid`, orgId)).toBe(0);
  });
});

describe('3b.8 expiry and the admin list', () => {
  it('expireSignups nulls identifiers past expiresAt; the list masks identifiers', async () => {
    const { ctx, orgId } = await newOrg();
    await signup(ctx, ADDR, T);
    await signup(ctx, 'second@example.com', '2026-11-25T00:00:00Z');
    expect((await pendingSignups(ctx, '2026-11-26T00:00:00Z')).map((r) => r.masked)).toEqual(['s…@example.com', 's…@example.com']);
    const { expired } = await expireSignups('2026-11-28T00:00:00Z');
    expect(expired).toBeGreaterThanOrEqual(1);
    const rows = await db.pendingSignup.findMany({ where: { orgId }, orderBy: { createdAt: 'asc' } });
    expect(rows.map((r) => [r.status, r.identifier])).toEqual([['expired', null], ['pending', 'second@example.com']]);
    expect(maskIdentifier('+15550100188')).toBe('…0188');
  });
});
