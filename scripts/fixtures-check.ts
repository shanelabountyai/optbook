// npm run fixtures:check — fixtures/golden/decisions.json and confirmations.json are the fenced JSON blocks of
// docs/optbook/GOLDEN-DECISIONS.md and GOLDEN-CONFIRMATIONS.md byte for byte, their SHA-256s are the ones stated there, and nothing under fixtures/ is
// modified or untracked.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The same extraction as the documented `awk '/^```json$/{f=1;next} /^```$/{f=0} f'`. */
export function extractBlock(doc: string): string {
  const out: string[] = [];
  let on = false;
  const lines = doc.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  for (const line of lines) {
    if (line === '```json') {
      on = true;
      continue;
    }
    if (line === '```') {
      on = false;
      continue;
    }
    if (on) out.push(`${line}\n`);
  }
  return out.join('');
}

const root = process.cwd();
const problems: string[] = [];
const shas: string[] = [];
// Each golden document and the fixture extracted from its fenced JSON block.
for (const [docName, fixture] of [
  ['GOLDEN-DECISIONS.md', 'decisions.json'],
  ['GOLDEN-CONFIRMATIONS.md', 'confirmations.json'],
] as const) {
  const doc = readFileSync(join(root, 'docs', 'optbook', docName), 'utf8');
  const stated = /The SHA-256 must be `([0-9a-f]{64})`/.exec(doc)?.[1];
  const file = readFileSync(join(root, 'fixtures', 'golden', fixture), 'utf8');
  const sha = createHash('sha256').update(file, 'utf8').digest('hex');
  shas.push(`${fixture} sha256 ${sha}`);
  if (!stated) problems.push(`no stated SHA-256 found in ${docName}`);
  if (extractBlock(doc) !== file) problems.push(`fixtures/golden/${fixture} differs from the block in ${docName}`);
  if (stated && sha !== stated) problems.push(`${fixture} SHA-256 ${sha} != stated ${stated}`);
}
let status = '';
try {
  status = execFileSync('git', ['status', '--porcelain', '--', 'fixtures'], { cwd: root, encoding: 'utf8' }).trim();
} catch (e) {
  problems.push(`git status failed: ${(e as Error).message}`);
}
if (status) problems.push(`fixtures/ has uncommitted changes:\n${status}`);
for (const p of problems) console.log(p);
console.log(`fixtures:check: ${shas.join(', ')}; ${problems.length ? `${problems.length} problem(s)` : 'clean'}`);
if (problems.length) process.exitCode = 1;
