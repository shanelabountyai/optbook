// Form parsing for the public route handlers (D-092: an unparseable body is neutral, not 400). Plain functions, so
// tests/optbook/public-routes.test.ts can call them without a server.
import { z } from 'zod';
import type { Submission } from '@/lib/consent/preferences';
import { marketingPurposes } from '@/lib/consent/schema';
import { OPTBOOK } from '@/lib/optbook/config';

const Body = z.record(z.string().max(64), z.union([z.string().max(64), z.array(z.string().max(64)).max(8)]));

/** The form as a submission: every listed channel's marketing purposes as on (box ticked) or off. */
export function toSubmission(form: Record<string, string | string[]>): Submission | null {
  const { catalog } = OPTBOOK.config;
  const channels = [form.c ?? []].flat();
  if (channels.some((c) => !catalog.channels.includes(c))) return null;
  if (!channels.length && form.global !== 'on') return null;
  const purposes: Record<string, Record<string, boolean>> = {};
  const frequency: Record<string, string> = {};
  for (const c of channels) {
    purposes[c] = Object.fromEntries(marketingPurposes(catalog).map((p) => [p, form[`p.${c}.${p}`] === 'on']));
    const f = form[`f.${c}`];
    if (typeof f === 'string') {
      if (!Object.hasOwn(catalog.frequency_choices, f)) return null;
      frequency[c] = f;
    }
  }
  return { purposes, frequency, global_unsubscribe: form.global === 'on' };
}

export async function formOf(request: Request): Promise<Record<string, string | string[]> | null> {
  try {
    const fd = await request.formData();
    const out: Record<string, string | string[]> = {};
    for (const [k, v] of fd) {
      if (typeof v !== 'string') return null;
      const prev = out[k];
      out[k] = prev === undefined ? v : [prev].flat().concat(v);
    }
    const parsed = Body.safeParse(out);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}


/** The one-click body: empty, a mail client's `List-Unsubscribe=One-Click`, or the wider choice `scope=global`. */
export async function oneClickBody(request: Request): Promise<{ scope?: 'global' } | null> {
  let scope: unknown;
  try {
    const text = await request.text();
    if (!text) return {};
    const type = request.headers.get('content-type') ?? '';
    if (type.startsWith('multipart/form-data')) {
      scope = (await new Response(text, { headers: { 'content-type': type } }).formData()).get('scope');
    } else {
      scope = new URLSearchParams(text).get('scope');
    }
  } catch {
    return null;
  }
  if (scope === null || scope === undefined) return {};
  return scope === 'global' ? { scope: 'global' } : null;
}

/**
 * The same-origin check for the public save and confirm forms (D-133). The pages send `Referrer-Policy: no-referrer`
 * (D-091), and with that policy a browser sends `Origin: null` on a form POST, which the template's `isSameOrigin`
 * refuses. A null or absent Origin therefore falls back to `Sec-Fetch-Site: same-origin`; anything else, or no
 * header at all, is refused (fail closed). A real Origin is checked by the template's `isSameOrigin`.
 */
export function sameOriginForm(h: Headers, isSameOrigin: (h: Headers) => boolean): boolean {
  const origin = h.get('origin');
  if (origin && origin !== 'null') return isSameOrigin(h);
  return h.get('sec-fetch-site') === 'same-origin';
}
