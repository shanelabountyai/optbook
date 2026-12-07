// Work item 2.1: the shipped configuration validates, equals the golden configuration, and each broken copy is
// refused with its file and field (exit criterion 12). Needs no database.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_STATUS_VOCABULARY } from '@/lib/consent/import';
import { ConfigFileError, loadOptbookConfig, OPTBOOK, SHIPPED, type ConfigFile, type RawConfig } from '@/lib/optbook/config';
import { loadGolden } from '../consent/helpers/golden';

const golden = loadGolden('decisions');
const clone = (): RawConfig => JSON.parse(JSON.stringify(SHIPPED));

function refusal(raw: RawConfig): { file: string; field: string; code: string } {
  try {
    loadOptbookConfig(raw);
  } catch (e) {
    if (e instanceof ConfigFileError) return { file: e.file, field: e.field, code: e.code };
    throw e;
  }
  throw new Error('accepted');
}

describe('2.1 shipped configuration', () => {
  it('validates', () => {
    expect(() => loadOptbookConfig(SHIPPED)).not.toThrow();
  });

  it('catalog, region map and rule sets deep-equal the golden configuration (D-070)', () => {
    expect(OPTBOOK.config.catalog).toEqual(golden.catalog);
    expect(OPTBOOK.config.region_map).toEqual(golden.region_map);
    // D-150: the shipped rule sets are the decisions file's plus the confirmations file's RS-STRICT v3.
    const ruleSets = [...golden.rule_sets, ...loadGolden('confirmations').rule_sets_added];
    expect(OPTBOOK.config.rule_sets).toEqual(ruleSets);
    expect(SHIPPED['catalog.json']).toStrictEqual(golden.catalog);
    expect(SHIPPED['region-map.json']).toStrictEqual(golden.region_map);
    expect(SHIPPED['rule-sets.json']).toStrictEqual(ruleSets);
  });

  it('RS-STRICT v3 (D-150) takes effect after every golden decision, audit and erasure time, and equals v2 for preferences', () => {
    const strict = OPTBOOK.config.rule_sets.filter((r) => r.id === 'RS-STRICT');
    const v2 = strict.find((r) => r.version === 2)!;
    const v3 = strict.find((r) => r.version === 3)!;
    expect(v3.effective_from).toBe('2026-12-04T00:00:00Z');
    expect(v3.confirmation_exempt_from).toEqual({ sms: ['CHANNEL_OPT_OUT'] });
    const ats: string[] = [];
    const walk = (v: unknown, key = ''): void => {
      if (typeof v === 'string' && (key === 'at' || key === 'status_at') && /^\d{4}-/.test(v)) ats.push(v);
      else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k);
    };
    for (const f of ['decisions', 'audit', 'erasure']) walk(loadGolden(f));
    expect(ats.length).toBeGreaterThan(40);
    expect(ats.every((at) => at < v3.effective_from)).toBe(true);
    // The preference engine reads lawful_basis, double_opt_in and one_click (pairStatus, oneClick): unchanged.
    const same = (r: typeof v2) => ({ ...r, version: 0, effective_from: '', confirmation_exempt_from: undefined });
    expect(same(v3)).toEqual(same(v2));
  });

  it('the status vocabulary deep-equals the engine default', () => {
    expect(SHIPPED['status-vocabulary.json']).toStrictEqual(DEFAULT_STATUS_VOCABULARY);
  });

  it('the fan-out policy and token policy equal the golden fixtures', () => {
    expect(SHIPPED['fanout-policy.json']).toStrictEqual(loadGolden('erasure').policy);
    expect(SHIPPED['token-policy.json']).toStrictEqual(loadGolden('tokens').policy);
  });
});

type Breaker = [ConfigFile, string, (raw: RawConfig) => void, string];
const BREAKERS: Breaker[] = [
  ['catalog.json', 'a purpose of unknown class', (r) => ((r['catalog.json'] as { purposes: Record<string, unknown> }).purposes.newsletter = { class: 'bulk' }), 'purposes.newsletter.class'],
  ['region-map.json', 'a default naming no rule set', (r) => ((r['region-map.json'] as { default: string }).default = 'RS-NONE'), 'default'],
  [
    'rule-sets.json',
    'a never-exempt reason under transactional_exempt_from',
    (r) => ((r['rule-sets.json'] as { transactional_exempt_from: Record<string, string[]> }[])[0]!.transactional_exempt_from.email = ['SUPPRESSED_COMPLAINT']),
    '[0].transactional_exempt_from.email',
  ],
  ['fanout-policy.json', 'max_attempts not backoff length + 1', (r) => ((r['fanout-policy.json'] as { max_attempts: number }).max_attempts = 4), 'max_attempts'],
  ['downstream.json', 'an empty registry', (r) => ((r['downstream.json'] as { systems: unknown[] }).systems = []), 'systems'],
  [
    'status-vocabulary.json',
    'one word in two classes',
    (r) => (r['status-vocabulary.json'] as { restrictive: string[] }).restrictive.push('subscribed'),
    'restrictive[9]',
  ],
  ['token-policy.json', 'a negative lifetime', (r) => ((r['token-policy.json'] as { lifetime_seconds: Record<string, number> }).lifetime_seconds.confirm = -1), 'lifetime_seconds.confirm'],
  ['import-policy.json', 'a non-integer preview_ttl_seconds', (r) => ((r['import-policy.json'] as { preview_ttl_seconds: number }).preview_ttl_seconds = 1.5), 'preview_ttl_seconds'],
  ['keys.json', 'a purpose missing', (r) => delete (r['keys.json'] as Record<string, unknown>).tombstone, 'tombstone'],
  // Phase 3, work item 3.1 (D-098, D-102)
  ['import-policy.json', 'max_rows of zero', (r) => ((r['import-policy.json'] as { max_rows: number }).max_rows = 0), 'max_rows'],
  ['import-policy.json', 'max_file_bytes missing', (r) => delete (r['import-policy.json'] as Record<string, unknown>).max_file_bytes, 'max_file_bytes'],
  ['public-limits.json', 'a route family missing', (r) => delete (r['public-limits.json'] as { per_ip: Record<string, unknown> }).per_ip.confirm, 'per_ip.confirm'],
  ['public-limits.json', 'a zero window', (r) => ((r['public-limits.json'] as { per_token: { window_seconds: number } }).per_token.window_seconds = 0), 'per_token.window_seconds'],
  ['public-limits.json', 'an unknown key', (r) => ((r['public-limits.json'] as Record<string, unknown>).per_user = { limit: 1, window_seconds: 1 }), ''],
];

describe('3.1 public limits and import caps', () => {
  it('public limits load as the template Limit shape, one per route family plus one per token', () => {
    expect(Object.keys(OPTBOOK.publicLimits.perIp).sort()).toEqual(['confirm', 'preferences', 'signup', 'unsubscribe']);
    const raw = SHIPPED['public-limits.json'] as { per_token: { limit: number; window_seconds: number } };
    expect(OPTBOOK.publicLimits.perToken).toEqual({ limit: raw.per_token.limit, windowMs: raw.per_token.window_seconds * 1000 });
  });

  it('import caps are present', () => {
    expect(OPTBOOK.importPolicy.max_file_bytes).toBeGreaterThan(0);
    expect(OPTBOOK.importPolicy.max_rows).toBeGreaterThan(0);
  });
});

describe('2.1 each broken copy is refused with its file and field', () => {
  it.each(BREAKERS)('%s: %s', (file, _what, mutate, field) => {
    const raw = clone();
    mutate(raw);
    const r = refusal(raw);
    expect(r.file).toBe(file);
    expect(r.field).toBe(field);
    expect(String(new ConfigFileError(r.file as ConfigFile, r.field, r.code).message)).toContain(`config/optbook/${file}`);
  });
});

describe('2.1 no dependency added', () => {
  it('package.json dependencies and devDependencies are those of main at Phase 2 start, plus the owner-approved @axe-core/playwright (D-139)', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
    expect(pkg.dependencies).toEqual({
      '@prisma/adapter-pg': '^7.10.1',
      '@prisma/client': '^7.10.1',
      next: '^16.4.5',
      'openid-client': '6.8.8',
      otpauth: '^9.5.2',
      pg: '^8.23.0',
      react: '^19.2.8',
      'react-dom': '^19.2.8',
      zod: '^4.6.7',
    });
    expect(pkg.devDependencies).toEqual({
      '@axe-core/playwright': '^4.14.0', // D-139
      '@playwright/test': '^1.63.0',
      '@types/node': '^22',
      '@types/pg': '^8',
      '@types/react': '^19.2.18',
      '@types/react-dom': '^19.2.5',
      dotenv: '^17',
      'dotenv-cli': '^11.0.0',
      eslint: '^9',
      'eslint-config-next': '^16.4.5',
      prisma: '^7.10.1',
      tsx: '^4.23.13',
      typescript: '^5.6',
      vitest: '^5.1.0',
    });
  });
});
