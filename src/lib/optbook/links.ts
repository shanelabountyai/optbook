// How a link reaches a person while every adapter is a mock (work item 3.5, D-093, D-104): an admin issues a
// preferences, unsubscribe or confirm link, or requests a confirmation (a transactional mock send decided like any
// other). The URL is returned to the caller once and stored nowhere; the issue is audited with ids only (D-103).
import { randomUUID } from 'node:crypto';
import { withOrg } from '@/core/db/rls';
import { audit } from '@/core/audit';
import { env } from '@/core/env';
import type { Decision } from '@/lib/consent/decide';
import { factValue, knownAt, pairStatus, replay } from '@/lib/consent/ledger';
import { selectRuleSet } from '@/lib/consent/ruleset';
import { type TokenPayload, type TokenScope } from '@/lib/consent/schema';
import { issueToken, lifetimeFor } from '@/lib/consent/tokens';
import { toEpoch } from '@/lib/consent/time';
import { OPTBOOK } from './config';
import { orgKey } from './keys';
import { contactExists, loadEvents, orgAudit, timeOf, type Ctx, type Fail, type When } from './ledger';
import { sendMessage, type SendError } from './send';

export type LinkError = 'UNKNOWN_CONTACT' | 'UNKNOWN_CHANNEL' | 'NO_IDENTIFIER' | 'UNKNOWN_PURPOSE' | 'PURPOSE_NOT_CONSENTABLE' | 'PURPOSE_REQUIRED';

const PATH: Record<TokenScope, string> = { preferences: 'p', unsubscribe: 'u', confirm: 'c' };

/** The public URL for a token. Never stored, never logged. */
export function linkUrl(scope: TokenScope, token: string): string {
  return `${env.APP_URL.replace(/\/$/, '')}/${PATH[scope]}/${token}`;
}

function purposeError(purpose: string | null | undefined, scope: TokenScope): LinkError | null {
  if (purpose == null || purpose === '') return scope === 'confirm' ? 'PURPOSE_REQUIRED' : null; // a confirm link names one pair (D-094)
  const cls = OPTBOOK.config.catalog.purposes[purpose]?.class;
  if (!cls) return 'UNKNOWN_PURPOSE';
  return cls === 'marketing' ? null : 'PURPOSE_NOT_CONSENTABLE';
}

/** Signs a token for the org with its current kid, valid from `at` for the scope's lifetime. */
export function signFor(orgId: string, args: { contactId: string; scope: TokenScope; channel: string; purpose?: string | null; messageId: string }, at: string): string {
  const kid = OPTBOOK.keys.token;
  const iat = toEpoch(at);
  const payload: TokenPayload = {
    v: 1,
    kid,
    org: orgId,
    cid: args.contactId,
    scope: args.scope,
    ch: args.channel,
    pur: args.purpose || null,
    mid: args.messageId,
    iat,
    exp: iat + lifetimeFor(args.scope, OPTBOOK.tokenPolicy),
  };
  return issueToken(payload, orgKey(orgId, 'token', kid));
}

/** An admin issues one link for a contact (D-093). Its `mid` is a fresh uuid, never an identifier. */
export async function issueLink(
  ctx: Ctx,
  args: { contactId: string; scope: TokenScope; channel: string; purpose?: string | null },
  userId: string,
  at: string,
): Promise<{ ok: true; url: string } | Fail<LinkError>> {
  if (!OPTBOOK.config.catalog.channels.includes(args.channel)) return { ok: false, error: 'UNKNOWN_CHANNEL' };
  const bad = purposeError(args.purpose, args.scope);
  if (bad) return { ok: false, error: bad };
  return withOrg(ctx, async (tx) => {
    const { orgId } = ctx;
    if (!(await contactExists(tx, orgId, args.contactId))) return { ok: false as const, error: 'UNKNOWN_CONTACT' as const };
    if (!(await tx.contactIdentifier.count({ where: { orgId, contactId: args.contactId, channel: args.channel } }))) return { ok: false as const, error: 'NO_IDENTIFIER' as const };
    const token = signFor(orgId, { ...args, messageId: randomUUID() }, at);
    await audit({ orgId, userId }, 'optbook.link.issued', { targetType: 'contact', targetId: args.contactId, data: { scope: args.scope, channel: args.channel, purpose: args.purpose || null } }, tx);
    return { ok: true as const, url: linkUrl(args.scope, token) };
  });
}

export type ConfirmationResult = { ok: true; decisionId: string; decision: Decision; url: string | null };

/**
 * A confirmation request (D-093, D-104): only for a pair that is pending at `at` (checked first, outside the send's
 * transaction; a pair confirmed in between only makes the later confirm append nothing). It is a `transactional` mock
 * send on that channel through `sendMessage`, which stores its decision; a confirm URL comes back only when allowed.
 */
export async function requestConfirmation(
  ctx: Ctx,
  args: { contactId: string; channel: string; purpose: string },
  userId: string,
  when: When,
): Promise<ConfirmationResult | Fail<LinkError | SendError | 'NOT_PENDING'>> {
  const at = timeOf(when); // the pending check and the link; the send reads `when` again under its lock (D-207)
  if (!OPTBOOK.config.catalog.channels.includes(args.channel)) return { ok: false, error: 'UNKNOWN_CHANNEL' };
  const bad = purposeError(args.purpose, 'confirm');
  if (bad) return { ok: false, error: bad };
  const { orgId } = ctx;
  const pending = await withOrg(
    ctx,
    async (tx) => {
      if (!(await contactExists(tx, orgId, args.contactId))) return 'UNKNOWN_CONTACT' as const;
      const s = replay(knownAt(await loadEvents(tx, orgId, args.contactId), at));
      const sel = selectRuleSet(OPTBOOK.config, factValue(s, 'region'), at);
      return sel.ok && pairStatus(s, sel.ruleSet, args.channel, args.purpose) === 'pending';
    },
    { atomic: false },
  );
  if (pending === 'UNKNOWN_CONTACT') return { ok: false, error: 'UNKNOWN_CONTACT' };
  if (!pending) return { ok: false, error: 'NOT_PENDING' };
  const messageId = randomUUID();
  // D-145: the send names the pair it confirms, so a rule set's confirmation_exempt_from can apply; it is stored in
  // the decision's inputs and re-derived by proof (D-154).
  const sent = await sendMessage(ctx, { contactId: args.contactId, channel: args.channel, purpose: 'transactional', confirms: args.purpose, messageId }, when);
  if (!sent.ok) return sent;
  await orgAudit({ orgId, userId }, 'optbook.send.mock', { targetType: 'contact', targetId: args.contactId, data: { channel: args.channel, purpose: 'transactional', outcome: sent.decision.outcome, decisionId: sent.decisionId } });
  if (sent.decision.outcome !== 'allow') return { ok: true, decisionId: sent.decisionId, decision: sent.decision, url: null };
  const token = signFor(orgId, { contactId: args.contactId, scope: 'confirm', channel: args.channel, purpose: args.purpose, messageId }, at);
  await orgAudit({ orgId, userId }, 'optbook.link.issued', { targetType: 'contact', targetId: args.contactId, data: { scope: 'confirm', channel: args.channel, purpose: args.purpose } });
  return { ok: true, decisionId: sent.decisionId, decision: sent.decision, url: linkUrl('confirm', token) };
}

/** An admin's mock send of any purpose, transactional included (PRD §5b.5, D-101). A row, never a message. */
export async function adminSend(ctx: Ctx, args: { contactId: string; channel: string; purpose: string }, userId: string, when: When) {
  const sent = await sendMessage(ctx, { contactId: args.contactId, channel: args.channel, purpose: args.purpose, messageId: randomUUID() }, when);
  if (sent.ok) {
    await orgAudit({ orgId: ctx.orgId, userId }, 'optbook.send.mock', { targetType: 'contact', targetId: args.contactId, data: { channel: args.channel, purpose: args.purpose, outcome: sent.decision.outcome, decisionId: sent.decisionId } });
  }
  return sent;
}
