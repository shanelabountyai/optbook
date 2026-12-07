// Phase 3b.3: confirmations after a channel opt-out (D-145, D-154). Golden CF cases, config validation, checkMessage
// and fingerprint stability.
import { describe, expect, it } from 'vitest';
import { makeProofRecord, verifyProof, type ProofRecord } from '../../src/lib/consent/audit';
import { checkMessage, decide } from '../../src/lib/consent/decide';
import { validateConfig } from '../../src/lib/consent/ruleset';
import { CONFIG, CONFIG_V3, decisionCase, loadGolden, runConfirmations } from './helpers/golden';

const withField = (field: unknown) => {
  const rs = CONFIG.rule_sets.map((r, i) => (i === 1 ? { ...r, confirmation_exempt_from: field } : r));
  return validateConfig({ ...CONFIG, rule_sets: rs });
};

describe('golden confirmations CF-01 to CF-15', () => {
  it.each(runConfirmations().map((o) => [o.id, o] as const))('%s', (_id, o) => {
    expect(o.actual).toEqual(o.expected);
  });
});

describe('confirmation_exempt_from validation', () => {
  it('accepts CHANNEL_OPT_OUT on a catalog channel', () => {
    const r = withField({ sms: ['CHANNEL_OPT_OUT'] });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.config.rule_sets[1]!.confirmation_exempt_from).toEqual({ sms: ['CHANNEL_OPT_OUT'] });
  });
  it('refuses a never-exempt reason', () => {
    expect(withField({ sms: ['SUPPRESSED_BOUNCE'] })).toEqual({ ok: false, error: 'NEVER_EXEMPT_REASON', field: 'rule_sets[1].confirmation_exempt_from.sms' });
  });
  it('refuses any other exemptible reason', () => {
    expect(withField({ sms: ['GLOBAL_UNSUBSCRIBE'] })).toEqual({ ok: false, error: 'BAD_FIELD', field: 'rule_sets[1].confirmation_exempt_from.sms' });
  });
  it('refuses an unknown channel', () => {
    expect(withField({ fax: ['CHANNEL_OPT_OUT'] })).toEqual({ ok: false, error: 'UNKNOWN_CHANNEL', field: 'rule_sets[1].confirmation_exempt_from.fax' });
  });
  it('is optional: the decisions config has none', () => {
    expect(CONFIG.rule_sets.every((r) => r.confirmation_exempt_from === undefined)).toBe(true);
  });
});

describe('checkMessage with confirms', () => {
  it('refuses confirms on a marketing message', () => {
    expect(checkMessage({ channel: 'sms', purpose: 'promotional', confirms: 'newsletter' }, CONFIG_V3)).toBe('BAD_CONFIRMS');
  });
  it('refuses confirms naming a transactional purpose', () => {
    expect(checkMessage({ channel: 'sms', purpose: 'transactional', confirms: 'transactional' }, CONFIG_V3)).toBe('BAD_CONFIRMS');
  });
  it('refuses confirms naming an unknown purpose', () => {
    expect(checkMessage({ channel: 'sms', purpose: 'transactional', confirms: 'nonsense' }, CONFIG_V3)).toBe('UNKNOWN_PURPOSE');
  });
  it('accepts a transactional message confirming a marketing purpose', () => {
    expect(checkMessage({ channel: 'sms', purpose: 'transactional', confirms: 'promotional' }, CONFIG_V3)).toBeNull();
  });
  it('decide throws on BAD_CONFIRMS (callers check first, D-047)', () => {
    const c = loadGolden('confirmations').cases[0]!;
    expect(() => decide({ ...c.input, message: { channel: 'sms', purpose: 'promotional', confirms: 'newsletter' } }, CONFIG_V3)).toThrow(/BAD_CONFIRMS/);
  });
});

describe('the merged exemptable list', () => {
  it('never reports a code twice when both lists name it', () => {
    const c = loadGolden('confirmations').cases[0]!;
    const rs = CONFIG_V3.rule_sets.map((r) =>
      r.id === 'RS-STRICT' && r.version === 3 ? { ...r, transactional_exempt_from: { ...r.transactional_exempt_from, sms: [...r.transactional_exempt_from.sms!, 'CHANNEL_OPT_OUT' as const] } } : r,
    );
    const d = decide(c.input, { ...CONFIG_V3, rule_sets: rs });
    expect(d.reasons).toEqual([{ code: 'TRANSACTIONAL_EXEMPTION', detail: { exempted: ['CHANNEL_OPT_OUT'] } }]);
  });
});

describe('fingerprints without confirms are unchanged (D-154)', () => {
  // Captured from the engine before Phase 3b changed it (WE-21, RS-STRICT v1).
  const BEFORE = '89a8a08a25dc1fc467f9aeee32c8946de13786cc3856f4ee20398091f56a2c07';
  const we21 = decisionCase('WE-21');
  it('a message without confirms fingerprints byte-identically', () => {
    expect(makeProofRecord(we21.input, decide(we21.input, CONFIG_V3)).fingerprint).toBe(BEFORE);
  });
  it('a proof stored before the change still verifies', () => {
    const stored: ProofRecord = {
      inputs: { at: we21.input.at, message: { channel: 'sms', purpose: 'transactional' }, recent_sends: [], tombstone_match: false },
      fingerprint: BEFORE,
      ...we21.expected,
    };
    expect(verifyProof(stored, we21.input.events, CONFIG_V3)).toBe('MATCH');
  });
  it('confirms changes the fingerprint when present', () => {
    const msg = { ...we21.input.message, confirms: 'promotional' };
    expect(makeProofRecord({ ...we21.input, message: msg }, decide({ ...we21.input, message: msg }, CONFIG_V3)).fingerprint).not.toBe(BEFORE);
  });
});
