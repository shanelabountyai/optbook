// Held import rows (work item 3.4, PRD §5e rule 14, D-096): a person approves (with a note as evidence) or declines a
// HOLD_REVIEW row of a committed batch. Approve appends the row's held drafts with a user actor and one evidence
// snapshot; decline appends nothing. Either sets the row's four resolution columns, once.
import { withOrg } from '@/core/db/rls';
import { audit } from '@/core/audit';
import { knownAt, replay } from '@/lib/consent/ledger';
import type { EventDraft } from '@/lib/consent/schema';
import { appendDraftsTx, asValue, contactExists, loadEvents, Refusal, type Ctx, type Fail } from './ledger';
import { lockContacts } from './lock';
import { draftsFromJson } from './repo';

export type HoldError =
  | 'UNKNOWN_ROW'
  | 'NOT_HELD'
  | 'ALREADY_RESOLVED'
  | 'BATCH_NOT_COMMITTED'
  | 'MISSING_EVIDENCE'
  | 'CONTACT_ERASED'
  | 'ERASURE_IN_PROGRESS'
  | 'UNKNOWN_CONTACT';

export type HoldResult = { ok: true; appended: number; resolution: 'approved' | 'declined' };

export async function resolveHeldRow(
  ctx: Ctx,
  args: { rowId: string; decision: 'approve' | 'decline'; note?: string },
  userId: string,
  at: string,
): Promise<HoldResult | Fail<HoldError | string>> {
  const note = args.note?.trim() ?? '';
  return asValue<HoldResult, HoldError | string>(() =>
    withOrg(ctx, async (tx) => {
      const { orgId } = ctx;
      // two resolutions of one row serialise on the row; the second sees it resolved
      await tx.$queryRaw`SELECT id FROM "ImportRow" WHERE id = ${args.rowId}::uuid AND "orgId" = ${orgId}::uuid FOR UPDATE`;
      const row = await tx.importRow.findFirst({ where: { orgId, id: args.rowId }, include: { batch: { select: { id: true, status: true } } } });
      if (!row) throw new Refusal('UNKNOWN_ROW');
      if (row.batch.status !== 'committed') throw new Refusal('BATCH_NOT_COMMITTED');
      if (row.outcome !== 'HOLD_REVIEW') throw new Refusal('NOT_HELD');
      if (row.resolution !== null) throw new Refusal('ALREADY_RESOLVED');
      const ref = `hold/${row.id}`;
      let appended = 0;
      if (args.decision === 'approve') {
        if (!note) throw new Refusal('MISSING_EVIDENCE');
        if (!row.contactId) throw new Refusal('UNKNOWN_CONTACT');
        await lockContacts(tx, orgId, [row.contactId]);
        const events = await loadEvents(tx, orgId, row.contactId);
        if (!(await contactExists(tx, orgId, row.contactId))) throw new Refusal(events.some((e) => e.type === 'ERASURE_COMPLETED') ? 'CONTACT_ERASED' : 'UNKNOWN_CONTACT');
        const s = replay(knownAt(events, at));
        if (s.erasure.requested && !s.erasure.completed) throw new Refusal('ERASURE_IN_PROGRESS'); // D-107, LR-14
        const drafts: EventDraft[] = draftsFromJson(row.heldDrafts).map((d) => ({ ...d, actor: { kind: 'user', id: userId }, evidence_ref: ref }));
        const r = await appendDraftsTx(tx, orgId, row.contactId, drafts, at, {
          evidence: { evidenceRef: ref, body: { batch_id: row.batch.id, row: row.rowNumber, user_id: userId, note } },
        });
        if (!r.ok) throw new Refusal(r.error);
        appended = r.events.length;
      }
      const resolution = args.decision === 'approve' ? ('approved' as const) : ('declined' as const);
      await tx.importRow.update({
        where: { id: row.id },
        data: { resolution, resolvedById: userId, resolvedAt: at, resolutionEvidenceRef: resolution === 'approved' ? ref : null },
      });
      await audit({ orgId, userId }, 'optbook.hold.resolved', { targetType: 'importRow', targetId: row.id, data: { resolution, appended } }, tx);
      return { ok: true as const, appended, resolution };
    }),
  );
}
