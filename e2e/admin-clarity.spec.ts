import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { REASON_LABEL } from '../src/app/_optbook/plain-words';
import { REASON_ORDER } from '../src/lib/consent/schema';
import { DEMO_ORG, demoName } from '../scripts/seed-optbook-demo-data';

// PRD G (D-215), items 11 and 12, against the seeded demo (e2e/global-setup.ts), on the production build.
// Item 11: no reason code is read on a page without its plain label just before it. Item 12: the width of the built
// pages at 390px is printed, and none scrolls sideways. Synthetic data only.
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL_SYSTEM ?? process.env.DATABASE_URL, max: 1 });
test.afterAll(() => db.end());
const base = `/o/${DEMO_ORG}`;

async function signIn(page: Page, email: string) {
  await page.goto('/demo');
  await page.getByRole('button', { name: email }).click();
  await page.waitForURL(/\/(o|onboarding)/);
}

async function demoContact(caseId: string): Promise<string> {
  const { rows } = await db.query(`SELECT c.id FROM "Contact" c JOIN "Org" o ON o.id = c."orgId" WHERE o.slug = $1 AND c."displayName" = $2`, [DEMO_ORG, demoName(caseId)]);
  expect(rows).toHaveLength(1);
  return rows[0].id as string;
}

/** Every reason code in the rendered text of `main`, with whether its label stands within the 60 characters before it. */
async function unlabelled(page: Page): Promise<{ seen: number; bare: string[] }> {
  const text = await page.locator('main').innerText();
  let seen = 0;
  const bare: string[] = [];
  for (const code of REASON_ORDER) {
    for (const m of text.matchAll(new RegExp(`\\b${code}\\b`, 'g'))) {
      seen += 1;
      if (!text.slice(Math.max(0, m.index - 60), m.index).includes(REASON_LABEL[code])) bare.push(code);
    }
  }
  return { seen, bare };
}

test('reason codes come with their plain label on the contact page, the reports and the import batch', async ({ page }) => {
  await signIn(page, 'admin@acme.demo.test');
  const cid = await demoContact('WE-20');
  await page.goto(`${base}/imports`);
  const batch = await page.locator('a[href*="/imports/"]').first().getAttribute('href');
  let total = 0;
  for (const url of [`${base}/contacts/${cid}`, `${base}/reports`, batch!]) {
    await page.goto(url);
    const r = await unlabelled(page);
    console.log(`reason codes on ${url.replace(/[0-9a-f-]{36}/g, ':id')}: ${r.seen} seen, ${r.bare.length} without a label`);
    expect(r.bare, url).toEqual([]);
    total += r.seen;
  }
  expect(total, 'the pages show at least one reason code, so the check is not vacuous').toBeGreaterThan(0);
});

test('390px: the contact page, sign-ups and imports do not scroll sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'admin@acme.demo.test');
  const cid = await demoContact('WE-20');
  const wide: string[] = [];
  for (const url of [`${base}/contacts/${cid}`, `${base}/signups`, `${base}/imports`]) {
    await page.goto(url);
    const w = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const over = [...document.querySelectorAll<HTMLElement>('main *')].filter((e) => e.getBoundingClientRect().right > vw + 1 && !e.closest('.scroll')).map((e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${e.className ? `.${String(e.className).split(' ')[0]}` : ''}`);
      return { page: document.documentElement.scrollWidth, vw, over: [...new Set(over)].slice(0, 6) };
    });
    console.log(`width at 390px ${url.replace(/[0-9a-f-]{36}/g, ':id')}: page ${w.page}px of ${w.vw}px${w.over.length ? `; past the edge: ${w.over.join(', ')}` : ''}`);
    if (w.page > w.vw) wide.push(url);
  }
  expect(wide).toEqual([]);
});
