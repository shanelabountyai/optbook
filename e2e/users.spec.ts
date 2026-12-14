import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { DEMO_AT, DEMO_ORG, demoName, OVERDUE_AT } from '../scripts/seed-optbook-demo-data';
import { token } from './helpers-optbook';

// Work item 4.2 (Phase 4 exit criterion 2): one path per PRD §2 user, against the seeded demo (e2e/global-setup.ts runs
// `seed:demo:test` first; D-175), on the production build. The marketing ops admin, the campaign builder (a `member`),
// the contact and the privacy reviewer. Synthetic data only; every send is a row written by a mock adapter.
// Its own pool: the one in helpers-optbook.ts is shared by every spec a worker loads, and another spec ends it.
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL_SYSTEM ?? process.env.DATABASE_URL, max: 1 });
test.afterAll(() => db.end());
test.beforeEach(() => db.query('DELETE FROM "RateLimit"'));

const base = `/o/${DEMO_ORG}`;

async function signIn(page: Page, email: string) {
  await page.goto('/demo');
  await page.getByRole('button', { name: email }).click();
  await page.waitForURL(/\/(o|onboarding)/);
}

async function demoContact(caseId: string): Promise<{ orgId: string; cid: string }> {
  const { rows } = await db.query(`SELECT c.id, c."orgId" FROM "Contact" c JOIN "Org" o ON o.id = c."orgId" WHERE o.slug = $1 AND c."displayName" = $2`, [DEMO_ORG, demoName(caseId)]);
  expect(rows, `seeded contact ${demoName(caseId)}`).toHaveLength(1);
  return { orgId: rows[0].orgId as string, cid: rows[0].id as string };
}

const eventCount = async (cid: string) => Number((await db.query('SELECT count(*)::int AS n FROM "ConsentEvent" WHERE "contactId" = $1', [cid])).rows[0].n);

test('marketing ops admin: previews and commits an import, then approves the held row with a note', async ({ page }) => {
  // Its own two-row file for a fresh synthetic address, so the seeded IM-02 stays held (D-176): an opt-out, then a later
  // opt-in that the import must not apply by itself.
  const address = `ops-${randomUUID().slice(0, 8)}@example.com`;
  const csv = `email,topic,status,date\n${address},newsletter,unsubscribed,2026-08-01\n${address},newsletter,subscribed,2026-09-01\n`;
  await signIn(page, 'admin@acme.demo.test');
  await page.goto(`${base}/imports`);
  await page.getByLabel('Or paste the CSV', { exact: true }).fill(csv);
  await page.getByLabel('Source label', { exact: true }).fill('e2e_ops_sample');
  await page.getByLabel('Address or number column', { exact: true }).fill('email');
  await page.getByLabel('or one channel for every row', { exact: true }).selectOption('email');
  await page.getByLabel('Purpose column', { exact: true }).fill('topic');
  await page.getByLabel('Status column', { exact: true }).fill('status');
  await page.getByLabel('Date column', { exact: true }).fill('date');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await page.waitForURL(/\/imports\/[0-9a-f-]{36}$/);
  const batchId = new URL(page.url()).pathname.split('/').pop()!;
  const main = page.locator('main');
  await expect(main).toContainText('status previewed');
  await expect(page.getByRole('listitem').filter({ hasText: /^HOLD_REVIEW: 1$/ })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: /^APPEND: 1$/ })).toBeVisible();

  await page.getByRole('button', { name: 'Commit this preview' }).click();
  await expect(main).toContainText('status committed');
  const held = page.getByRole('row').filter({ hasText: 'HOLD_REVIEW' });
  await expect(held).toHaveCount(1);
  // The person approving sees what they would overturn (PRD G item 10): the standing opt-out, above the button.
  const standing = held.getByText('Opted out of newsletter by email', { exact: false });
  await expect(standing).toBeVisible();
  await expect(held.getByRole('link', { name: /.+/ }).first()).toHaveAttribute('href', /\/contacts\//);
  expect(await standing.evaluate((el) => !!(el.compareDocumentPosition(document.querySelector('button[value=approve]')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  await page.getByLabel('Evidence note for row 2', { exact: true }).fill('Checked the signed opt-in form for this synthetic row (e2e).');
  await page.getByRole('button', { name: 'Approve row 2', exact: true }).click();
  await expect(held).toContainText('approved at');

  const row = (await db.query(`SELECT id, resolution, "resolutionEvidenceRef", "contactId" FROM "ImportRow" WHERE "batchId" = $1 AND "rowNumber" = 2`, [batchId])).rows[0];
  expect(row.resolution).toBe('approved');
  expect(row.resolutionEvidenceRef).toBe(`hold/${row.id}`);
  const optIns = (await db.query(`SELECT count(*)::int AS n FROM "ConsentEvent" WHERE "contactId" = $1 AND type = 'OPT_IN' AND "actorKind" = 'user'`, [row.contactId])).rows[0].n;
  expect(optIns).toBe(1);
});

test('campaign builder (a member): runs the checker at the demo time, reads the reasons, and has no admin forms', async ({ page }) => {
  await signIn(page, 'member@acme.demo.test');
  await page.goto(`${base}/check`);
  await page.getByLabel('Channel', { exact: true }).selectOption('sms');
  await page.getByLabel('Purpose', { exact: true }).selectOption('promotional');
  await page.getByLabel('Time (YYYY-MM-DDTHH:MM:SSZ)', { exact: true }).fill(DEMO_AT);
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await page.waitForURL(/[?&]channel=sms/);
  await expect(page.getByRole('heading', { name: /^\d+ checked: \d+ allowed, \d+ denied/ })).toBeVisible();
  for (const code of ['GLOBAL_UNSUBSCRIBE', 'PENDING_DOUBLE_OPT_IN', 'TIMEZONE_UNKNOWN', 'QUIET_HOURS', 'FREQUENCY_CAP']) {
    await expect(page.getByRole('rowheader', { name: code, exact: true }), code).toBeVisible();
  }
  const quiet = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'QUIET_HOURS', exact: true }) });
  await expect(quiet).toContainText(`${DEMO_AT} is inside quiet hours on sms for these contacts`);
  const cap = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'FREQUENCY_CAP', exact: true }) });
  await expect(cap).toContainText('The frequency cap on sms is reached');

  // No admin form anywhere a member goes: the contact page, imports, the erasure queue.
  const { cid } = await demoContact('WE-13');
  await page.goto(`${base}/contacts/${cid}`);
  await expect(page.getByRole('heading', { name: 'Why: would a message be allowed?' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Record and act (admins)' })).toHaveCount(0);
  for (const name of ['Record', 'Set facts', 'Mock send', 'Issue link', 'Request confirmation', 'Request erasure']) {
    await expect(page.getByRole('button', { name, exact: true, includeHidden: true }), name).toHaveCount(0);
  }
  await page.goto(`${base}/imports`);
  await expect(page.getByRole('heading', { name: 'Batches' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Upload and preview' })).toHaveCount(0);
  await page.goto(`${base}/erasure`);
  await expect(page.getByRole('listitem').filter({ hasText: `requested ${OVERDUE_AT}` })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Requeue/ })).toHaveCount(0);
});

test('the contact: opens a preference link issued on the contact page, saves, then unsubscribes from an old (expired) link', async ({ page, browser }) => {
  const { orgId, cid } = await demoContact('WE-01');
  await signIn(page, 'owner@acme.demo.test');
  await page.goto(`${base}/contacts/${cid}`);
  await page.locator('summary', { hasText: 'Issue a link' }).click();
  await page.locator('#l-scope').selectOption('preferences');
  await page.locator('#l-channel').selectOption('email');
  await page.getByRole('button', { name: 'Issue link', exact: true }).click();
  const notice = page.getByRole('status').filter({ hasText: 'Shown once, stored nowhere' });
  await expect(notice).toBeVisible();
  const url = /(https?:\/\/\S+\/p\/\S+)/.exec(await notice.innerText())?.[1];
  expect(url, 'the issued preference link').toBeTruthy();

  // The person, in a browser with no session.
  const person = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': '203.0.113.71' } });
  const p = await person.newPage();
  try {
    await p.goto(url!);
    await expect(p.getByRole('heading', { name: 'Your message preferences', level: 1 })).toBeVisible();
    const box = p.getByRole('checkbox', { name: /^Product updates by email/ });
    await box.setChecked(!(await box.isChecked()));
    const before = await eventCount(cid);
    await p.getByRole('button', { name: 'Save my choices' }).click();
    await p.waitForURL(/\?(saved|error)=/);
    expect(new URL(p.url()).search, await p.locator('main').innerText()).toBe('?saved=1');
    await expect(p.getByRole('status')).toHaveText('These are your choices as recorded now.');
    expect(await eventCount(cid)).toBeGreaterThan(before);

    // An unsubscribe link from an old message, long expired, still unsubscribes (PRD §2, D-020, D-177).
    const old = token(orgId, cid, 'unsubscribe', { pur: 'newsletter', expired: true });
    await p.goto(`${new URL(url!).origin}/u/${old}`);
    await expect(p.getByRole('heading', { name: 'Unsubscribe', level: 1 })).toBeVisible();
    await p.getByRole('button', { name: 'Unsubscribe', exact: true }).click();
    await expect(p.getByRole('heading', { name: 'You are unsubscribed', level: 1 })).toBeVisible();
    const optOuts = (await db.query(`SELECT count(*)::int AS n FROM "ConsentEvent" WHERE "contactId" = $1 AND type = 'OPT_OUT' AND method = 'one_click'`, [cid])).rows[0].n;
    expect(optOuts).toBeGreaterThan(0);
  } finally {
    await person.close();
  }
});

test('privacy reviewer: explains a past moment as known and in hindsight, and opens the overdue erasure', async ({ page }) => {
  const { cid } = await demoContact('WE-27'); // AU-01 and AU-02's ledger: an opt-out that happened before it was recorded
  await signIn(page, 'owner@acme.demo.test');
  await page.goto(`${base}/contacts/${cid}`);
  const why = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Why: would a message be allowed?' }) });
  const explain = async (mode: 'as_known' | 'hindsight') => {
    await why.getByLabel('Channel', { exact: true }).selectOption('email');
    await why.getByLabel('Purpose', { exact: true }).selectOption('newsletter');
    await why.getByLabel('Time (YYYY-MM-DDTHH:MM:SSZ)', { exact: true }).fill('2026-11-20T15:00:00Z');
    await why.getByLabel('View', { exact: true }).selectOption(mode);
    await why.getByRole('button', { name: 'Explain', exact: true }).click();
    await page.waitForURL(new RegExp(`[?&]mode=${mode}`));
  };

  await explain('as_known');
  await expect(why).toContainText('Allowed at 2026-11-20T15:00:00Z, as known then');
  await expect(why.getByRole('heading', { name: 'Not yet known at that time' })).toBeVisible();
  await expect(why).toContainText('but was recorded later (2026-11-21T08:00:00Z), so it was not known then');

  await explain('hindsight');
  await expect(why).toContainText('Denied at 2026-11-20T15:00:00Z, in hindsight');
  await expect(why).toContainText('The contact opted out of newsletter on email');

  await page.getByRole('navigation', { name: 'Org' }).getByRole('link', { name: 'Erasure queue' }).click();
  await expect(page.getByRole('heading', { name: 'Erasure queue', level: 1 })).toBeVisible();
  const overdue = page.getByRole('listitem').filter({ hasText: `requested ${OVERDUE_AT}` });
  await expect(overdue).toHaveCount(1);
  await expect(overdue).toContainText('OVERDUE');
  await expect(overdue).toContainText('blocked (a system gave up)');
  await expect(overdue.getByRole('row').filter({ hasText: 'warehouse_mock' })).toContainText('gave up');
});
