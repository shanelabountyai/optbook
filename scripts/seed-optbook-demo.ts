import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { db } from '@/core/db'; // importing it is what refuses a cloud database (INV-18, INV-27)
import { withOrg } from '@/core/db/rls';
import type { ImportMapping } from '@/lib/consent/import';
import { REASON_ORDER, type EventDraft, type ReasonCode } from '@/lib/consent/schema';
import { addSeconds, toEpoch } from '@/lib/consent/time';
import { OPTBOOK } from '@/lib/optbook/config';
import { createContact } from '@/lib/optbook/contacts';
import { requestErasure, resubscribeAfterErasure } from '@/lib/optbook/erasure';
import { runErasureWorker, shippedDeps, type WorkerDeps } from '@/lib/optbook/erasure-worker';
import { commitImport, previewImport } from '@/lib/optbook/import';
import { appendDrafts, type Ctx } from '@/lib/optbook/ledger';
import { sendMessage } from '@/lib/optbook/send';
import { checkAudience } from '@/lib/optbook/views';
import {
  ADA_NAME,
  allMessages,
  DEMO_AT,
  DEMO_EARLY_AT,
  DEMO_ORG,
  demoEmail,
  demoName,
  demoPhone,
  ERASED_AT,
  IMPORT_COMMIT_AT,
  IMPORT_PREVIEW_AT,
  MARKER_AT,
  MARKER_CASE,
  OVERDUE_AT,
  OVERDUE_NAME,
  REASON_SOURCES,
  RESUBSCRIBE_AT,
} from './seed-optbook-demo-data';

export * from './seed-optbook-demo-data';

// The optbook part of the demo seed (Phase 4 work item 4.1, D-164 to D-175). Called by scripts/seed-demo.ts after the
// template seed, for the `acme` demo org. Every row is written through optbook's services (createContact, appendDrafts,
// sendMessage, requestErasure, the erasure worker, previewImport, commitImport, resubscribeAfterErasure), never by SQL,
// so each is a row the product could have written. Nothing here is random: names, addresses, numbers and times are
// derived from the golden case ids and the fixed times in seed-optbook-demo-data.ts (D-174); row ids are the services' own uuids (D-060).
// Synthetic data only: addresses on example.com, numbers +1555010xxxx. Every send is a row written by a mock adapter.

type GoldenEvent = Record<string, unknown> & { event_id: string; type: string; recorded_at: string };
type GoldenSend = { channel: string; purpose: string; sent_at: string };
type GoldenCase = { id: string; input: { at: string; message: { channel: string; purpose: string }; events: GoldenEvent[]; recent_sends: GoldenSend[] } };

const golden = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/golden/${name}.json`, import.meta.url), 'utf8'));
const DECISIONS: GoldenCase[] = golden('decisions').cases;
const IMPORT = golden('import') as { csv: string; mapping: ImportMapping; contacts: { identifier: string; events: GoldenEvent[] }[]; tombstoned: { identifier: string }[] };
const IMPORT_CSV = readFileSync(new URL(`../${IMPORT.csv}`, import.meta.url), 'utf8');

/** Sends added to the golden ones so both reports have rows (D-171): WE-20's transactional send, AU-03's send to WE-27. */
const EXTRA_SENDS: Record<string, GoldenSend[]> = {
  'WE-20': [{ channel: 'email', purpose: 'transactional', sent_at: '2026-11-20T15:00:00Z' }],
  'WE-27': [{ channel: 'email', purpose: 'newsletter', sent_at: '2026-11-20T15:00:00Z' }],
};

const toDraft = (e: GoldenEvent): EventDraft => {
  const d: Record<string, unknown> = { ...e };
  delete d.event_id;
  delete d.recorded_at;
  delete d.contact_id;
  return d as unknown as EventDraft;
};

function must<T extends { ok: boolean }>(what: string, r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error(`seed-optbook-demo: ${what} refused: ${JSON.stringify(r)}`);
  return r as Extract<T, { ok: true }>;
}

/** One golden ledger for a new contact: events at their recorded times, sends at their times, in time order. */
async function seedCase(ctx: Ctx, c: GoldenCase, n: number, report: string[]) {
  const events = c.input.events.filter((e) => e.type !== 'ERASURE_REQUESTED'); // WE-23's comes from requestErasure (D-169)
  const sends = [...c.input.recent_sends, ...(EXTRA_SENDS[c.id] ?? [])];
  const byTime = new Map<string, GoldenEvent[]>();
  for (const e of events) byTime.set(e.recorded_at, [...(byTime.get(e.recorded_at) ?? []), e]);
  type Step = { at: string; order: number; run: (contactId: string) => Promise<void> };
  const steps: Step[] = [
    ...[...byTime].map(([at, es]) => ({ at, order: 0, run: async (cid: string) => void must(`${c.id} events at ${at}`, await appendDrafts(ctx, cid, es.map(toDraft), at)) })),
    ...sends.map((s) => ({
      at: s.sent_at,
      order: 1, // on a tie the events come first, as a golden ledger knows every event recorded at `at`
      run: async (cid: string) => {
        const r = must(`${c.id} send at ${s.sent_at}`, await sendMessage(ctx, { contactId: cid, channel: s.channel, purpose: s.purpose }, s.sent_at));
        if (r.decision.outcome !== 'allow') report.push(`${c.id}: the send at ${s.sent_at} was denied (${r.decision.reasons.map((x) => x.code).join(', ')}); no mock row`);
      },
    })),
  ].sort((a, b) => toEpoch(a.at) - toEpoch(b.at) || a.order - b.order);
  const created = must(
    `${c.id} contact`,
    await createContact(ctx, { displayName: demoName(c.id), identifiers: [{ channel: 'email', raw: demoEmail(c.id) }, { channel: 'sms', raw: demoPhone(100 + n) }] }, steps[0]!.at),
  );
  for (const s of steps) await s.run(created.contactId);
  return created.contactId;
}

/** Runs the worker for this org only (D-166), from `from` every `step` seconds, until `done` or `max` runs. */
async function workUntil(orgId: string, from: string, step: number, max: number, deps: WorkerDeps, done: () => Promise<boolean>) {
  for (let i = 0; i < max; i += 1) {
    const r = await runErasureWorker(addSeconds(from, i * step), deps, { orgIds: [orgId] });
    if (r.failedOrgs.length) throw new Error(`seed-optbook-demo: erasure worker failed: ${r.failedOrgs.join('; ')}`);
    if (await done()) return addSeconds(from, i * step);
  }
  throw new Error(`seed-optbook-demo: the erasure worker did not finish within ${max} runs from ${from}`);
}

/**
 * The demo org and its admin (Org and User have no orgId, so they are read with the plain client, as
 * src/lib/optbook/orgs.ts reads Org, D-057), then whether the seed already ran, inside withOrg. The seed works one org
 * and never uses the system client (INV-32).
 */
async function ids() {
  const org = await db.org.findUnique({ where: { slug: DEMO_ORG }, select: { id: true } });
  const admin = await db.user.findUnique({ where: { email: 'admin@acme.demo.test' }, select: { id: true } });
  if (!org || !admin) throw new Error('seed-optbook-demo: run the template demo seed first (no acme org or admin user)');
  const orgId = org.id;
  return withOrg({ orgId }, async (tx) => {
    // The marker is WE-23's request row, which stays (with completedAt set) even if a cron run completes it (D-178).
    const done = (await tx.erasureRequest.count({ where: { orgId, requestedAt: MARKER_AT } })) > 0;
    // Before a first run the org must hold no optbook data at all: the seed runs the worker for this org at back-dated
    // times and would step anyone else's open request, stale a previewed import, or clash on an address (D-179).
    const existing = (await tx.contact.count({ where: { orgId } })) + (await tx.erasureRequest.count({ where: { orgId } })) + (await tx.importBatch.count({ where: { orgId } }));
    return { orgId, adminId: admin.id, done, existing };
  });
}

/** Writes the demo rows once, into an org with no optbook data. A second run finds the marker and writes nothing (D-173, D-178). */
async function seedOnce(orgId: string, adminId: string): Promise<string[]> {
  const ctx: Ctx = { orgId };
  const notes: string[] = [];
  const actor = { kind: 'user' as const, id: adminId };

  // 1. One contact per golden decision case (D-164), except WE-29, whose suppression comes from step 2 (D-168).
  const cases = DECISIONS.filter((c) => c.id !== 'WE-29');
  const contactOf = new Map<string, string>();
  for (const c of cases) contactOf.set(c.id, await seedCase(ctx, c, Number(c.id.slice(3)), notes));

  // 2. Two completed erasures: the import sample's tombstoned address (stays active), and an address that re-subscribes
  // after the demo time, so its tombstone stood at the demo time (ERASED_SUPPRESSED, WE-29's reason).
  const gone = must('erased contact', await createContact(ctx, { displayName: 'Demo erased (import sample)', identifiers: [{ channel: 'email', raw: IMPORT.tombstoned[0]!.identifier }] }, '2026-08-01T09:00:00Z'));
  const before29 = must('erased contact', await createContact(ctx, { displayName: 'Demo erased (before WE-29)', identifiers: [{ channel: 'email', raw: demoEmail('WE-29') }, { channel: 'sms', raw: demoPhone(129) }] }, '2026-08-01T09:00:00Z'));
  const e1 = must('erasure', await requestErasure(ctx, gone.contactId, actor, ERASED_AT));
  const e2 = must('erasure', await requestErasure(ctx, before29.contactId, actor, ERASED_AT));
  await workUntil(orgId, ERASED_AT, 300, 48, shippedDeps(), async () =>
    withOrg({ orgId }, async (tx) => (await tx.erasureRequest.count({ where: { orgId, id: { in: [e1.requestId, e2.requestId] }, completedAt: { not: null } } })) === 2),
  );

  // 3. The PRD's import sample (IM-01..IM-18) against ada's starting ledger, committed before the demo time; row 2
  // (IM-02) stays held for a person (D-172).
  const ada = IMPORT.contacts[0]!;
  const adaId = must('ada', await createContact(ctx, { displayName: ADA_NAME, identifiers: [{ channel: 'email', raw: ada.identifier }] }, ada.events[0]!.recorded_at)).contactId;
  for (const e of ada.events) must('ada event', await appendDrafts(ctx, adaId, [toDraft(e)], e.recorded_at));
  const batch = await previewImport(ctx, { csv: IMPORT_CSV, mapping: IMPORT.mapping, userId: adminId }, IMPORT_PREVIEW_AT);
  if (!batch.ok) throw new Error(`seed-optbook-demo: import preview refused: ${batch.error} row ${batch.row}`);
  const committed = await commitImport(ctx, batch.batchId, adminId, IMPORT_COMMIT_AT);
  if (!committed.ok) throw new Error(`seed-optbook-demo: import commit refused: ${committed.error}`);

  // 4. An erasure request overdue at the demo time, with one task that gave up: the worker runs with a demo script in
  // which warehouse_mock never answers (scripts are mock data; config/optbook/downstream.json is unchanged, D-170).
  const overdue = must('overdue contact', await createContact(ctx, { displayName: OVERDUE_NAME, identifiers: [{ channel: 'email', raw: 'overdue.demo@example.com' }, { channel: 'sms', raw: demoPhone(9001) }] }, '2026-09-15T09:00:00Z'));
  const r = must('overdue erasure', await requestErasure(ctx, overdue.contactId, actor, OVERDUE_AT));
  const silent: WorkerDeps = { ...shippedDeps(), scripts: { ...shippedDeps().scripts, warehouse_mock: [{ outcome: 'silent', after_seconds: 0 }] } };
  await workUntil(orgId, OVERDUE_AT, 3600, 96, silent, async () =>
    withOrg({ orgId }, async (tx) => (await tx.erasureTask.count({ where: { orgId, requestId: r.requestId, system: 'warehouse_mock', state: 'DEAD' } })) === 1),
  );

  // 5. The re-subscription after the demo time (D-168): a new contact with the erased address; the tombstone is lifted then.
  must('re-subscribe', await resubscribeAfterErasure(ctx, { channel: 'email', identifier: demoEmail('WE-29'), purpose: 'newsletter', evidenceRef: 'demo/resubscribe/WE-29', verifiedChannel: 'email' }, RESUBSCRIBE_AT));

  // 6. Last, the marker: WE-23's erasure request at its golden time. The worker never runs after it, so it is still in
  // progress at the demo time (D-169).
  const we23 = DECISIONS.find((c) => c.id === MARKER_CASE)!.input.events.find((e) => e.type === 'ERASURE_REQUESTED')!;
  if (we23.recorded_at !== MARKER_AT) throw new Error('seed-optbook-demo: MARKER_AT is not WE-23\'s erasure time');
  must('WE-23 erasure', await requestErasure(ctx, contactOf.get(MARKER_CASE)!, actor, MARKER_AT));
  return notes;
}

/** Holds a session-level advisory lock on its own connection while `fn` runs, so two seeds never interleave (D-173). */
async function withSeedLock<T>(fn: () => Promise<T>): Promise<T> {
  const url = (process.env.DATABASE_URL ?? '').split('?')[0]; // the app's own connection string; a lock needs no other role
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(`SELECT pg_advisory_lock(hashtextextended('optbook:demo-seed', 0))`);
    return await fn();
  } finally {
    await client.query(`SELECT pg_advisory_unlock(hashtextextended('optbook:demo-seed', 0))`).catch(() => undefined);
    await client.end();
  }
}

export type DemoSummary = { counts: Record<string, number>; reasonsAtDemo: ReasonCode[]; reasonsAtEarly: ReasonCode[] };

/**
 * What the seeded org holds, counted from the database, and (unless `reasons: false`) the reason codes the checker
 * reports over every message at the two fixed times. A run that wrote nothing prints the counts only (D-175).
 */
export async function demoSummary(orgId: string, opts: { reasons?: boolean } = {}): Promise<DemoSummary> {
  const counts = await withOrg({ orgId }, async (tx) => ({
    contacts: await tx.contact.count({ where: { orgId } }),
    identifiers: await tx.contactIdentifier.count({ where: { orgId } }),
    events: await tx.consentEvent.count({ where: { orgId } }),
    storedDecisions: await tx.decisionRecord.count({ where: { orgId } }),
    mockSends: await tx.sendLog.count({ where: { orgId } }),
    erasureRequests: await tx.erasureRequest.count({ where: { orgId } }),
    erasuresCompleted: await tx.erasureRequest.count({ where: { orgId, completedAt: { not: null } } }),
    deadTasks: await tx.erasureTask.count({ where: { orgId, state: 'DEAD' } }),
    tombstonesActive: await tx.tombstone.count({ where: { orgId, status: 'active' } }),
    tombstonesLifted: await tx.tombstone.count({ where: { orgId, status: 'lifted' } }),
    importBatches: await tx.importBatch.count({ where: { orgId } }),
    importRows: await tx.importRow.count({ where: { orgId } }),
    heldRowsOpen: await tx.importRow.count({ where: { orgId, outcome: 'HOLD_REVIEW', resolution: null } }),
  }));
  const reasonsAt = async (at: string) => {
    const seen = new Set<string>();
    for (const message of allMessages(OPTBOOK.config.catalog)) {
      const r = await checkAudience({ orgId }, { message, at });
      if (r.ok) for (const code of Object.keys(r.reasons)) seen.add(code);
    }
    return REASON_ORDER.filter((c) => seen.has(c));
  };
  if (opts.reasons === false) return { counts, reasonsAtDemo: [], reasonsAtEarly: [] };
  return { counts, reasonsAtDemo: await reasonsAt(DEMO_AT), reasonsAtEarly: await reasonsAt(DEMO_EARLY_AT) };
}

/** Seeds the acme org's optbook data once and prints what it holds. Returns whether this run wrote anything. */
export async function seedOptbookDemo(): Promise<{ seeded: boolean; orgId: string; lines: string[] }> {
  return withSeedLock(async () => {
    const { orgId, adminId, done, existing } = await ids();
    let notes: string[] = [];
    if (!done) {
      if (existing) throw new Error(`seed-optbook-demo: the ${DEMO_ORG} org already holds optbook data (${existing} contacts, erasure requests or import batches) and the demo seed has not run. It seeds an empty org only. Reset the database (see "Reset" in docs/DEMO.md) and seed again.`);
      notes = await seedOnce(orgId, adminId);
    }
    const s = await demoSummary(orgId, { reasons: !done });
    const missing = REASON_ORDER.filter((c) => !s.reasonsAtDemo.includes(c));
    const lines = [
      `optbook demo (${DEMO_ORG}): ${done ? 'already seeded, nothing written' : 'seeded'}; demo time ${DEMO_AT}`,
      `  ${Object.entries(s.counts).map(([k, v]) => `${k} ${v}`).join(', ')}`,
      ...(done
        ? []
        : [
            `  reason codes at ${DEMO_AT}: ${s.reasonsAtDemo.length} of ${REASON_ORDER.length}${missing.length ? ` (not at that time: ${missing.join(', ')})` : ''}`,
            `  reason codes at ${DEMO_EARLY_AT}: ${s.reasonsAtEarly.join(', ') || 'none'}`,
            ...Object.entries(REASON_SOURCES).map(([code, src]) => `  ${code}: ${src.caseId} (${src.message.channel}/${src.message.purpose})`),
          ]),
      ...notes.map((n) => `  note: ${n}`),
    ];
    return { seeded: !done, orgId, lines };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = await seedOptbookDemo();
  console.log(r.lines.join('\n'));
  await db.$disconnect();
}
