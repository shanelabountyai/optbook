// Work item 2.4: derived keys (D-058) and the clock adapter.
import { describe, expect, it } from 'vitest';
import { isTimestamp } from '@/lib/consent/time';
import { issueToken, verifyToken } from '@/lib/consent/tokens';
import { nowTs } from '@/lib/optbook/clock';
import { orgKey } from '@/lib/optbook/keys';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';

describe('2.4 orgKey', () => {
  it('is stable for the same inputs and differs when org, purpose or kid differs', () => {
    expect(orgKey(A, 'token', 'k1')).toBe(orgKey(A, 'token', 'k1'));
    expect(orgKey(A, 'token', 'k1')).toMatch(/^[0-9a-f]{64}$/);
    const variants = [orgKey(A, 'token', 'k1'), orgKey(B, 'token', 'k1'), orgKey(A, 'tombstone', 'k1'), orgKey(A, 'token', 'k2')];
    expect(new Set(variants).size).toBe(4);
  });

  it('a token issued with a derived key verifies VALID, and BAD_SIGNATURE under another org key', () => {
    const payload = { v: 1 as const, kid: 'k1', org: A, cid: 'c_0001', scope: 'preferences' as const, ch: 'email', pur: null, mid: 'm_0001', iat: 1795186800, exp: 1797778800 };
    const token = issueToken(payload, orgKey(A, 'token', 'k1'));
    expect(verifyToken(token, { k1: orgKey(A, 'token', 'k1') }, '2026-11-21T10:00:00Z').status).toBe('VALID');
    expect(verifyToken(token, { k1: orgKey(B, 'token', 'k1') }, '2026-11-21T10:00:00Z').status).toBe('BAD_SIGNATURE');
  });
});

describe('2.4 nowTs', () => {
  it('matches the engine timestamp pattern', () => {
    expect(isTimestamp(nowTs())).toBe(true);
    expect(nowTs()).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  });
});
