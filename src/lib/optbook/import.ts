// Consent-history import through the database (work item 2.10, PRD §5e, D-066, D-074, D-075). Preview stores the
// engine's plan and writes nothing to the ledger; commit re-plans from the kept file at the stored import time and
// writes exactly what the preview showed, in one transaction, or nothing and a fresh preview (LEDGER_CHANGED).
import { randomUUID } from 'node:crypto';
import { withOrg, type Tx } from '@/core/db/rls';
import type { Prisma } from '@/generated/prisma/client';
import { canonicalJson } from '@/lib/consent/canonical';
import { identifierHash, normalizeIdentifier } from '@/lib/consent/identity';
import { parseCsv, planImport, type ImportMapping, type ImportPlan, type PlannedRow } from '@/lib/consent/import';
import type { ConsentEvent, EventDraft } from '@/lib/consent/schema';
import { addSeconds } from '@/lib/consent/time';
import { OPTBOOK } from './config';
import { createContactTx } from './contacts';
import { orgKey } from './keys';
import { appendDraftsTx, asValue, loadEvents, Refusal, type Ctx, type Fail } from './ledger';
import { lockContacts } from './lock';
import { listOrgIds } from './orgs';
import { draftsFromJson, draftsToJson } from './repo';
import { activeTombstones } from './tombstones';

type Json = Prisma.InputJsonValue;
export type PlanError = { ok: false; error: string; row: number };

/** Plans `csv` for one org at `importTime`: the ledgers of the contacts it touches and every active tombstone. */
export async function planForOrg(
  tx: Tx,
  orgId: string,
  args: { csv: string; mapping: ImportMapping; batchId: string; importTime: string },
): Promise<{ ok: true; plan: ImportPlan; contactsByHash: Map<string, string> } | PlanError> {
  const kid = OPTBOOK.keys.tombstone;
  const key = orgKey(orgId, 'tombstone', kid);
  const base = { csv: args.csv, mapping: args.mapping, vocabulary: OPTBOOK.vocabulary, config: OPTBOOK.config, batch_id: args.batchId, import_time: args.importTime };
  const bare = (k: string) => planImport({ ...base, key: k, ledgers: {}, tombstones: new Set() });

  // Each row's identifier hash under the current key, from a plan with no ledger (D-075).
  const first = bare(key);
  if (!first.ok) return first;
  const hashByRow = new Map(first.plan.rows.flatMap((r) => (r.identifier_hash ? [[r.row, r.identifier_hash] as const] : [])));

  // Tombstones: the current kid's hashes as stored; a tombstone under an older kid is matched by planning under that
  // kid and carrying the matching rows' current-key hashes across, so changing keys.json cannot un-suppress anyone.
  const active = await activeTombstones(tx, orgId);
  const tombstones = new Set(active.filter((t) => t.kid === kid).map((t) => t.hash));
  for (const old of [...new Set(active.filter((t) => t.kid !== kid).map((t) => t.kid))].sort()) {
    const hashes = new Set(active.filter((t) => t.kid === old).map((t) => t.hash));
    const p = bare(orgKey(orgId, 'tombstone', old));
    if (!p.ok) return p;
    for (const r of p.plan.rows) if (r.identifier_hash && hashes.has(r.identifier_hash) && hashByRow.has(r.row)) tombstones.add(hashByRow.get(r.row)!);
  }

  // The contacts the file touches: the org's identifiers hashed with the same key, matched to the rows' hashes.
  const wanted = new Set(hashByRow.values());
  const contactsByHash = new Map<string, string>();
  for (const i of await tx.contactIdentifier.findMany({ where: { orgId }, select: { contactId: true, channel: true, value: true } })) {
    const h = identifierHash(key, i.channel, i.value);
    if (wanted.has(h)) contactsByHash.set(h, i.contactId);
  }
  const ledgers: Record<string, { contact_id: string; events: ConsentEvent[] }> = {};
  for (const [h, contactId] of [...contactsByHash].sort()) ledgers[h] = { contact_id: contactId, events: await loadEvents(tx, orgId, contactId) };

  const r = planImport({ ...base, key, ledgers, tombstones });
  return r.ok ? { ok: true, plan: r.plan, contactsByHash } : r;
}

/** Stores a previewed batch and its rows. No cell of the file is stored on a row (D-066). */
async function storePreview(tx: Tx, orgId: string, a: { csv: string; mapping: ImportMapping; userId: string }, at: string) {
  const batchId = randomUUID();
  const p = await planForOrg(tx, orgId, { csv: a.csv, mapping: a.mapping, batchId, importTime: at });
  if (!p.ok) return p;
  await tx.importBatch.create({
    data: {
      id: batchId,
      orgId,
      sourceLabel: a.mapping.source_label,
      mapping: a.mapping as unknown as Json,
      importTime: at,
      ledgerFingerprint: p.plan.ledger_fingerprint,
      status: 'previewed',
      fileText: a.csv,
      summary: p.plan.summary as unknown as Json,
      createdById: a.userId,
    },
  });
  await tx.importRow.createMany({
    data: p.plan.rows.map((r) => ({
      orgId,
      batchId,
      rowNumber: r.row,
      outcome: r.outcome,
      reason: r.reason ?? null,
      notes: r.notes,
      drafts: draftsToJson(r.drafts),
      ...(r.held_drafts ? { heldDrafts: draftsToJson(r.held_drafts) } : {}),
      identifierHash: r.identifier_hash ?? null,
      contactId: (r.identifier_hash && p.contactsByHash.get(r.identifier_hash)) || null,
    })),
  });
  return { ok: true as const, batchId, summary: p.plan.summary, rows: p.plan.rows.length };
}

export type PreviewResult = { ok: true; batchId: string; summary: ImportPlan['summary']; rows: number };

/** Plans a file and stores the preview. Writes nothing to Contact, ContactIdentifier, ConsentEvent or EvidenceSnapshot. */
export async function previewImport(ctx: Ctx, args: { csv: string; mapping: ImportMapping; userId: string }, at: string): Promise<PreviewResult | PlanError> {
  return withOrg(ctx, (tx) => storePreview(tx, ctx.orgId, args, at));
}

/** What "the same row" means between the stored preview and a re-plan: outcome, reason, notes and drafts. */
const rowKey = (r: { row: number; outcome: string; reason: string | null; notes: string[]; drafts: EventDraft[] }) =>
  canonicalJson({ row: r.row, outcome: r.outcome, reason: r.reason, notes: r.notes, drafts: r.drafts });

export type CommitResult = { ok: true; appended: number; created: number };
export type CommitError = Fail<'UNKNOWN_BATCH' | 'BATCH_NOT_PREVIEWED' | string> | { ok: false; error: 'LEDGER_CHANGED'; newBatchId: string };

/** The raw identifier and channel of a planned row, read from the kept file (only for a contact the commit creates). */
function identifierOf(row: PlannedRow, header: string[], mapping: ImportMapping) {
  const cell = (name: string) => row.cells[header.indexOf(name)] ?? '';
  const channel = ('constant' in mapping.channel ? mapping.channel.constant : cell(mapping.channel.column)).trim().toLowerCase();
  const n = normalizeIdentifier(channel, cell(mapping.identifier));
  if (!n.ok) throw new Error('a CONTACT_CREATED row whose identifier does not normalise'); // the engine never plans one
  return { channel, value: n.value };
}

/**
 * Commits a previewed batch (PRD §5e, AC-e4). Under the locks of every affected contact it re-plans from the kept file
 * at the batch's import time. Any difference from the stored preview writes nothing to the ledger, re-previews the file
 * at `at` as a new batch, marks the old one stale and returns LEDGER_CHANGED. Otherwise one transaction creates the
 * noted contacts, appends the stored drafts with recorded_at = `at` (D-074), stores one evidence snapshot per appended
 * row, and drops the file.
 */
export async function commitImport(ctx: Ctx, batchId: string, userId: string, at: string): Promise<CommitResult | CommitError> {
  return asValue<CommitResult | CommitError, string>(() =>
    withOrg(ctx, async (tx) => {
      const { orgId } = ctx;
      // two commits of one batch serialise on the batch row; the second then sees it committed (D-085)
      await tx.$queryRaw`SELECT id FROM "ImportBatch" WHERE id = ${batchId}::uuid AND "orgId" = ${orgId}::uuid FOR UPDATE`;
      const batch = await tx.importBatch.findFirst({ where: { orgId, id: batchId } });
      if (!batch) return { ok: false as const, error: 'UNKNOWN_BATCH' };
      if (batch.status !== 'previewed' || batch.fileText === null) return { ok: false as const, error: 'BATCH_NOT_PREVIEWED' };
      const mapping = batch.mapping as unknown as ImportMapping;
      const stored = await tx.importRow.findMany({ where: { orgId, batchId }, orderBy: { rowNumber: 'asc' } });
      await lockContacts(tx, orgId, stored.flatMap((r) => (r.contactId ? [r.contactId] : [])));

      const p = await planForOrg(tx, orgId, { csv: batch.fileText, mapping, batchId, importTime: batch.importTime });
      const same =
        p.ok &&
        p.plan.ledger_fingerprint === batch.ledgerFingerprint &&
        p.plan.rows.length === stored.length &&
        p.plan.rows.every((r, i) => {
          const s = stored[i]!;
          return rowKey({ row: r.row, outcome: r.outcome, reason: r.reason ?? null, notes: r.notes, drafts: r.drafts }) ===
            rowKey({ row: s.rowNumber, outcome: s.outcome, reason: s.reason, notes: s.notes, drafts: draftsFromJson(s.drafts) });
        });
      if (!p.ok || !same) {
        const fresh = await storePreview(tx, orgId, { csv: batch.fileText, mapping, userId }, at);
        if (!fresh.ok) throw new Refusal(fresh.error);
        await tx.importBatch.update({ where: { id: batch.id }, data: { status: 'stale', fileText: null, supersededById: fresh.batchId } });
        return { ok: false as const, error: 'LEDGER_CHANGED' as const, newBatchId: fresh.batchId };
      }

      const parsed = parseCsv(batch.fileText);
      if (!parsed.ok) throw new Error('a previewed file no longer parses');
      const created = new Map<string, string>();
      for (const r of p.plan.rows) {
        if (!r.notes.includes('CONTACT_CREATED') || !r.identifier_hash || created.has(r.identifier_hash)) continue;
        const c = await createContactTx(tx, orgId, { identifiers: [identifierOf(r, parsed.header, mapping)] }, at);
        if (!c.ok) throw new Refusal(c.error);
        created.set(r.identifier_hash, c.contactId);
      }

      const perContact = new Map<string, { rows: PlannedRow[]; drafts: EventDraft[] }>();
      for (const r of p.plan.rows) {
        if (r.outcome !== 'APPEND' && r.outcome !== 'APPEND_NO_EFFECT') continue;
        const contactId = r.contact?.contact_id ?? created.get(r.identifier_hash!);
        if (!contactId) throw new Error(`row ${r.row}: no contact to append to`);
        const entry = perContact.get(contactId) ?? { rows: [], drafts: [] };
        entry.rows.push(r);
        entry.drafts.push(...r.drafts);
        perContact.set(contactId, entry);
      }
      let appended = 0;
      for (const [contactId, { rows, drafts }] of [...perContact].sort(([a], [b]) => (a < b ? -1 : 1))) {
        const r = await appendDraftsTx(tx, orgId, contactId, drafts, at);
        if (!r.ok) throw new Refusal(r.error);
        appended += r.events.length;
        await tx.evidenceSnapshot.createMany({
          data: rows.map((row) => ({
            orgId,
            contactId,
            evidenceRef: `import/${batchId}#row${row.row}`,
            body: { batch_id: batchId, row: row.row, outcome: row.outcome, notes: row.notes },
          })),
        });
      }
      for (const [hash, contactId] of created) await tx.importRow.updateMany({ where: { orgId, batchId, identifierHash: hash }, data: { contactId } });
      await tx.importBatch.update({ where: { id: batch.id }, data: { status: 'committed', fileText: null } });
      return { ok: true as const, appended, created: created.size };
    }),
  );
}

/** Drops a previewed file without writing anything to the ledger (D-066). */
export async function discardImport(ctx: Ctx, batchId: string): Promise<{ ok: true } | Fail<'UNKNOWN_BATCH' | 'BATCH_NOT_PREVIEWED'>> {
  return withOrg(ctx, async (tx) => {
    const batch = await tx.importBatch.findFirst({ where: { orgId: ctx.orgId, id: batchId }, select: { id: true, status: true } });
    if (!batch) return { ok: false as const, error: 'UNKNOWN_BATCH' as const };
    if (batch.status !== 'previewed') return { ok: false as const, error: 'BATCH_NOT_PREVIEWED' as const };
    await tx.importBatch.update({ where: { id: batch.id }, data: { status: 'discarded', fileText: null } });
    return { ok: true as const };
  });
}

/** Cron: expires previews whose import time is more than `preview_ttl_seconds` before `at`, dropping their files. */
export async function sweepImportPreviews(at: string, ttlSeconds: number = OPTBOOK.importPolicy.preview_ttl_seconds): Promise<{ expired: number }> {
  const cutoff = addSeconds(at, -ttlSeconds);
  let expired = 0;
  for (const orgId of await listOrgIds()) {
    expired += await withOrg({ orgId }, async (tx) =>
      (await tx.importBatch.updateMany({ where: { orgId, status: 'previewed', importTime: { lt: cutoff } }, data: { status: 'expired', fileText: null } })).count,
    );
  }
  return { expired };
}
