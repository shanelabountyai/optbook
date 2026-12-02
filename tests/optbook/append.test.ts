// Work item 2.5 (PRD AC-a1 at the database, AC-a5; exit criterion 3 for appendDrafts): every refused append leaves
// the ledger unchanged; a batch is all or none; recorded_at is the service's (D-074); after every append the
// service's state equals a replay of rows read by the test's own raw-SQL mapper.
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { replay } from '@/lib/consent/ledger';
import type { EventDraft } from '@/lib/consent/schema';
import { appendDrafts, contactState } from '@/lib/optbook/ledger';
import { eventToRow } from '@/lib/optbook/repo';
import { resetAuthTables } from '../helpers/auth';
import { count, db, insertEvents, newOrg, rawContact, rawEvents } from './helpers/db';

beforeEach(resetAuthTables);

const T = '2026-11-20T10:00:00Z';
const optIn: EventDraft = {
  type: 'OPT_IN',
  channel: 'email',
  purpose: 'newsletter',
  occurred_at: T,
  recorded_at: T,
  source: 'web_form',
  method: 'form',
  evidence_ref: 'ev/form/1',
  actor: { kind: 'contact' },
  verified_channel: null,
};

async function setup() {
  const { orgId, ctx } = await newOrg();
  const contactId = await rawContact(orgId, [{ channel: 'email', value: 'ledger.test@example.com' }]);
  return { orgId, ctx, contactId };
}

/** AC-a5: the service's state equals a replay of the rows as the test's own mapper reads them. */
async function expectReplayEqual(ctx: { orgId: string }, contactId: string) {
  expect(await contactState(ctx, contactId)).toEqual(replay(await rawEvents(ctx.orgId, contactId)));
}

const REFUSED: [string, Partial<EventDraft> & Record<string, unknown>][] = [
  ['UNKNOWN_CHANNEL', { channel: 'fax' }],
  ['UNKNOWN_PURPOSE', { purpose: 'raffle' }],
  ['PURPOSE_NOT_CONSENTABLE', { purpose: 'transactional' }],
  ['MISSING_FIELD:evidence_ref', { evidence_ref: null }],
  ['BAD_FIELD:choice', { choice: 'weekly' }],
  ['BAD_FIELD:evidence_ref', { evidence_ref: 'note from ada@example.com' }],
  ['BAD_TIMESTAMP', { occurred_at: '2026-11-20 10:00' }],
  ['OCCURRED_AFTER_RECORDED', { occurred_at: '2026-11-20T10:00:01Z' }],
  ['METHOD_NOT_ALLOWED', { type: 'OPT_IN_CONFIRM', method: 'form' }],
  ['COMPLAINT_NOT_CLEARABLE', { type: 'SUPPRESSION_CLEAR', purpose: null, kind: 'complaint', actor: { kind: 'user' } }],
];

describe('2.5 appendDrafts refusals (AC-a1 against a stored ledger)', () => {
  it.each(REFUSED)('%s is refused and the event count is unchanged', async (code, change) => {
    const { ctx, contactId } = await setup();
    await appendDrafts(ctx, contactId, [optIn], T);
    const before = await count('ConsentEvent');
    const r = await appendDrafts(ctx, contactId, [{ ...optIn, ...change } as EventDraft], T);
    expect(r).toEqual({ ok: false, error: code });
    expect(await count('ConsentEvent')).toBe(before);
    await expectReplayEqual(ctx, contactId);
  });

  it('a batch whose third draft is invalid inserts none of the three', async () => {
    const { ctx, contactId } = await setup();
    const drafts = [optIn, { ...optIn, purpose: 'product_updates' }, { ...optIn, channel: 'fax' }];
    expect(await appendDrafts(ctx, contactId, drafts, T)).toEqual({ ok: false, error: 'UNKNOWN_CHANNEL' });
    expect(await count('ConsentEvent')).toBe(0);
  });

  it('after ERASURE_COMPLETED an append returns CONTACT_ERASED (L-5) and writes nothing', async () => {
    const { orgId, ctx, contactId } = await setup();
    await insertEvents(orgId, contactId, [
      { event_id: 'er-1', type: 'ERASURE_COMPLETED', channel: null, purpose: null, occurred_at: T, recorded_at: T, source: 'erasure', method: 'system', evidence_ref: 'erasure/x', actor: { kind: 'system' }, verified_channel: null },
    ]);
    await db.contact.delete({ where: { id: contactId } });
    expect(await appendDrafts(ctx, contactId, [optIn], '2026-11-21T00:00:00Z')).toEqual({ ok: false, error: 'CONTACT_ERASED' });
    expect(await count('ConsentEvent')).toBe(1);
  });

  it('an unknown contact id returns UNKNOWN_CONTACT and writes nothing', async () => {
    const { ctx } = await setup();
    expect(await appendDrafts(ctx, randomUUID(), [optIn], T)).toEqual({ ok: false, error: 'UNKNOWN_CONTACT' });
    expect(await count('ConsentEvent')).toBe(0);
  });

  it('DUPLICATE_EVENT_ID is refused by the unique index (orgId, eventId)', async () => {
    const { orgId, contactId } = await setup();
    const e = { ...optIn, event_id: 'dup-1' };
    await db.consentEvent.create({ data: eventToRow(orgId, contactId, e) });
    await expect(db.consentEvent.create({ data: eventToRow(orgId, contactId, e) })).rejects.toThrow();
    expect(await count('ConsentEvent')).toBe(1);
  });
});

describe('2.5 appendDrafts writes (D-060, D-074, AC-a5)', () => {
  it('stamps recorded_at with the call time and a fresh uuid event id; the caller cannot set either', async () => {
    const { ctx, contactId } = await setup();
    const r = await appendDrafts(ctx, contactId, [{ ...optIn, occurred_at: '2026-11-19T00:00:00Z', recorded_at: '2020-01-01T00:00:00Z' }], T);
    if (!r.ok) throw new Error(r.error);
    expect(r.events[0]!.recorded_at).toBe(T);
    expect(r.events[0]!.event_id).toMatch(/^[0-9a-f-]{36}$/);
    await expectReplayEqual(ctx, contactId);
  });

  it('an append in the same second as a stored decision is recorded one second later (D-074)', async () => {
    const { orgId, ctx, contactId } = await setup();
    await db.decisionRecord.create({
      data: { orgId, contactId, at: T, inputs: {}, fingerprint: 'x', outcome: 'deny', reasons: [], basis: {} },
    });
    const r = await appendDrafts(ctx, contactId, [{ ...optIn, occurred_at: T }], T);
    if (!r.ok) throw new Error(r.error);
    expect(r.events[0]!.recorded_at).toBe('2026-11-20T10:00:01Z');
    await expectReplayEqual(ctx, contactId);
  });

  it('several appends, each followed by the AC-a5 comparison, and an evidence snapshot when supplied', async () => {
    const { orgId, ctx, contactId } = await setup();
    const steps: EventDraft[][] = [
      [optIn],
      [{ ...optIn, type: 'OPT_IN_CONFIRM', purpose: null, method: 'double_opt_in_confirm', evidence_ref: null, source: 'confirm_link' }],
      [{ ...optIn, type: 'FACT_SET', channel: null, purpose: null, fact: 'utc_offset_minutes', value: -360, evidence_ref: null, method: 'api', source: 'crm' }],
      [{ ...optIn, type: 'OPT_OUT', purpose: null, method: 'one_click', evidence_ref: null, source: 'one_click' }],
    ];
    for (const [i, drafts] of steps.entries()) {
      const r = await appendDrafts(ctx, contactId, drafts, `2026-11-20T10:00:0${i}Z`, i === 0 ? { evidenceRef: 'ev/form/1', body: { form: 'signup' } } : undefined);
      expect(r.ok).toBe(true);
      await expectReplayEqual(ctx, contactId);
    }
    expect(await count('ConsentEvent', `"orgId" = $1::uuid`, orgId)).toBe(4);
    expect(await count('EvidenceSnapshot', `"orgId" = $1::uuid`, orgId)).toBe(1);
  });
});
