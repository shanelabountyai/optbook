// Contacts and their identifiers (work item 2.5). The identifier is the only clear address or number optbook keeps,
// and only until erasure completes. A contact has no state column (L-3).
import { withOrg, type Tx } from '@/core/db/rls';
import { normalizeIdentifier } from '@/lib/consent/identity';
import { toEpoch } from '@/lib/consent/time';
import { OPTBOOK } from './config';
import { asValue, Refusal, type Ctx, type Fail } from './ledger';
import { matchingTombstones, type Identifier } from './tombstones';

export type CreateContactError = 'UNKNOWN_CHANNEL' | 'BAD_IDENTIFIER' | 'ERASED_IDENTIFIER' | 'IDENTIFIER_IN_USE';
export type RawIdentifier = { channel: string; raw: string };

/** Normalizes identifiers: an unknown channel, a bad value or two on one channel are refused. */
export function normalizeAll(identifiers: readonly RawIdentifier[]): { ok: true; value: Identifier[] } | Fail<'UNKNOWN_CHANNEL' | 'BAD_IDENTIFIER'> {
  const out: Identifier[] = [];
  for (const id of identifiers) {
    if (!OPTBOOK.config.catalog.channels.includes(id.channel)) return { ok: false, error: 'UNKNOWN_CHANNEL' };
    const n = normalizeIdentifier(id.channel, id.raw);
    if (!n.ok) return { ok: false, error: 'BAD_IDENTIFIER' };
    if (out.some((o) => o.channel === id.channel)) return { ok: false, error: 'BAD_IDENTIFIER' }; // one identifier per channel
    out.push({ channel: id.channel, value: n.value });
  }
  return { ok: true, value: out };
}

/**
 * Inside an open transaction: inserts a contact and its normalized identifiers. Refuses ERASED_IDENTIFIER when any
 * matches an active tombstone (D-068) unless `skipTombstoneCheck` (resubscribeAfterErasure lifts them first), and
 * IDENTIFIER_IN_USE when another contact in the org holds one.
 */
export async function createContactTx(
  tx: Tx,
  orgId: string,
  input: { displayName?: string; identifiers: readonly Identifier[] },
  at: string,
  opts: { skipTombstoneCheck?: boolean } = {},
): Promise<{ ok: true; contactId: string } | Fail<'ERASED_IDENTIFIER' | 'IDENTIFIER_IN_USE'>> {
  if (!opts.skipTombstoneCheck && (await matchingTombstones(tx, orgId, input.identifiers)).length) return { ok: false, error: 'ERASED_IDENTIFIER' };
  const taken = await tx.contactIdentifier.count({ where: { orgId, OR: input.identifiers.map((i) => ({ channel: i.channel, value: i.value })) } });
  if (input.identifiers.length && taken) return { ok: false, error: 'IDENTIFIER_IN_USE' };
  const contact = await tx.contact.create({
    data: { orgId, displayName: input.displayName ?? null, createdAt: new Date(toEpoch(at) * 1000) },
    select: { id: true },
  });
  if (input.identifiers.length) {
    await tx.contactIdentifier.createMany({ data: input.identifiers.map((i) => ({ orgId, contactId: contact.id, channel: i.channel, value: i.value })) });
  }
  return { ok: true, contactId: contact.id };
}

export async function createContact(
  ctx: Ctx,
  input: { displayName?: string; identifiers: readonly RawIdentifier[] },
  at: string,
): Promise<{ ok: true; contactId: string } | Fail<CreateContactError>> {
  const n = normalizeAll(input.identifiers);
  if (!n.ok) return n;
  return asValue<{ ok: true; contactId: string }, CreateContactError>(async () => {
    try {
      return await withOrg(ctx, async (tx) => {
        const r = await createContactTx(tx, ctx.orgId, { displayName: input.displayName, identifiers: n.value }, at);
        if (!r.ok) throw new Refusal(r.error);
        return r;
      });
    } catch (e) {
      // two creates racing on the same identifier: the unique index decides
      if ((e as { code?: string }).code === 'P2002') throw new Refusal('IDENTIFIER_IN_USE');
      throw e;
    }
  });
}
