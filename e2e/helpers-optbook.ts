// Seeding and tokens for optbook's public-route specs (work items 3.10, 3.11). Rows are written with `pg`, as
// e2e/share.spec.ts does; tokens are signed with the same HKDF derivation as src/lib/optbook/keys.ts, from the
// AUTH_SECRET in the test's environment (D-058). Synthetic data only.
import { hkdfSync, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import type { TokenScope } from '@/lib/consent/schema';
import { issueToken } from '@/lib/consent/tokens';

export const db = new pg.Pool({ connectionString: process.env.DATABASE_URL_SYSTEM ?? process.env.DATABASE_URL, max: 1 });

const KID = JSON.parse(readFileSync('config/optbook/keys.json', 'utf8')).token as string;
const LIFETIME = JSON.parse(readFileSync('config/optbook/token-policy.json', 'utf8')).lifetime_seconds as Record<TokenScope, number>;
export const LIMITS = JSON.parse(readFileSync('config/optbook/public-limits.json', 'utf8')) as { per_ip: Record<string, { limit: number }>; per_token: { limit: number } };
const WE01 = (JSON.parse(readFileSync('fixtures/golden/decisions.json', 'utf8')).cases as { id: string; input: { events: Record<string, unknown>[] } }[]).find((c) => c.id === 'WE-01')!.input.events;

export const OPTBOOK_TABLES = ['Contact', 'ContactIdentifier', 'ConsentEvent', 'DecisionRecord', 'SendLog', 'EvidenceSnapshot', 'ErasureRequest', 'ErasureTask', 'Tombstone', 'ImportBatch', 'ImportRow', 'PendingSignup'];

/** Row counts of the twelve optbook tables and AuditEvent for the given orgs (specs run in parallel workers). */
export async function counts(...orgs: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of [...OPTBOOK_TABLES, 'AuditEvent']) out[t] = Number((await db.query(`SELECT count(*)::int AS n FROM "${t}" WHERE "orgId" = ANY($1::uuid[])`, [orgs])).rows[0].n);
  return out;
}

const key = (org: string) => Buffer.from(hkdfSync('sha256', process.env.AUTH_SECRET!, '', `optbook/token/${org}/${KID}`, 32)).toString('hex');

export function token(org: string, cid: string, scope: TokenScope, opts: { ch?: string; pur?: string | null; expired?: boolean; signWith?: string; now?: boolean } = {}): string {
  const now = Math.floor(Date.now() / 1000);
  const life = LIFETIME[scope];
  // `now`: issued after everything already in the ledger, as a confirm link must be (D-147)
  const iat = opts.expired ? now - 2 * life : opts.now ? now : now - 60;
  return issueToken(
    { v: 1, kid: KID, org, cid, scope, ch: opts.ch ?? 'email', pur: opts.pur ?? (scope === 'confirm' ? 'newsletter' : null), mid: randomUUID(), iat, exp: iat + life },
    key(opts.signWith ?? org),
  );
}

export const tamper = (t: string) => t.slice(0, -1) + (t.at(-1) === 'A' ? 'B' : 'A');

async function insertEvent(org: string, cid: string, e: Record<string, unknown>) {
  const actor = e.actor as { kind: string; id?: string };
  await db.query(
    `INSERT INTO "ConsentEvent" (id, "orgId", "eventId", "contactId", type, channel, purpose, "occurredAt", "recordedAt", source, method, "evidenceRef", "actorKind", "actorId", "verifiedChannel", kind, choice, fact, value)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
    [randomUUID(), org, e.event_id, cid, e.type, e.channel ?? null, e.purpose ?? null, e.occurred_at, e.recorded_at, e.source, e.method, e.evidence_ref ?? null, actor.kind, actor.id ?? null, e.verified_channel ?? null, e.kind ?? null, e.choice ?? null, e.fact ?? null, e.value === undefined || e.value === null ? null : JSON.stringify(e.value)],
  );
}

/** An org with one live contact (WE-01's ledger, an email and a number) and one erased contact (events, no row). */
export async function seedOrg(tag: string) {
  // returns the slug too, for the sign-up routes
  const org = randomUUID();
  await db.query('INSERT INTO "Org" (id, slug, name, "updatedAt") VALUES ($1, $2, $2, now())', [org, `e2e-${tag}-${org.slice(0, 8)}`]);
  const cid = randomUUID();
  await db.query('INSERT INTO "Contact" (id, "orgId", "displayName") VALUES ($1, $2, $3)', [cid, org, 'Synthetic Person']);
  await db.query('INSERT INTO "ContactIdentifier" (id, "orgId", "contactId", channel, value) VALUES ($1,$2,$3,$4,$5), ($6,$2,$3,$7,$8)', [
    randomUUID(), org, cid, 'email', `e2e-${org.slice(0, 8)}@example.com`, randomUUID(), 'sms', `+1555010${String(Math.floor(Math.random() * 9000) + 1000)}`,
  ]);
  for (const e of WE01) await insertEvent(org, cid, e);
  const erased = randomUUID();
  const base = { channel: null, purpose: null, source: 'erasure', method: 'system', actor: { kind: 'system' }, evidence_ref: null, verified_channel: null };
  await insertEvent(org, erased, { ...base, event_id: `er-${erased}`, type: 'ERASURE_REQUESTED', occurred_at: '2026-11-01T00:00:00Z', recorded_at: '2026-11-01T00:00:00Z' });
  await insertEvent(org, erased, { ...base, event_id: `ec-${erased}`, type: 'ERASURE_COMPLETED', occurred_at: '2026-11-01T00:05:00Z', recorded_at: '2026-11-01T00:05:00Z' });
  return { org, cid, erased, slug: `e2e-${tag}-${org.slice(0, 8)}` };
}

/** The visible text of a page's `main`, whitespace collapsed. Works on a route handler's HTML too. */
export const mainText = (html: string) =>
  (/<main[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
