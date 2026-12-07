// The sentences the admin pages show for a decision (work item 3.2, AC-f4, D-099). One per reason code (checked
// against REASON_ORDER by tests/optbook/words.test.ts), per basis, per event not yet known and per late send. They are
// data with placeholders; this code, not a page, picks and fills them, and each names the event it rests on.
// The wording is first-draft copy for the owner to edit (D-099). No sentence cites any law or carrier rule as its
// source (CLAUDE.md honesty rule 6).
import type { Decision, Reason } from '@/lib/consent/decide';
import type { ReasonCode } from '@/lib/consent/schema';

export const REASON_WORDS: Readonly<Record<ReasonCode, string>> = {
  NO_RULE_SET_IN_FORCE: 'No rule set was in force for this contact at {at}, so nothing could be sent.',
  ERASURE_IN_PROGRESS: 'An erasure request for this contact was recorded ({event}); nothing is sent while it is open.',
  ERASED_SUPPRESSED: 'An identifier of this contact matches one erased for another contact, so it is suppressed.',
  SUPPRESSED_COMPLAINT: 'A complaint suppression stands on {channel} ({event}).',
  SUPPRESSED_BOUNCE: 'A hard-bounce suppression stands on {channel} ({event}).',
  GLOBAL_UNSUBSCRIBE: 'The contact unsubscribed from all marketing ({event}).',
  CHANNEL_OPT_OUT: 'The contact opted out of {channel} ({event}).',
  PURPOSE_OPT_OUT: 'The contact opted out of {purpose} on {channel} ({event}).',
  NO_CONSENT: 'There is no standing opt-in for {purpose} on {channel}, and the rule set requires one.',
  PENDING_DOUBLE_OPT_IN: 'The opt-in for {purpose} on {channel} ({event}) is waiting for confirmation.',
  TIMEZONE_UNKNOWN: "The contact's UTC offset is unknown, and the rule set does not send on {channel} at an unknown local time.",
  QUIET_HOURS: '{at} is inside quiet hours on {channel} for this contact; the next allowed time is {next}.',
  FREQUENCY_CAP: 'The frequency cap on {channel} is reached: {caps}.',
  TRANSACTIONAL_EXEMPTION: 'This is a transactional message, so these reasons were set aside: {exempted}.',
};

export const BASIS_WORDS = {
  allow: 'Allowed: no reason to deny applied.',
  deny: 'Denied.',
  lawful_basis: 'Lawful basis for {purpose} under rule set {rule_set}: {basis}.',
  opt_in: 'It rests on the opt-in {event}.',
  confirm: 'The opt-in was confirmed by {event}.',
  not_yet_known: '{event} had happened by {at} (occurred {occurred}) but was recorded later ({recorded}), so it was not known then.',
  late_send: 'Sent at {sent_at}; on what was recorded later it would have been denied ({reasons}).',
} as const;

export type Sentence = { key: string; text: string; eventId: string | null };

/** Fills `{name}` placeholders. A missing value is left visible as `{name}` so a gap shows on the page and in tests. */
export function fill(template: string, values: Record<string, string | number | null | undefined>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => {
    const v = values[k];
    return v === undefined || v === null ? m : String(v);
  });
}

export type Context = { at: string; channel: string; purpose: string };

// The checker counts many contacts under one sentence, so a value that differs per contact cannot be in it.
const AUDIENCE_WORDS: Partial<Record<ReasonCode, string>> = {
  QUIET_HOURS: '{at} is inside quiet hours on {channel} for these contacts; each contact page shows the next allowed time.',
  FREQUENCY_CAP: 'The frequency cap on {channel} is reached; each contact page shows the counts.',
  TRANSACTIONAL_EXEMPTION: 'This is a transactional message, so some reasons were set aside; each contact page shows which.',
};

/** One sentence for a reason across an audience. */
export function audienceSentence(code: ReasonCode, c: Context): string {
  return fill(AUDIENCE_WORDS[code] ?? REASON_WORDS[code], { ...c, event: 'the event on the contact page' });
}

/** One sentence for a reason, with the event id it names (if any). */
export function reasonSentence(r: Reason, c: Context): Sentence {
  const d = r.detail as Record<string, unknown>;
  const eventId = typeof d.event_id === 'string' ? d.event_id : null;
  const caps = Array.isArray(d.caps)
    ? (d.caps as { cap_source: string; max: number; window_days: number; count: number }[])
        .map((x) => `${x.count} of ${x.max} in ${x.window_days} days (${x.cap_source === 'contact' ? "the contact's choice" : 'the rule set'})`)
        .join('; ')
    : null;
  const exempted = Array.isArray(d.exempted) ? (d.exempted as string[]).join(', ') : null;
  const next = typeof d.next_allowed_at === 'string' ? d.next_allowed_at : null;
  return { key: r.code, eventId, text: fill(REASON_WORDS[r.code], { ...c, event: eventId, caps, exempted, next }) };
}

/** The outcome, every reason in order, and the basis, as sentences. */
export function decisionSentences(d: Decision, c: Context): Sentence[] {
  const out: Sentence[] = [{ key: d.outcome, text: BASIS_WORDS[d.outcome], eventId: null }];
  for (const r of d.reasons) out.push(reasonSentence(r, c));
  const b = d.basis;
  if (b.lawful_basis && d.rule_set) {
    out.push({ key: 'lawful_basis', eventId: null, text: fill(BASIS_WORDS.lawful_basis, { purpose: c.purpose, rule_set: `${d.rule_set.id} v${d.rule_set.version}`, basis: b.lawful_basis }) });
  }
  if (b.opt_in_event_id) out.push({ key: 'opt_in', eventId: b.opt_in_event_id, text: fill(BASIS_WORDS.opt_in, { event: b.opt_in_event_id }) });
  if (b.confirm_event_id) out.push({ key: 'confirm', eventId: b.confirm_event_id, text: fill(BASIS_WORDS.confirm, { event: b.confirm_event_id }) });
  return out;
}

export function notYetKnownSentence(e: { event_id: string; occurred_at: string; recorded_at: string }, at: string): Sentence {
  return { key: 'not_yet_known', eventId: e.event_id, text: fill(BASIS_WORDS.not_yet_known, { event: e.event_id, at, occurred: e.occurred_at, recorded: e.recorded_at }) };
}

export function lateSendSentence(sentAt: string, reasons: readonly string[], eventId: string | null): Sentence {
  return { key: 'late_send', eventId, text: fill(BASIS_WORDS.late_send, { sent_at: sentAt, reasons: reasons.join(', ') }) };
}
