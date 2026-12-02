// The one tombstone lookup (work item 2.4), used by createContact, sendMessage and previewImport. It hashes with
// every `kid` an active tombstone in the org carries, not only the current one, so changing keys.json cannot
// un-suppress anyone (D-058). A tombstone written for the same contact is not a match (D-031): a contact's own open
// erasure is reported by ERASURE_IN_PROGRESS only.
import type { Tx } from '@/core/db/rls';
import { identifierHash } from '@/lib/consent/identity';
import { orgKey } from './keys';

export type Identifier = { channel: string; value: string }; // value is normalized

export type ActiveTombstone = { id: string; hash: string; channel: string; kid: string; contactId: string };

export async function activeTombstones(tx: Tx, orgId: string): Promise<ActiveTombstone[]> {
  const rows = await tx.tombstone.findMany({
    where: { orgId, status: 'active' },
    select: { id: true, hash: true, channel: true, kid: true, request: { select: { contactId: true } } },
    orderBy: { id: 'asc' },
  });
  return rows.map((r) => ({ id: r.id, hash: r.hash, channel: r.channel, kid: r.kid, contactId: r.request.contactId }));
}

/** The active tombstones that match any of `identifiers`, under any kid they carry, excluding the contact's own. */
export async function matchingTombstones(tx: Tx, orgId: string, identifiers: readonly Identifier[], excludeContactId?: string): Promise<ActiveTombstone[]> {
  if (!identifiers.length) return [];
  const active = (await activeTombstones(tx, orgId)).filter((t) => t.contactId !== excludeContactId);
  const kids = [...new Set(active.map((t) => t.kid))].sort();
  const wanted = new Set<string>();
  for (const kid of kids) {
    const key = orgKey(orgId, 'tombstone', kid);
    for (const id of identifiers) wanted.add(`${kid}|${id.channel}|${identifierHash(key, id.channel, id.value)}`);
  }
  return active.filter((t) => wanted.has(`${t.kid}|${t.channel}|${t.hash}`));
}

/** The hashes of the active tombstones in the org under one kid (for previewImport, which plans with one key). */
export async function activeTombstoneHashes(tx: Tx, orgId: string, kid: string): Promise<Set<string>> {
  return new Set((await activeTombstones(tx, orgId)).filter((t) => t.kid === kid).map((t) => t.hash));
}

/** `tombstone_match` for a decision (D-031): the contact's identifiers match a tombstone written for another contact. */
export async function tombstoneMatch(tx: Tx, orgId: string, contactId: string): Promise<boolean> {
  const identifiers = await tx.contactIdentifier.findMany({ where: { orgId, contactId }, select: { channel: true, value: true } });
  return (await matchingTombstones(tx, orgId, identifiers, contactId)).length > 0;
}
