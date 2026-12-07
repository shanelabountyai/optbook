// Work item 3.7 (exit criterion 8, AC-f4): the contact page's "why" for WE-27's contact, rendered from the page's own
// service results: the as-known allow and the hindsight deny, each sentence linking to an #event-<id> anchor that the
// timeline on the same page carries. The template's action harness (INV-01..04) drives the new actions by itself.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { Sentences, Timeline } from '@/app/_optbook/admin-ui';
import { contactPage, explainAt } from '@/lib/optbook/views';
import { decisionCase } from '../consent/helpers/golden';
import { resetAuthTables } from '../helpers/auth';
import { insertEvents, newOrg, rawContact } from './helpers/db';

beforeEach(resetAuthTables);

const T = '2026-11-20T15:00:00Z';

describe('3.7 the contact page explains WE-27 in sentences linked to its timeline', () => {
  it('as known: allow; in hindsight: deny; every link has its anchor', async () => {
    const { orgId, ctx } = await newOrg();
    const cid = await rawContact(orgId, [{ channel: 'email', value: 'we27@example.com' }]);
    await insertEvents(orgId, cid, decisionCase('WE-27').input.events);
    const page = await contactPage(ctx, cid, '2026-12-01T00:00:00Z');
    if (!page) throw new Error('no page');
    const timeline = renderToStaticMarkup(createElement(Timeline, { events: page.events }));
    const anchors = new Set([...timeline.matchAll(/id="event-([^"]+)"/g)].map((m) => m[1]));
    expect(anchors.size).toBe(page.events.length);

    // D-189: the line sits between what was recorded by the asked time and what came after (WE-27-e5).
    const cut = renderToStaticMarkup(createElement(Timeline, { events: page.events, knownAt: T }));
    const line = cut.indexOf('Recorded after this');
    expect(line).toBeGreaterThan(-1);
    expect(cut.indexOf('id="event-WE-27-e5"')).toBeGreaterThan(line);
    expect(cut.indexOf(`id="event-${page.events.find((e) => e.recorded_at <= T)!.event_id}"`)).toBeLessThan(line);
    expect(timeline).not.toContain('Recorded after this');
    expect(timeline).toContain('Opted out of newsletter by email');
    expect(timeline).not.toMatch(/ (null|undefined)\b/);

    const known = await explainAt(ctx, cid, { channel: 'email', purpose: 'newsletter' }, T, 'as_known');
    const hind = await explainAt(ctx, cid, { channel: 'email', purpose: 'newsletter' }, T, 'hindsight');
    if (!known.ok || !hind.ok) throw new Error('refused');
    expect(known.decision.outcome).toBe('allow');
    expect(hind.decision.outcome).toBe('deny');

    const knownHtml = renderToStaticMarkup(createElement(Sentences, { items: [...known.sentences, ...known.notYetKnown] }));
    const hindHtml = renderToStaticMarkup(createElement(Sentences, { items: hind.sentences }));
    expect(knownHtml).toContain('Allowed');
    expect(knownHtml).toContain('was not known then');
    expect(hindHtml).toContain('opted out of newsletter on email');
    const links = [...`${knownHtml}${hindHtml}`.matchAll(/href="#event-([^"]+)"/g)].map((m) => m[1]);
    expect(links).toContain('WE-27-e5');
    for (const l of links) expect(anchors.has(l), l).toBe(true);
  });
});
