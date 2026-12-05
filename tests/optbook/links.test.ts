// Work item 3.5 (D-093, D-104): an issued link resolves to its contact and scope, is stored nowhere, and a
// confirmation request is a transactional mock send whose stored decision decides whether a confirm URL comes back.
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ConsentEvent } from '@/lib/consent/schema';
import { OPTBOOK } from '@/lib/optbook/config';
import { issueLink, requestConfirmation } from '@/lib/optbook/links';
import { verifyStoredDecision } from '@/lib/optbook/proof';
import { resolveToken } from '@/lib/optbook/public';
import { decisionCase } from '../consent/helpers/golden';
import { allTables, resetAuthTables } from '../helpers/auth';
import { count, db, insertEvents, newOrg, rawContact } from './helpers/db';

beforeEach(resetAuthTables);

const AT = '2026-11-20T15:00:00Z';
const pendingSms = (prefix: string): ConsentEvent => ({
  event_id: `${prefix}-pending`,
  type: 'OPT_IN',
  channel: 'sms',
  purpose: 'promotional',
  occurred_at: '2026-11-10T09:00:00Z',
  recorded_at: '2026-11-10T09:00:00Z',
  method: 'form',
  source: 'web_form',
  actor: { kind: 'contact' },
  evidence_ref: 'ev/form/2026-11-10',
  verified_channel: null,
});

async function contact(caseId: string, extra: ConsentEvent[] = [], ids = [{ channel: 'email', value: 'link@example.com' }, { channel: 'sms', value: '+15550100104' }]) {
  const { orgId, ctx } = await newOrg();
  const cid = await rawContact(orgId, ids);
  await insertEvents(orgId, cid, [...decisionCase(caseId).input.events, ...extra]);
  return { orgId, ctx, cid, user: randomUUID() };
}

const tokenOf = (url: string) => url.split('/').at(-1)!;

describe('3.5 issueLink', () => {
  it('an issued link resolves to the contact with the scope and channel, for the configured lifetime', async () => {
    const c = await contact('WE-01');
    for (const [scope, purpose] of [['preferences', null], ['unsubscribe', 'newsletter'], ['confirm', 'newsletter']] as const) {
      const r = await issueLink(c.ctx, { contactId: c.cid, scope, channel: 'email', purpose }, c.user, AT);
      if (!r.ok) throw new Error(r.error);
      expect(r.url).toMatch(new RegExp(`/${scope[0]}/v1\\.`));
      const resolved = await resolveToken(tokenOf(r.url), AT);
      if (resolved.kind !== 'ok') throw new Error('neutral');
      expect(resolved.contactId).toBe(c.cid);
      expect(resolved.payload.scope).toBe(scope);
      expect(resolved.payload.ch).toBe('email');
      expect(resolved.payload.exp - resolved.payload.iat).toBe(OPTBOOK.tokenPolicy.lifetime_seconds[scope]);
    }
    expect(await count('AuditEvent', `"orgId" = $1::uuid AND action = 'optbook.link.issued'`, c.orgId)).toBe(3);
  });

  it('no table holds the token string afterwards', async () => {
    const c = await contact('WE-01');
    const r = await issueLink(c.ctx, { contactId: c.cid, scope: 'preferences', channel: 'email' }, c.user, AT);
    if (!r.ok) throw new Error(r.error);
    const token = tokenOf(r.url);
    const sig = token.split('.')[2]!;
    for (const t of await allTables()) {
      const [row] = await db.$queryRawUnsafe<{ j: string }[]>(`SELECT coalesce(json_agg(x)::text, '') AS j FROM "${t}" x`);
      expect(row!.j.includes(token) || row!.j.includes(sig), t).toBe(false);
    }
  });

  it('refuses a channel with no identifier, a transactional purpose, an unknown contact and a confirm with no purpose', async () => {
    const c = await contact('WE-01', [], [{ channel: 'email', value: 'only-email@example.com' }]);
    expect(await issueLink(c.ctx, { contactId: c.cid, scope: 'preferences', channel: 'sms' }, c.user, AT)).toEqual({ ok: false, error: 'NO_IDENTIFIER' });
    expect(await issueLink(c.ctx, { contactId: c.cid, scope: 'unsubscribe', channel: 'email', purpose: 'transactional' }, c.user, AT)).toEqual({ ok: false, error: 'PURPOSE_NOT_CONSENTABLE' });
    expect(await issueLink(c.ctx, { contactId: randomUUID(), scope: 'preferences', channel: 'email' }, c.user, AT)).toEqual({ ok: false, error: 'UNKNOWN_CONTACT' });
    expect(await issueLink(c.ctx, { contactId: c.cid, scope: 'confirm', channel: 'email' }, c.user, AT)).toEqual({ ok: false, error: 'PURPOSE_REQUIRED' });
  });
});

describe('3.5 requestConfirmation', () => {
  it('for a pending pair stores one decision and one send, and returns a confirm URL whose mid is that send', async () => {
    const c = await contact('WE-01', [pendingSms('WE-01')]);
    const r = await requestConfirmation(c.ctx, { contactId: c.cid, channel: 'sms', purpose: 'promotional' }, c.user, AT);
    if (!r.ok) throw new Error(r.error);
    expect(r.decision.outcome).toBe('allow');
    expect(await count('DecisionRecord', `"orgId" = $1::uuid`, c.orgId)).toBe(1);
    const sends = await db.sendLog.findMany({ where: { orgId: c.orgId } });
    expect(sends).toHaveLength(1);
    expect(sends[0]!.purpose).toBe('transactional');
    const resolved = await resolveToken(tokenOf(r.url!), AT);
    if (resolved.kind !== 'ok') throw new Error('neutral');
    expect(resolved.payload).toMatchObject({ scope: 'confirm', ch: 'sms', pur: 'promotional', mid: sends[0]!.messageId });
  });

  it('WE-21’s ledger plus a new OPT_IN(sms, promotional): a stored deny with CHANNEL_OPT_OUT and no URL (D-104)', async () => {
    const c = await contact('WE-21', [pendingSms('WE-21')]);
    const r = await requestConfirmation(c.ctx, { contactId: c.cid, channel: 'sms', purpose: 'promotional' }, c.user, AT);
    if (!r.ok) throw new Error(r.error);
    expect(r.decision.outcome).toBe('deny');
    expect(r.decision.reasons.map((x) => x.code)).toContain('CHANNEL_OPT_OUT');
    expect(r.url).toBeNull();
    expect(await count('DecisionRecord', `"orgId" = $1::uuid`, c.orgId)).toBe(1);
    expect(await count('SendLog', `"orgId" = $1::uuid`, c.orgId)).toBe(0);
  });

  it('3b.6: after an SMS STOP and a new own opt-in, RS-STRICT v3 allows the confirmation with CHANNEL_OPT_OUT exempted; v2 denies', async () => {
    const pendingDec = (prefix: string, at: string): ConsentEvent => ({ ...pendingSms(prefix), occurred_at: at, recorded_at: at, evidence_ref: `ev/form/${at}` });
    const v3 = await contact('WE-21', [pendingDec('WE-21', '2026-12-10T16:00:00Z')]);
    const r3 = await requestConfirmation(v3.ctx, { contactId: v3.cid, channel: 'sms', purpose: 'promotional' }, v3.user, '2026-12-10T18:00:00Z');
    if (!r3.ok) throw new Error(r3.error);
    expect(r3.decision.outcome).toBe('allow');
    expect(r3.decision.rule_set).toEqual({ id: 'RS-STRICT', version: 3 });
    expect(r3.decision.reasons).toEqual([{ code: 'TRANSACTIONAL_EXEMPTION', detail: { exempted: ['CHANNEL_OPT_OUT'] } }]);
    expect(r3.url).not.toBeNull();
    const stored = await db.decisionRecord.findFirstOrThrow({ where: { id: r3.decisionId } });
    expect((stored.inputs as { message: unknown }).message).toEqual({ channel: 'sms', purpose: 'transactional', confirms: 'promotional' });
    expect(await verifyStoredDecision(v3.ctx, r3.decisionId)).toEqual({ ok: true, result: 'MATCH' });
    const send = await db.sendLog.findFirstOrThrow({ where: { orgId: v3.orgId } });
    expect(send.purpose).toBe('transactional'); // SendLog has no confirms column (D-154)

    const v2 = await contact('WE-21', [pendingDec('WE-21', '2026-12-02T16:00:00Z')]);
    const r2 = await requestConfirmation(v2.ctx, { contactId: v2.cid, channel: 'sms', purpose: 'promotional' }, v2.user, '2026-12-02T18:00:00Z');
    if (!r2.ok) throw new Error(r2.error);
    expect(r2.decision.outcome).toBe('deny');
    expect(r2.decision.rule_set).toEqual({ id: 'RS-STRICT', version: 2 });
    expect(r2.decision.reasons.map((x) => x.code)).toEqual(['CHANNEL_OPT_OUT']);
    expect(r2.url).toBeNull();
  });

  it('an admin send without confirms stores a message with no confirms key (D-154)', async () => {
    const c = await contact('WE-01');
    const { adminSend } = await import('@/lib/optbook/links');
    const r = await adminSend(c.ctx, { contactId: c.cid, channel: 'email', purpose: 'transactional' }, c.user, AT);
    if (!r.ok) throw new Error(r.error);
    const stored = await db.decisionRecord.findFirstOrThrow({ where: { id: r.decisionId } });
    expect(Object.keys((stored.inputs as { message: object }).message).sort()).toEqual(['channel', 'purpose']);
  });

  it('for a pair that is not pending returns NOT_PENDING and stores nothing', async () => {
    const c = await contact('WE-01');
    expect(await requestConfirmation(c.ctx, { contactId: c.cid, channel: 'email', purpose: 'newsletter' }, c.user, AT)).toEqual({ ok: false, error: 'NOT_PENDING' });
    expect(await count('DecisionRecord', `"orgId" = $1::uuid`, c.orgId)).toBe(0);
  });
});
