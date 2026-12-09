// Work item 2.10 (exit criteria 1, 6 and 7; PRD AC-e3, AC-e4, IM-01..IM-18 through the database; D-066, D-074).
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { canonicalJson } from '@/lib/consent/canonical';
import { factValue, pairStatus, pairView, replay } from '@/lib/consent/ledger';
import type { ImportMapping } from '@/lib/consent/import';
import { identifierHash } from '@/lib/consent/identity';
import { addSeconds } from '@/lib/consent/time';
import type { ConsentEvent, EventDraft } from '@/lib/consent/schema';
import { OPTBOOK } from '@/lib/optbook/config';
import { commitImport, discardImport, previewImport, sweepImportPreviews } from '@/lib/optbook/import';
import { orgKey } from '@/lib/optbook/keys';
import { appendDrafts, contactState } from '@/lib/optbook/ledger';
import { verifyStoredDecision } from '@/lib/optbook/proof';
import { draftsFromJson, eventFromRow } from '@/lib/optbook/repo';
import { sendMessage } from '@/lib/optbook/send';
import { selectRuleSet } from '@/lib/consent/ruleset';
import { loadGolden, ROOT, subsetEqual } from '../consent/helpers/golden';
import { resetAuthTables } from '../helpers/auth';
import { count, db, insertEvents, newOrg, rawContact, rawEvents } from './helpers/db';

beforeEach(resetAuthTables);

const f = loadGolden('import');
const CSV = readFileSync(join(ROOT, f.csv), 'utf8');
const MAPPING = f.mapping as ImportMapping;
const T0: string = f.import_time;
const ADDRESSES = [...new Set(CSV.split('\n').slice(1).map((l) => l.split(',')[0]!.replace(/"/g, '').trim().toLowerCase()).filter((a) => a.includes('@')))];
const printed: string[] = [];
afterAll(() => console.log(`import: ${printed.join(' ')}`));

/** The PRD's starting ledger (ada@example.com) and the tombstone for gone@example.com, in a fresh org. */
async function setup() {
  const { orgId, ctx } = await newOrg();
  const k = f.contacts[0];
  const ada = await rawContact(orgId, [{ channel: 'email', value: k.identifier }]);
  await insertEvents(orgId, ada, k.events);
  const req = await db.erasureRequest.create({ data: { orgId, contactId: randomUUID(), requestedAt: '2026-10-01T00:00:00Z', dueAt: '2026-10-31T00:00:00Z', ruleSetId: 'RS-STRICT', ruleSetVersion: 1 } });
  const kid = OPTBOOK.keys.tombstone;
  await db.tombstone.create({ data: { orgId, hash: identifierHash(orgKey(orgId, 'tombstone', kid), 'email', 'gone@example.com'), channel: 'email', kid, requestId: req.id, status: 'active' } });
  return { orgId, ctx, ada, userId: randomUUID() };
}

async function preview(s: Awaited<ReturnType<typeof setup>>, at = T0, csv = CSV) {
  const r = await previewImport(s.ctx, { csv, mapping: MAPPING, userId: s.userId }, at);
  if (!r.ok) throw new Error(`${r.error} row ${r.row}`);
  return r;
}

const ledgerCounts = async () => Promise.all(['Contact', 'ContactIdentifier', 'ConsentEvent', 'EvidenceSnapshot'].map((t) => count(t)));
const comparable = (d: EventDraft | ConsentEvent) => {
  const out: Record<string, unknown> = { ...d };
  for (const k of ['recorded_at', 'event_id', 'contact_id']) delete out[k];
  return canonicalJson(out);
};

describe('2.10 preview: IM-01..IM-18 and the summary on stored rows (acceptance 1, 2)', () => {
  it('stored rows equal fixtures/golden/import.json; the summary matches; planning writes nothing to the ledger', async () => {
    const s = await setup();
    const before = await ledgerCounts();
    const r = await preview(s);
    expect(await ledgerCounts()).toEqual(before);
    const rows = await db.importRow.findMany({ where: { batchId: r.batchId }, orderBy: { rowNumber: 'asc' } });
    expect(rows).toHaveLength(19);
    let ok = 0;
    for (const c of f.cases.filter((x: { input: { rows?: number[] } }) => x.input.rows)) { // IM-19 has its own file (D-203); the engine suite runs it
      const actual = {
        rows: (c.input.rows as number[]).map((n) => {
          const x = rows.find((y) => y.rowNumber === n)!;
          return { row: x.rowNumber, outcome: x.outcome, ...(x.reason ? { reason: x.reason } : {}), notes: x.notes, drafts: draftsFromJson(x.drafts) };
        }),
      };
      const same = subsetEqual(actual, c.expected);
      ok += same ? 1 : 0;
      expect(same, `${c.id}: ${JSON.stringify(actual)}`).toBe(true);
    }
    const batch = await db.importBatch.findUniqueOrThrow({ where: { id: r.batchId } });
    expect(batch.summary).toEqual(f.summary);
    expect(r.summary).toEqual(f.summary);
    expect([batch.status, batch.fileText === CSV, batch.importTime]).toEqual(['previewed', true, T0]);
    ok += 1;
    printed.push(`import ${ok}/19`);
    expect(ok).toBe(19);
  });

  it('rows keep the keyed hash (D-075) and the contact id of an existing contact; no row holds a cell of the file', async () => {
    const s = await setup();
    const r = await preview(s);
    const rows = await db.importRow.findMany({ where: { batchId: r.batchId }, orderBy: { rowNumber: 'asc' } });
    expect(rows.filter((x) => x.identifierHash === null).map((x) => x.rowNumber)).toEqual([7, 19]);
    expect(rows.filter((x) => x.contactId === s.ada).map((x) => x.rowNumber)).toEqual([1, 2, 3, 4, 5, 8, 9, 12, 13, 16]);
    expect(rows.find((x) => x.rowNumber === 2)!.heldDrafts).not.toBeNull();
    for (const x of rows) for (const a of [...ADDRESSES, 'not-an-email', 'cleaned']) expect(JSON.stringify(x).toLowerCase()).not.toContain(a);
  });
});

describe('2.10 commit (acceptance 3 to 9)', () => {
  it('commit writes the plan: the stored drafts of APPEND and APPEND_NO_EFFECT rows, recorded at the commit time; exactly the noted contacts', async () => {
    const s = await setup();
    const r = await preview(s);
    const pre = new Set((await db.consentEvent.findMany({ select: { eventId: true } })).map((e) => e.eventId));
    const commitAt = addSeconds(T0, 3600);
    const c = await commitImport(s.ctx, r.batchId, s.userId, commitAt);
    expect(c).toEqual({ ok: true, appended: 9, created: 4 });
    const rows = await db.importRow.findMany({ where: { batchId: r.batchId }, orderBy: { rowNumber: 'asc' } });
    const want = rows.filter((x) => x.outcome === 'APPEND' || x.outcome === 'APPEND_NO_EFFECT').flatMap((x) => draftsFromJson(x.drafts));
    const added = (await db.consentEvent.findMany()).filter((e) => !pre.has(e.eventId));
    expect(added.map((e) => e.recordedAt).every((t) => t === commitAt)).toBe(true);
    expect(added.map((e) => comparable(eventFromRow(e))).sort()).toEqual(want.map(comparable).sort());
    const created = await db.contactIdentifier.findMany({ where: { orgId: s.orgId, NOT: { contactId: s.ada } }, orderBy: { value: 'asc' } });
    expect(created.map((i) => i.value)).toEqual(['bo@example.com', 'cy@example.com', 'di@example.com', 'new.person@example.com']);
    const noted = rows.filter((x) => x.notes.includes('CONTACT_CREATED'));
    expect(new Set(noted.map((x) => x.contactId))).toEqual(new Set(created.map((i) => i.contactId)));
    const batch = await db.importBatch.findUniqueOrThrow({ where: { id: r.batchId } });
    expect([batch.status, batch.fileText]).toEqual(['committed', null]);
    expect(await count('EvidenceSnapshot', `"orgId" = $1::uuid`, s.orgId)).toBe(8); // one per appended row
    for (const id of [s.ada, ...created.map((i) => i.contactId)]) expect(await contactState(s.ctx, id)).toEqual(replay(await rawEvents(s.orgId, id))); // AC-a5
  });

  it('one transaction: a trigger raising on the third ConsentEvent insert leaves zero new events and contacts, the batch previewed with its file', async () => {
    const s = await setup();
    const r = await preview(s);
    const before = await ledgerCounts();
    await db.$executeRawUnsafe(`CREATE SEQUENCE optbook_test_ev_seq`);
    await db.$executeRawUnsafe(`CREATE FUNCTION optbook_test_fail_third_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
      BEGIN IF nextval('optbook_test_ev_seq') >= 3 THEN RAISE EXCEPTION 'test: third event refused'; END IF; RETURN NEW; END $$`);
    await db.$executeRawUnsafe(`CREATE TRIGGER optbook_test_fail_third_event BEFORE INSERT ON "ConsentEvent" FOR EACH ROW EXECUTE FUNCTION optbook_test_fail_third_event()`);
    try {
      await expect(commitImport(s.ctx, r.batchId, s.userId, addSeconds(T0, 3600))).rejects.toThrow(/third event refused/);
    } finally {
      await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS optbook_test_fail_third_event ON "ConsentEvent"`);
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS optbook_test_fail_third_event()`);
      await db.$executeRawUnsafe(`DROP SEQUENCE IF EXISTS optbook_test_ev_seq`);
    }
    expect(await ledgerCounts()).toEqual(before);
    const batch = await db.importBatch.findUniqueOrThrow({ where: { id: r.batchId } });
    expect([batch.status, batch.fileText === CSV]).toEqual(['previewed', true]);
  });

  it('LEDGER_CHANGED: an opt-out appended between preview and commit writes nothing, stales the old batch and re-previews', async () => {
    const s = await setup();
    const r = await preview(s);
    const out: EventDraft = { type: 'OPT_OUT', channel: 'email', purpose: 'newsletter', occurred_at: '2026-01-15T00:00:00Z', recorded_at: '', source: 'preference_center', method: 'preference_center', evidence_ref: null, actor: { kind: 'contact' }, verified_channel: null };
    expect((await appendDrafts(s.ctx, s.ada, [out], addSeconds(T0, 600))).ok).toBe(true);
    const before = await ledgerCounts();
    const c = await commitImport(s.ctx, r.batchId, s.userId, addSeconds(T0, 3600));
    if (c.ok || c.error !== 'LEDGER_CHANGED') throw new Error(JSON.stringify(c));
    expect(await ledgerCounts()).toEqual(before);
    const old = await db.importBatch.findUniqueOrThrow({ where: { id: r.batchId } });
    const fresh = await db.importBatch.findUniqueOrThrow({ where: { id: (c as { newBatchId: string }).newBatchId } });
    expect([old.status, old.fileText, old.supersededById]).toEqual(['stale', null, fresh.id]);
    expect([fresh.status, fresh.fileText === CSV, fresh.importTime]).toEqual(['previewed', true, addSeconds(T0, 3600)]);
    // the new plan reflects the opt-out: row 1 (a newsletter opt-in dated after it) is now held for review
    const row1 = (b: string) => db.importRow.findFirstOrThrow({ where: { batchId: b, rowNumber: 1 } });
    expect([(await row1(r.batchId)).outcome, (await row1(fresh.id)).outcome]).toEqual(['APPEND_NO_EFFECT', 'HOLD_REVIEW']);
  });

  it('a decision stored between preview and commit still verifies after the commit', async () => {
    const s = await setup();
    const r = await preview(s);
    const sent = await sendMessage(s.ctx, { contactId: s.ada, channel: 'email', purpose: 'newsletter' }, addSeconds(T0, 600));
    if (!sent.ok) throw new Error(sent.error);
    const c = await commitImport(s.ctx, r.batchId, s.userId, addSeconds(T0, 3600));
    expect(c.ok).toBe(true);
    expect(await verifyStoredDecision(s.ctx, sent.decisionId)).toEqual({ ok: true, result: 'MATCH' });
  });

  it('a second commit returns BATCH_NOT_PREVIEWED and writes nothing; an unknown batch returns UNKNOWN_BATCH', async () => {
    const s = await setup();
    const r = await preview(s);
    expect((await commitImport(s.ctx, r.batchId, s.userId, addSeconds(T0, 3600))).ok).toBe(true);
    const before = await ledgerCounts();
    expect(await commitImport(s.ctx, r.batchId, s.userId, addSeconds(T0, 7200))).toEqual({ ok: false, error: 'BATCH_NOT_PREVIEWED' });
    expect(await commitImport(s.ctx, randomUUID(), s.userId, addSeconds(T0, 7200))).toEqual({ ok: false, error: 'UNKNOWN_BATCH' });
    expect(await ledgerCounts()).toEqual(before);
  });

  it('fileText exists only on a previewed batch (CHECK), and after commit no ImportRow or EvidenceSnapshot holds an address from the file', async () => {
    const s = await setup();
    const r = await preview(s);
    await expect(db.$executeRawUnsafe(`UPDATE "ImportBatch" SET status = 'committed' WHERE id = $1::uuid`, r.batchId)).rejects.toThrow(/ImportBatch_fileText_previewed_only/);
    expect((await commitImport(s.ctx, r.batchId, s.userId, addSeconds(T0, 3600))).ok).toBe(true);
    const texts = [
      ...(await db.$queryRawUnsafe<{ j: string }[]>(`SELECT to_jsonb(t)::text AS j FROM "ImportRow" t`)),
      ...(await db.$queryRawUnsafe<{ j: string }[]>(`SELECT to_jsonb(t)::text AS j FROM "EvidenceSnapshot" t`)),
    ].map((x) => x.j.toLowerCase());
    expect(texts.length).toBeGreaterThan(19);
    for (const a of ADDRESSES) expect(texts.filter((t) => t.includes(a)), a).toEqual([]);
  });

  it('AC-e3: after the commit no pair that had a standing opt-out before is on', async () => {
    const s = await setup();
    const sBefore = await contactState(s.ctx, s.ada);
    const sel = selectRuleSet(OPTBOOK.config, factValue(sBefore, 'region'), T0);
    if (!sel.ok) throw new Error('no rule set');
    const pairs = OPTBOOK.config.catalog.channels.flatMap((ch) => Object.keys(OPTBOOK.config.catalog.purposes).filter((p) => OPTBOOK.config.catalog.purposes[p]!.class === 'marketing').map((p) => [ch, p] as const));
    const outBefore = pairs.filter(([ch, p]) => {
      const v = pairView(sBefore, ch, p);
      return v.global || v.channel || v.purpose;
    });
    expect(outBefore.length).toBeGreaterThan(0);
    const r = await preview(s);
    expect((await commitImport(s.ctx, r.batchId, s.userId, addSeconds(T0, 3600))).ok).toBe(true);
    const sAfter = await contactState(s.ctx, s.ada);
    for (const [ch, p] of outBefore) expect(pairStatus(sAfter, sel.ruleSet, ch, p), `${ch}/${p}`).not.toBe('on');
  });
});

describe('2.10 discard and expiry (D-066)', () => {
  it('discard drops the file and writes nothing; a discarded batch cannot be committed', async () => {
    const s = await setup();
    const r = await preview(s);
    expect(await discardImport(s.ctx, r.batchId)).toEqual({ ok: true });
    const b = await db.importBatch.findUniqueOrThrow({ where: { id: r.batchId } });
    expect([b.status, b.fileText]).toEqual(['discarded', null]);
    expect(await commitImport(s.ctx, r.batchId, s.userId, addSeconds(T0, 60))).toEqual({ ok: false, error: 'BATCH_NOT_PREVIEWED' });
  });

  it('the sweep expires previews older than preview_ttl_seconds and keeps newer ones', async () => {
    const s = await setup();
    const old = await preview(s, T0);
    const recent = await preview(s, addSeconds(T0, 3600));
    const ttl = OPTBOOK.importPolicy.preview_ttl_seconds;
    expect(await sweepImportPreviews(addSeconds(T0, ttl + 1))).toEqual({ expired: 1 });
    const [a, b] = await Promise.all([db.importBatch.findUniqueOrThrow({ where: { id: old.batchId } }), db.importBatch.findUniqueOrThrow({ where: { id: recent.batchId } })]);
    expect([a.status, a.fileText, b.status]).toEqual(['expired', null, 'previewed']);
  });
});

describe('2.10 a tombstone under an older kid still suppresses an import row (D-058)', () => {
  it('with gone@example.com tombstoned under k-old, rows 10 and 11 are ERASED_IDENTIFIER and SKIP_ERASED', async () => {
    const { orgId, ctx } = await newOrg();
    expect(OPTBOOK.keys.tombstone).not.toBe('k-old');
    const req = await db.erasureRequest.create({ data: { orgId, contactId: randomUUID(), requestedAt: '2026-10-01T00:00:00Z', dueAt: '2026-10-31T00:00:00Z', ruleSetId: 'RS-STRICT', ruleSetVersion: 1 } });
    await db.tombstone.create({ data: { orgId, hash: identifierHash(orgKey(orgId, 'tombstone', 'k-old'), 'email', 'gone@example.com'), channel: 'email', kid: 'k-old', requestId: req.id, status: 'active' } });
    const r = await previewImport(ctx, { csv: CSV, mapping: MAPPING, userId: randomUUID() }, T0);
    if (!r.ok) throw new Error(r.error);
    const rows = await db.importRow.findMany({ where: { batchId: r.batchId, rowNumber: { in: [10, 11] } }, orderBy: { rowNumber: 'asc' } });
    expect(rows.map((x) => [x.rowNumber, x.outcome, x.reason])).toEqual([
      [10, 'REJECT', 'ERASED_IDENTIFIER'],
      [11, 'SKIP_ERASED', null],
    ]);
  });
});
