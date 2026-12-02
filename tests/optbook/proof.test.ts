// Work item 2.8 (exit criteria 1 and 7, PRD §5f): AU-04 and AU-05 through the database. A decision stored by
// sendMessage verifies MATCH, still after a later append and after a same-second append (D-074); a changed copy of the
// stored record gives MISMATCH on outcome.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { verifyProof } from '@/lib/consent/audit';
import type { EventDraft } from '@/lib/consent/schema';
import { OPTBOOK } from '@/lib/optbook/config';
import { appendDrafts, readEvents } from '@/lib/optbook/ledger';
import { verifyStoredDecision } from '@/lib/optbook/proof';
import { proofFromRow } from '@/lib/optbook/repo';
import { sendMessage } from '@/lib/optbook/send';
import { loadGolden } from '../consent/helpers/golden';
import { resetAuthTables } from '../helpers/auth';
import { db, insertEvents, newOrg, rawContact } from './helpers/db';

beforeEach(resetAuthTables);
const passed: string[] = [];
afterAll(() => console.log(`proof: audit ${passed.length}/2 (${passed.join(', ')})`));

const we05 = loadGolden('decisions').cases.find((c) => c.id === 'WE-05')!;
const audit = loadGolden('audit');
const AU = (id: string) => audit.cases.find((c) => c.id === id)!;
const later: EventDraft = { type: 'FREQUENCY_SET', channel: 'email', purpose: null, occurred_at: '', recorded_at: '', source: 'preference_center', method: 'preference_center', evidence_ref: null, actor: { kind: 'contact' }, verified_channel: null, choice: 'weekly' };

async function storedWe05() {
  const { orgId, ctx } = await newOrg();
  const contactId = await rawContact(orgId, [{ channel: 'email', value: 'proof.test@example.com' }]);
  await insertEvents(orgId, contactId, we05.input.events);
  const r = await sendMessage(ctx, { contactId, ...we05.input.message }, we05.input.at);
  if (!r.ok) throw new Error(r.error);
  return { orgId, ctx, contactId, decisionId: r.decisionId };
}

describe('2.8 stored proof', () => {
  it('AU-04: the stored record equals WE-05 and verifies MATCH, after a later append and after a same-second append', async () => {
    const { ctx, contactId, decisionId } = await storedWe05();
    const row = await db.decisionRecord.findUniqueOrThrow({ where: { id: decisionId } });
    const rec = proofFromRow(row);
    expect({ outcome: rec.outcome, reasons: rec.reasons, rule_set: rec.rule_set, basis: rec.basis }).toStrictEqual(we05.expected);
    expect(await verifyStoredDecision(ctx, decisionId)).toEqual({ ok: true, result: 'MATCH' });

    // same second as the decision: recorded one second later (D-074), so the decision did not know it
    const same = await appendDrafts(ctx, contactId, [{ ...later, occurred_at: we05.input.at }], we05.input.at);
    if (!same.ok) throw new Error(same.error);
    expect(same.events[0]!.recorded_at).toBe('2026-11-20T15:00:01Z');
    expect(await verifyStoredDecision(ctx, decisionId)).toEqual({ ok: true, result: 'MATCH' });

    const after = await appendDrafts(ctx, contactId, [{ ...later, choice: 'monthly', occurred_at: '2026-11-21T09:00:00Z' }], '2026-11-21T09:00:00Z');
    expect(after.ok).toBe(true);
    const r = await verifyStoredDecision(ctx, decisionId);
    expect(r).toEqual({ ok: true, result: 'MATCH' });
    expect(AU('AU-04').expected).toEqual({ result: 'MATCH' });
    passed.push('AU-04');
  });

  it('AU-05: the stored row cannot be changed, so a copy with outcome allow is verified against the stored events: MISMATCH on outcome', async () => {
    const { ctx, contactId, decisionId } = await storedWe05();
    const copy = { ...proofFromRow(await db.decisionRecord.findUniqueOrThrow({ where: { id: decisionId } })), ...AU('AU-05').input.override };
    const r = verifyProof(copy, await readEvents(ctx, contactId), OPTBOOK.config);
    expect(r === 'MATCH' ? { result: 'MATCH' } : { result: 'MISMATCH', fields: r.mismatch }).toEqual(AU('AU-05').expected);
    await expect(db.$executeRawUnsafe(`UPDATE "DecisionRecord" SET outcome = 'allow' WHERE id = $1::uuid`, decisionId)).rejects.toThrow(/append-only/);
    passed.push('AU-05');
  });

  it('an id with no row returns UNKNOWN_DECISION', async () => {
    const { ctx } = await newOrg();
    expect(await verifyStoredDecision(ctx, randomUUID())).toEqual({ ok: false, error: 'UNKNOWN_DECISION' });
  });
});
