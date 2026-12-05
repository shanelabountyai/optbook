// Rate limits for the public routes (work item 3.1, D-102, PRD AC-c6): the template's `hit()` with optbook's own
// limits, once per client IP for the route family and once per token. The token is never a key: its SHA-256 is, so
// the RateLimit table never holds a credential (the spirit of the template's INV-07).
import { createHash } from 'node:crypto';
import { hit } from '@/core/rate-limit';
import { OPTBOOK, type PublicFamily } from './config';

export const tokenKey = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex');

/** Counts one hit per IP and one per token. True when both are within their limits. */
export async function publicLimit(family: PublicFamily, ip: string, token: string): Promise<boolean> {
  const byIp = await hit(`optbook:${family}:ip:${ip}`, OPTBOOK.publicLimits.perIp[family]);
  const byToken = await hit(`optbook:token:${tokenKey(token)}`, OPTBOOK.publicLimits.perToken);
  return byIp && byToken;
}

/** The sign-up form has no token: one hit per IP for the `signup` family (Phase 3b). */
export async function publicIpLimit(family: PublicFamily, ip: string): Promise<boolean> {
  return hit(`optbook:${family}:ip:${ip}`, OPTBOOK.publicLimits.perIp[family]);
}
