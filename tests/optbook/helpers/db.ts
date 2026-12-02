// Database setup for the optbook tests: an org, contacts with identifiers, events written with the repository, and a
// second, raw-SQL mapper that does not use repo.ts (so a mapping error in repo.ts cannot hide itself, AC-a5).
// All data is synthetic: addresses on example.com, numbers +1555010xxxx.
import { randomUUID } from 'node:crypto';
import { dbSystem as db } from '@/core/db/system';
import type { ConsentEvent } from '@/lib/consent/schema';
import { eventToRow } from '@/lib/optbook/repo';
import { makeOrg } from '../../helpers/org';

export { db };

export async function newOrg(slug = `ob-${randomUUID().slice(0, 8)}`) {
  const org = await makeOrg(slug);
  return { orgId: org.id, ctx: { orgId: org.id } };
}

/** A contact row with identifiers, inserted directly (no tombstone check). */
export async function rawContact(orgId: string, identifiers: { channel: string; value: string }[] = []) {
  const c = await db.contact.create({ data: { orgId } });
  if (identifiers.length) await db.contactIdentifier.createMany({ data: identifiers.map((i) => ({ orgId, contactId: c.id, ...i })) });
  return c.id;
}

/** Writes events with the repository mapping, as the services would, in the given order. */
export async function insertEvents(orgId: string, contactId: string, events: readonly ConsentEvent[]) {
  for (const e of events) await db.consentEvent.create({ data: eventToRow(orgId, contactId, e) });
}

type RawRow = Record<string, unknown>;

/** The test's own mapper, written against raw SQL rows, independent of repo.ts. */
export async function rawEvents(orgId: string, contactId: string): Promise<ConsentEvent[]> {
  const rows = await db.$queryRawUnsafe<RawRow[]>(`SELECT * FROM "ConsentEvent" WHERE "orgId" = $1::uuid AND "contactId" = $2::uuid ORDER BY "eventId"`, orgId, contactId);
  return rows.map((r) => {
    const e: Record<string, unknown> = {
      event_id: r.eventId,
      contact_id: r.contactId,
      type: r.type,
      channel: r.channel,
      purpose: r.purpose,
      occurred_at: r.occurredAt,
      recorded_at: r.recordedAt,
      source: r.source,
      method: r.method,
      evidence_ref: r.evidenceRef,
      actor: r.actorId === null ? { kind: r.actorKind } : { kind: r.actorKind, id: r.actorId },
      verified_channel: r.verifiedChannel,
    };
    for (const k of ['kind', 'choice', 'fact', 'value'] as const) if (r[k] !== null && r[k] !== undefined) e[k] = r[k];
    return e as unknown as ConsentEvent;
  });
}

export async function count(table: string, where = '', ...params: unknown[]): Promise<number> {
  return (await db.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "${table}"${where ? ` WHERE ${where}` : ''}`, ...params))[0]!.n;
}

/** Seeded shuffle (mulberry32), so a "shuffled order" is the same on every run. */
export function shuffled<T>(items: readonly T[], seed: number): T[] {
  let a = seed >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** A second database connection outside Prisma's pool, for the lock tests. Close it in `finally`. */
export async function rawConnection() {
  const { Client } = await import('pg');
  const url = (process.env.DATABASE_URL_SYSTEM ?? process.env.DATABASE_URL ?? '').split('?')[0];
  const c = new Client({ connectionString: url });
  await c.connect();
  return c;
}

export const waitingAdvisoryLocks = async () => count('pg_locks', `locktype = 'advisory' AND NOT granted`);
