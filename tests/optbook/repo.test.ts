// Work item 2.4: every golden event survives toRow -> insert -> select -> fromRow deeply equal (with contact_id added)
// and with an equal canonical JSON; fact values keep their type (string, integer).
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { canonicalJson } from '@/lib/consent/canonical';
import type { ConsentEvent } from '@/lib/consent/schema';
import { eventFromRow } from '@/lib/optbook/repo';
import { loadGolden } from '../consent/helpers/golden';
import { resetAuthTables } from '../helpers/auth';
import { db, insertEvents, newOrg } from './helpers/db';

beforeEach(resetAuthTables);

const golden = loadGolden('decisions');
const all: ConsentEvent[] = golden.cases.flatMap((c) => c.input.events as ConsentEvent[]);

describe('2.4 repository round trip', () => {
  it(`all ${all.length} golden events round-trip deeply equal and canonically equal`, async () => {
    const { orgId } = await newOrg();
    const contactId = randomUUID();
    await insertEvents(orgId, contactId, all);
    const back = new Map((await db.consentEvent.findMany({ where: { orgId } })).map((r) => [r.eventId, eventFromRow(r)]));
    expect(back.size).toBe(all.length);
    for (const e of all) {
      const want = { ...e, contact_id: contactId };
      expect(back.get(e.event_id)).toStrictEqual(want);
      expect(canonicalJson(back.get(e.event_id))).toBe(canonicalJson(want));
    }
  });

  it('a FACT_SET value keeps its type: a string stays a string, an integer an integer', async () => {
    const facts = all.filter((e) => e.type === 'FACT_SET');
    expect(facts.some((e) => typeof e.value === 'string')).toBe(true);
    expect(facts.some((e) => typeof e.value === 'number')).toBe(true);
    const { orgId } = await newOrg();
    await insertEvents(orgId, randomUUID(), facts);
    for (const r of await db.consentEvent.findMany({ where: { orgId } })) {
      const want = facts.find((e) => e.event_id === r.eventId)!;
      expect(typeof eventFromRow(r).value).toBe(typeof want.value);
      expect(eventFromRow(r).value).toBe(want.value);
    }
  });
});
