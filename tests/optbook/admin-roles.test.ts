// Work items 3.7 and 3.8 (D-090, D-107): the template's action harness never acts as role `member` (its "member" is a
// second owner), so this test signs in a real member and drives every optbook action that needs org.update. Each is
// refused, and no table changes.
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { dbSystem as db } from '@/core/db/system';
import * as contactActions from '@/app/o/[org]/contacts/[id]/actions';
import * as contactsActions from '@/app/o/[org]/contacts/actions';
import { allTables, resetAuthTables, signInAs } from '../helpers/auth';
import { addMember, makeOrg } from '../helpers/org';
import { seedApp } from '../fixtures/app';
import { MEMBER_REFUSED_EXTRA } from './helpers/admin-roles-extra';

beforeEach(resetAuthTables);

async function snapshot() {
  const tables = (await allTables()).filter((t) => t !== 'RateLimit' && t !== 'Session');
  const rows = await Promise.all(tables.map((t) => db.$queryRawUnsafe<{ j: string }[]>(`SELECT coalesce(json_agg(x ORDER BY x::text)::text, '[]') AS j FROM "${t}" x`)));
  return rows.map((r, i) => `${tables[i]}:${r[0]!.j}`).join('\n');
}

type Act = (slug: string, input: unknown) => Promise<unknown>;

async function refusedAsMember(act: Act, input: unknown, slug: string) {
  const before = await snapshot();
  let outcome: string;
  try {
    const r = await act(slug, input);
    outcome = r && typeof r === 'object' && 'error' in r ? 'refused' : `ok ${JSON.stringify(r)}`;
  } catch (e) {
    outcome = (e as Error).message.startsWith('Missing permission') ? 'refused' : `threw ${(e as Error).message}`;
  }
  expect(outcome).toBe('refused');
  expect(await snapshot()).toBe(before);
}

describe('3.7/3.8 a member cannot use any admin action', () => {
  it('every org.update action refuses role member and changes nothing', async () => {
    const org = await makeOrg(`roles-${randomUUID().slice(0, 6)}`);
    const owner = await addMember(org.id, 'owner', 'owner-roles@example.test');
    const member = await addMember(org.id, 'member', 'member-roles@example.test');
    const refs = await seedApp({ orgId: org.id, userId: owner.id }, 'a');
    await signInAs(member.id, { mfa: true });
    const contactId = refs.contact!;
    const cases: [string, Act, unknown][] = [
      ['addContact', contactsActions.addContact as Act, { displayName: 'New', email: 'new-roles@example.com' }],
      ['recordRestrictiveFact', contactActions.recordRestrictiveFact as Act, { contactId, kind: 'global_unsubscribe', note: 'ticket 1' }],
      ['setContactFacts', contactActions.setContactFacts as Act, { contactId, region: 'R-NORTH' }],
      ['mockSend', contactActions.mockSend as Act, { contactId, channel: 'email', purpose: 'transactional' }],
      ['issueContactLink', contactActions.issueContactLink as Act, { contactId, scope: 'preferences', channel: 'email' }],
      ['requestContactConfirmation', contactActions.requestContactConfirmation as Act, { contactId, channel: 'email', purpose: 'newsletter' }],
      ['requestContactErasure', contactActions.requestContactErasure as Act, { contactId, confirmation: contactId }],
      ...MEMBER_REFUSED_EXTRA(refs),
    ];
    for (const [name, act, input] of cases) {
      await refusedAsMember(act, input, org.slug).catch((e) => {
        throw new Error(`${name}: ${(e as Error).message}`);
      });
    }
  });
});
