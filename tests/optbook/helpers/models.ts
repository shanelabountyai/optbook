// The twelve optbook models (PendingSignup since Phase 3b) and a small parser of prisma/schema/optbook.prisma, shared by the schema and
// append-only tests.
import { readFileSync } from 'node:fs';

export const OPTBOOK_MODELS = [
  'Contact',
  'ContactIdentifier',
  'ConsentEvent',
  'DecisionRecord',
  'SendLog',
  'EvidenceSnapshot',
  'ErasureRequest',
  'ErasureTask',
  'Tombstone',
  'ImportBatch',
  'ImportRow',
  'PendingSignup',
] as const;

export type Field = { name: string; type: string; optional: boolean; list: boolean; uuid: boolean; tz: boolean; relation?: { fields: string[]; onDelete: string } };

/** Parses the models of optbook.prisma: scalar fields, and relation fields with their `fields` and `onDelete`. */
export function parseSchema(text = readFileSync('prisma/schema/optbook.prisma', 'utf8')): Record<string, Field[]> {
  const out: Record<string, Field[]> = {};
  for (const [, model = '', body = ''] of text.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
    out[model] = [];
    for (const line of body.split('\n')) {
      const m = /^\s+(\w+)\s+(\w+)(\[\])?(\?)?(.*)$/.exec(line);
      if (!m || line.trim().startsWith('@@') || line.trim().startsWith('//')) continue;
      const [, name = '', type = '', list, opt, rest = ''] = m;
      const rel = /@relation\(fields: \[([^\]]+)\][^)]*onDelete: (\w+)/.exec(rest);
      out[model].push({
        name,
        type,
        optional: !!opt,
        list: !!list,
        uuid: rest.includes('@db.Uuid'),
        tz: rest.includes('@db.Timestamptz'),
        ...(rel ? { relation: { fields: rel[1]!.split(',').map((s) => s.trim()), onDelete: rel[2]! } } : {}),
      });
    }
  }
  return out;
}

