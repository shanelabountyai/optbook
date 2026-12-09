// Decide, record and mock-send (work item 2.7, PRD §5b, §5f). Every well-formed send attempt stores one
// DecisionRecord, allowed or denied (D-064); on allow a mock adapter writes the SendLog row in the same transaction.
// Nothing is ever sent anywhere: the adapters only write rows.
import { withOrg, type Tx } from '@/core/db/rls';
import { makeProofRecord } from '@/lib/consent/audit';
import { checkMessage, decide, type Decision, type DecisionInput, type Message } from '@/lib/consent/decide';
import { normalizeIdentifier } from '@/lib/consent/identity';
import { pairView, replay } from '@/lib/consent/ledger';
import { marketingPurposes, type EventDraft } from '@/lib/consent/schema';
import { addSeconds } from '@/lib/consent/time';
import { sendEmail } from './adapters/mock-email';
import { sendSms } from './adapters/mock-sms';
import { longestWindowSeconds, OPTBOOK } from './config';
import { createContactTx } from './contacts';
import { appendDraftsTx, asValue, contactExists, loadEvents, Refusal, timeOf, type Ctx, type Fail, type When } from './ledger';
import { identifierLock, lockContacts } from './lock';
import { proofToRow, sendFromRow } from './repo';
import { tombstoneMatch } from './tombstones';

/** One mock adapter per catalog channel, by name. A channel with no adapter is a configuration bug and throws. */
const ADAPTERS: Readonly<Record<string, typeof sendEmail>> = { email: sendEmail, sms: sendSms };

export type SendError = 'UNKNOWN_CHANNEL' | 'UNKNOWN_PURPOSE' | 'BAD_CONFIRMS' | 'UNKNOWN_CONTACT' | 'NO_IDENTIFIER';
export type SendResult = { ok: true; decisionId: string; decision: Decision; sendLogId: string | null };

/** The contact's sends within the longest frequency window before `at` (`at - window < sent_at <= at`). */
export async function recentSends(tx: Tx, orgId: string, contactId: string, at: string) {
  const from = addSeconds(at, -longestWindowSeconds());
  const rows = await tx.sendLog.findMany({
    where: { orgId, contactId, sentAt: { gt: from, lte: at } },
    orderBy: [{ sentAt: 'asc' }, { id: 'asc' }],
    select: { channel: true, purpose: true, sentAt: true },
  });
  return rows.map(sendFromRow);
}

export async function sendMessage(
  ctx: Ctx,
  msg: { contactId: string; channel: string; purpose: string; confirms?: string; messageId?: string | null },
  when: When,
): Promise<SendResult | Fail<SendError>> {
  // D-154: `confirms` is in the message only when given, so every other message fingerprints as before.
  const message: Message = msg.confirms === undefined ? { channel: msg.channel, purpose: msg.purpose } : { channel: msg.channel, purpose: msg.purpose, confirms: msg.confirms };
  const bad = checkMessage(message, OPTBOOK.config);
  if (bad) return { ok: false, error: bad }; // D-047: no decision is stored for a malformed message
  return asValue<SendResult, SendError>(() =>
    withOrg(ctx, async (tx) => {
      const { orgId } = ctx;
      await lockContacts(tx, orgId, [msg.contactId]);
      const at = timeOf(when); // after the lock (D-207): an opt-out that committed while this waited is known at `at`
      if (!(await contactExists(tx, orgId, msg.contactId))) throw new Refusal('UNKNOWN_CONTACT');
      const identifier = await tx.contactIdentifier.count({ where: { orgId, contactId: msg.contactId, channel: msg.channel } });
      if (!identifier) throw new Refusal('NO_IDENTIFIER');
      const input: DecisionInput = {
        at,
        message,
        events: await loadEvents(tx, orgId, msg.contactId),
        recent_sends: await recentSends(tx, orgId, msg.contactId, at),
        tombstone_match: await tombstoneMatch(tx, orgId, msg.contactId),
      };
      const decision = decide(input, OPTBOOK.config);
      const stored = await tx.decisionRecord.create({ data: proofToRow(orgId, msg.contactId, makeProofRecord(input, decision)), select: { id: true } });
      let sendLogId: string | null = null;
      if (decision.outcome === 'allow') {
        const s = { orgId, contactId: msg.contactId, purpose: msg.purpose, sentAt: at, decisionId: stored.id, messageId: msg.messageId ?? null };
        const adapter = ADAPTERS[msg.channel];
        if (!adapter) throw new Error(`no mock adapter for channel ${msg.channel}`); // a catalog channel needs its own mock
        sendLogId = await adapter(tx, s);
      }
      return { ok: true as const, decisionId: stored.id, decision, sendLogId };
    }),
  );
}

export type StopResult = { ok: true; contactId: string; appended: number; created: boolean };

/**
 * An inbound SMS STOP (PRD §5c, D-076), as the mock SMS gateway would deliver it: `OPT_OUT(sms, null)` with
 * `method = api`, unless a channel opt-out already stands for every marketing pair on SMS. A number not on file
 * creates a contact holding it and the opt-out, as an import's restrictive row does. A number that matches an active
 * tombstone creates nothing: the person is already suppressed (D-080).
 */
export async function inboundStop(ctx: Ctx, rawNumber: string, at: string): Promise<StopResult | Fail<'BAD_IDENTIFIER' | 'ERASED_IDENTIFIER'>> {
  const n = normalizeIdentifier('sms', rawNumber);
  if (!n.ok) return n;
  return asValue<StopResult, 'BAD_IDENTIFIER' | 'ERASED_IDENTIFIER'>(() =>
    withOrg(ctx, async (tx) => {
      const { orgId } = ctx;
      // the number's lock first, the one sign-ups take (D-207): a second STOP for a number not on file waits, then finds the first's contact
      await lockContacts(tx, orgId, [identifierLock('sms', n.value)]);
      let created = false;
      let contactId = (await tx.contactIdentifier.findFirst({ where: { orgId, channel: 'sms', value: n.value }, select: { contactId: true } }))?.contactId;
      if (!contactId) {
        const c = await createContactTx(tx, orgId, { identifiers: [{ channel: 'sms', value: n.value }] }, at);
        if (!c.ok) throw new Refusal(c.error);
        contactId = c.contactId;
        created = true;
      }
      await lockContacts(tx, orgId, [contactId]);
      const s = replay(await loadEvents(tx, orgId, contactId));
      const covered = marketingPurposes(OPTBOOK.config.catalog).every((p) => pairView(s, 'sms', p).channel !== null);
      if (covered) return { ok: true as const, contactId, appended: 0, created };
      const draft: EventDraft = {
        type: 'OPT_OUT',
        channel: 'sms',
        purpose: null,
        occurred_at: at,
        recorded_at: at,
        source: 'sms_inbound',
        method: 'api',
        evidence_ref: null,
        actor: { kind: 'contact' },
        verified_channel: null,
      };
      const r = await appendDraftsTx(tx, orgId, contactId, [draft], at);
      if (!r.ok) throw new Refusal(r.error);
      return { ok: true as const, contactId, appended: r.events.length, created };
    }),
  );
}
