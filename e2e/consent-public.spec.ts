import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { SCOPE_TEXT } from '@/lib/optbook/scope-block';
import { PUBLIC_ROUTES } from '../tests/optbook/helpers/public-routes';
import { counts, db, LIMITS, mainText, seedOrg, tamper, token } from './helpers-optbook';

// Work item 3.10 (PRD AC-c4, AC-c5, AC-c6, D-091, D-092, D-102), against the production build. The route list comes
// from tests/optbook/helpers/public-routes.ts, so a new public route is covered here or the unit test fails.
test.afterAll(() => db.end());
test.beforeEach(() => db.query('DELETE FROM "RateLimit"'));

const NEUTRAL = 'This link cannot be used Check that you opened the whole link from the message. Nothing was changed.';
const BASE = `http://localhost:${process.env.PORT ?? 8400}`;
const ip = (n: number) => ({ 'x-forwarded-for': `203.0.113.${n}` }); // TEST-NET-3 addresses, one bucket per test

/** A GET is opened in the browser (a page's 404 body is streamed, so its text is read from the rendered `main`); a POST
 * is sent as a form from this site's origin and its own HTML is read. */
async function call(page: Page, request: APIRequestContext, method: 'GET' | 'POST', path: string, headers: Record<string, string>) {
  if (method === 'GET') {
    await page.setExtraHTTPHeaders(headers);
    const res = await page.goto(path);
    return { status: res!.status(), text: (await page.locator('main').innerText()).replace(/\s+/g, ' ').trim() };
  }
  const r = await request.post(path, { headers: { ...headers, origin: BASE }, form: { c: 'email', 'p.email.newsletter': 'on' } });
  return { status: r.status(), text: mainText(await r.text()) };
}

test('AC-c4: no public GET changes an optbook table or AuditEvent, for valid, expired and bad tokens of every scope', async ({ request }) => {
  const a = await seedOrg('c4');
  const before = await counts(a.org);
  for (const route of PUBLIC_ROUTES.filter((r) => r.method === 'GET')) {
    for (const scope of route.scopes) {
      for (const t of [token(a.org, a.cid, scope), token(a.org, a.cid, scope, { expired: true }), tamper(token(a.org, a.cid, scope))]) {
        const r = await request.get(route.path(t), { headers: ip(10) });
        expect(r.status(), `${route.path('…')} ${scope}`).toBeLessThan(500);
      }
    }
  }
  expect(await counts(a.org)).toEqual(before);
});

test('AC-c5: bad, malformed, unknown, other-org and erased tokens get 404 and the same visible text on every route', async ({ page, request }) => {
  const a = await seedOrg('c5a');
  const b = await seedOrg('c5b');
  const before = await counts(a.org, b.org);
  for (const route of PUBLIC_ROUTES) {
    const scope = route.scopes[0]!;
    const cases: [string, string][] = [
      ['bad signature', tamper(token(a.org, a.cid, scope))],
      ['malformed', 'v1.abc'],
      ['unknown contact', token(a.org, crypto.randomUUID(), scope)],
      ["another org's contact", token(a.org, b.cid, scope)],
      ['signed with another org key', token(b.org, b.cid, scope, { signWith: a.org })],
      ['erased contact', token(a.org, a.erased, scope)],
    ];
    for (const [what, t] of cases) {
      const r = await call(page, request, route.method, route.path(t), ip(20));
      expect(r.status, `${route.method} ${route.path('…')}: ${what}`).toBe(404);
      expect(r.text, `${route.method} ${route.path('…')}: ${what}`).toBe(NEUTRAL);
    }
  }
  expect(await counts(a.org, b.org)).toEqual(before);
});

test('AC-c6: past the per-IP limit a POST gets 429 and a GET the too-many-requests page; another address still gets through', async ({ page, request }) => {
  const a = await seedOrg('c6');
  const limit = LIMITS.per_ip.confirm!.limit;
  for (let i = 0; i < limit; i += 1) {
    const r = await call(page, request, 'POST', `/c/${tamper(token(a.org, a.cid, 'confirm'))}/confirm`, ip(30));
    expect(r.status).toBe(404);
  }
  expect((await call(page, request, 'POST', `/c/${token(a.org, a.cid, 'confirm')}/confirm`, ip(30))).status).toBe(429);
  const limited = await call(page, request, 'GET', `/c/${token(a.org, a.cid, 'confirm')}`, ip(30));
  expect(limited.status).toBe(200);
  expect(limited.text).toBe('Too many requests Wait a few minutes and try again.');
  expect((await call(page, request, 'GET', `/c/${token(a.org, a.cid, 'confirm')}`, ip(31))).text).toContain('Confirm your subscription');
});

test('the public families carry the share-page headers and the README scope block', async ({ page }) => {
  const a = await seedOrg('hdr');
  await page.setExtraHTTPHeaders(ip(40));
  for (const path of [`/p/${token(a.org, a.cid, 'preferences')}`, `/u/${token(a.org, a.cid, 'unsubscribe')}`, `/c/${token(a.org, a.cid, 'confirm')}`]) {
    const res = await page.goto(path);
    expect(res!.status(), path).toBe(200);
    const h = res!.headers();
    expect(h['referrer-policy']).toBe('no-referrer');
    expect(h['x-robots-tag']).toBe('noindex, nofollow');
    expect(h['cache-control']).toContain('no-store');
    expect(h['x-content-type-options']).toBe('nosniff');
    const aside = (await page.getByRole('complementary', { name: 'About optbook' }).innerText()).replace(/\s+/g, ' ').trim();
    expect(aside).toBe(SCOPE_TEXT);
  }
});

test('a person saves preferences, unsubscribes in one click and confirms, and each GET after shows the result', async ({ page }) => {
  const a = await seedOrg('flow');
  await page.setExtraHTTPHeaders(ip(50));
  const before = Number((await db.query('SELECT count(*)::int AS n FROM "ConsentEvent" WHERE "orgId" = $1', [a.org])).rows[0].n);
  await page.goto(`/p/${token(a.org, a.cid, 'preferences')}`);
  await expect(page.getByRole('heading', { name: 'Your message preferences', level: 1 })).toBeVisible();
  await page.getByRole('checkbox', { name: /Offers and promotions by text messages/ }).check();
  const [posted] = await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST'), page.getByRole('button', { name: 'Save my choices' }).click()]);
  expect(posted.status(), `${posted.status()} ${posted.headers()['location'] ?? ''} ${(await posted.text().catch(() => '')).slice(0, 400)}`).toBe(303);
  await page.waitForURL(/\?(saved|error)=/);
  expect(new URL(page.url()).search, await page.locator('main').innerText()).toBe('?saved=1');
  await expect(page.getByRole('status')).toHaveText('Your choices are saved.');
  const afterSave = Number((await db.query('SELECT count(*)::int AS n FROM "ConsentEvent" WHERE "orgId" = $1', [a.org])).rows[0].n);
  expect(afterSave).toBeGreaterThan(before);

  // an SMS opt-in made from an email link waits for confirmation on SMS (PC-06); a confirm link sent by SMS confirms it
  await expect(page.getByRole('heading', { name: 'Waiting for confirmation' })).toBeVisible();
  const confirms = async () => Number((await db.query(`SELECT count(*)::int AS n FROM "ConsentEvent" WHERE "orgId" = $1 AND type = 'OPT_IN_CONFIRM' AND channel = 'sms'`, [a.org])).rows[0].n);
  const beforeConfirm = await confirms();
  await page.goto(`/c/${token(a.org, a.cid, 'confirm', { ch: 'sms', pur: 'promotional' })}`);
  await page.getByRole('button', { name: /^Confirm / }).click();
  await expect(page.getByRole('heading', { name: 'Confirmed', level: 1 })).toBeVisible();
  expect(await confirms()).toBe(beforeConfirm + 1);

  await page.goto(`/u/${token(a.org, a.cid, 'unsubscribe', { pur: 'newsletter' })}`);
  await page.getByRole('button', { name: 'Unsubscribe' }).click();
  await expect(page.getByRole('heading', { name: 'You are unsubscribed' })).toBeVisible();
  await expect(page.getByRole('button', { name: /all marketing on every channel/ })).toBeVisible();
});
