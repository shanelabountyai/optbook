// npm run mocks:lint (PRD AC-d5, work item 2.12, D-065): optbook's sends and fan-out stay mocks.
// Fails when
//  (a) package.json lists a dependency matching the provider deny-list below (mail, SMS, CRM and warehouse clients),
//  (b) a file under src/lib/optbook/ or a clone-owned file under src/app/ imports one, imports @/modules/notifications
//      or @/core/email, or contains `fetch(`, `http.request` or `net.connect`,
//  (c) a file under src/lib/optbook/adapters/ imports anything but relative paths inside src/lib/optbook/ or
//      src/lib/consent/ (the pure engines), @/core/db/rls and type-only imports.
// In the clone-owned src/app/ files, a line carrying the template's module marker `// notifications` is the template's
// own module wiring (removed with the module by foundation:modules), not optbook code, and is not counted (D-084).
// Prints the number of files scanned and every finding with its file and line.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Provider client packages by name pattern. A pattern, not a list of every package: a near-miss name still trips it. */
export const PROVIDER_DENY: readonly RegExp[] = [
  /^@sendgrid\//,
  /^@mailchimp\//,
  /^mailgun/,
  /^@?postmark/,
  /^nodemailer/,
  /^@aws-sdk\/client-(ses|sesv2|sns|pinpoint|pinpoint-sms-voice|firehose|redshift|s3)$/,
  /^aws-sdk$/,
  /^resend$/,
  /^@resend\//,
  /^twilio$/,
  /^@twilio\//,
  /^@vonage\//,
  /^vonage$/,
  /^nexmo$/,
  /^messagebird$/,
  /^plivo$/,
  /^@?hubspot/,
  /^@hubspot\//,
  /^jsforce$/,
  /^@salesforce\//,
  /^@segment\//,
  /^analytics-node$/,
  /^@google-cloud\/bigquery$/,
  /^snowflake-sdk$/,
  /^@databricks\//,
  /^@klaviyo\//,
  /^klaviyo-api$/,
  /^@braze\//,
  /^customerio-node$/,
  /^@customerio\//,
  /^@sparkpost\//,
  /^sparkpost$/,
  /^@iterable\//,
];

export type Finding = { file: string; line: number; rule: 'a' | 'b' | 'c'; text: string };

const IMPORT = /(?:^|[\s;])(import\s+(type\s+)?[^'"]*?from\s*|import\s*\(\s*|require\s*\(\s*|export\s+[^'"]*?from\s*)['"]([^'"]+)['"]/g;

/** The module specifiers a source imports, with their line and whether the import is type-only. */
export function importsOf(text: string): { spec: string; line: number; typeOnly: boolean }[] {
  const out: { spec: string; line: number; typeOnly: boolean }[] = [];
  for (const m of text.matchAll(IMPORT)) {
    const line = text.slice(0, m.index! + m[0].length).split('\n').length;
    out.push({ spec: m[3]!, line, typeOnly: !!m[2] });
  }
  return out;
}

const denied = (spec: string) => PROVIDER_DENY.some((re) => re.test(spec));
const pkgName = (spec: string) => (spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]!);
const NETWORK = [/\bfetch\s*\(/, /\bhttps?\.request\b/, /\bnet\.connect\b/];

export function scanPackage(pkg: { dependencies?: Record<string, string>; devDependencies?: Record<string, string> }, file = 'package.json'): Finding[] {
  return [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})]
    .filter(denied)
    .map((name) => ({ file, line: 0, rule: 'a' as const, text: `provider dependency ${name}` }));
}

/** Rules (b) and (c) over one source file. `adapter` marks files under src/lib/optbook/adapters/. */
export function scanSource(file: string, text: string, adapter: boolean, opts: { moduleMarkers?: boolean } = {}): Finding[] {
  const out: Finding[] = [];
  const lines = text.split('\n');
  for (const raw of importsOf(text)) {
    if (opts.moduleMarkers && /\/\/ notifications\s*$/.test(lines[raw.line - 1] ?? '')) continue;
    // a relative specifier is judged by where it lands: `../../../core/db` is `@/core/db` (D-084)
    const target = raw.spec.startsWith('.') ? posix.join(posix.dirname(file), raw.spec) : null;
    const i = target?.startsWith('src/') ? { ...raw, spec: `@/${target.slice(4)}` } : raw;
    const inside = target !== null && (target.startsWith('src/lib/optbook/') || target.startsWith('src/lib/consent/'));
    if (denied(pkgName(i.spec))) out.push({ file, line: i.line, rule: 'b', text: `imports provider SDK ${i.spec}` });
    if (/^@\/modules\/notifications(\/|$)/.test(i.spec) || /^@\/core\/email(\/|$)/.test(i.spec)) out.push({ file, line: i.line, rule: 'b', text: `imports ${i.spec}` });
    if (adapter && !i.typeOnly && !inside && i.spec !== '@/core/db/rls') out.push({ file, line: i.line, rule: 'c', text: `adapter imports ${i.spec}` });
  }
  text.split('\n').forEach((l, k) => {
    const code = l.replace(/\/\/.*$/, '');
    for (const re of NETWORK) if (re.test(code)) out.push({ file, line: k + 1, rule: 'b', text: `network call: ${code.trim().slice(0, 60)}` });
  });
  return out;
}

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? (n === 'generated' ? [] : walk(p)) : /\.(ts|tsx|js|mjs)$/.test(n) ? [p] : [];
  });

/** Clone-owned files under src/app/ that optbook may touch (the template's own routes are drift-checked instead). */
export const CLONE_APP_FILES = ['src/app/cron-jobs.ts', 'src/app/export-hooks.ts'];
/** optbook's own directories under src/app/ (Phase 3, D-124): every file in them is scanned like src/lib/optbook/. */
export const OPTBOOK_APP_DIRS = [
  'src/app/(consent)',
  'src/app/_optbook',
  'src/app/o/[org]/contacts',
  'src/app/o/[org]/check',
  'src/app/o/[org]/imports',
  'src/app/o/[org]/erasure',
  'src/app/o/[org]/rules',
  'src/app/o/[org]/reports',
  'src/app/o/[org]/signups',
];

export function run(root = '.'): { files: number; findings: Finding[] } {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const lib = walk(join(root, 'src/lib/optbook'));
  const app = CLONE_APP_FILES.map((f) => join(root, f));
  const own = OPTBOOK_APP_DIRS.map((d) => join(root, d)).filter((d) => existsSync(d)).flatMap(walk);
  const findings = [
    ...scanPackage(pkg),
    ...lib.map((f) => scanSource(f.replace(/^\.\//, ''), readFileSync(f, 'utf8'), f.includes('src/lib/optbook/adapters/'))).flat(),
    ...app.map((f) => scanSource(f.replace(/^\.\//, ''), readFileSync(f, 'utf8'), false, { moduleMarkers: true })).flat(),
    ...own.map((f) => scanSource(f.replace(/^\.\//, ''), readFileSync(f, 'utf8'), false)).flat(),
  ];
  return { files: lib.length + app.length + own.length + 1, findings };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { files, findings } = run();
  for (const f of findings) console.log(`${f.file}:${f.line} (${f.rule}) ${f.text}`);
  console.log(`mocks:lint: ${files} files, ${findings.length} problem(s)`);
  if (findings.length) process.exitCode = 1;
}
