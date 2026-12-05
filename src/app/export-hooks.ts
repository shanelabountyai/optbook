import { moduleExportTables } from '@/app/modules';
import type { ExportTable } from '@/core/tenancy/export';

// Clone-owned (v1.6.0), like org-hooks.ts: which tables a data export holds beyond the template's core ones
// (addendum §5). Add one entry per org-owned table, selecting only columns that are safe to hand over: never a
// sealed column, token hash or recovery code (INV-34 scans the output). Every query runs inside withOrg.
//   { name: 'Booking', rows: (tx, orgId) => tx.booking.findMany({ where: { orgId }, select: { id: true, startsAt: true } }) },
//
// optbook (D-069): an export carries no address, number or name. ContactIdentifier.value, Contact.displayName,
// ImportBatch.fileText, ErasureTask.payload and EvidenceSnapshot.body are never selected; neither are the two 64-hex
// fingerprints (DecisionRecord.fingerprint, ImportBatch.ledgerFingerprint) nor ImportRow.identifierHash.
export const exportTables: readonly ExportTable[] = [
  ...moduleExportTables,
  { name: 'Contact', rows: (tx, orgId) => tx.contact.findMany({ where: { orgId }, orderBy: { id: 'asc' }, select: { id: true, createdAt: true } }) },
  {
    name: 'ContactIdentifier',
    rows: (tx, orgId) => tx.contactIdentifier.findMany({ where: { orgId }, orderBy: { id: 'asc' }, select: { id: true, contactId: true, channel: true } }),
  },
  {
    name: 'ConsentEvent',
    rows: (tx, orgId) =>
      tx.consentEvent.findMany({
        where: { orgId },
        orderBy: { id: 'asc' },
        select: {
          eventId: true,
          contactId: true,
          type: true,
          channel: true,
          purpose: true,
          occurredAt: true,
          recordedAt: true,
          source: true,
          method: true,
          evidenceRef: true,
          actorKind: true,
          actorId: true,
          verifiedChannel: true,
          kind: true,
          choice: true,
          fact: true,
          value: true,
        },
      }),
  },
  {
    name: 'DecisionRecord', // never fingerprint
    rows: (tx, orgId) =>
      tx.decisionRecord.findMany({
        where: { orgId },
        orderBy: { id: 'asc' },
        select: { id: true, contactId: true, at: true, inputs: true, outcome: true, reasons: true, ruleSetId: true, ruleSetVersion: true, basis: true },
      }),
  },
  {
    name: 'SendLog',
    rows: (tx, orgId) =>
      tx.sendLog.findMany({
        where: { orgId },
        orderBy: { id: 'asc' },
        select: { id: true, contactId: true, channel: true, purpose: true, sentAt: true, decisionId: true, messageId: true, adapter: true },
      }),
  },
  {
    name: 'EvidenceSnapshot', // never body
    rows: (tx, orgId) => tx.evidenceSnapshot.findMany({ where: { orgId }, orderBy: { id: 'asc' }, select: { id: true, contactId: true, evidenceRef: true, createdAt: true } }),
  },
  {
    name: 'ErasureRequest',
    rows: (tx, orgId) =>
      tx.erasureRequest.findMany({
        where: { orgId },
        orderBy: { id: 'asc' },
        select: { id: true, contactId: true, requestedAt: true, dueAt: true, ruleSetId: true, ruleSetVersion: true, completedAt: true },
      }),
  },
  {
    name: 'ErasureTask', // never payload
    rows: (tx, orgId) =>
      tx.erasureTask.findMany({
        where: { orgId },
        orderBy: { id: 'asc' },
        select: { id: true, requestId: true, system: true, state: true, attempts: true, requeues: true, lastAttemptAt: true, nextAttemptAt: true, ackedAt: true },
      }),
  },
  {
    name: 'ImportBatch', // never fileText or ledgerFingerprint
    rows: (tx, orgId) =>
      tx.importBatch.findMany({
        where: { orgId },
        orderBy: { id: 'asc' },
        select: { id: true, sourceLabel: true, mapping: true, importTime: true, status: true, summary: true, supersededById: true, createdById: true, createdAt: true },
      }),
  },
  {
    name: 'ImportRow', // never identifierHash
    rows: (tx, orgId) =>
      tx.importRow.findMany({
        where: { orgId },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          batchId: true,
          rowNumber: true,
          outcome: true,
          reason: true,
          notes: true,
          drafts: true,
          heldDrafts: true,
          contactId: true,
          resolution: true,
          resolvedById: true,
          resolvedAt: true,
          resolutionEvidenceRef: true,
        },
      }),
  },
  {
    name: 'PendingSignup', // never identifier (held only while pending, D-136)
    rows: (tx, orgId) =>
      tx.pendingSignup.findMany({
        where: { orgId },
        orderBy: { id: 'asc' },
        select: { id: true, channel: true, purpose: true, status: true, createdAt: true, expiresAt: true, confirmedAt: true, contactId: true },
      }),
  },
];

// An org-owned table left out on purpose, with the reason. INV-34 fails on any model with an orgId column that is in
// neither list, so a new table cannot silently drop out of every export.
export const exportSkipped: Readonly<Record<string, string>> = {
  Tombstone: "a keyed hash derived from an erased person's identifier; useless without the key, which is never exported (D-069)",
};
