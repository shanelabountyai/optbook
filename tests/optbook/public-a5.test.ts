// Work item 3.3 (exit criterion 2, AC-a5 Phase 3 part): after each token-driven write, contactState deep-equals a
// replay of rows read by the test's own raw-SQL mapper, and the preference page shows the view of that replay.
import { beforeEach, describe, expect, it } from 'vitest';
import { factValue, knownAt, replay } from '@/lib/consent/ledger';
import { preferenceView } from '@/lib/consent/preferences';
import { selectRuleSet } from '@/lib/consent/ruleset';
import { OPTBOOK } from '@/lib/optbook/config';
import { contactState } from '@/lib/optbook/ledger';
import { confirmOptIn, oneClickUnsubscribe, preferencePage, resolveToken, savePreferences } from '@/lib/optbook/public';
import { decisionCase, loadGolden } from '../consent/helpers/golden';
import { resetAuthTables } from '../helpers/auth';
import { insertEvents, newOrg, rawContact, rawEvents } from './helpers/db';
import { mint } from './helpers/tokens';

beforeEach(resetAuthTables);

const AT = '2026-11-21T10:00:00Z';
const PC06 = loadGolden('preferences').cases.find((c) => c.id === 'PC-06')!;

async function check(orgId: string, cid: string, at: string) {
  const raw = await rawEvents(orgId, cid);
  expect(await contactState({ orgId }, cid)).toEqual(replay(raw));
  const r = await resolveToken(mint({ org: orgId, cid, scope: 'preferences' }, at), at);
  if (r.kind !== 'ok') throw new Error('neutral');
  const page = await preferencePage(r, at);
  const s = replay(knownAt(raw, at));
  const sel = selectRuleSet(OPTBOOK.config, factValue(s, 'region'), at);
  if (!sel.ok) throw new Error('no rule set');
  expect(page.kind).toBe('full');
  if (page.kind === 'full') expect(page.view).toEqual(preferenceView(s, sel.ruleSet, OPTBOOK.config.catalog, ['email', 'sms']));
}

describe('3.3 AC-a5 after each token-driven write path', () => {
  it('save, confirm and one-click each leave state equal to a raw replay, and the page shows its view', async () => {
    const { orgId } = await newOrg();
    const cid = await rawContact(orgId, [
      { channel: 'email', value: 'a5@example.com' },
      { channel: 'sms', value: '+15550100103' },
    ]);
    await insertEvents(orgId, cid, decisionCase('WE-01').input.events);

    expect(await savePreferences(mint({ org: orgId, cid, scope: 'preferences' }, AT), PC06.input.submission, AT)).toMatchObject({ ok: true, appended: 1 });
    await check(orgId, cid, AT);

    const t2 = '2026-11-21T10:05:00Z';
    expect(await confirmOptIn(mint({ org: orgId, cid, scope: 'confirm', ch: 'sms', pur: 'promotional' }, AT), t2)).toMatchObject({ ok: true, appended: 1 });
    await check(orgId, cid, t2);

    const t3 = '2026-11-21T10:10:00Z';
    expect(await oneClickUnsubscribe(mint({ org: orgId, cid, scope: 'unsubscribe', pur: 'newsletter' }, AT), t3)).toMatchObject({ ok: true, appended: 1 });
    await check(orgId, cid, t3);
  });
});
