// What an admin can record on a contact (work item 3.4, D-101): a global unsubscribe, a suppression, a hard-bounce
// clear (each with a typed note kept as evidence), and region and offset facts. No admin service writes an OPT_IN.
// Each write is one transaction under the contact lock and is audited with ids and codes only (D-103).
import { randomUUID } from 'node:crypto';
import { withOrg } from '@/core/db/rls';
import { audit } from '@/core/audit';
import type { EventDraft, SuppressionKind } from '@/lib/consent/schema';
import { appendDraftsTx, asValue, Refusal, type Ctx, type Evidence, type Fail } from './ledger';
import { lockContacts } from './lock';

export type RestrictiveKind = 'global_unsubscribe' | 'suppression_add' | 'suppression_clear';
export type AdminResult = { ok: true; appended: number };

const base = (userId: string, at: string) => ({
  occurred_at: at,
  recorded_at: at,
  source: 'admin',
  method: 'form' as const,
  actor: { kind: 'user' as const, id: userId },
  verified_channel: null,
});

async function write(ctx: Ctx, contactId: string, drafts: EventDraft[], userId: string, at: string, action: string, data: Record<string, string | number | null>, evidence?: Evidence) {
  return asValue<AdminResult, string>(() =>
    withOrg(ctx, async (tx) => {
      await lockContacts(tx, ctx.orgId, [contactId]);
      const r = await appendDraftsTx(tx, ctx.orgId, contactId, drafts, at, { evidence });
      if (!r.ok) throw new Refusal(r.error);
      if (r.events.length) await audit({ orgId: ctx.orgId, userId }, action, { targetType: 'contact', targetId: contactId, data: { ...data, events: r.events.length } }, tx);
      return { ok: true as const, appended: r.events.length };
    }),
  );
}

/**
 * A restrictive fact recorded by an admin (D-035, D-101). The event's evidence reference is `admin/<fresh uuid>` and
 * the typed note goes in an EvidenceSnapshot under it, so a reused ticket reference cannot collide (D-107, D-123).
 * A complaint clear is refused by the engine (COMPLAINT_NOT_CLEARABLE, D-028).
 */
export async function recordRestrictive(
  ctx: Ctx,
  args: { contactId: string; kind: RestrictiveKind; channel?: string; suppression?: SuppressionKind; note: string },
  userId: string,
  at: string,
): Promise<AdminResult | Fail<'MISSING_EVIDENCE' | string>> {
  const note = args.note.trim();
  if (!note) return { ok: false, error: 'MISSING_EVIDENCE' };
  const ref = `admin/${randomUUID()}`;
  const b = { ...base(userId, at), evidence_ref: ref, purpose: null };
  const draft: EventDraft =
    args.kind === 'global_unsubscribe'
      ? { ...b, type: 'GLOBAL_UNSUBSCRIBE', channel: null }
      : { ...b, type: args.kind === 'suppression_add' ? 'SUPPRESSION_ADD' : 'SUPPRESSION_CLEAR', channel: args.channel ?? null, kind: args.suppression ?? null };
  return write(ctx, args.contactId, [draft], userId, at, 'optbook.event.recorded', { type: draft.type, channel: draft.channel, kind: draft.kind ?? null }, {
    evidenceRef: ref,
    body: { kind: args.kind, user_id: userId, note },
  });
}

/** Region and UTC-offset facts (FACT_SET, actor user, method form, source admin). An offset outside -720..840 is refused by the engine. */
export async function setFacts(ctx: Ctx, args: { contactId: string; region?: string; utcOffsetMinutes?: number }, userId: string, at: string): Promise<AdminResult | Fail<string>> {
  const drafts: EventDraft[] = [];
  const b = { ...base(userId, at), evidence_ref: null, channel: null, purpose: null };
  if (args.region !== undefined) drafts.push({ ...b, type: 'FACT_SET', fact: 'region', value: args.region });
  if (args.utcOffsetMinutes !== undefined) drafts.push({ ...b, type: 'FACT_SET', fact: 'utc_offset_minutes', value: args.utcOffsetMinutes });
  if (!drafts.length) return { ok: true, appended: 0 };
  return write(ctx, args.contactId, drafts, userId, at, 'optbook.event.recorded', { type: 'FACT_SET', channel: null, kind: null });
}
