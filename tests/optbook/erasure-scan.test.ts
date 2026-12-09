// Work item 2.10 acceptance 10, PRD AC-d4 (exit criterion 4): after erasure completes, no text, varchar, json, jsonb or
// bytea column (or array of them) of any table, template tables included, holds the fixture address or number in
// clear. Before completion the same scan finds them (the negative control: the scan can fail), with a rejected import
// row, an evidence snapshot, task payloads, a built org export and a pending sign-up (PRD E, D-206) all present beforehand.
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ImportMapping } from '@/lib/consent/import';
import { createContact } from '@/lib/optbook/contacts';
import { previewImport } from '@/lib/optbook/import';
import { appendDrafts } from '@/lib/optbook/ledger';
import { createSignup } from '@/lib/optbook/signup';
import { decisionCase, loadGolden } from '../consent/helpers/golden';
import { resetAuthTables } from '../helpers/auth';
import { makeOrg } from '../helpers/org';
import { db, insertEvents } from './helpers/db';
import { ackScripts, deps, requested, runErasureWorker } from './helpers/erasure';
import { buildOrgExport } from './helpers/export';

beforeEach(resetAuthTables);

const id = loadGolden('identity');
const EMAIL_RAW: string = id.cases.find((c) => c.id === 'ID-01')!.input.raw[0]; // "  Ada.Lovelace@Example.COM "
const PHONE_RAW: string = id.cases.find((c) => c.id === 'ID-02')!.input.raw[0]; // "+1 (555) 010-0199"
const TERMS = ['ada.lovelace@example.com', '+15550100199', PHONE_RAW]; // compared case-insensitively

type Hit = { table: string; column: string; term: string };

/** Every text-like column of every table in the schema, searched for every term. */
async function scan(): Promise<Hit[]> {
  const cols = await db.$queryRawUnsafe<{ table: string; column: string; type: string; udt: string }[]>(
    `SELECT table_name AS table, column_name AS column, data_type AS type, udt_name AS udt FROM information_schema.columns
     WHERE table_schema = current_schema() AND (data_type IN ('text', 'character varying', 'json', 'jsonb', 'bytea')
       OR (data_type = 'ARRAY' AND udt_name IN ('_text', '_varchar', '_json', '_jsonb', '_bytea')))
     ORDER BY 1, 2`,
  );
  expect(cols.length).toBeGreaterThan(50);
  const hits: Hit[] = [];
  for (const c of cols) {
    const expr = c.type === 'bytea' ? `encode("${c.column}", 'escape')` : `"${c.column}"::text`;
    for (const term of TERMS) {
      const n = (await db.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "${c.table}" WHERE strpos(lower(${expr}), lower($1)) > 0`, term))[0]!.n;
      if (n) hits.push({ table: c.table, column: c.column, term });
    }
  }
  return hits;
}

describe('2.10 AC-d4: the erasure scan', () => {
  it('finds the address before completion and nothing anywhere after it', { timeout: 60_000 }, async () => {
    const org = await makeOrg('scan');
    const ctx = { orgId: org.id };
    const c = await createContact(ctx, { displayName: 'Ada Lovelace', identifiers: [{ channel: 'email', raw: EMAIL_RAW }, { channel: 'sms', raw: PHONE_RAW }] }, '2026-10-01T00:00:00Z');
    if (!c.ok) throw new Error(c.error);
    await insertEvents(org.id, c.contactId, decisionCase('WE-01').input.events);
    // an evidence snapshot holding the address (evidence is deleted at completion, Q-7)
    const ev = await appendDrafts(
      ctx,
      c.contactId,
      [{ type: 'GLOBAL_UNSUBSCRIBE', channel: null, purpose: null, occurred_at: '2026-10-02T00:00:00Z', recorded_at: '', source: 'support', method: 'api', evidence_ref: 'ev/support/1', actor: { kind: 'user' }, verified_channel: null }],
      '2026-10-02T00:00:00Z',
      { evidenceRef: 'ev/support/1', body: { ticket: `request from ${EMAIL_RAW.trim()}` } },
    );
    expect(ev.ok).toBe(true);
    // a previewed import whose only row for the person is rejected (UNKNOWN_STATUS)
    const mapping: ImportMapping = { identifier: 'email', channel: { constant: 'email' }, purpose: { column: 'topic' }, status: 'status', date: 'date', date_format: 'iso', source_label: 'scan' };
    const csv = `email,topic,status,date\n${EMAIL_RAW.trim()},newsletter,cleaned,2026-05-01\nsomeone.else@example.com,newsletter,subscribed,2026-05-01\n`;
    const p = await previewImport(ctx, { csv, mapping, userId: randomUUID() }, '2026-10-03T00:00:00Z');
    if (!p.ok) throw new Error(p.error);
    expect((await db.importRow.findFirstOrThrow({ where: { batchId: p.batchId, rowNumber: 1 } })).reason).toBe('UNKNOWN_STATUS');
    // a pending sign-up for the address, never confirmed (PRD E): its row holds the identifier until it expires
    expect(await createSignup(ctx, { channel: 'email', identifier: EMAIL_RAW, purpose: 'product_updates' }, '2026-10-04T00:00:00Z')).toEqual({ ok: true });
    // task payloads, then a built org export
    await requested({ ctx, contactId: c.contactId }, '2026-11-01T00:00:00Z');
    const exp = await buildOrgExport(org);
    expect(Object.keys(exp.files)).toContain('ContactIdentifier.jsonl');

    const before = await scan();
    const tables = new Set(before.map((h) => h.table));
    for (const t of ['ContactIdentifier', 'ImportBatch', 'ErasureTask', 'EvidenceSnapshot', 'PendingSignup']) expect(tables, t).toContain(t);

    await runErasureWorker('2026-11-01T00:01:00Z', deps(ackScripts(5)));
    await runErasureWorker('2026-11-01T00:02:00Z', deps(ackScripts(5)));
    expect((await db.erasureRequest.findFirstOrThrow({ where: { orgId: org.id } })).completedAt).not.toBeNull();

    expect(await scan()).toEqual([]);
    // the sign-up row is kept for proof, without its identifier, and the change is in the audit log (D-206)
    expect(await db.pendingSignup.findMany({ where: { orgId: org.id }, select: { status: true, identifier: true, channel: true, purpose: true } })).toEqual([{ status: 'erased', identifier: null, channel: 'email', purpose: 'product_updates' }]);
    expect(await db.auditEvent.count({ where: { orgId: org.id, action: 'optbook.signup.erased' } })).toBe(1);
    expect((await db.orgExport.findUniqueOrThrow({ where: { id: exp.id } })).archive).not.toBeNull(); // the export is still there, and clean
  });
});
