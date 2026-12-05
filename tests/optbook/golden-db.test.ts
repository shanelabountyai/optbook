// Work item 2.6 (exit criterion 1, first part): the golden cases with stored input are written to Postgres with the
// repository in a seeded shuffled order (seed 20261126), read back, run through the engine and compared with the
// expected values. Decisions WE-01..WE-35 (WE-29's tombstone_match from a real Tombstone row of a second contact),
// preferences PC-01..PC-07 and OC-01..OC-04, audit AU-01..AU-03. Import, erasure and AU-04/AU-05 run through their
// services in their own test files; TK, ID and AU-06 have no stored input and stay with test:consent.
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withOrg } from '@/core/db/rls';
import { explain, exposure } from '@/lib/consent/audit';
import { decide } from '@/lib/consent/decide';
import { identifierHash } from '@/lib/consent/identity';
import { factValue, knownAt, pairStatus, replay } from '@/lib/consent/ledger';
import { diffPreferences, oneClickFromToken } from '@/lib/consent/preferences';
import { selectRuleSet } from '@/lib/consent/ruleset';
import type { ConsentEvent, EventDraft, Send } from '@/lib/consent/schema';
import { OPTBOOK } from '@/lib/optbook/config';
import { orgKey } from '@/lib/optbook/keys';
import { loadEvents } from '@/lib/optbook/ledger';
import { sendFromRow } from '@/lib/optbook/repo';
import { tombstoneMatch } from '@/lib/optbook/tombstones';
import { CONFIG_V3, decisionCase, loadGolden, subsetEqual } from '../consent/helpers/golden';
import { resetAuthTables } from '../helpers/auth';
import { db, insertEvents, newOrg, rawContact, shuffled } from './helpers/db';

const SEED = 20261126;
const tally: Record<string, [number, number]> = { decisions: [0, 0], preferences: [0, 0], audit: [0, 0] };
const record = (family: string, ok: boolean) => {
  tally[family]![0] += ok ? 1 : 0;
  tally[family]![1] += 1;
};

beforeAll(resetAuthTables);
afterAll(() => {
  console.log(`golden-db: ${Object.entries(tally).map(([k, [ok, n]]) => `${k} ${ok}/${n}`).join(', ')}`);
});

/**
 * Stores `events` and `sends` for a new contact in a new org (golden event ids repeat across cases, and an event id is
 * unique per org) in a seeded shuffled order, and reads them back.
 */
async function roundTrip(events: readonly ConsentEvent[], sends: readonly Send[], seed: number, identifiers: { channel: string; value: string }[] = []) {
  const { orgId, ctx } = await newOrg();
  const contactId = await rawContact(orgId, identifiers);
  await insertEvents(orgId, contactId, shuffled(events, seed));
  for (const s of shuffled(sends, seed + 1)) await db.sendLog.create({ data: { orgId, contactId, channel: s.channel, purpose: s.purpose, sentAt: s.sent_at, adapter: 'golden' } });
  return withOrg(ctx, async (tx) => ({
    orgId,
    ctx,
    contactId,
    events: await loadEvents(tx, orgId, contactId),
    sends: (await tx.sendLog.findMany({ where: { orgId, contactId }, orderBy: [{ sentAt: 'asc' }, { id: 'asc' }] })).map(sendFromRow),
  }));
}

const decisions = loadGolden('decisions');

describe('2.6 decisions WE-01..WE-35 through the database', () => {
  it('the shipped configuration is the golden configuration (decisions plus RS-STRICT v3, D-150)', () => {
    expect(OPTBOOK.config).toEqual(CONFIG_V3);
  });

  it.each(decisions.cases.map((c, i) => [c.id, c, i] as const))('%s', async (id, c, i) => {
    const tombstoned = id === 'WE-29';
    const address = `${id.toLowerCase()}@example.com`;
    const stored = await roundTrip(c.input.events, c.input.recent_sends, SEED + i, tombstoned ? [{ channel: 'email', value: address }] : []);
    const { orgId, ctx } = stored;
    if (tombstoned) {
      // a tombstone of the same address, written for a second contact's erasure, inserted with the repository
      const req = await db.erasureRequest.create({ data: { orgId, contactId: randomUUID(), requestedAt: '2026-11-01T00:00:00Z', dueAt: '2026-12-01T00:00:00Z', ruleSetId: 'RS-STRICT', ruleSetVersion: 1 } });
      const kid = OPTBOOK.keys.tombstone;
      await db.tombstone.create({ data: { orgId, hash: identifierHash(orgKey(orgId, 'tombstone', kid), 'email', address), channel: 'email', kid, requestId: req.id, status: 'active' } });
    }
    const match = await withOrg(ctx, (tx) => tombstoneMatch(tx, orgId, stored.contactId));
    expect(match).toBe(c.input.tombstone_match);
    const actual = decide({ at: c.input.at, message: c.input.message, events: stored.events, recent_sends: stored.sends, tombstone_match: match }, OPTBOOK.config);
    const ok = isDeepStrictEqual(actual, c.expected);
    record('decisions', ok);
    expect(actual).toStrictEqual(c.expected);
  });
});

const prefs = loadGolden('preferences');
const withIds = (drafts: EventDraft[], prefix: string): ConsentEvent[] => drafts.map((d, i) => ({ ...d, event_id: `${prefix}-d${i + 1}` }));

describe('2.6 preferences PC-01..PC-07 and OC-01..OC-04 from stored starting ledgers', () => {
  const results = new Map<string, EventDraft[]>();
  it.each(prefs.cases.map((c, i) => [c.id, c, i] as const))('%s', async (_id, c, i) => {
    const inp = c.input;
    let start: ConsentEvent[] = [...decisionCase(inp.start_case).input.events];
    if (inp.after_case) start = [...start, ...withIds(results.get(inp.after_case) ?? [], inp.after_case)];
    const { events } = await roundTrip(start, [], SEED + 100 + i);
    let actual: Record<string, unknown>;
    if (inp.op === 'one_click') {
      const r = oneClickFromToken(inp.token, inp.keys, events, OPTBOOK.config, inp.at);
      actual = { status: r.status, drafts: r.drafts };
      results.set(c.id, r.drafts);
    } else {
      const s = replay(knownAt(events, inp.at));
      const sel = selectRuleSet(OPTBOOK.config, factValue(s, 'region'), inp.at);
      if (!sel.ok) throw new Error('no rule set');
      const r = diffPreferences({ state: s, ruleSet: sel.ruleSet, catalog: OPTBOOK.config.catalog, identifierChannels: inp.identifier_channels, submission: inp.submission, token: inp.token_payload, at: inp.at });
      const drafts = r.ok ? r.drafts : [];
      actual = r.ok ? { drafts } : { error: r.error, drafts };
      if (c.expected.after) {
        const after = replay([...events, ...withIds(drafts, c.id)]);
        actual.after = (c.expected.after as { channel: string; purpose: string }[]).map((p) => ({ ...p, status: pairStatus(after, sel.ruleSet, p.channel, p.purpose) }));
      }
    }
    const ok = subsetEqual(actual, c.expected);
    record('preferences', ok);
    expect(ok, JSON.stringify(actual)).toBe(true);
  });
});

const audit = loadGolden('audit');

describe('2.6 audit AU-01..AU-03 on a stored ledger', () => {
  it.each(audit.cases.filter((c) => ['explain', 'exposure'].includes(c.input.op)).map((c, i) => [c.id, c, i] as const))('%s', async (_id, c, i) => {
    const wc = decisionCase(c.input.case);
    const sends: Send[] = c.input.op === 'exposure' ? c.input.sends : [];
    const stored = await roundTrip(wc.input.events, sends, SEED + 200 + i);
    let actual: Record<string, unknown>;
    if (c.input.op === 'explain') {
      const { decision, trace } = explain({ ...wc.input, events: stored.events }, OPTBOOK.config, c.input.mode);
      actual = { outcome: decision.outcome, reason_codes: decision.reasons.map((r) => r.code), not_yet_known: trace.not_yet_known };
    } else {
      actual = { exposures: exposure(stored.events, stored.sends, OPTBOOK.config) };
    }
    const ok = subsetEqual(actual, c.expected);
    record('audit', ok);
    expect(ok, JSON.stringify(actual)).toBe(true);
  });

  it('prints decisions 35/35, preferences 11/11, audit 3/3', () => {
    expect(tally).toEqual({ decisions: [35, 35], preferences: [11, 11], audit: [3, 3] });
  });
});
