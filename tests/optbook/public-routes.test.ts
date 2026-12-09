// Work item 3.6 (exit criteria 3 and 11, D-091, D-092): the closed list of public files, each public with no server
// action, the template's entrypoint guard check, the form parsers, and the README scope block on the public layout.
import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { oneClickBody, sameOriginForm, toSubmission } from '@/app/_optbook/forms';
import { isSameOrigin } from '@/core/http';
import { SCOPE_BLOCK } from '@/lib/optbook/scope-block';
import { scanSource } from '../../scripts/optbook-lint';
import { unguardedEntrypoints } from '../invariants/harness';
import { PUBLIC_FILES, PUBLIC_ROUTES } from './helpers/public-routes';

describe('3.6 public routes: the closed list', () => {
  it('every file under src/app/(consent)/ is on the list, and every listed file exists', () => {
    const found = globSync('src/app/(consent)/**/*.{ts,tsx}').map((f) => f.split('\\').join('/')).sort();
    expect(found).toEqual([...PUBLIC_FILES].sort());
    for (const r of PUBLIC_ROUTES) expect(PUBLIC_FILES).toContain(r.file);
  });

  it('no listed file is a server action, and each says why it is public', () => {
    for (const f of PUBLIC_FILES) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/['"]use server['"]/);
      expect(src, f).toMatch(/^\/\/ public: \S/m);
      expect(scanSource(f, src, false), f).toEqual([]);
    }
  });

  it('the template entrypoint check passes with the new pages and handlers', () => {
    expect(unguardedEntrypoints()).toEqual([]);
  });

  it('the README carries the scope block the public layout shows, verbatim', () => {
    expect(readFileSync('README.md', 'utf8')).toContain(`> ${SCOPE_BLOCK}\n`);
    expect(readFileSync('src/app/(consent)/layout.tsx', 'utf8')).toContain('<ScopeBlock />');
  });
});

describe('3.6 form parsing (an unparseable body is neutral, D-092)', () => {
  it('turns the preference form into a submission over the listed channels', () => {
    expect(toSubmission({ c: ['email', 'sms'], 'p.email.newsletter': 'on', 'f.email': 'weekly', global: 'on' })).toEqual({
      purposes: { email: { newsletter: true, product_updates: false, promotional: false }, sms: { newsletter: false, product_updates: false, promotional: false } },
      frequency: { email: 'weekly' },
      global_unsubscribe: true,
    });
  });

  it('refuses an unknown channel or frequency, and an empty form without the global box', () => {
    expect(toSubmission({ c: 'fax' })).toBeNull();
    expect(toSubmission({ c: 'email', 'f.email': 'hourly' })).toBeNull();
    expect(toSubmission({})).toBeNull();
    expect(toSubmission({ global: 'on' })).toEqual({ purposes: {}, frequency: {}, global_unsubscribe: true });
  });

  it('reads a one-click body: empty, a mail client’s List-Unsubscribe=One-Click, the wider choice, or neutral', async () => {
    const req = (body: string) => new Request('http://x/u/t/unsubscribe', { method: 'POST', body, headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    expect(await oneClickBody(req(''))).toEqual({});
    expect(await oneClickBody(req('List-Unsubscribe=One-Click'))).toEqual({});
    expect(await oneClickBody(req('scope=global'))).toEqual({ scope: 'global' });
    expect(await oneClickBody(req('scope=everything'))).toBeNull();
  });
});

describe('3.6 the same-origin check on the save and confirm forms (D-133)', () => {
  const h = (o: Record<string, string>) => new Headers({ host: 'localhost:8400', ...o });
  it('accepts this site, including a no-referrer page whose browser sends Origin: null', () => {
    expect(sameOriginForm(h({ origin: 'http://localhost:8400' }), isSameOrigin)).toBe(true);
    expect(sameOriginForm(h({ origin: 'null', 'sec-fetch-site': 'same-origin' }), isSameOrigin)).toBe(true);
    expect(sameOriginForm(h({ 'sec-fetch-site': 'same-origin' }), isSameOrigin)).toBe(true);
  });
  it('refuses another site, a null origin from another site, and no evidence at all', () => {
    expect(sameOriginForm(h({ origin: 'https://evil.example' }), isSameOrigin)).toBe(false);
    expect(sameOriginForm(h({ origin: 'null', 'sec-fetch-site': 'cross-site' }), isSameOrigin)).toBe(false);
    expect(sameOriginForm(h({}), isSameOrigin)).toBe(false);
  });
});

// PRD H item 25 (D-207): a GET on the one-click target with a segment that is not a valid header value (Next decodes
// `%E2%98%83` to a snowman) answers the same 303 as any other token, never a 500.
describe('PRD H 25: the one-click GET redirects whatever the token segment holds', () => {
  it('encodes the segment into the Location header', async () => {
    const { GET } = await import('@/app/(consent)/u/[token]/unsubscribe/route');
    const res = await GET(new Request('http://x/u/x/unsubscribe'), { params: Promise.resolve({ token: '☃\n' }) });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/u/%E2%98%83%0A');
    const ok = await GET(new Request('http://x/u/x/unsubscribe'), { params: Promise.resolve({ token: 'aB-_.c9' }) });
    expect(ok.headers.get('location')).toBe('/u/aB-_.c9');
  });
});
