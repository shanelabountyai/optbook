// Work item 3.3 (exit criterion 1, PRD §5c, D-020, D-092, D-094): the preference, one-click and confirm services from
// stored starting ledgers. PC-01..PC-07 and OC-01..OC-04 give exactly the PRD's events (compared without event_id and
// recorded_at); the confirm cases; neutral for tokens that allow nothing; the two-org case (exit criterion 11).
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { factValue, pairStatus } from '@/lib/consent/ledger';
import { selectRuleSet } from '@/lib/consent/ruleset';
import type { ConsentEvent, TokenPayload } from '@/lib/consent/schema';
import { OPTBOOK } from '@/lib/optbook/config';
import { orgKey } from '@/lib/optbook/keys';
import { contactState } from '@/lib/optbook/ledger';
import { confirmOptIn, oneClickUnsubscribe, savePreferences } from '@/lib/optbook/public';
import { decisionCase, loadGolden, subsetEqual } from '../consent/helpers/golden';
import { resetAuthTables } from '../helpers/auth';
import { OPTBOOK_MODELS } from './helpers/models';
import { count, db, insertEvents, newOrg, rawContact } from './helpers/db';
import { ackScripts, deps, erasureContact, requested, runErasureWorker } from './helpers/erasure';
import { mint, tamper } from './helpers/tokens';

beforeEach(resetAuthTables);

const tally = { ok: 0, n: 0 };
afterAll(() => console.log(`preferences ${tally.ok}/${tally.n} (services)`));
let phone = 0;

const prefs = loadGolden('preferences');
const AT = '2026-11-21T10:00:00Z';
const strip = (e: ConsentEvent) => {
  const o: Record<string, unknown> = { ...e };
  for (const k of ['event_id', 'recorded_at', 'contact_id']) delete o[k];
  return o;
};
const payloadOf = (token: string): TokenPayload => JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString('utf8'));

async function contact(startCase: string, orgId?: string) {
  const org = orgId ? { orgId, ctx: { orgId } } : await newOrg();
  const cid = await rawContact(org.orgId, [
    { channel: 'email', value: `p-${randomUUID().slice(0, 8)}@example.com` },
    { channel: 'sms', value: `+1555010${String(1000 + (phone += 1)).slice(-4)}` },
  ]);
  await insertEvents(org.orgId, cid, decisionCase(startCase).input.events);
  return { ...org, cid };
}

/** The golden token's payload, re-signed for this org and contact with the org's derived key. */
const resign = (p: Partial<TokenPayload>, org: string, cid: string) =>
  mint({ org, cid, scope: p.scope!, ch: p.ch, pur: p.pur ?? null, mid: p.mid, iat: p.iat, exp: p.exp });

describe('3.3 PC-01..PC-07 and OC-01..OC-04 through the services', () => {
  const orgsByCase = new Map<string, { orgId: string; cid: string }>();
  it.each(prefs.cases.map((c) => [c.id, c] as const))('%s', async (id, c) => {
    const inp = c.input;
    let actual: Record<string, unknown>;
    if (inp.op === 'one_click') {
      const prior = inp.after_case ? orgsByCase.get(inp.after_case)! : null;
      const k = prior ?? (await contact(inp.start_case));
      const p = payloadOf(inp.token);
      let token = resign(p, k.orgId, k.cid);
      if (id === 'OC-04') token = tamper(token);
      const r = await oneClickUnsubscribe(token, inp.at);
      orgsByCase.set(id, k);
      if ('kind' in r) actual = { status: 'BAD_SIGNATURE', drafts: [] };
      else if (!r.ok) actual = { error: r.error, drafts: [] };
      else actual = { status: 'ok', drafts: r.events.map(strip) };
      if (id === 'OC-04') expect(r).toEqual({ kind: 'neutral' });
    } else {
      const k = await contact(inp.start_case);
      const token = resign(inp.token_payload, k.orgId, k.cid);
      const r = await savePreferences(token, inp.submission, inp.at);
      if ('kind' in r) throw new Error('neutral');
      actual = r.ok ? { drafts: r.events.map(strip) } : { error: r.error, drafts: [] };
      if (c.expected.after) {
        const s = await contactState({ orgId: k.orgId }, k.cid);
        const sel = selectRuleSet(OPTBOOK.config, factValue(s, 'region'), inp.at);
        if (!sel.ok) throw new Error('no rule set');
        actual.after = (c.expected.after as { channel: string; purpose: string }[]).map((x) => ({ ...x, status: pairStatus(s, sel.ruleSet, x.channel, x.purpose) }));
      }
    }
    const ok = subsetEqual(actual, c.expected);
    tally.ok += ok ? 1 : 0;
    tally.n += 1;
    expect(ok, JSON.stringify(actual)).toBe(true);
  });

  it('prints preferences 11/11 (services)', () => {
    expect(tally).toEqual({ ok: 11, n: 11 });
  });
});

const PC = (id: string) => prefs.cases.find((c) => c.id === id)!;

describe('3.3 repeat saves, confirmation, expiry and neutral tokens', () => {
  it('a second save from the same token appends only the difference and does not throw', async () => {
    const k = await contact('WE-01');
    const token = resign(PC('PC-02').input.token_payload, k.orgId, k.cid);
    const first = await savePreferences(token, PC('PC-02').input.submission, AT);
    expect(first).toMatchObject({ ok: true, appended: 2 });
    const again = await savePreferences(token, PC('PC-02').input.submission, AT);
    expect(again).toMatchObject({ ok: true, appended: 0 });
    expect(await count('EvidenceSnapshot', `"orgId" = $1::uuid`, k.orgId)).toBe(0); // D-095
  });

  it('PC-06 then a confirm token delivered on sms makes the pair on; the same confirm again appends nothing', async () => {
    const k = await contact('WE-01');
    await savePreferences(resign(PC('PC-06').input.token_payload, k.orgId, k.cid), PC('PC-06').input.submission, AT);
    const confirm = mint({ org: k.orgId, cid: k.cid, scope: 'confirm', ch: 'sms', pur: 'promotional' }, AT);
    const later = '2026-11-21T10:05:00Z';
    const r = await confirmOptIn(confirm, later);
    expect(r).toMatchObject({ ok: true, appended: 1, channel: 'sms', purpose: 'promotional' });
    if ('kind' in r || !r.ok) throw new Error('confirm failed');
    expect(strip(r.events[0]!)).toMatchObject({ type: 'OPT_IN_CONFIRM', channel: 'sms', purpose: 'promotional', method: 'double_opt_in_confirm', source: 'confirm_link', actor: { kind: 'contact' }, verified_channel: 'sms' });
    expect(r.events[0]!.evidence_ref).toMatch(/^token\/confirm\//);
    const s = await contactState({ orgId: k.orgId }, k.cid);
    const sel = selectRuleSet(OPTBOOK.config, factValue(s, 'region'), later);
    if (!sel.ok) throw new Error('no rule set');
    expect(pairStatus(s, sel.ruleSet, 'sms', 'promotional')).toBe('on');
    expect(await confirmOptIn(confirm, '2026-11-21T10:06:00Z')).toMatchObject({ ok: true, appended: 0 });
  });

  it('a confirm token for a pair that is not pending appends nothing', async () => {
    const k = await contact('WE-01');
    const r = await confirmOptIn(mint({ org: k.orgId, cid: k.cid, scope: 'confirm', ch: 'email', pur: 'promotional' }, AT), AT);
    expect(r).toMatchObject({ ok: true, appended: 0 });
  });

  it('confirmOptIn with a preferences or unsubscribe token is neutral', async () => {
    const k = await contact('WE-01');
    for (const scope of ['preferences', 'unsubscribe'] as const) {
      expect(await confirmOptIn(mint({ org: k.orgId, cid: k.cid, scope, ch: 'sms', pur: 'promotional' }, AT), AT)).toEqual({ kind: 'neutral' });
    }
  });

  it('an expired preferences token cannot save but still unsubscribes (D-020)', async () => {
    const k = await contact('WE-01');
    const expired = mint({ org: k.orgId, cid: k.cid, scope: 'preferences', iat: 1_790_000_000, exp: 1_790_000_100 });
    expect(await savePreferences(expired, PC('PC-02').input.submission, AT)).toEqual({ kind: 'neutral' });
    expect(await oneClickUnsubscribe(expired, AT)).toMatchObject({ ok: true, appended: 1, scope: 'channel' });
  });

  it('the wider choice appends one GLOBAL_UNSUBSCRIBE, once (D-122)', async () => {
    const k = await contact('WE-01');
    const t = mint({ org: k.orgId, cid: k.cid, scope: 'unsubscribe', pur: 'newsletter' }, AT);
    const r = await oneClickUnsubscribe(t, AT, { scope: 'global' });
    if ('kind' in r || !r.ok) throw new Error('refused');
    expect(r.events.map((e) => [e.type, e.method, e.channel])).toEqual([['GLOBAL_UNSUBSCRIBE', 'one_click', null]]);
    expect(await oneClickUnsubscribe(t, AT, { scope: 'global' })).toMatchObject({ ok: true, appended: 0 });
  });

  it('every write is neutral for a contact with an open erasure request, and after completion', async () => {
    const e = await erasureContact();
    const t = mint({ org: e.orgId, cid: e.contactId, scope: 'preferences' }, '2026-10-31T00:00:00Z');
    await requested(e);
    const at = '2026-11-01T00:00:30Z';
    expect(await savePreferences(t, PC('PC-02').input.submission, at)).toEqual({ kind: 'neutral' });
    expect(await oneClickUnsubscribe(t, at)).toEqual({ kind: 'neutral' });
    await runErasureWorker('2026-11-01T00:01:00Z', deps(ackScripts(5)));
    await runErasureWorker('2026-11-01T00:01:05Z', deps(ackScripts(5)));
    expect(await oneClickUnsubscribe(t, '2026-11-01T00:02:00Z')).toEqual({ kind: 'neutral' });
  });
});

describe('3.3 two orgs (exit criterion 11)', () => {
  it('a token signed with org A’s key carrying org B’s contact id is neutral on every write, and org B is unchanged', async () => {
    const a = await contact('WE-01');
    const b = await contact('WE-01');
    const dump = async () =>
      Promise.all(OPTBOOK_MODELS.map((t) => db.$queryRawUnsafe<{ j: string }[]>(`SELECT coalesce(json_agg(x ORDER BY x::text)::text, '[]') AS j FROM "${t}" x WHERE "orgId" = $1::uuid`, b.orgId)));
    const before = await dump();
    const forged = (scope: 'preferences' | 'unsubscribe' | 'confirm') => mint({ org: a.orgId, cid: b.cid, scope, pur: scope === 'confirm' ? 'newsletter' : null }, AT);
    // and the converse: org B's id in the payload, signed with org A's key
    const crossKey = mint({ org: b.orgId, cid: b.cid, scope: 'preferences' }, AT, orgKey(a.orgId, 'token', OPTBOOK.keys.token));
    expect(await savePreferences(forged('preferences'), PC('PC-02').input.submission, AT)).toEqual({ kind: 'neutral' });
    expect(await oneClickUnsubscribe(forged('unsubscribe'), AT)).toEqual({ kind: 'neutral' });
    expect(await confirmOptIn(forged('confirm'), AT)).toEqual({ kind: 'neutral' });
    expect(await savePreferences(crossKey, PC('PC-02').input.submission, AT)).toEqual({ kind: 'neutral' });
    expect(await oneClickUnsubscribe(crossKey, AT)).toEqual({ kind: 'neutral' });
    expect(await dump()).toEqual(before);
  });
});
