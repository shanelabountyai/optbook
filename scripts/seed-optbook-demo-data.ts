// The fixed names and times of the optbook demo seed (Phase 4, D-164 to D-175), with no imports, so the Playwright
// specs can read them without loading the services (a Next.js import breaks Playwright's loader, F-08).
// Synthetic data only: addresses on example.com, numbers +1555010xxxx.

export const DEMO_ORG = 'acme';
/** The fixed demo time (D-165): WE-32's own time, at which 13 of the 14 reason codes apply to some seeded contact. */
export const DEMO_AT = '2026-11-20T13:30:00Z';
/** No rule set is in force before 2026-01-01, so NO_RULE_SET_IN_FORCE is shown at this second fixed time (D-167). */
export const DEMO_EARLY_AT = '2025-12-15T15:00:00Z';
export const IMPORT_PREVIEW_AT = '2026-11-20T13:00:00Z';
export const IMPORT_COMMIT_AT = '2026-11-20T13:05:00Z';
/** The person whose address was erased re-subscribes after the demo time, lifting the tombstone then (D-168). */
export const RESUBSCRIBE_AT = '2026-11-25T10:00:00Z';
export const ERASED_AT = '2026-09-01T09:00:00Z';
export const OVERDUE_AT = '2026-10-01T09:00:00Z';

export const demoEmail = (caseId: string) => `${caseId.toLowerCase()}.demo@example.com`;
export const demoName = (caseId: string) => `Demo ${caseId}`;
export const demoPhone = (n: number) => `+1555010${String(n).padStart(4, '0')}`;
export const OVERDUE_NAME = 'Demo overdue erasure';
export const ADA_NAME = 'Demo Ada (import sample)';
/** WE-23's erasure request is the seed's last write; finding it means the seed finished (D-169, D-173). */
export const MARKER_CASE = 'WE-23';
/** That request's time (WE-23's golden ERASURE_REQUESTED). The request row outlives the contact if it ever completes (D-178). */
export const MARKER_AT = '2026-11-18T09:00:00Z';

type Message = { channel: string; purpose: string };

/**
 * For each reason code, the golden case whose seeded contact shows it, and the message to check. All at DEMO_AT except
 * NO_RULE_SET_IN_FORCE (DEMO_EARLY_AT, D-167). WE-29's contact is the re-subscribed one, found by its address (D-168).
 */
export const REASON_SOURCES: Readonly<Record<string, { caseId: string; message: Message; at: string }>> = {
  NO_RULE_SET_IN_FORCE: { caseId: 'WE-01', message: { channel: 'email', purpose: 'newsletter' }, at: DEMO_EARLY_AT },
  ERASURE_IN_PROGRESS: { caseId: 'WE-23', message: { channel: 'email', purpose: 'transactional' }, at: DEMO_AT },
  ERASED_SUPPRESSED: { caseId: 'WE-29', message: { channel: 'email', purpose: 'newsletter' }, at: DEMO_AT },
  SUPPRESSED_COMPLAINT: { caseId: 'WE-26', message: { channel: 'email', purpose: 'transactional' }, at: DEMO_AT },
  SUPPRESSED_BOUNCE: { caseId: 'WE-24', message: { channel: 'email', purpose: 'newsletter' }, at: DEMO_AT },
  GLOBAL_UNSUBSCRIBE: { caseId: 'WE-08', message: { channel: 'sms', purpose: 'promotional' }, at: DEMO_AT },
  CHANNEL_OPT_OUT: { caseId: 'WE-07', message: { channel: 'email', purpose: 'newsletter' }, at: DEMO_AT },
  PURPOSE_OPT_OUT: { caseId: 'WE-05', message: { channel: 'email', purpose: 'newsletter' }, at: DEMO_AT },
  NO_CONSENT: { caseId: 'WE-04', message: { channel: 'email', purpose: 'promotional' }, at: DEMO_AT },
  PENDING_DOUBLE_OPT_IN: { caseId: 'WE-02', message: { channel: 'email', purpose: 'newsletter' }, at: DEMO_AT },
  TIMEZONE_UNKNOWN: { caseId: 'WE-16', message: { channel: 'sms', purpose: 'promotional' }, at: DEMO_AT },
  QUIET_HOURS: { caseId: 'WE-13', message: { channel: 'sms', purpose: 'promotional' }, at: DEMO_AT },
  FREQUENCY_CAP: { caseId: 'WE-17', message: { channel: 'email', purpose: 'newsletter' }, at: DEMO_AT },
  TRANSACTIONAL_EXEMPTION: { caseId: 'WE-20', message: { channel: 'email', purpose: 'transactional' }, at: DEMO_AT },
};

/** Every channel and purpose pair of a catalog, in catalog order: the messages the summary checks. */
export function allMessages(catalog: { channels: readonly string[]; purposes: Readonly<Record<string, unknown>> }): Message[] {
  return catalog.channels.flatMap((channel) => Object.keys(catalog.purposes).map((purpose) => ({ channel, purpose })));
}
