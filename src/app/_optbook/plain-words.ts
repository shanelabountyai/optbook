// Plain words shown beside the codes on admin pages (D-190). First-draft copy for the owner to edit, like words.ts.
// Each map is typed over its closed set, so a new code without words fails the typecheck. Codes stay on the page.
import type { ImportNote, ImportOutcome, RejectReason } from '@/lib/consent/import';
import type { ConsentEvent, ReasonCode } from '@/lib/consent/schema';
import { CHANNEL_LABEL, label, PURPOSE_LABEL } from './labels';

export const REASON_LABEL: Record<ReasonCode, string> = {
  NO_RULE_SET_IN_FORCE: 'No rule set',
  ERASURE_IN_PROGRESS: 'Erasure open',
  ERASED_SUPPRESSED: 'Matches an erased identifier',
  SUPPRESSED_COMPLAINT: 'Complaint',
  SUPPRESSED_BOUNCE: 'Hard bounce',
  GLOBAL_UNSUBSCRIBE: 'Unsubscribed from all',
  CHANNEL_OPT_OUT: 'Opted out of the channel',
  PURPOSE_OPT_OUT: 'Opted out of the topic',
  NO_CONSENT: 'No opt-in',
  PENDING_DOUBLE_OPT_IN: 'Not yet confirmed',
  TIMEZONE_UNKNOWN: 'Local time unknown',
  QUIET_HOURS: 'Quiet hours',
  FREQUENCY_CAP: 'Frequency cap reached',
  TRANSACTIONAL_EXEMPTION: 'Transactional exemption',
};

export const OUTCOME_WORDS: Record<ImportOutcome, string> = {
  APPEND: 'Adds to the ledger.',
  APPEND_NO_EFFECT: 'Adds to the ledger; changes nothing.',
  DUPLICATE: 'Already in the ledger.',
  HOLD_REVIEW: 'Held for a person: the file would turn a no, or an unconfirmed opt-in, into a yes.',
  SKIP_ERASED: 'Skipped: this identifier was erased.',
  REJECT: 'Not imported.',
};

export const REJECT_WORDS: Record<RejectReason, string> = {
  MISSING_IDENTIFIER: 'No address or number.',
  BAD_IDENTIFIER: 'The address or number is not valid.',
  UNKNOWN_CHANNEL: 'Unknown channel.',
  UNKNOWN_PURPOSE: 'Unknown topic.',
  PURPOSE_NOT_CONSENTABLE: 'This topic cannot be opted in or out of.',
  UNKNOWN_STATUS: 'Unknown status.',
  BAD_DATE: 'The date cannot be read.',
  FUTURE_DATE: 'The date is in the future.',
  MISSING_DATE_OPT_IN: 'An opt-in needs a date.',
  ERASED_IDENTIFIER: 'An opt-in for an erased identifier.',
};

export const NOTE_WORDS: Record<ImportNote, string> = {
  CONTACT_CREATED: 'Creates a contact.',
  DATE_DEFAULTED: 'No usable date (blank, unreadable or in the future), so the import time is used.',
  DATE_ONLY: 'The date had no time of day.',
  PURPOSE_WIDENED: 'No usable topic, so it opts out of the whole channel.',
  WILL_BE_PENDING_DOUBLE_OPT_IN: 'Needs confirmation first.',
  CONFIRMS_PENDING_OPT_IN: 'The file says confirmed, but the person has not confirmed this opt-in themselves.',
};

/** One ledger event as a short line. */
export function eventWords(e: ConsentEvent): string {
  const ch = e.channel ? label(CHANNEL_LABEL, e.channel).toLowerCase() : null;
  const topic = e.purpose ? label(PURPOSE_LABEL, e.purpose).toLowerCase() : null;
  const kind = e.kind === 'hard_bounce' ? 'Hard-bounce' : 'Complaint';
  switch (e.type) {
    case 'OPT_IN':
      return topic ? `Opted in to ${topic} by ${ch}` : `Opted in by ${ch}`;
    case 'OPT_IN_CONFIRM':
      return topic ? `Confirmed the opt-in to ${topic} by ${ch}` : `Confirmed the opt-in by ${ch}`;
    case 'OPT_OUT':
      return topic ? `Opted out of ${topic} by ${ch}` : `Opted out of ${ch} entirely`;
    case 'GLOBAL_UNSUBSCRIBE':
      return 'Unsubscribed from all marketing';
    case 'FREQUENCY_SET':
      return `Set how often by ${ch}: ${e.choice}`;
    case 'SUPPRESSION_ADD':
      return `${kind} suppression added on ${ch}`;
    case 'SUPPRESSION_CLEAR':
      return `${kind} suppression cleared on ${ch}`;
    case 'ERASURE_REQUESTED':
      return 'Erasure requested';
    case 'ERASURE_COMPLETED':
      return 'Erasure completed';
    case 'FACT_SET':
      return e.fact === 'region' ? `Region set to ${String(e.value)}` : `UTC offset set to ${String(e.value)} minutes`;
  }
}
