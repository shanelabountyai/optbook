// The one read of Org outside withOrg (D-057): the cron jobs list org ids here, then do each org's work inside
// withOrg. Org has no orgId column, so it has no RLS policy. This is the only file under src/lib/optbook/ that imports
// the plain db client.
import { db } from '@/core/db';

export async function listOrgIds(): Promise<string[]> {
  return (await db.org.findMany({ select: { id: true }, orderBy: { id: 'asc' } })).map((o) => o.id);
}
