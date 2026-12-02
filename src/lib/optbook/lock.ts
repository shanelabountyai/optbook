// Writes for one contact are serialised with a transaction-scoped advisory lock (D-063), taken in sorted order when
// several contacts are involved. The lock dies with the transaction.
import type { Tx } from '@/core/db/rls';

export async function lockContacts(tx: Tx, orgId: string, contactIds: readonly string[]): Promise<void> {
  for (const id of [...new Set(contactIds)].sort()) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`optbook:${orgId}:${id}`}, 0))`;
  }
}
