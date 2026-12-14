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

/** The org id for a public sign-up URL's slug, or null (Phase 3b, `/j/[org]`). */
export async function orgIdBySlug(slug: string): Promise<string | null> {
  if (typeof slug !== 'string' || slug.length > 100) return null;
  return (await db.org.findUnique({ where: { slug }, select: { id: true } }))?.id ?? null;
}

/** The org's display name for the public pages (PRD F), or null. Reads Org only, as the functions above do. */
export async function orgName(orgId: string): Promise<string | null> {
  return (await db.org.findUnique({ where: { id: orgId }, select: { name: true } }))?.name ?? null;
}
