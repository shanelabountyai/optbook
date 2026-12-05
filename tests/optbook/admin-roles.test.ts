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
import * as batchActions from '@/app/o/[org]/imports/[id]/actions';
import * as importActions from '@/app/o/[org]/imports/actions';
import * as erasureActions from '@/app/o/[org]/erasure/actions';
import * as signupActions from '@/app/o/[org]/signups/actions';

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

describe('3.7/3.8 a member cannot use any admin action (commit, discard, resolve and requeue included)', () => {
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
      ['uploadImport', importActions.uploadImport as Act, { csv: 'email,topic,status,date\nm@example.com,newsletter,subscribed,2026-01-01\n', sourceLabel: 's', identifierColumn: 'email', channelConstant: 'email', purposeColumn: 'topic', statusColumn: 'status', dateColumn: 'date', dateFormat: 'iso' }],
      ['commitBatch', batchActions.commitBatch as Act, { batchId: refs.importBatch }],
      ['discardBatch', batchActions.discardBatch as Act, { batchId: refs.importBatch }],
      ['resolveHold', batchActions.resolveHold as Act, { rowId: refs.importRow, decision: 'decline', note: '' }],
      ['requeueErasureTask', erasureActions.requeueErasureTask as Act, { taskId: refs.erasureTask }],
      ['issueSignupLinkAction', signupActions.issueSignupLinkAction as Act, { signupId: refs.pendingSignup }],
    ];
    for (const [name, act, input] of cases) {
      await refusedAsMember(act, input, org.slug).catch((e) => {
        throw new Error(`${name}: ${(e as Error).message}`);
      });
    }
  });
});
