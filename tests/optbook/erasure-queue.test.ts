// Work item 3.8 (exit criterion 6, AC-d6): the erasure queue page lists an overdue, an at-risk and an in-progress
// request in that order, each system's state and both flags in words (not by colour alone).
import { randomUUID } from 'node:crypto';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { fromEpoch, toEpoch } from '@/lib/consent/time';
import { nowTs } from '@/lib/optbook/clock';
import ErasurePage from '@/app/o/[org]/erasure/page';
import { resetAuthTables, signInAs } from '../helpers/auth';
import { addMember, makeOrg } from '../helpers/org';
import { db } from './helpers/db';

beforeEach(resetAuthTables);

const DAY = 86_400;

async function request(orgId: string, dueAt: string, crmState: string) {
  const r = await db.erasureRequest.create({ data: { orgId, contactId: randomUUID(), requestedAt: fromEpoch(toEpoch(dueAt) - 30 * DAY), dueAt, ruleSetId: 'RS-STRICT', ruleSetVersion: 1 } });
  for (const system of ['esp_mock', 'sms_gateway_mock', 'warehouse_mock']) {
    await db.erasureTask.create({ data: { orgId, requestId: r.id, system, state: 'ACKED', attempts: 1, requeues: 0, ackedAt: r.requestedAt, lastAttemptAt: r.requestedAt } });
  }
  await db.erasureTask.create({ data: { orgId, requestId: r.id, system: 'crm_mock', state: crmState, attempts: 6, requeues: 0, lastAttemptAt: r.requestedAt } });
  return r.id;
}

describe('3.8 AC-d6: the erasure queue page', () => {
  it('orders overdue, at risk, in progress, with states and flags in words', async () => {
    const org = await makeOrg(`erq-${randomUUID().slice(0, 6)}`);
    const owner = await addMember(org.id, 'owner', 'owner-erq@example.test');
    await signInAs(owner.id, { mfa: true });
    const now = toEpoch(nowTs());
    const inProgress = await request(org.id, fromEpoch(now + 20 * DAY), 'RETRY_WAIT');
    const overdue = await request(org.id, fromEpoch(now - DAY), 'DEAD');
    const atRisk = await request(org.id, fromEpoch(now + 2 * DAY), 'RETRY_WAIT');
    const html = renderToStaticMarkup(await ErasurePage({ params: Promise.resolve({ org: org.slug }) }));
    const pos = (id: string) => html.indexOf(`Request ${id}`);
    expect(pos(overdue)).toBeGreaterThan(-1);
    expect(pos(overdue)).toBeLessThan(pos(atRisk));
    expect(pos(atRisk)).toBeLessThan(pos(inProgress));
    const block = (id: string, next?: string) => html.slice(pos(id), next ? pos(next) : undefined);
    expect(block(overdue, atRisk)).toContain('OVERDUE');
    expect(block(overdue, atRisk)).toContain('blocked (a system gave up)');
    expect(block(overdue, atRisk)).toContain('gave up');
    expect(block(overdue, atRisk)).toContain('Requeue crm_mock');
    expect(block(atRisk, inProgress)).toContain('AT RISK');
    expect(block(atRisk, inProgress)).toContain('waiting to retry');
    expect(block(inProgress)).not.toContain('AT RISK');
    expect(block(inProgress)).not.toContain('OVERDUE');
    expect(block(inProgress)).toContain('acknowledged');
  });
});
