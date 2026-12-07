// Work item 3.2 (exit criterion 8, D-099): one sentence per reason code, no gaps, and no statute, regulator or carrier
// rule named (CLAUDE.md honesty rule 6). Needs no database.
import { describe, expect, it } from 'vitest';
import { REASON_ORDER } from '@/lib/consent/schema';
import { audienceSentence, BASIS_WORDS, decisionSentences, fill, REASON_WORDS, reasonSentence } from '@/lib/optbook/words';
import { NOTE_WORDS, OUTCOME_WORDS, REASON_LABEL, REJECT_WORDS } from '@/app/_optbook/plain-words';
import { BANNED_WORDS } from './helpers/banned-words';

describe('3.2 words', () => {
  it('has exactly one sentence for each code in REASON_ORDER, in that order', () => {
    expect(Object.keys(REASON_WORDS)).toEqual([...REASON_ORDER]);
  });

  it('every reason sentence is filled when its detail is present', () => {
    const c = { at: '2026-11-20T15:00:00Z', channel: 'email', purpose: 'newsletter' };
    for (const code of REASON_ORDER) {
      const detail =
        code === 'QUIET_HOURS'
          ? { next_allowed_at: '2026-11-21T08:00:00Z' }
          : code === 'FREQUENCY_CAP'
            ? { caps: [{ cap_source: 'rule_set' as const, max: 4, window_days: 7, count: 4 }] }
            : code === 'TRANSACTIONAL_EXEMPTION'
              ? { exempted: ['GLOBAL_UNSUBSCRIBE' as const] }
              : { event_id: 'e-1' };
      const s = reasonSentence({ code, detail }, c);
      expect(s.text, code).not.toMatch(/\{\w+\}/);
      expect(s.key).toBe(code);
    }
  });

  it('a reason that names an event carries its id, and the basis sentences name theirs', () => {
    const s = decisionSentences(
      { outcome: 'deny', reasons: [{ code: 'PURPOSE_OPT_OUT', detail: { event_id: 'WE-27-e5' } }], rule_set: { id: 'RS-STRICT', version: 1 }, basis: { lawful_basis: 'consent', opt_in_event_id: 'e1', confirm_event_id: 'e2' } },
      { at: 'T', channel: 'email', purpose: 'newsletter' },
    );
    expect(s.map((x) => [x.key, x.eventId])).toEqual([
      ['deny', null],
      ['PURPOSE_OPT_OUT', 'WE-27-e5'],
      ['lawful_basis', null],
      ['opt_in', 'e1'],
      ['confirm', 'e2'],
    ]);
  });

  it('fill leaves a missing value visible', () => {
    expect(fill('a {x} b {y}', { x: 1 })).toBe('a 1 b {y}');
  });

  it('no sentence names a statute, regulator or carrier rule', () => {
    const all = [REASON_WORDS, BASIS_WORDS, REASON_LABEL, OUTCOME_WORDS, REJECT_WORDS, NOTE_WORDS].flatMap((m) => Object.values(m)).join('\n');
    for (const w of BANNED_WORDS) expect(all, w.source).not.toMatch(w);
  });
});

describe('the eligibility checker table', () => {
  it('leaves no placeholder in any reason, though it has no per-contact values', () => {
    for (const code of REASON_ORDER) {
      expect(audienceSentence(code, { at: '2026-11-20T13:30:00Z', channel: 'sms', purpose: 'promotional' }), code).not.toMatch(/[{}]/);
    }
  });
});
