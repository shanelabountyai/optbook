// Stored proof (work item 2.8, PRD §5f): recompute a stored decision from its stored inputs and the ledger.
import { withOrg } from '@/core/db/rls';
import { verifyProof } from '@/lib/consent/audit';
import { OPTBOOK } from './config';
import { loadEvents, type Ctx, type Fail } from './ledger';
import { proofFromRow } from './repo';

export type Verification = { ok: true; result: 'MATCH' } | { ok: true; result: 'MISMATCH'; fields: string[] };

export async function verifyStoredDecision(ctx: Ctx, decisionId: string): Promise<Verification | Fail<'UNKNOWN_DECISION'>> {
  return withOrg(ctx, async (tx) => {
    const row = await tx.decisionRecord.findFirst({ where: { orgId: ctx.orgId, id: decisionId } });
    if (!row) return { ok: false as const, error: 'UNKNOWN_DECISION' as const };
    const r = verifyProof(proofFromRow(row), await loadEvents(tx, ctx.orgId, row.contactId), OPTBOOK.config);
    return r === 'MATCH' ? { ok: true as const, result: 'MATCH' as const } : { ok: true as const, result: 'MISMATCH' as const, fields: r.mismatch };
  });
}
