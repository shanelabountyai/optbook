import { test } from '@playwright/test';
import pg from 'pg';
import { DEMO_AT, DEMO_ORG, demoName } from '../scripts/seed-optbook-demo-data';
import { token } from './helpers-optbook';

// The two screenshots in the optbook exec brief, taken from the seeded demo on the production build, so they can be
// retaken rather than trusted. Skipped in the sweep; run with `BRIEF_SHOTS=1 npm run test:e2e -- e2e/brief-shots.spec.ts`.
test.skip(!process.env.BRIEF_SHOTS, 'brief screenshots only on request');
test.use({ viewport: { width: 1100, height: 760 }, colorScheme: 'light' });

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL_SYSTEM ?? process.env.DATABASE_URL, max: 1 });
test.afterAll(() => db.end());
test.beforeEach(() => db.query('DELETE FROM "RateLimit"'));

test('preference page a person opens from a link', async ({ page }) => {
  const { rows } = await db.query(`SELECT c.id, c."orgId" FROM "Contact" c JOIN "Org" o ON o.id = c."orgId" WHERE o.slug = $1 AND c."displayName" = $2`, [DEMO_ORG, demoName('WE-01')]);
  await page.goto(`/p/${token(rows[0].orgId, rows[0].id, 'preferences', { ch: 'email', now: true })}`);
  await page.getByRole('heading', { name: 'Your message preferences', level: 1 }).waitFor();
  await page.screenshot({ path: 'docs/optbook/brief/preferences.png' });
});

test('eligibility check at the demo time, with every reason', async ({ page }) => {
  await page.goto('/demo');
  await page.getByRole('button', { name: 'member@acme.demo.test' }).click();
  await page.waitForURL(/\/(o|onboarding)/);
  await page.goto(`/o/${DEMO_ORG}/check?channel=sms&purpose=promotional&at=${encodeURIComponent(DEMO_AT)}`);
  const reasons = page.getByRole('table').filter({ has: page.getByRole('rowheader', { name: 'QUIET_HOURS', exact: true }) });
  await reasons.screenshot({ path: 'docs/optbook/brief/check.png' });
});
