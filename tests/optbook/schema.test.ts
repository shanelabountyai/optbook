// Work item 2.2: the hand-written migration (D-071) matches prisma/schema/optbook.prisma: every model is queryable
// through the generated client, and each table's columns (name, nullability, data type) and foreign-key delete
// actions equal what the schema declares. Defaults and indexes are not compared (D-077 item 4).
import { beforeAll, describe, expect, it } from 'vitest';
import { dbSystem as db } from '@/core/db/system';
import { OPTBOOK_MODELS, parseSchema, type Field } from './helpers/models';
import { resetAuthTables } from '../helpers/auth';

beforeAll(resetAuthTables); // findFirst must see empty tables whatever ran before

const SCALARS: Record<string, string> = { String: 'text', Int: 'integer', Json: 'jsonb', DateTime: 'timestamp with time zone' };

function expectedColumns(fields: Field[]) {
  return fields
    .filter((f) => f.type in SCALARS)
    .map((f) => ({
      column: f.name,
      nullable: f.optional || f.list ? 'YES' : 'NO',
      type: f.list ? 'ARRAY' : f.uuid ? 'uuid' : SCALARS[f.type]!,
    }))
    .sort((a, b) => a.column.localeCompare(b.column));
}

const schema = parseSchema();

describe('2.2 schema', () => {
  it('declares exactly the eleven optbook models', () => {
    expect(Object.keys(schema).sort()).toEqual([...OPTBOOK_MODELS].sort());
  });

  it.each(OPTBOOK_MODELS)('%s is queryable through the generated client', async (model) => {
    const delegate = (db as unknown as Record<string, { findFirst: () => Promise<unknown> }>)[model[0]!.toLowerCase() + model.slice(1)]!;
    await expect(delegate.findFirst()).resolves.toBeNull();
  });

  it.each(OPTBOOK_MODELS)('%s: columns, nullability and data types equal the schema', async (model) => {
    const rows = await db.$queryRaw<{ column: string; nullable: string; type: string }[]>`
      SELECT column_name AS column, is_nullable AS nullable, data_type AS type
      FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ${model} ORDER BY column_name`;
    expect([...rows].sort((a, b) => a.column.localeCompare(b.column))).toEqual(expectedColumns(schema[model]!));
  });

  it('every foreign key has the delete action the schema declares (Cascade throughout)', async () => {
    const expected = Object.entries(schema)
      .flatMap(([model, fields]) => fields.filter((f) => f.relation).map((f) => ({ table: model, column: f.relation!.fields.join(','), action: f.relation!.onDelete })))
      .sort((a, b) => `${a.table}.${a.column}`.localeCompare(`${b.table}.${b.column}`));
    expect(expected.every((e) => e.action === 'Cascade')).toBe(true);
    const rows = await db.$queryRaw<{ table: string; column: string; action: string }[]>`
      SELECT c.conrelid::regclass::text AS table, a.attname AS column, c.confdeltype::text AS action
      FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
      WHERE c.contype = 'f' AND c.conrelid::regclass::text = ANY (${OPTBOOK_MODELS.map((m) => `"${m}"`)})`;
    const actual = rows
      .map((r) => ({ table: r.table.replace(/"/g, ''), column: r.column, action: r.action === 'c' ? 'Cascade' : r.action }))
      .sort((a, b) => `${a.table}.${a.column}`.localeCompare(`${b.table}.${b.column}`));
    expect(actual).toEqual(expected);
  });

  it('Contact and ContactIdentifier have no stored consent state (L-3, D-062)', () => {
    for (const model of ['Contact', 'ContactIdentifier']) {
      const names = schema[model]!.map((f) => f.name.toLowerCase());
      for (const banned of ['status', 'state', 'subscribed', 'optedin']) expect(names).not.toContain(banned);
    }
  });

  it('negative control: the parser sees a nullable uuid, a list and a relation', () => {
    const p = parseSchema('model X {\n  a String? @db.Uuid\n  b String[]\n  o Org @relation(fields: [orgId], references: [id], onDelete: Cascade)\n}\n');
    expect(p.X).toEqual([
      { name: 'a', type: 'String', optional: true, list: false, uuid: true, tz: false },
      { name: 'b', type: 'String', optional: false, list: true, uuid: false, tz: false },
      { name: 'o', type: 'Org', optional: false, list: false, uuid: false, tz: false, relation: { fields: ['orgId'], onDelete: 'Cascade' } },
    ]);
  });
});
