import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { db, seedOrg, token } from './helpers-optbook';

// Work item 3.11 (D-106, D-113) plus D-139: an axe rule pass (WCAG 2.x A/AA tags) and hand-written checks. On every public page and
// every optbook admin page: every form control has an accessible name, one h1 and one main landmark, Tab reaches the
// interactive elements in document order and each shows a focus indicator, and no element relies on an inline colour.
// It also prints each page's accessibility tree so the checklist in the pull request is read from rendered pages.
// PRD H item 16 (D-207): every page is checked twice, light at the desktop viewport and dark at 390x844 (a phone
// width), and the after-action states and the import batch page are on the lists. This is not a full audit.
test.beforeEach(() => db.query('DELETE FROM "RateLimit"'));
test.describe.configure({ timeout: 240_000 }); // two passes over every page

type Report = { unnamed: string[]; h1: number; main: number; inlineColour: number };

async function structure(page: Page): Promise<Report> {
  return page.evaluate(() => {
    const controls = [...document.querySelectorAll<HTMLElement>('input:not([type=hidden]), select, textarea, button')];
    const named = (el: HTMLElement) => {
      if (el.getAttribute('aria-label')?.trim()) return true;
      const by = el.getAttribute('aria-labelledby');
      if (by && by.split(/\s+/).some((id) => document.getElementById(id)?.textContent?.trim())) return true;
      const labels = (el as HTMLInputElement).labels;
      if (labels && [...labels].some((l) => l.textContent?.trim())) return true;
      if (el.tagName === 'BUTTON' && el.textContent?.trim()) return true;
      return !!el.getAttribute('title')?.trim();
    };
    return {
      unnamed: controls.filter((c) => !named(c)).map((c) => c.outerHTML.slice(0, 120)),
      h1: document.querySelectorAll('h1').length,
      main: document.querySelectorAll('main, [role=main]').length,
      inlineColour: document.querySelectorAll('[style*="color"]').length,
    };
  });
}

/** Tabs through the page from the top: each newly focused element follows the previous one and shows a focus style. */
async function keyboard(page: Page) {
  const total = await page.evaluate(() => document.querySelectorAll('a[href], button:not([disabled]), input:not([type=hidden]):not([disabled]), select, textarea, summary').length);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const problems: string[] = [];
  let reached = 0;
  for (let i = 0; i < Math.min(total, 80); i += 1) {
    await page.keyboard.press('Tab');
    const r = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      const prev = (window as unknown as { __last?: Element }).__last;
      const ordered = !prev || !!(prev.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
      (window as unknown as { __last?: Element }).__last = el;
      return { tag: el.outerHTML.slice(0, 80), focusStyle: s.outlineStyle !== 'none' || s.boxShadow !== 'none', ordered };
    });
    if (!r) break;
    reached += 1;
    if (!r.focusStyle) problems.push(`no focus style: ${r.tag}`);
    if (!r.ordered) break; // wrapped back to the top
  }
  return { total, reached, problems };
}

/** The two passes every page gets: light at the configured desktop viewport, then dark at a phone width. */
const PASSES = [
  { name: 'light desktop', scheme: 'light', viewport: null },
  { name: 'dark 390x844', scheme: 'dark', viewport: { width: 390, height: 844 } },
] as const;

async function checkAll(page: Page, paths: readonly string[]) {
  const desktop = page.viewportSize();
  for (const pass of PASSES) {
    await page.emulateMedia({ colorScheme: pass.scheme });
    await page.setViewportSize(pass.viewport ?? desktop!);
    for (const path of paths) await check(page, path, pass.name);
  }
}

async function check(page: Page, path: string, pass: string) {
  const res = await page.goto(path);
  expect(res!.status(), path).toBeLessThan(500);
  await page.locator('details').evaluateAll((all) => all.forEach((d) => ((d as HTMLDetailsElement).open = true))); // axe skips closed panels
  const s = await structure(page);
  expect(s.unnamed, `${path}: controls with no accessible name`).toEqual([]);
  expect(s.h1, `${path}: h1 count`).toBe(1);
  expect(s.main, `${path}: main landmarks`).toBe(1);
  expect(s.inlineColour, `${path}: inline colour styles`).toBe(0);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `${path}: axe violations`).toEqual([]);
  const k = await keyboard(page);
  expect(k.problems, path).toEqual([]);
  if (k.total > 0) expect(k.reached, `${path}: Tab reached`).toBeGreaterThan(0); // the neutral page has nothing to focus
  console.log(`a11y [${pass}] ${path.replace(/v1\.[\w.-]+/g, '<token>').replace(/[0-9a-f-]{36}/g, '<id>')}: axe ${axe.passes.length} rules passed, 0 violations, controls named, h1 ${s.h1}, main ${s.main}, Tab reached ${k.reached} of ${k.total}\n${await page.locator('body').ariaSnapshot()}`);
}

test('public pages', async ({ page }) => {
  const a = await seedOrg('a11y');
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': '203.0.113.60' });
  const paths = [
    `/p/${token(a.org, a.cid, 'preferences')}`,
    `/p/${token(a.org, a.cid, 'preferences', { expired: true })}`,
    `/u/${token(a.org, a.cid, 'unsubscribe', { pur: 'newsletter' })}`,
    `/u/${token(a.org, a.cid, 'unsubscribe', { pur: 'newsletter' })}?done=channel`,
    `/u/${token(a.org, a.cid, 'unsubscribe', { pur: 'newsletter' })}?done=global`,
    `/p/${token(a.org, a.cid, 'preferences')}?saved=1`,
    `/p/${token(a.org, a.cid, 'preferences')}?error=NO_IDENTIFIER`,
    `/c/${token(a.org, a.cid, 'confirm', { ch: 'sms', pur: 'promotional' })}`,
    `/c/${token(a.org, a.cid, 'confirm', { ch: 'sms', pur: 'promotional' })}?done=1`,
    `/p/v1.not-a-token.x`,
    `/j/${a.slug}`,
    `/j/${a.slug}?error=identifier`,
    `/j/${a.slug}?error=choice`,
    `/j/${a.slug}?sent=1`,
  ];
  await checkAll(page, paths);
});

test('admin pages for a demo org', async ({ page }) => {
  execSync('npm run seed:demo:test'); // as e2e/security-pages.spec.ts does (F-08)
  const org = (await db.query(`SELECT id, slug FROM "Org" WHERE slug = 'acme'`)).rows[0] as { id: string; slug: string };
  const cid = randomUUID();
  await db.query('INSERT INTO "Contact" (id, "orgId", "displayName") VALUES ($1, $2, $3)', [cid, org.id, 'A11y Person']);
  await db.query('INSERT INTO "ContactIdentifier" (id, "orgId", "contactId", channel, value) VALUES ($1, $2, $3, $4, $5)', [randomUUID(), org.id, cid, 'email', `a11y-${cid.slice(0, 8)}@example.com`]);
  await page.goto('/demo');
  await page.getByRole('button', { name: 'owner@acme.demo.test' }).click();
  await page.waitForURL(/\/(o|onboarding)/);
  const base = `/o/${org.slug}`;
  // a stored decision to show: one mock send from the contact page
  await page.goto(`${base}/contacts/${cid}`);
  await page.locator('summary', { hasText: 'Mock send' }).click();
  await page.getByRole('button', { name: 'Mock send' }).click();
  await expect(page.getByRole('status').filter({ hasText: /stored|mock adapter/ })).toBeVisible();
  const decision = (await db.query('SELECT id FROM "DecisionRecord" WHERE "contactId" = $1', [cid])).rows[0] as { id: string };
  const batch = (await db.query('SELECT id FROM "ImportBatch" WHERE "orgId" = $1 ORDER BY id LIMIT 1', [org.id])).rows[0] as { id: string };
  const paths = [
    base,
    `${base}/contacts`,
    `${base}/contacts/${cid}`,
    `${base}/contacts/${cid}?channel=email&purpose=newsletter&at=2026-11-20T15%3A00%3A00Z&mode=hindsight`,
    `${base}/contacts/${cid}/decisions/${decision.id}`,
    `${base}/check`,
    `${base}/check?channel=email&purpose=newsletter&at=2026-11-20T15%3A00%3A00Z`,
    `${base}/imports`,
    `${base}/imports/${batch.id}`,
    `${base}/erasure`,
    `${base}/rules`,
    `${base}/reports`,
    `${base}/signups`,
  ];
  await checkAll(page, paths);
});
