'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { orgAudit } from '@/lib/optbook/ledger';
import { orgAction, ref } from '@/core/authz/action';
import { ownBatch, ownRow } from '@/app/_optbook/guards';
import { toEpoch } from '@/lib/consent/time';
import { nowTs } from '@/lib/optbook/clock';
import { OPTBOOK } from '@/lib/optbook/config';
import { resolveHeldRow } from '@/lib/optbook/holds';
import { commitImport, discardImport } from '@/lib/optbook/import';

// Commit, discard and held-row resolution on one batch (work item 3.8, PRD §5e, AC-e6, rule 14, D-096, D-098).
// A row or batch from another org is notFound() before any other answer.

export const commitBatch = orgAction('org.update', z.object({ batchId: ref('importBatch') }), async (ctx, i) => {
  const b = await ownBatch(ctx, i.batchId);
  const at = nowTs();
  if (b.status === 'previewed' && toEpoch(at) > toEpoch(b.importTime) + OPTBOOK.importPolicy.preview_ttl_seconds) {
    return { error: 'PREVIEW_EXPIRED: this preview is too old to commit. Upload the file again to preview it afresh.' };
  }
  const r = await commitImport(ctx, i.batchId, ctx.userId, at);
  if (!r.ok) {
    if (r.error === 'LEDGER_CHANGED' && 'newBatchId' in r) return { error: `The ledger changed since this preview, so nothing was committed. A fresh preview was made: batch ${r.newBatchId}.` };
    return { error: r.error === 'BATCH_NOT_PREVIEWED' ? 'This batch is not a preview any more.' : `Refused: ${r.error}` };
  }
  await orgAudit(ctx, 'optbook.import.committed', { targetType: 'importBatch', targetId: i.batchId, data: { appended: r.appended, created: r.created } });
  redirect(`/o/${ctx.slug}/imports/${i.batchId}`);
});

export const discardBatch = orgAction('org.update', z.object({ batchId: ref('importBatch') }), async (ctx, i) => {
  await ownBatch(ctx, i.batchId);
  const r = await discardImport(ctx, i.batchId);
  if (!r.ok) return { error: 'This batch is not a preview any more.' };
  await orgAudit(ctx, 'optbook.import.discarded', { targetType: 'importBatch', targetId: i.batchId });
  redirect(`/o/${ctx.slug}/imports/${i.batchId}`);
});

const HOLD_ERRORS: Record<string, string> = {
  NOT_HELD: 'That row is not held for review.',
  ALREADY_RESOLVED: 'That row has already been resolved.',
  BATCH_NOT_COMMITTED: 'Held rows are resolved after the batch is committed.',
  MISSING_EVIDENCE: 'An approval needs a note saying what evidence you checked.',
  CONTACT_ERASED: 'The contact has been erased since the import; nothing was written.',
  ERASURE_IN_PROGRESS: 'An erasure is open for this contact; nothing was written.',
};

export const resolveHold = orgAction(
  'org.update',
  z.object({ rowId: ref('importRow'), decision: z.enum(['approve', 'decline']), note: z.string().trim().max(500) }),
  async (ctx, i) => {
    const row = await ownRow(ctx, i.rowId);
    const r = await resolveHeldRow(ctx, { rowId: i.rowId, decision: i.decision, note: i.note }, ctx.userId, nowTs());
    if (!r.ok) return { error: HOLD_ERRORS[r.error] ?? `Refused: ${r.error}` };
    redirect(`/o/${ctx.slug}/imports/${row.batchId}`);
  },
);
