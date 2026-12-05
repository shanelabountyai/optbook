// Work item 3.8 (exit criterion 7, AC-e6, D-098, D-105): every preview row visible with outcome, reason and notes,
// filterable by outcome, downloadable as CSV with no cell of the file; the upload caps and the expired-preview check.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { advanceClock } from '@/core/clock';
import { identifierHash } from '@/lib/consent/identity';
import type { ImportMapping } from '@/lib/consent/import';
import { orgKey } from '@/lib/optbook/keys';
import { OPTBOOK } from '@/lib/optbook/config';
import { previewImport } from '@/lib/optbook/import';
import { batchCsv, importBatchPage } from '@/lib/optbook/views';
import { commitBatch } from '@/app/o/[org]/imports/[id]/actions';
import { uploadImport } from '@/app/o/[org]/imports/actions';
import { loadGolden, ROOT } from '../consent/helpers/golden';
import { resetAuthTables, signInAs } from '../helpers/auth';
import { addMember, makeOrg } from '../helpers/org';
import { count, db, insertEvents, rawContact } from './helpers/db';

beforeEach(resetAuthTables);
afterEach(() => advanceClock(0));

const f = loadGolden('import');
const CSV = readFileSync(join(ROOT, f.csv), 'utf8');
const MAPPING = f.mapping as ImportMapping;
const ADDRESSES = [...new Set(CSV.split('\n').slice(1).map((l) => l.split(',')[0]!.replace(/"/g, '').trim()).filter((a) => a.includes('@')))];

async function orgWithOwner() {
  const org = await makeOrg(`imp-${randomUUID().slice(0, 6)}`);
  const owner = await addMember(org.id, 'owner', `owner-${org.id.slice(0, 6)}@example.test`);
  await signInAs(owner.id, { mfa: true });
  return { org, owner, ctx: { orgId: org.id } };
}

const form = (csv: string) => ({
  csv,
  sourceLabel: 'crm_import',
  identifierColumn: 'email',
  channelConstant: 'email',
  purposeColumn: 'topic',
  statusColumn: 'status',
  dateColumn: 'date',
  confirmationColumn: 'confirmed',
  dateFormat: 'iso',
});

describe('3.8 AC-e6: the preview page rows, the filter and the CSV', () => {
  it('lists 19 rows; ?outcome=REJECT lists the 8 rejects; the CSV has 19 data rows and no cell of the file', async () => {
    const { org, owner, ctx } = await orgWithOwner();
    const ada = await rawContact(org.id, [{ channel: 'email', value: f.contacts[0].identifier }]);
    await insertEvents(org.id, ada, f.contacts[0].events);
    // the PRD's starting state also has gone@example.com tombstoned (IM-10), as import.test.ts sets up
    const req = await db.erasureRequest.create({ data: { orgId: org.id, contactId: randomUUID(), requestedAt: '2026-10-01T00:00:00Z', dueAt: '2026-10-31T00:00:00Z', ruleSetId: 'RS-STRICT', ruleSetVersion: 1 } });
    const kid = OPTBOOK.keys.tombstone;
    await db.tombstone.create({ data: { orgId: org.id, hash: identifierHash(orgKey(org.id, 'tombstone', kid), 'email', 'gone@example.com'), channel: 'email', kid, requestId: req.id, status: 'active' } });
    const p = await previewImport(ctx, { csv: CSV, mapping: MAPPING, userId: owner.id }, f.import_time);
    if (!p.ok) throw new Error(p.error);
    const all = await importBatchPage(ctx, p.batchId);
    expect(all!.rows).toHaveLength(19);
    for (const r of all!.rows) expect(typeof r.outcome).toBe('string');
    const rejects = await importBatchPage(ctx, p.batchId, 'REJECT');
    expect(rejects!.rows).toHaveLength(8);
    expect(rejects!.rows.every((r) => r.outcome === 'REJECT' && r.reason)).toBe(true);
    const csv = batchCsv(all!.rows);
    const lines = csv.trimEnd().split('\r\n');
    expect(lines[0]).toBe('row,outcome,reason,notes,planned_events,held_events,resolution');
    expect(lines).toHaveLength(20);
    expect(lines.slice(1).map((l) => Number(l.split(',')[0]))).toEqual(all!.rows.map((r) => r.rowNumber));
    for (const a of ADDRESSES) expect(csv.toLowerCase()).not.toContain(a.toLowerCase());
    expect(csv).not.toMatch(/\bsubscribed\b|\bunsubscribed\b/);
  });
});

describe('3.8 upload caps and expired previews (D-098)', () => {
  it('refuses FILE_TOO_LARGE and TOO_MANY_ROWS before anything is previewed', async () => {
    const { org } = await orgWithOwner();
    const big = `email,topic,status,date,confirmed\n${'x'.repeat(OPTBOOK.importPolicy.max_file_bytes)}\n`;
    const r1 = await uploadImport(org.slug, form(big));
    expect(r1).toMatchObject({ error: expect.stringMatching(/^FILE_TOO_LARGE/) });
    const rows = Array.from({ length: OPTBOOK.importPolicy.max_rows + 1 }, (_, i) => `r${i}@example.com,newsletter,subscribed,2026-01-01,`).join('\n');
    const r2 = await uploadImport(org.slug, form(`email,topic,status,date,confirmed\n${rows}\n`));
    expect(r2).toMatchObject({ error: expect.stringMatching(/^TOO_MANY_ROWS/) });
    expect(await count('ImportBatch')).toBe(0);
  });

  it('a preview older than preview_ttl_seconds is refused at commit with PREVIEW_EXPIRED', async () => {
    const { org, owner, ctx } = await orgWithOwner();
    const { nowTs } = await import('@/lib/optbook/clock');
    const p = await previewImport(ctx, { csv: CSV, mapping: MAPPING, userId: owner.id }, nowTs());
    if (!p.ok) throw new Error(p.error);
    advanceClock((OPTBOOK.importPolicy.preview_ttl_seconds + 60) * 1000);
    expect(await commitBatch(org.slug, { batchId: p.batchId })).toMatchObject({ error: expect.stringMatching(/^PREVIEW_EXPIRED/) });
    expect(await count('ConsentEvent', `"orgId" = $1::uuid`, org.id)).toBe(0);
  });
});
