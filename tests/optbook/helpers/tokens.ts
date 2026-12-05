// Tokens for the Phase 3 tests, signed with an org's derived key (D-058) exactly as issueLink signs them.
// A plain module (no test in it), so the e2e specs can import it too.
import { randomUUID } from 'node:crypto';
import type { TokenPayload, TokenScope } from '@/lib/consent/schema';
import { issueToken, lifetimeFor } from '@/lib/consent/tokens';
import { toEpoch } from '@/lib/consent/time';
import { OPTBOOK } from '@/lib/optbook/config';
import { orgKey } from '@/lib/optbook/keys';

export type Mint = { org: string; cid: string; scope: TokenScope; ch?: string; pur?: string | null; mid?: string; iat?: number; exp?: number; kid?: string };

/** A token for `org`/`cid`, valid from `at` for the scope's configured lifetime unless `iat`/`exp` are given. */
export function mint(m: Mint, at = '2026-11-21T10:00:00Z', key?: string): string {
  const iat = m.iat ?? toEpoch(at);
  const payload: TokenPayload = {
    v: 1,
    kid: m.kid ?? OPTBOOK.keys.token,
    org: m.org,
    cid: m.cid,
    scope: m.scope,
    ch: m.ch ?? 'email',
    pur: m.pur ?? null,
    mid: m.mid ?? randomUUID(),
    iat,
    exp: m.exp ?? iat + lifetimeFor(m.scope, OPTBOOK.tokenPolicy),
  };
  return issueToken(payload, key ?? orgKey(m.org, 'token', payload.kid));
}

/** The same payload with its last signature character changed (TK-06's shape). */
export function tamper(token: string): string {
  const last = token.at(-1) === 'A' ? 'B' : 'A';
  return token.slice(0, -1) + last;
}
