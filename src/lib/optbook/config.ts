// optbook's shipped configuration (D-024, D-070): ten JSON files under config/optbook/, imported statically and
// validated when this module loads. An invalid file throws an error that names the file and the field. Every value in
// them is illustrative (config/optbook/README.md).
import { z } from 'zod';
import { validateConfig, validateFanoutPolicy } from '@/lib/consent/ruleset';
import { TOKEN_SCOPES, type Config, type FanoutPolicy } from '@/lib/consent/schema';
import type { StatusVocabulary } from '@/lib/consent/import';
import type { TokenPolicy } from '@/lib/consent/tokens';
import catalog from '../../../config/optbook/catalog.json';
import downstream from '../../../config/optbook/downstream.json';
import fanoutPolicy from '../../../config/optbook/fanout-policy.json';
import importPolicy from '../../../config/optbook/import-policy.json';
import keys from '../../../config/optbook/keys.json';
import publicLimits from '../../../config/optbook/public-limits.json';
import regionMap from '../../../config/optbook/region-map.json';
import ruleSets from '../../../config/optbook/rule-sets.json';
import statusVocabulary from '../../../config/optbook/status-vocabulary.json';
import tokenPolicy from '../../../config/optbook/token-policy.json';

export const CONFIG_FILES = [
  'catalog.json',
  'region-map.json',
  'rule-sets.json',
  'fanout-policy.json',
  'downstream.json',
  'status-vocabulary.json',
  'token-policy.json',
  'import-policy.json',
  'keys.json',
  'public-limits.json',
] as const;
export type ConfigFile = (typeof CONFIG_FILES)[number];
export type RawConfig = Record<ConfigFile, unknown>;

export const SCRIPT_OUTCOMES = ['ack', 'nack', 'silent'] as const;
export type ScriptStep = { outcome: (typeof SCRIPT_OUTCOMES)[number]; after_seconds: number };
export type Downstream = { systems: { system: string; script: ScriptStep[] }[] };
export type ImportPolicy = { preview_ttl_seconds: number; max_file_bytes: number; max_rows: number };
export type Keys = { token: string; tombstone: string };
/** The public route families (D-091). */
export const PUBLIC_FAMILIES = ['preferences', 'unsubscribe', 'confirm', 'signup'] as const;
export type PublicFamily = (typeof PUBLIC_FAMILIES)[number];
/** The template's `Limit` shape (`src/core/rate-limit.ts`), converted from `window_seconds` at load (D-102). */
export type PublicLimit = { limit: number; windowMs: number };
export type PublicLimits = { perIp: Record<PublicFamily, PublicLimit>; perToken: PublicLimit };

export type OptbookConfig = {
  config: Config;
  fanout: FanoutPolicy;
  downstream: Downstream;
  vocabulary: StatusVocabulary;
  tokenPolicy: TokenPolicy;
  importPolicy: ImportPolicy;
  keys: Keys;
  publicLimits: PublicLimits;
};

export class ConfigFileError extends Error {
  constructor(
    readonly file: ConfigFile,
    readonly field: string,
    readonly code: string,
  ) {
    super(`config/optbook/${file}: ${code} at ${field || '(root)'}`);
  }
}

const int = z.number().int();
const word = z.string().min(1);

const DownstreamSchema = z.strictObject({
  systems: z
    .array(z.strictObject({ system: word, script: z.array(z.strictObject({ outcome: z.enum(SCRIPT_OUTCOMES), after_seconds: int.min(0) })).min(1) }))
    .min(1),
});
const VocabularySchema = z.strictObject({
  permissive: z.array(word),
  restrictive: z.array(word),
  suppression: z.strictObject({ hard_bounce: z.array(word), complaint: z.array(word) }),
});
const TokenPolicySchema = z.strictObject({
  lifetime_seconds: z.strictObject(Object.fromEntries(TOKEN_SCOPES.map((s) => [s, int.min(1)])) as Record<(typeof TOKEN_SCOPES)[number], z.ZodNumber>),
});
const ImportPolicySchema = z.strictObject({ preview_ttl_seconds: int.min(1), max_file_bytes: int.min(1), max_rows: int.min(1) });
const LimitSchema = z.strictObject({ limit: int.min(1), window_seconds: int.min(1) });
const PublicLimitsSchema = z.strictObject({
  per_ip: z.strictObject(Object.fromEntries(PUBLIC_FAMILIES.map((f) => [f, LimitSchema])) as Record<PublicFamily, typeof LimitSchema>),
  per_token: LimitSchema,
});
const toLimit = (l: { limit: number; window_seconds: number }): PublicLimit => ({ limit: l.limit, windowMs: l.window_seconds * 1000 });
const KeysSchema = z.strictObject({ token: word, tombstone: word });

const fieldOf = (path: readonly PropertyKey[]) =>
  path
    .map((p) => (typeof p === 'number' ? `[${p}]` : `.${String(p)}`))
    .join('')
    .replace(/^\./, '');

function parse<T>(file: ConfigFile, schema: z.ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) {
    const issue = r.error.issues[0]!;
    throw new ConfigFileError(file, fieldOf(issue.path), 'BAD_FIELD');
  }
  return r.data;
}

/** The engine's combined config error names `catalog.…`, `region_map.…` or `rule_sets…`: map it to its file. */
function engineFile(field: string): { file: ConfigFile; field: string } {
  if (field.startsWith('catalog')) return { file: 'catalog.json', field: field.replace(/^catalog\.?/, '') };
  if (field.startsWith('region_map')) return { file: 'region-map.json', field: field.replace(/^region_map\.?/, '') };
  return { file: 'rule-sets.json', field: field.replace(/^rule_sets\.?/, '') };
}

/** Validates the ten files. Throws `ConfigFileError` naming the file and field of the first problem. */
export function loadOptbookConfig(raw: RawConfig): OptbookConfig {
  const checked = validateConfig({ catalog: raw['catalog.json'], region_map: raw['region-map.json'], rule_sets: raw['rule-sets.json'] });
  if (!checked.ok) {
    const where = engineFile(checked.field);
    throw new ConfigFileError(where.file, where.field, checked.error);
  }
  const fanout = validateFanoutPolicy(raw['fanout-policy.json']);
  if (!fanout.ok) throw new ConfigFileError('fanout-policy.json', fanout.field, fanout.error);

  const ds = parse('downstream.json', DownstreamSchema, raw['downstream.json']);
  const names = new Set<string>();
  for (const [i, s] of ds.systems.entries()) {
    if (names.has(s.system)) throw new ConfigFileError('downstream.json', `systems[${i}].system`, 'DUPLICATE_SYSTEM');
    names.add(s.system);
  }

  const vocabulary = parse('status-vocabulary.json', VocabularySchema, raw['status-vocabulary.json']);
  const classes: [string, string[]][] = [
    ['permissive', vocabulary.permissive],
    ['restrictive', vocabulary.restrictive],
    ['suppression.hard_bounce', vocabulary.suppression.hard_bounce],
    ['suppression.complaint', vocabulary.suppression.complaint],
  ];
  const seen = new Map<string, string>();
  for (const [cls, words] of classes) {
    for (const [i, w] of words.entries()) {
      const k = w.trim().toLowerCase();
      if (k !== w) throw new ConfigFileError('status-vocabulary.json', `${cls}[${i}]`, 'NOT_NORMALIZED');
      if (seen.has(k) && seen.get(k) !== cls) throw new ConfigFileError('status-vocabulary.json', `${cls}[${i}]`, 'WORD_IN_TWO_CLASSES');
      seen.set(k, cls);
    }
  }

  return {
    config: checked.config,
    fanout: fanout.policy,
    downstream: ds,
    vocabulary,
    tokenPolicy: parse('token-policy.json', TokenPolicySchema, raw['token-policy.json']),
    importPolicy: parse('import-policy.json', ImportPolicySchema, raw['import-policy.json']),
    keys: parse('keys.json', KeysSchema, raw['keys.json']),
    publicLimits: publicLimitsOf(parse('public-limits.json', PublicLimitsSchema, raw['public-limits.json'])),
  };
}

function publicLimitsOf(p: z.infer<typeof PublicLimitsSchema>): PublicLimits {
  return {
    perIp: Object.fromEntries(PUBLIC_FAMILIES.map((f) => [f, toLimit(p.per_ip[f])])) as Record<PublicFamily, PublicLimit>,
    perToken: toLimit(p.per_token),
  };
}

export const SHIPPED: RawConfig = {
  'catalog.json': catalog,
  'region-map.json': regionMap,
  'rule-sets.json': ruleSets,
  'fanout-policy.json': fanoutPolicy,
  'downstream.json': downstream,
  'status-vocabulary.json': statusVocabulary,
  'token-policy.json': tokenPolicy,
  'import-policy.json': importPolicy,
  'keys.json': keys,
  'public-limits.json': publicLimits,
};

/** The validated shipped configuration. Loading this module throws if any file is invalid. */
export const OPTBOOK: OptbookConfig = loadOptbookConfig(SHIPPED);

/** The registry the erasure planner uses: system names in file order. */
export const registry = (d: Downstream = OPTBOOK.downstream): string[] => d.systems.map((s) => s.system);

/** The longest window any frequency rule can look back over, in seconds: rule sets and contact choices. */
export function longestWindowSeconds(config: Config = OPTBOOK.config): number {
  const days = [
    ...config.rule_sets.map((r) => r.frequency.window_days),
    ...Object.values(config.catalog.frequency_choices).flatMap((c) => (c ? [c.window_days] : [])),
  ];
  return Math.max(...days) * 86_400;
}
