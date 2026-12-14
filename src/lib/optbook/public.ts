// The token-driven services behind the public routes (work items 3.1 and 3.3, PRD §5c, D-020, D-091 to D-095, D-107).
// No session: the signed token is the only credential and names the org, contact, channel and scope. Every token that
// allows nothing gives the one neutral result (D-092). Writes are one withOrg transaction under the contact lock.
// Nothing here sends anything, and no EvidenceSnapshot is written on a token path (D-095).
import { withOrg, type Tx } from '@/core/db/rls';
import { factValue, knownAt, pairStatus, pairView, replay, type ContactState } from '@/lib/consent/ledger';
import { diffPreferences, oneClick, preferenceView, type PreferenceError, type PreferenceView, type Submission } from '@/lib/consent/preferences';
import { selectRuleSet } from '@/lib/consent/ruleset';
import { marketingPurposes, type ConsentEvent, type EventDraft, type RuleSet, type TokenPayload } from '@/lib/consent/schema';
import { toEpoch } from '@/lib/consent/time';
import { verifyToken, type TokenAction, type TokenStatus } from '@/lib/consent/tokens';
import { OPTBOOK } from './config';
import { orgKey } from './keys';
import { appendDraftsTx, asValue, contactExists, loadEvents, Refusal, timeOf, type Ctx, type When } from './ledger';
import { lockContacts } from './lock';
import { orgExists } from './orgs';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Neutral = { kind: 'neutral' };
export type Resolved = {
  kind: 'ok';
  ctx: Ctx;
  contactId: string;
  payload: TokenPayload;
  status: TokenStatus;
  allows: TokenAction[];
  identifierChannels: string[];
};
const NEUTRAL: Neutral = { kind: 'neutral' };

/** The payload's `org`, read before verification only to choose the key (D-092). Null when it cannot be read. */
export function unverifiedOrg(token: string): string | null {
  const body = token.split('.')[1];
  if (!body || !/^[A-Za-z0-9_-]+$/.test(body)) return null;
  try {
    const raw: unknown = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    const org = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).org : null;
    return typeof org === 'string' ? org : null;
  } catch {
    return null;
  }
}

/** The key map a token is verified against: the org's derived key for the current `kid` only (D-092). */
export function tokenKeys(orgId: string): Record<string, string> {
  const kid = OPTBOOK.keys.token;
  return { [kid]: orgKey(orgId, 'token', kid) };
}

/** True when the contact has an erasure request known at `at` and no completion (D-107, LR-14). */
const erasureOpen = (s: ContactState) => s.erasure.requested !== null && s.erasure.completed === null;

async function liveContact(tx: Tx, orgId: string, contactId: string, at: string): Promise<ContactState | null> {
  if (!(await contactExists(tx, orgId, contactId))) return null;
  const s = replay(knownAt(await loadEvents(tx, orgId, contactId), at));
  return erasureOpen(s) ? null : s;
}

/**
 * Verifies a raw token at `at` and finds its contact. Neutral for: an unreadable or non-uuid org or contact id (no
 * query reaches Postgres), an unknown org, another kid, a bad signature, a malformed or not-yet-valid token, a scope
 * that allows nothing at `at`, a channel or purpose not in the catalog, a contact with no row in that org (never
 * existed, another org's, erased), or a contact with an open erasure request.
 */
export async function resolveToken(token: string, at: string): Promise<Neutral | Resolved> {
  if (typeof token !== 'string' || token.length > 2048) return NEUTRAL;
  const org = unverifiedOrg(token);
  if (!org || !UUID.test(org)) return NEUTRAL;
  if (!(await orgExists(org))) return NEUTRAL;
  const v = verifyToken(token, tokenKeys(org), at);
  if (!v.payload || !v.allows.length) return NEUTRAL;
  const p = v.payload;
  if (p.org !== org || !UUID.test(p.cid)) return NEUTRAL;
  const { catalog } = OPTBOOK.config;
  if (!catalog.channels.includes(p.ch)) return NEUTRAL;
  if (p.pur != null && !marketingPurposes(catalog).includes(p.pur)) return NEUTRAL;
  const ctx = { orgId: org };
  const found = await withOrg(
    ctx,
    async (tx) => {
      const s = await liveContact(tx, org, p.cid, at);
      if (!s) return null;
      const ids = await tx.contactIdentifier.findMany({ where: { orgId: org, contactId: p.cid }, select: { channel: true }, orderBy: { channel: 'asc' } });
      return ids.map((i) => i.channel);
    },
    { atomic: false },
  );
  if (!found) return NEUTRAL;
  return { kind: 'ok', ctx, contactId: p.cid, payload: p, status: v.status, allows: v.allows, identifierChannels: found };
}

export type PreferencePage =
  | { kind: 'full'; view: PreferenceView; purposes: string[]; channels: string[]; tokenChannel: string; pending: { channel: string; purpose: string }[] }
  | { kind: 'unsubscribe_only'; channel: string; viewAllowed: boolean };

/**
 * What the preference page shows (PRD §5c). A token that allows `view` and a rule set in force: every marketing
 * purpose per channel as on, pending or off, and the frequency per channel. Otherwise (an expired `preferences`
 * token, an `unsubscribe` token, or no rule set in force, D-107): the unsubscribe-only page.
 */
export async function preferencePage(r: Resolved, at: string): Promise<PreferencePage> {
  const { catalog } = OPTBOOK.config;
  if (!r.allows.includes('view')) return { kind: 'unsubscribe_only', channel: r.payload.ch, viewAllowed: false };
  const s = replay(knownAt(await withOrg(r.ctx, (tx) => loadEvents(tx, r.ctx.orgId, r.contactId), { atomic: false }), at));
  const sel = selectRuleSet(OPTBOOK.config, factValue(s, 'region'), at);
  if (!sel.ok) return { kind: 'unsubscribe_only', channel: r.payload.ch, viewAllowed: true };
  const view = preferenceView(s, sel.ruleSet, catalog, r.identifierChannels);
  const purposes = marketingPurposes(catalog);
  const pending = catalog.channels.flatMap((c) => purposes.filter((p) => view.channels[c]!.purposes[p] === 'pending').map((p) => ({ channel: c, purpose: p })));
  return { kind: 'full', view, purposes, channels: [...catalog.channels], tokenChannel: r.payload.ch, pending };
}

/** `events` are the appended events in the order appended, for the caller's tests; pages never render them. */
export type Done = { ok: true; appended: number; events: ConsentEvent[] };

/**
 * Resolves the token, then runs `fn` in one transaction under the contact lock with the state known at `at`. A clock
 * is read again after the lock and `fn` gets that time (D-207).
 */
async function underLock<R, E extends string>(
  token: string,
  action: TokenAction,
  when: When,
  fn: (tx: Tx, r: Resolved, s: ContactState, at: string) => Promise<R>,
): Promise<R | Neutral | { ok: false; error: E }> {
  const r = await resolveToken(token, timeOf(when));
  if (r.kind !== 'ok' || !r.allows.includes(action)) return NEUTRAL;
  return asValue<R | Neutral, E>(() =>
    withOrg(r.ctx, async (tx) => {
      await lockContacts(tx, r.ctx.orgId, [r.contactId]);
      const at = timeOf(when);
      const s = await liveContact(tx, r.ctx.orgId, r.contactId, at); // erased or erasure opened since resolving
      if (!s) return NEUTRAL;
      return fn(tx, r, s, at);
    }),
  );
}

async function append(tx: Tx, r: Resolved, drafts: EventDraft[], at: string): Promise<Done> {
  const a = await appendDraftsTx(tx, r.ctx.orgId, r.contactId, drafts, at);
  if (!a.ok) throw new Refusal(a.error);
  return { ok: true, appended: a.events.length, events: a.events };
}

export type SaveError = PreferenceError | 'NO_RULE_SET_IN_FORCE';

/** A preference-center save (PRD §5c rules 1–6): only the difference is appended; an empty difference appends nothing. */
export async function savePreferences(token: string, submission: Submission, when: When): Promise<Done | Neutral | { ok: false; error: SaveError | string }> {
  return underLock<Done | { ok: false; error: SaveError }, string>(token, 'edit', when, async (tx, r, s, at) => {
    const sel = selectRuleSet(OPTBOOK.config, factValue(s, 'region'), at);
    if (!sel.ok) return { ok: false, error: 'NO_RULE_SET_IN_FORCE' };
    const d = diffPreferences({ state: s, ruleSet: sel.ruleSet, catalog: OPTBOOK.config.catalog, identifierChannels: r.identifierChannels, submission, token: r.payload, at });
    if (!d.ok) return { ok: false, error: d.error };
    return append(tx, r, d.drafts, at);
  });
}

export type OneClickScope = 'channel' | 'purpose' | 'global';

/** The scope `oneClick` applies (D-021): the rule set's, or channel with no rule set or no purpose on the token. */
export function oneClickScope(ruleSet: RuleSet | null, token: TokenPayload): OneClickScope {
  const configured = ruleSet?.one_click.scope ?? 'channel';
  return configured === 'purpose' && !token.pur ? 'channel' : configured;
}

/**
 * What the replayed ledger says about this token's unsubscribe at `at` (PRD F): `global` when a global unsubscribe
 * stands, else the rule set's scope when that opt-out stands, else null. Pages word their confirmation from this,
 * never from the query string. Uses `oneClick`'s idempotence: no draft means the opt-out already stands.
 */
export async function unsubscribeStanding(r: Resolved, at: string): Promise<OneClickScope | null> {
  const s = replay(knownAt(await withOrg(r.ctx, (tx) => loadEvents(tx, r.ctx.orgId, r.contactId), { atomic: false }), at));
  const sel = selectRuleSet(OPTBOOK.config, factValue(s, 'region'), at);
  const ruleSet = sel.ok ? sel.ruleSet : null;
  const base = ruleSet ?? OPTBOOK.config.rule_sets[0]!;
  const { catalog } = OPTBOOK.config;
  if (!oneClick(s, { ...base, one_click: { scope: 'global' } }, catalog, r.payload, at).length) return 'global';
  return oneClick(s, ruleSet, catalog, r.payload, at).length ? null : oneClickScope(ruleSet, r.payload);
}

/**
 * One-click unsubscribe (PRD §5c): the rule set's scope, or, when the person asks for the wider choice, a global
 * unsubscribe (D-122). Idempotent. Allowed for a valid or expired `preferences` or `unsubscribe` token (D-020).
 */
export async function oneClickUnsubscribe(token: string, when: When, opts: { scope?: 'global' } = {}): Promise<(Done & { scope: OneClickScope }) | Neutral | { ok: false; error: string }> {
  return underLock<Done & { scope: OneClickScope }, string>(token, 'unsubscribe', when, async (tx, r, s, at) => {
    const sel = selectRuleSet(OPTBOOK.config, factValue(s, 'region'), at);
    const ruleSet = sel.ok ? sel.ruleSet : null;
    if (opts.scope === 'global') {
      // the engine's own global path, with the scope overridden (D-122); oneClick reads nothing else of the rule set there
      const base = ruleSet ?? OPTBOOK.config.rule_sets[0]!;
      const drafts = oneClick(s, { ...base, one_click: { scope: 'global' } }, OPTBOOK.config.catalog, r.payload, at);
      return { ...(await append(tx, r, drafts, at)), scope: 'global' as const };
    }
    const drafts = oneClick(s, ruleSet, OPTBOOK.config.catalog, r.payload, at);
    return { ...(await append(tx, r, drafts, at)), scope: oneClickScope(ruleSet, r.payload) };
  });
}

/** The draft a confirmation link appends (D-094). Built here: there is no engine function for it (D-089). */
export function confirmDraft(p: TokenPayload, at: string): EventDraft {
  return {
    type: 'OPT_IN_CONFIRM',
    channel: p.ch,
    purpose: p.pur ?? null,
    occurred_at: at,
    recorded_at: at,
    source: 'confirm_link',
    method: 'double_opt_in_confirm',
    evidence_ref: `token/confirm/${p.mid}/${p.iat}`,
    actor: { kind: 'contact' },
    verified_channel: p.ch,
  };
}

/**
 * A confirmation link (D-094): appends OPT_IN_CONFIRM(ch, pur) only while that pair is pending; otherwise nothing. The
 * pending opt-in must predate the link: occurred and recorded at or before `iat` (D-147, D-151), or the answer is
 * neutral. **[legal review]**
 */
export async function confirmOptIn(token: string, when: When): Promise<(Done & { channel: string; purpose: string | null }) | Neutral | { ok: false; error: string }> {
  return underLock<Done & { channel: string; purpose: string | null } | Neutral, string>(token, 'confirm', when, async (tx, r, s, at) => {
    const p = r.payload;
    const subject = { channel: p.ch, purpose: p.pur ?? null };
    const nothing = { ok: true as const, appended: 0, events: [], ...subject };
    if (!p.pur) return nothing; // a confirm token names one pair (D-094)
    const sel = selectRuleSet(OPTBOOK.config, factValue(s, 'region'), at);
    if (!sel.ok || pairStatus(s, sel.ruleSet, p.ch, p.pur) !== 'pending') return nothing;
    const optIn = pairView(s, p.ch, p.pur).last_in!; // pending implies an opt-in
    if (toEpoch(optIn.occurred_at) > p.iat || toEpoch(optIn.recorded_at) > p.iat) return NEUTRAL;
    return { ...(await append(tx, r, [confirmDraft(p, at)], at)), ...subject };
  });
}

/** What the confirm page names before the person presses the button. */
export function confirmSubject(r: Resolved): { channel: string; purpose: string | null } {
  return { channel: r.payload.ch, purpose: r.payload.pur ?? null };
}
