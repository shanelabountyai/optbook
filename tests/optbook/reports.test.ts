// Work item 3.9: the rules page shows every field of every rule-set version with [legal review] where PRD §4.5 puts
// it; the exemption-use report lists WE-20's stored decision; the late-opt-out report lists AU-03's send; and no new
// page names a statute, regulator or carrier rule (CLAUDE.md honesty rule 6).
import { randomUUID } from 'node:crypto';
import { globSync, readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import RulesPage from '@/app/o/[org]/rules/page';
import ReportsPage from '@/app/o/[org]/reports/page';
import { OPTBOOK } from '@/lib/optbook/config';
import { LEGAL_REVIEW_FIELDS, ruleRows } from '@/lib/optbook/rules';
import { sendMessage } from '@/lib/optbook/send';
import { exemptionUse } from '@/lib/optbook/views';
import { decisionCase, loadGolden } from '../consent/helpers/golden';
import { resetAuthTables, signInAs } from '../helpers/auth';
import { addMember, makeOrg } from '../helpers/org';
import { BANNED_WORDS } from './helpers/banned-words';
import { db, insertEvents, rawContact } from './helpers/db';

beforeEach(resetAuthTables);

async function signedIn() {
  const org = await makeOrg(`rep-${randomUUID().slice(0, 6)}`);
  const member = await addMember(org.id, 'member', `member-${org.id.slice(0, 6)}@example.test`);
  await signInAs(member.id, { mfa: true });
  return { org, ctx: { orgId: org.id }, params: Promise.resolve({ org: org.slug }) };
}

const leafPaths = (v: unknown, p = ''): string[] =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v as Record<string, unknown>).flatMap(([k, x]) => leafPaths(x, p ? `${p}.${k}` : k)) : [p];

describe('3.9 rules page', () => {
  it('renders every field of every version, with [legal review] on the fields PRD §4.5 marks', async () => {
    const s = await signedIn();
    const html = renderToStaticMarkup(await RulesPage({ params: s.params }));
    for (const rs of OPTBOOK.config.rule_sets) {
      expect(html).toContain(`${rs.id} version ${rs.version}, in force from ${rs.effective_from}`);
      const rows = ruleRows(rs);
      for (const path of leafPaths(rs)) expect(rows.map((r) => r.field), path).toContain(path);
      for (const r of rows) expect(r.legalReview, r.field).toBe(LEGAL_REVIEW_FIELDS.some((f) => r.field === f || r.field.startsWith(`${f}.`)));
    }
    for (const f of ['lawful_basis.newsletter', 'double_opt_in.required_channels', 'quiet_hours.start', 'transactional_exempt_from.email', 'erasure.sla_days', 'one_click.scope']) {
      expect(html).toMatch(new RegExp(`${f.replace(/\./g, '\\.')} <strong>\\[legal review\\]</strong>`));
    }
    expect(html).not.toMatch(/double_opt_in\.self_confirming_methods <strong>/);
  });
});

describe('3.9 reports', () => {
  it('the exemption-use report lists WE-20’s stored decision with what it set aside', async () => {
    const s = await signedIn();
    const wc = decisionCase('WE-20');
    const cid = await rawContact(s.org.id, [{ channel: 'email', value: 'we20@example.com' }]);
    await insertEvents(s.org.id, cid, wc.input.events);
    const sent = await sendMessage(s.ctx, { contactId: cid, channel: wc.input.message.channel, purpose: wc.input.message.purpose }, wc.input.at);
    if (!sent.ok) throw new Error(sent.error);
    expect(sent.decision).toStrictEqual(wc.expected);
    const rows = await exemptionUse(s.ctx);
    expect(rows.map((r) => [r.decisionId, r.exempted])).toEqual([[sent.decisionId, ['GLOBAL_UNSUBSCRIBE']]]);
    const html = renderToStaticMarkup(await ReportsPage({ params: s.params }));
    expect(html).toMatch(/Unsubscribed from all\s*<span class="code">GLOBAL_UNSUBSCRIBE<\/span>/);
  });

  it('the late-opt-out report lists AU-03’s send', async () => {
    const s = await signedIn();
    const au = loadGolden('audit').cases.find((c) => c.id === 'AU-03')!;
    const cid = await rawContact(s.org.id, []);
    await insertEvents(s.org.id, cid, decisionCase('WE-27').input.events);
    for (const x of au.input.sends) await db.sendLog.create({ data: { orgId: s.org.id, contactId: cid, channel: x.channel, purpose: x.purpose, sentAt: x.sent_at, adapter: 'golden' } });
    const html = renderToStaticMarkup(await ReportsPage({ params: s.params }));
    expect(html).toContain('2026-11-20T15:00:00Z');
    expect(html).toMatch(/Opted out of the topic\s*<span class="code">PURPOSE_OPT_OUT<\/span>/);
    expect(html).toContain('WE-27-e5');
    expect(html).toContain('Known limit (D-155)');
  });
});

describe('3.9 no new page names a statute, regulator or carrier rule', () => {
  it('greps the optbook files under src/app for the word list', () => {
    const files = [
      ...globSync('src/app/(consent)/**/*.{ts,tsx}'),
      ...globSync('src/app/_optbook/**/*.{ts,tsx}'),
      ...globSync('src/app/o/[[]org]/{contacts,check,imports,erasure,rules,reports,signups}/**/*.{ts,tsx}'),
      'src/app/o/[org]/layout.tsx',
      'src/app/o/[org]/page.tsx',
      'src/app/layout.tsx',
      'src/lib/optbook/words.ts',
    ];
    expect(files.length).toBeGreaterThan(20);
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      for (const w of BANNED_WORDS) expect(src, `${f}: ${w.source}`).not.toMatch(w);
    }
  });
});
