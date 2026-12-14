import { execSync } from 'node:child_process';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { SCOPE_TEXT } from '@/lib/optbook/scope-block';
import { PUBLIC_ROUTES, SIGNUP_ROUTES } from '../tests/optbook/helpers/public-routes';
import { counts, db, LIMITS, mainText, seedOrg, tamper, token } from './helpers-optbook';

// Work item 3.10 (PRD AC-c4, AC-c5, AC-c6, D-091, D-092, D-102), against the production build. The route list comes
// from tests/optbook/helpers/public-routes.ts, so a new public route is covered here or the unit test fails.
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
  await expect(page.getByRole('status')).toHaveText('These are your choices as recorded now.');
  await expect(page.getByText(`From ${a.slug}.`)).toBeVisible(); // PRD F: the sender is named
  const afterSave = Number((await db.query('SELECT count(*)::int AS n FROM "ConsentEvent" WHERE "orgId" = $1', [a.org])).rows[0].n);
  expect(afterSave).toBeGreaterThan(before);

  // an SMS opt-in made from an email link waits for confirmation on SMS (PC-06); a confirm link sent by SMS confirms it
  await expect(page.getByRole('heading', { name: 'Waiting for confirmation' })).toBeVisible();
  const confirms = async () => Number((await db.query(`SELECT count(*)::int AS n FROM "ConsentEvent" WHERE "orgId" = $1 AND type = 'OPT_IN_CONFIRM' AND channel = 'sms'`, [a.org])).rows[0].n);
  const beforeConfirm = await confirms();
  await page.goto(`/c/${token(a.org, a.cid, 'confirm', { ch: 'sms', pur: 'promotional', now: true })}`);
  await page.getByRole('button', { name: /^Confirm / }).click();
  await expect(page.getByRole('heading', { name: 'Confirmed', level: 1 })).toBeVisible();
  expect(await confirms()).toBe(beforeConfirm + 1);

  // PRD F: a hand-edited query string states nothing the ledger does not; the page below is a button, not a confirmation
  await page.goto(`/u/${token(a.org, a.cid, 'unsubscribe', { pur: 'newsletter' })}?done=global`);
  await expect(page.getByRole('heading', { name: 'Unsubscribe', exact: true, level: 1 })).toBeVisible();
  await expect(page.getByText('You will no longer get')).toHaveCount(0);
  await page.goto(`/u/${token(a.org, a.cid, 'unsubscribe', { pur: 'newsletter' })}`);
  await page.getByRole('button', { name: 'Unsubscribe' }).click();
  await expect(page.getByRole('heading', { name: 'You are unsubscribed' })).toBeVisible();
  await expect(page.getByRole('button', { name: /all marketing on every channel/ })).toBeVisible();
});

// Work item 3b.10: the sign-up routes (D-136), keyed by org slug.
const SENT = 'Thank you If this can receive messages, a confirmation will follow.';
const signupForm = (identifier: string) => ({ channel: 'email', identifier, purpose: 'newsletter' });

test('3b.10 /j AC-c4 and AC-c5: GET writes nothing; an unknown org is neutral on GET and POST; any POST to a known org gives one answer', async ({ page, request }) => {
  const a = await seedOrg('j45');
  const before = await counts(a.org);
  for (const r of SIGNUP_ROUTES.filter((x) => x.method === 'GET')) expect((await request.get(r.path(a.slug), { headers: ip(70) })).status()).toBe(200);
  expect(await counts(a.org)).toEqual(before);
  for (const r of SIGNUP_ROUTES) {
    const res = await call(page, request, r.method, r.path('no-such-org-e2e'), ip(71));
    expect([r.method, res.status, res.text]).toEqual([r.method, 404, NEUTRAL]);
  }
  const seen = new Set<string>();
  for (const identifier of [`e2e-${a.org.slice(0, 8)}@example.com`, 'unknown-e2e@example.com']) {
    const res = await request.post(`/j/${a.slug}/submit`, { headers: { ...ip(72), origin: BASE }, form: signupForm(identifier), maxRedirects: 0 });
    seen.add(`${res.status()} ${res.headers()['location']}`);
  }
  expect([...seen]).toEqual([`303 /j/${a.slug}?sent=1`]);
  expect((await counts(a.org)).PendingSignup).toBe(before.PendingSignup! + 2);
  // PRD F (D-214): a malformed address gets a field message, not the neutral answer, and stores nothing
  const bad = await request.post(`/j/${a.slug}/submit`, { headers: { ...ip(72), origin: BASE }, form: signupForm('not-an-address'), maxRedirects: 0 });
  expect([bad.status(), bad.headers()['location']]).toEqual([303, `/j/${a.slug}?error=identifier`]);
  expect((await counts(a.org)).PendingSignup).toBe(before.PendingSignup! + 2);
  const xsite = await request.post(`/j/${a.slug}/submit`, { headers: { ...ip(73), origin: 'https://elsewhere.example.com' }, form: signupForm('x@example.com'), maxRedirects: 0 });
  expect(xsite.status()).toBe(403);
});

test('3b.10 /j AC-c6: past the per-IP sign-up limit a POST gets 429 and the GET the too-many-requests page; another address gets through', async ({ page, request }) => {
  const a = await seedOrg('j6');
  const limit = LIMITS.per_ip.signup!.limit;
  for (let i = 0; i < limit; i += 1) {
    const r = await request.post(`/j/${a.slug}/submit`, { headers: { ...ip(80), origin: BASE }, form: signupForm(`limit-${i}@example.com`), maxRedirects: 0 });
    expect(r.status()).toBe(303);
  }
  expect((await request.post(`/j/${a.slug}/submit`, { headers: { ...ip(80), origin: BASE }, form: signupForm('over@example.com'), maxRedirects: 0 })).status()).toBe(429);
  expect((await call(page, request, 'GET', `/j/${a.slug}`, ip(80))).text).toBe('Too many requests Wait a few minutes and try again.');
  expect((await call(page, request, 'GET', `/j/${a.slug}`, ip(81))).text).toContain('Sign up');
  const res = await page.goto(`/j/${a.slug}`);
  expect(res!.headers()['referrer-policy']).toBe('no-referrer');
  expect(res!.headers()['x-robots-tag']).toBe('noindex, nofollow');
});

test('3b.10 a person signs up, an admin issues the link once, and the link confirms', async ({ page }) => {
  execSync('npm run seed:demo:test');
  const org = (await db.query(`SELECT id FROM "Org" WHERE slug = 'acme'`)).rows[0] as { id: string };
  const address = `signup-${crypto.randomUUID().slice(0, 8)}@example.com`;
  await page.setExtraHTTPHeaders(ip(90));
  await page.goto('/j/acme');
  await page.getByLabel('Email address or mobile number').fill(address);
  await page.getByLabel('Topic').selectOption('newsletter');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByRole('status')).toHaveText(SENT.replace('Thank you ', ''));
  const row = (await db.query(`SELECT id FROM "PendingSignup" WHERE "orgId" = $1 AND identifier = $2`, [org.id, address])).rows[0] as { id: string };
  expect(row).toBeTruthy();

  await page.goto('/demo');
  await page.getByRole('button', { name: 'owner@acme.demo.test' }).click();
  await page.waitForURL(/\/(o|onboarding)/);
  await page.goto('/o/acme/signups');
  const masked = `${address[0]}…@example.com`;
  await page.getByRole('button', { name: `Issue confirm link for ${masked}` }).first().click();
  const notice = await page.getByRole('status').filter({ hasText: 'Shown once' }).innerText();
  const url = /(https?:\/\/\S+\/c\/\S+)/.exec(notice)![1]!;

  await page.goto(new URL(url).pathname);
  await page.getByRole('button', { name: /^Confirm / }).click();
  await expect(page.getByRole('heading', { name: 'Confirmed', level: 1 })).toBeVisible();
  const done = (await db.query(`SELECT status, identifier, "contactId" FROM "PendingSignup" WHERE id = $1`, [row.id])).rows[0] as { status: string; identifier: string | null; contactId: string };
  expect([done.status, done.identifier]).toEqual(['confirmed', null]);
  const types = (await db.query(`SELECT type FROM "ConsentEvent" WHERE "contactId" = $1 ORDER BY type`, [done.contactId])).rows.map((r: { type: string }) => r.type);
  expect(types).toEqual(['OPT_IN', 'OPT_IN_CONFIRM']);
});
