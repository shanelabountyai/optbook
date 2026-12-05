import { notFound } from 'next/navigation';
import { requireOrg } from '@/core/authz/guards';
import { batchCsv, importBatchPage } from '@/lib/optbook/views';

export const dynamic = 'force-dynamic';

// AC-e6, D-105: the batch's rows as CSV: row number, outcome, reason, notes and planned events, never a cell.
export async function GET(_req: Request, { params }: { params: Promise<{ org: string; id: string }> }) {
  const ctx = await requireOrg((await params).org);
  const page = await importBatchPage(ctx, (await params).id);
  if (!page) notFound();
  return new Response(batchCsv(page.rows), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="import-${page.batch.id}.csv"`, 'Cache-Control': 'no-store' },
  });
}
