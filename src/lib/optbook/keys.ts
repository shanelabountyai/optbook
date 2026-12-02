// Per-org keys, derived rather than stored (D-058): HKDF-SHA-256 from AUTH_SECRET with info
// `optbook/<purpose>/<orgId>/<kid>`. Rotating AUTH_SECRET invalidates every outstanding link and stops existing
// tombstones from matching; tombstone-key rotation is not built (Q-13).
import { hkdfSync } from 'node:crypto';
import { env } from '@/core/env';

export const KEY_PURPOSES = ['token', 'tombstone'] as const;
export type KeyPurpose = (typeof KEY_PURPOSES)[number];

/** A 32-byte key as hex, stable for the same (org, purpose, kid) and different when any of them differs. */
export function orgKey(orgId: string, purpose: KeyPurpose, kid: string, secret: string = env.AUTH_SECRET): string {
  return Buffer.from(hkdfSync('sha256', secret, '', `optbook/${purpose}/${orgId}/${kid}`, 32)).toString('hex');
}
