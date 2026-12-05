// Work item 2.3, PRD AC-a3, D-061 (exit criterion 2): ConsentEvent, DecisionRecord, SendLog and Tombstone refuse
// UPDATE and DELETE at the database, as the table owner, with raw SQL; Tombstone allows only active -> lifted; strict
// TRUNCATE is refused; deleting an org still removes every optbook row of that org (the cascade), and no code under
// src/ updates or deletes a ledger row.
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { dbSystem as db } from '@/core/db/system';
import { seedApp } from '../fixtures/app';
import { resetAuthTables } from '../helpers/auth';
import { makeOrg } from '../helpers/org';
import { OPTBOOK_MODELS } from './helpers/models';

beforeEach(resetAuthTables);

const snapshot = async (table: string, id: string) =>
  (await db.$queryRawUnsafe<{ j: string }[]>(`SELECT to_jsonb(t)::text AS j FROM "${table}" t WHERE id = $1::uuid`, id))[0]?.j;
const count = async (table: string) => (await db.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "${table}"`))[0]!.n;

async function seeded() {
  const org = await makeOrg(`ao-${randomUUID().slice(0, 8)}`);
  const ids = await seedApp({ orgId: org.id, userId: randomUUID() }, 'a');
  return { org, ids };
}

const LEDGER: [string, string, string][] = [
  ['ConsentEvent', 'consentEvent', `"source" = 'changed'`],
  ['DecisionRecord', 'decisionRecord', `"outcome" = 'allow'`],
  ['SendLog', 'sendLog', `"adapter" = 'changed'`],
];

describe('2.3 append-only at the database (AC-a3)', () => {
  it.each(LEDGER)('%s: UPDATE raises and the row is byte-identical afterwards', async (table, key, set) => {
    const { ids } = await seeded();
    const before = await snapshot(table, ids[key]!);
    await expect(db.$executeRawUnsafe(`UPDATE "${table}" SET ${set} WHERE id = $1::uuid`, ids[key]!)).rejects.toThrow(/append-only: UPDATE refused/);
    expect(await snapshot(table, ids[key]!)).toBe(before);
  });

  it.each(LEDGER)('%s: DELETE raises and the count is unchanged', async (table, key) => {
    const { ids } = await seeded();
    const n = await count(table);
    await expect(db.$executeRawUnsafe(`DELETE FROM "${table}" WHERE id = $1::uuid`, ids[key]!)).rejects.toThrow(/append-only: DELETE refused/);
    expect(await count(table)).toBe(n);
  });

  it('Tombstone: delete raises; active -> lifted succeeds; lifted -> active raises; a change to hash raises', async () => {
    const { ids } = await seeded();
    const id = ids.tombstone!;
    await expect(db.$executeRawUnsafe(`DELETE FROM "Tombstone" WHERE id = $1::uuid`, id)).rejects.toThrow(/append-only/);
    expect(await count('Tombstone')).toBe(1);
    await expect(db.$executeRawUnsafe(`UPDATE "Tombstone" SET hash = 'other' WHERE id = $1::uuid`, id)).rejects.toThrow(/append-only/);
    await expect(db.$executeRawUnsafe(`UPDATE "Tombstone" SET status = 'lifted', "liftedAt" = '2026-11-20T00:00:00Z', hash = 'other' WHERE id = $1::uuid`, id)).rejects.toThrow(
      /append-only/,
    );
    expect(await db.$executeRawUnsafe(`UPDATE "Tombstone" SET status = 'lifted', "liftedAt" = '2026-11-20T00:00:00Z' WHERE id = $1::uuid`, id)).toBe(1);
    await expect(db.$executeRawUnsafe(`UPDATE "Tombstone" SET status = 'active', "liftedAt" = NULL WHERE id = $1::uuid`, id)).rejects.toThrow(/append-only/);
    const row = await db.tombstone.findUniqueOrThrow({ where: { id } });
    expect([row.status, row.liftedAt, row.hash]).toEqual(['lifted', '2026-11-20T00:00:00Z', 'seed-a']);
  });

  it.each(['ConsentEvent', 'DecisionRecord', 'SendLog', 'Tombstone'])('%s: TRUNCATE raises with app.truncate_guard = strict', async (table) => {
    await seeded();
    const n = await count(table);
    await expect(db.$transaction([db.$executeRawUnsafe(`SET LOCAL app.truncate_guard = 'strict'`), db.$executeRawUnsafe(`TRUNCATE "${table}" CASCADE`)])).rejects.toThrow(
      /TRUNCATE refused/,
    );
    expect(await count(table)).toBe(n);
  });

  it('deleting an org that holds one row of every optbook table succeeds and leaves no row of that org (the cascade is allowed)', async () => {
    const { org } = await seeded();
    const other = await makeOrg(`ao-other-${randomUUID().slice(0, 8)}`);
    await seedApp({ orgId: other.id, userId: randomUUID() }, 'b');
    for (const m of OPTBOOK_MODELS) {
      const n = (await db.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "${m}" WHERE "orgId" = $1::uuid`, org.id))[0]!.n;
      expect(n, m).toBe(1);
    }
    await db.org.delete({ where: { id: org.id } });
    for (const m of OPTBOOK_MODELS) {
      const mine = (await db.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "${m}" WHERE "orgId" = $1::uuid`, org.id))[0]!.n;
      const theirs = (await db.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "${m}" WHERE "orgId" = $1::uuid`, other.id))[0]!.n;
      expect([m, mine, theirs]).toEqual([m, 0, 1]);
    }
  });
});

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? (n === 'generated' ? [] : walk(p)) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });

/** Every write to a ledger table that is not an insert, as `file: match`. */
export function ledgerWrites(files: { f: string; text: string }[]): string[] {
  const re =
    /\b(consentEvent|decisionRecord|sendLog)\s*\.\s*(update|updateMany|upsert|delete|deleteMany)\b|UPDATE\s+"(ConsentEvent|DecisionRecord|SendLog)"|DELETE\s+FROM\s+"(ConsentEvent|DecisionRecord|SendLog)"/g;
  return files.flatMap(({ f, text }) => [...text.matchAll(re)].map((m) => `${f}: ${m[0]}`));
}

describe('2.3 no code path updates or deletes a ledger row', () => {
  it('src/ holds no update, upsert or delete of ConsentEvent, DecisionRecord or SendLog', () => {
    expect(ledgerWrites(walk('src').map((f) => ({ f, text: readFileSync(f, 'utf8') })))).toEqual([]);
  });

  it('negative control: each form is caught', () => {
    const text = 'tx.consentEvent.update(); tx.consentEvent.deleteMany(); db.sendLog.upsert(); x.decisionRecord.updateMany(); `UPDATE "ConsentEvent"`; `DELETE FROM "ConsentEvent"`';
    expect(ledgerWrites([{ f: 'x.ts', text }])).toHaveLength(6);
  });
});
