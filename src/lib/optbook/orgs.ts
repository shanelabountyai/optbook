// The reads of Org outside withOrg (D-057): the cron jobs list org ids here, then do each org's work inside withOrg;
// the public routes check that a token's org exists before deriving its key (work item 3.1). Org has no orgId column,
// so it has no RLS policy. This is the only file under src/lib/optbook/ that imports the plain db client.
import { db } from '@/core/db';

export async function listOrgIds(): Promise<string[]> {
  return (await db.org.findMany({ select: { id: true }, orderBy: { id: 'asc' } })).map((o) => o.id);
}

/** True when an org with this id exists. The caller has already checked that `orgId` is uuid-shaped. */
export async function orgExists(orgId: string): Promise<boolean> {
  return (await db.org.count({ where: { id: orgId } })) > 0;
}
