// Work item 2.11 (exit criterion 11, D-069): an org export carries no address, number or name, no tombstone hash, no
// identifier hash, no file text, no task payload and no evidence body; it passes INV-34's three pattern checks and holds
// nothing of another org. The RLS policy migration regenerates without a diff and names all eleven optbook tables.
// Only orgs.ts imports the plain db client, and nothing under src/lib/optbook/ uses asSystem.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ImportMapping } from '@/lib/consent/import';
import type { ConsentEvent } from '@/lib/consent/schema';
import { createContact } from '@/lib/optbook/contacts';
import { previewImport } from '@/lib/optbook/import';
import { appendDrafts } from '@/lib/optbook/ledger';
import { sendMessage } from '@/lib/optbook/send';
import { decisionCase } from '../consent/helpers/golden';
import { resetAuthTables } from '../helpers/auth';
import { makeOrg } from '../helpers/org';
import { db, insertEvents } from './helpers/db';
import { requested } from './helpers/erasure';
import { buildOrgExport } from './helpers/export';
import { OPTBOOK_MODELS } from './helpers/models';

beforeEach(resetAuthTables);

const MAPPING: ImportMapping = { identifier: 'email', channel: { constant: 'email' }, purpose: { column: 'topic' }, status: 'status', date: 'date', date_format: 'iso', source_label: 'export_test' };

async function orgWithData(tag: string) {
  const org = await makeOrg(`exp-${tag}`);
  const ctx = { orgId: org.id };
  const email = `export.${tag}@example.com`;
  const phone = tag === 'a' ? '+15550100301' : '+15550100302';
  const name = `Display Name ${tag.toUpperCase()}`;
  const c = await createContact(ctx, { displayName: name, identifiers: [{ channel: 'email', raw: email }, { channel: 'sms', raw: phone }] }, '2026-10-01T00:00:00Z');
  if (!c.ok) throw new Error(c.error);
  await insertEvents(org.id, c.contactId, decisionCase('WE-01').input.events.map((e: ConsentEvent) => ({ ...e, source: `source-of-org-${tag}` })));
  const marker = `evidence-body-marker-${tag}`;
  expect(
    (await appendDrafts(ctx, c.contactId, [{ type: 'FREQUENCY_SET', channel: 'email', purpose: null, choice: 'weekly', occurred_at: '2026-10-02T00:00:00Z', recorded_at: '', source: 'pc', method: 'preference_center', evidence_ref: `ev/${tag}`, actor: { kind: 'contact' }, verified_channel: null }], '2026-10-02T00:00:00Z', { evidenceRef: `ev/${tag}`, body: { note: marker } })).ok,
  ).toBe(true);
  const sent = await sendMessage(ctx, { contactId: c.contactId, channel: 'email', purpose: 'newsletter' }, '2026-10-03T00:00:00Z');
  if (!sent.ok) throw new Error(sent.error);
  const csv = `email,topic,status,date\n${email},newsletter,subscribed,2026-05-01\nfile-only-${tag}@example.com,newsletter,subscribed,2026-05-01\n`;
  const p = await previewImport(ctx, { csv, mapping: MAPPING, userId: randomUUID() }, '2026-10-04T00:00:00Z');
  if (!p.ok) throw new Error(p.error);
  await requested({ ctx, contactId: c.contactId }, '2026-10-05T00:00:00Z');
  const secrets = [
    email,
    phone,
    name,
    marker,
    `file-only-${tag}@example.com`,
    'email,topic,status,date',
    ...(await db.tombstone.findMany({ where: { orgId: org.id } })).map((t) => t.hash),
    ...(await db.importRow.findMany({ where: { orgId: org.id } })).flatMap((r) => (r.identifierHash ? [r.identifierHash] : [])),
    ...(await db.decisionRecord.findMany({ where: { orgId: org.id } })).map((d) => d.fingerprint),
  ];
  return { org, secrets, otherMarkers: [org.id, `source-of-org-${tag}`] };
}

describe('2.11 export', () => {
  it('holds no address, number, name, hash, file text, payload or evidence body, passes the INV-34 patterns, and nothing of another org', { timeout: 60_000 }, async () => {
    const a = await orgWithData('a');
    const b = await orgWithData('b');
    const { archive, files } = await buildOrgExport(a.org);
    const raw = Buffer.from(archive).toString('latin1');
    for (const s of a.secrets) expect(raw.toLowerCase(), `export contains ${s.slice(0, 16)}`).not.toContain(s.toLowerCase());
    for (const s of [...b.secrets, ...b.otherMarkers]) expect(raw.toLowerCase(), `export contains org b's ${s.slice(0, 16)}`).not.toContain(s.toLowerCase());
    for (const t of ['Contact', 'ContactIdentifier', 'ConsentEvent', 'DecisionRecord', 'SendLog', 'EvidenceSnapshot', 'ErasureRequest', 'ErasureTask', 'ImportBatch', 'ImportRow']) {
      expect(files[`${t}.jsonl`], t).toBeDefined();
      expect(files[`${t}.jsonl`]!.trim().length, t).toBeGreaterThan(0);
    }
    expect(files['Tombstone.jsonl']).toBeUndefined();
    expect(files['ConsentEvent.jsonl']).toContain('source-of-org-a');
    for (const [name, text] of Object.entries(files)) {
      if (name === 'manifest.json') continue;
      expect(text, name).not.toMatch(/\b[0-9a-f]{64}\b/);
      expect(text, name).not.toMatch(/\b[A-Z2-7]{32,}\b/);
      expect(text, name).not.toMatch(/[\w-]{16}\.[\w-]+\.[\w-]{22}/);
    }
  });
});

describe('2.11 RLS policies and client use', () => {
  it('re-running rls:policies leaves the latest committed policy migration unchanged and names every optbook table', () => {
    const name = '20261205000001_rls_policies_pending_signup'; // the newest generated one (Phase 3b added PendingSignup)
    const out = execFileSync('npx', ['tsx', 'scripts/rls-policies.ts', name], { encoding: 'utf8' });
    for (const m of OPTBOOK_MODELS) expect(out).toMatch(new RegExp(`\\b${m}\\b`));
    expect(execFileSync('git', ['status', '--porcelain', '--', `prisma/migrations/${name}`], { encoding: 'utf8' })).toBe('');
    const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, 'utf8');
    for (const m of OPTBOOK_MODELS) expect(sql).toContain(`CREATE POLICY org_isolation ON "${m}"`);
  });

  it('no file under src/lib/optbook/ calls asSystem or imports @/core/db/system; only orgs.ts imports the plain db client', () => {
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]));
    const files = walk('src/lib/optbook').map((f) => ({ f, text: readFileSync(f, 'utf8') }));
    expect(files.filter(({ text }) => /\basSystem\b|@\/core\/db\/system/.test(text)).map(({ f }) => f)).toEqual([]);
    expect(files.filter(({ text }) => /from '@\/core\/db'/.test(text)).map(({ f }) => f)).toEqual(['src/lib/optbook/orgs.ts']);
  });
});
