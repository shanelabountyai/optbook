// Public sign-up (work item 3b.8, D-136, D-097, D-152, D-153). A person submits channel, address or number and a
// topic; a PendingSignup row holds the identifier until an admin issues its confirm link (D-137, shown once, stored
// nowhere) and the link is used, or the row expires. No consent event exists until the link confirms. The proof of
// control is simulated: every "send" is an audit row, and the admin passes the link on (D-155). **[legal review]** (LR-7)
import { randomUUID } from 'node:crypto';
import { audit } from '@/core/audit';
import { withOrg, type Tx } from '@/core/db/rls';
import { knownAt, replay, suppressionInForce } from '@/lib/consent/ledger';
import type { EventDraft, TokenPayload } from '@/lib/consent/schema';
import { addSeconds, toEpoch } from '@/lib/consent/time';
import { lifetimeFor, verifyToken } from '@/lib/consent/tokens';
import { OPTBOOK } from './config';
import { createContactTx, normalizeAll } from './contacts';
import { resubscribeTx } from './erasure';
import { appendDraftsTx, asValue, loadEvents, Refusal, type Ctx, type Fail } from './ledger';
import { linkUrl, signFor } from './links';
import { lockContacts } from './lock';
import { listOrgIds, orgExists } from './orgs';
import { tokenKeys, unverifiedOrg, UUID, type Neutral } from './public';
import { matchingTombstones } from './tombstones';

const NEUTRAL: Neutral = { kind: 'neutral' };
export type SignupError = 'UNKNOWN_CHANNEL' | 'BAD_IDENTIFIER' | 'UNKNOWN_PURPOSE' | 'PURPOSE_NOT_CONSENTABLE';

/**
 * Stores a pending sign-up. Marketing purposes only; the identifier is normalised as `createContact` does. The result
 * is the same whether the identifier is unknown, on a contact, or tombstoned: the caller learns nothing.
 */
export async function createSignup(ctx: Ctx, args: { channel: string; identifier: string; purpose: string }, at: string): Promise<{ ok: true } | Fail<SignupError>> {
  const cls = OPTBOOK.config.catalog.purposes[args.purpose]?.class;
  if (!cls) return { ok: false, error: 'UNKNOWN_PURPOSE' };
  if (cls !== 'marketing') return { ok: false, error: 'PURPOSE_NOT_CONSENTABLE' };
  const n = normalizeAll([{ channel: args.channel, raw: args.identifier }]);
  if (!n.ok) return n;
  const expiresAt = addSeconds(at, lifetimeFor('confirm', OPTBOOK.tokenPolicy));
  const key = { orgId: ctx.orgId, channel: args.channel, purpose: args.purpose, identifier: n.value[0]!.value };
  // One pending row per (org, channel, identifier, purpose): a repeat only extends it, so repeats cannot pile up.
  await withOrg(ctx, async (tx) => {
    await lockContacts(tx, ctx.orgId, [identifierLock(args.channel, key.identifier)]);
    const repeat = await tx.pendingSignup.updateMany({ where: { ...key, status: 'pending' }, data: { expiresAt } });
    if (!repeat.count) await tx.pendingSignup.create({ data: { ...key, status: 'pending', createdAt: at, expiresAt } });
  });
  return { ok: true };
}

/** The advisory-lock key for one identifier: serialises sign-ups and confirmations of the same address or number. */
const identifierLock = (channel: string, value: string) => `id:${channel}:${value}`;

/** The most rows the admin list shows at once (oldest first). */
export const SIGNUP_LIST_LIMIT = 200;

/** A pending, unexpired row, or null. */
async function pendingRow(tx: Tx, orgId: string, id: string, at: string) {
  if (!UUID.test(id)) return null;
  const row = await tx.pendingSignup.findFirst({ where: { orgId, id, status: 'pending' } });
  return row && row.identifier !== null && toEpoch(row.expiresAt) > toEpoch(at) ? { ...row, identifier: row.identifier } : null;
}

/** For the admin action's row check (INV-02 to INV-04): the row exists in this org. */
export async function signupInOrg(ctx: Ctx, id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  return (await withOrg(ctx, (tx) => tx.pendingSignup.count({ where: { orgId: ctx.orgId, id } }), { atomic: false })) > 0;
}

/** The live contact holding the identifier on the channel, with its state known at `at`, or null. */
async function holder(tx: Tx, orgId: string, channel: string, value: string, at: string) {
  const id = await tx.contactIdentifier.findFirst({ where: { orgId, channel, value }, select: { contactId: true } });
  if (!id) return null;
  return { contactId: id.contactId, state: replay(knownAt(await loadEvents(tx, orgId, id.contactId), at)) };
}

export type IssueSignupError = 'UNKNOWN_SIGNUP' | 'SIGNUP_SUPPRESSED';

/**
 * An admin issues the confirm link for a pending sign-up (D-137): `cid` is the row's id, `ch` its channel. Refused
 * (SIGNUP_SUPPRESSED, shown to the admin only) when a live contact holding the identifier has a complaint or hard-bounce
 * suppression on the channel, or an open erasure. A tombstoned identifier with no live contact is not refused: a
 * tombstone can only be lifted if the person can be reached (D-152). **[legal review]** No SendLog row: SendLog
 * needs a contact (D-159); the mock send is the `optbook.send.mock` audit row.
 */
export async function issueSignupLink(ctx: Ctx, signupId: string, userId: string, at: string): Promise<{ ok: true; url: string } | Fail<IssueSignupError>> {
  return withOrg(ctx, async (tx) => {
    const { orgId } = ctx;
    const row = await pendingRow(tx, orgId, signupId, at);
    if (!row) return { ok: false as const, error: 'UNKNOWN_SIGNUP' as const };
    const h = await holder(tx, orgId, row.channel, row.identifier, at);
    if (h) {
      const s = h.state;
      const erasing = s.erasure.requested !== null && s.erasure.completed === null;
      if (erasing || suppressionInForce(s, row.channel, 'complaint') || suppressionInForce(s, row.channel, 'hard_bounce')) {
        return { ok: false as const, error: 'SIGNUP_SUPPRESSED' as const };
      }
    }
    const token = signFor(orgId, { contactId: row.id, scope: 'confirm', channel: row.channel, purpose: row.purpose, messageId: randomUUID() }, at);
    const target = { targetType: 'pending_signup', targetId: row.id };
    await audit({ orgId, userId }, 'optbook.send.mock', { ...target, data: { channel: row.channel, purpose: 'transactional', confirms: row.purpose, signup: true } }, tx);
    await audit({ orgId, userId }, 'optbook.link.issued', { ...target, data: { scope: 'confirm', channel: row.channel, purpose: row.purpose } }, tx);
    return { ok: true as const, url: linkUrl('confirm', token) };
  });
}

/** A verified confirm token whose `cid` names a pending, unexpired sign-up on the token's channel, or neutral. */
export async function resolveSignupToken(
  token: string,
  at: string,
  opts: { confirmed?: boolean } = {},
): Promise<Neutral | { kind: 'signup'; ctx: Ctx; payload: TokenPayload; channel: string; purpose: string }> {
  if (typeof token !== 'string' || token.length > 2048) return NEUTRAL;
  const org = unverifiedOrg(token);
  if (!org || !UUID.test(org) || !(await orgExists(org))) return NEUTRAL;
  const v = verifyToken(token, tokenKeys(org), at);
  const p = v.payload;
  if (!p || p.org !== org || p.scope !== 'confirm' || !v.allows.includes('confirm')) return NEUTRAL;
  const ctx = { orgId: org };
  // `confirmed`: the "done" page after this token confirmed its row, which is no longer pending.
  const row = await withOrg(
    ctx,
    async (tx) => (await pendingRow(tx, org, p.cid, at)) ?? (opts.confirmed && UUID.test(p.cid) ? tx.pendingSignup.findFirst({ where: { orgId: org, id: p.cid, status: 'confirmed', confirmedAt: { gte: addSeconds('1970-01-01T00:00:00Z', p.iat) } } }) : null),
    { atomic: false },
  );
  if (!row || row.channel !== p.ch) return NEUTRAL;
  return { kind: 'signup', ctx, payload: p, channel: row.channel, purpose: row.purpose };
}

export type SignupConfirmed = { ok: true; contactId: string; branch: 'resubscribed' | 'existing' | 'created' };

/**
 * The sign-up's confirm link (D-097). One transaction under a lock on the row: an open erasure on a live contact holding
 * the identifier answers neutral and appends nothing (D-153); a tombstone match lifts it through `resubscribeTx` with
 * `verifiedChannel = token.ch`; a live contact gets an own OPT_IN and OPT_IN_CONFIRM; otherwise a new contact gets
 * them. The identifier is then nulled and the row marked confirmed.
 */
export async function confirmSignup(token: string, at: string): Promise<SignupConfirmed | Neutral> {
  const r = await resolveSignupToken(token, at);
  if (r.kind !== 'signup') return NEUTRAL;
  const p = r.payload;
  const evidenceRef = `token/confirm/${p.mid}/${p.iat}`;
  const res = await asValue<SignupConfirmed | Neutral, string>(() =>
    withOrg(r.ctx, async (tx) => {
      const { orgId } = r.ctx;
      await lockContacts(tx, orgId, [p.cid]);
      const row = await pendingRow(tx, orgId, p.cid, at); // confirmed or expired since resolving
      if (!row || row.channel !== p.ch) return NEUTRAL;
      const ids = [{ channel: row.channel, value: row.identifier }];
      // Lock the identifier, then the holder's contact, and only then read its state: an erasure request takes the
      // contact lock, so one committed before this point is seen and one after it waits (review should-fix 1).
      await lockContacts(tx, orgId, [identifierLock(row.channel, row.identifier)]);
      const found = await holder(tx, orgId, row.channel, row.identifier, at);
      if (found) await lockContacts(tx, orgId, [found.contactId]);
      const h = found && (await holder(tx, orgId, row.channel, row.identifier, at));
      let out: SignupConfirmed;
      if (h && h.state.erasure.requested !== null && h.state.erasure.completed === null) return NEUTRAL;
      if (!h && (await matchingTombstones(tx, orgId, ids)).length) {
        const x = await resubscribeTx(tx, orgId, { channel: row.channel, identifier: row.identifier, purpose: row.purpose, evidenceRef, verifiedChannel: p.ch }, at);
        out = { ok: true, contactId: x.contactId, branch: 'resubscribed' };
      } else {
        let contactId = h?.contactId;
        if (!contactId) {
          const c = await createContactTx(tx, orgId, { identifiers: ids }, at);
          if (!c.ok) throw new Refusal(c.error);
          contactId = c.contactId;
        }
        await lockContacts(tx, orgId, [contactId]);
        const base = { channel: row.channel, purpose: row.purpose, occurred_at: at, recorded_at: at, source: 'signup', evidence_ref: evidenceRef, actor: { kind: 'contact' as const } };
        const drafts: EventDraft[] = [
          { ...base, type: 'OPT_IN', method: 'form', verified_channel: null },
          { ...base, type: 'OPT_IN_CONFIRM', method: 'double_opt_in_confirm', verified_channel: p.ch },
        ];
        const a = await appendDraftsTx(tx, orgId, contactId, drafts, at);
        if (!a.ok) throw new Refusal(a.error);
        out = { ok: true, contactId, branch: h ? 'existing' : 'created' };
      }
      const done = await tx.pendingSignup.updateMany({ where: { orgId, id: row.id, status: 'pending' }, data: { status: 'confirmed', identifier: null, confirmedAt: at, contactId: out.contactId } });
      if (!done.count) throw new Refusal('NOT_PENDING'); // expired by the cron meanwhile: roll everything back
      return out;
    }),
  );
  return 'kind' in res || res.ok ? res : NEUTRAL;
}

/** Nulls the identifier of every pending sign-up past its `expiresAt` (cron). */
export async function expireSignups(at: string): Promise<{ expired: number }> {
  let expired = 0;
  for (const orgId of await listOrgIds()) {
    expired += await withOrg({ orgId }, async (tx) => (await tx.pendingSignup.updateMany({ where: { orgId, status: 'pending', expiresAt: { lte: at } }, data: { status: 'expired', identifier: null } })).count);
  }
  return { expired };
}

/** The admin list (D-137): pending rows with a masked identifier, oldest first. */
export async function pendingSignups(ctx: Ctx, at: string) {
  const rows = await withOrg(ctx, (tx) => tx.pendingSignup.findMany({ where: { orgId: ctx.orgId, status: 'pending', expiresAt: { gt: at } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: SIGNUP_LIST_LIMIT }), { atomic: false });
  return rows.map((r) => ({ id: r.id, channel: r.channel, purpose: r.purpose, masked: maskIdentifier(r.identifier ?? ''), createdAt: r.createdAt, ageSeconds: toEpoch(at) - toEpoch(r.createdAt) }));
}

/** `a…@example.com`, `…0177`: enough for an admin to tell rows apart, not the address. */
export function maskIdentifier(v: string): string {
  const at = v.indexOf('@');
  if (at > 0) return `${v[0]}…${v.slice(at)}`;
  return `…${v.slice(-4)}`;
}
