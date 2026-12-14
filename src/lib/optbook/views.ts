// Read services for the admin pages (work item 3.2). Nothing here writes. Reads use withOrg(..., { atomic: false })
// and filter by orgId explicitly; the checker and the reports read in pages, never in one long transaction (D-098).
// A page renders what these return and computes no status, reason or sentence itself.
import { withOrg, type Tx } from '@/core/db/rls';
import { explain, exposure, type Exposure, type Mode, type Trace } from '@/lib/consent/audit';
import { checkMessage, decide, type Decision } from '@/lib/consent/decide';
import { requestStatus, type RequestStatus } from '@/lib/consent/erasure';
import { compareEvents, factValue, knownAt, replay } from '@/lib/consent/ledger';
import { preferenceView, type PreferenceView } from '@/lib/consent/preferences';
import { selectRuleSet } from '@/lib/consent/ruleset';
import type { ConsentEvent } from '@/lib/consent/schema';
import { addSeconds, toEpoch } from '@/lib/consent/time';
import { OPTBOOK } from './config';
import { contactExists, loadEvents, type Ctx } from './ledger';
import { draftsFromJson, proofFromRow, sendFromRow, taskFromRow } from './repo';
import { UUID } from './public';
import { recentSends } from './send';
import { tombstoneMatchAt } from './tombstones';
import { decisionSentences, notYetKnownSentence, type Sentence } from './words';

const READ = { atomic: false } as const;
const PAGE = 200;

export type StoredDecision = {
  id: string;
  at: string;
  channel: string;
  purpose: string;
  outcome: string;
  reasons: string[];
  sentences: Sentence[];
  sends: { id: string; sentAt: string; adapter: string; messageId: string | null }[];
};

/** Display names for these contacts in this org (D-189). A contact with no name is left out. */
export async function contactNames(ctx: Ctx, ids: readonly string[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids)].filter((id) => UUID.test(id));
  if (!wanted.length) return new Map();
  const rows = await withOrg(ctx, (tx) => tx.contact.findMany({ where: { orgId: ctx.orgId, id: { in: wanted } }, select: { id: true, displayName: true } }), READ);
  return new Map(rows.flatMap((r) => (r.displayName ? [[r.id, r.displayName] as const] : [])));
}

export type ContactPage = {
  contactId: string;
  displayName: string | null;
  identifiers: { channel: string; value: string }[];
  /** Null when no rule set is in force for the contact at `at`. */
  view: PreferenceView | null;
  ruleSet: { id: string; version: number } | null;
  events: ConsentEvent[];
  decisions: StoredDecision[];
  openErasure: { requestId: string; requestedAt: string; dueAt: string } | null;
};

function stored(row: Awaited<ReturnType<typeof decisionRows>>[number]): StoredDecision {
  const p = proofFromRow(row);
  const decision: Decision = { outcome: p.outcome, reasons: p.reasons, rule_set: p.rule_set, basis: p.basis };
  const c = { at: p.inputs.at, channel: p.inputs.message.channel, purpose: p.inputs.message.purpose };
  return {
    id: row.id,
    at: row.at,
    channel: c.channel,
    purpose: c.purpose,
    outcome: row.outcome,
    reasons: p.reasons.map((r) => r.code),
    sentences: decisionSentences(decision, c),
    sends: row.sends.map((s) => ({ id: s.id, sentAt: s.sentAt, adapter: s.adapter, messageId: s.messageId })),
  };
}

function decisionRows(tx: Tx, orgId: string, contactId: string) {
  return tx.decisionRecord.findMany({ where: { orgId, contactId }, include: { sends: { orderBy: { sentAt: 'asc' } } }, orderBy: [{ at: 'desc' }, { id: 'asc' }] });
}

/** Everything the contact page shows, or null when the contact has no row in this org. */
export async function contactPage(ctx: Ctx, contactId: string, at: string): Promise<ContactPage | null> {
  return withOrg(
    ctx,
    async (tx) => {
      const { orgId } = ctx;
      const c = await tx.contact.findFirst({ where: { orgId, id: contactId }, select: { id: true, displayName: true } });
      if (!c) return null;
      const identifiers = await tx.contactIdentifier.findMany({ where: { orgId, contactId }, select: { channel: true, value: true }, orderBy: { channel: 'asc' } });
      const events = (await loadEvents(tx, orgId, contactId)).sort(compareEvents);
      const s = replay(knownAt(events, at));
      const sel = selectRuleSet(OPTBOOK.config, factValue(s, 'region'), at);
      const view = sel.ok ? preferenceView(s, sel.ruleSet, OPTBOOK.config.catalog, identifiers.map((i) => i.channel)) : null;
      const open = await tx.erasureRequest.findFirst({ where: { orgId, contactId, completedAt: null }, orderBy: { requestedAt: 'desc' } });
      return {
        contactId: c.id,
        displayName: c.displayName,
        identifiers,
        view,
        ruleSet: sel.ok ? { id: sel.ruleSet.id, version: sel.ruleSet.version } : null,
        events,
        decisions: (await decisionRows(tx, orgId, contactId)).map(stored),
        openErasure: open ? { requestId: open.id, requestedAt: open.requestedAt, dueAt: open.dueAt } : null,
      };
    },
    READ,
  );
}

/** One stored decision of one contact, or null when it is not that contact's in this org. */
export async function decisionPage(ctx: Ctx, contactId: string, decisionId: string): Promise<(StoredDecision & { inputs: unknown; fingerprint: string; ruleSet: { id: string; version: number } | null }) | null> {
  return withOrg(
    ctx,
    async (tx) => {
      const row = await tx.decisionRecord.findFirst({ where: { orgId: ctx.orgId, id: decisionId, contactId }, include: { sends: { orderBy: { sentAt: 'asc' } } } });
      if (!row) return null;
      const p = proofFromRow(row);
      return { ...stored(row), inputs: p.inputs, fingerprint: p.fingerprint, ruleSet: p.rule_set };
    },
    READ,
  );
}

export type Explained = { decision: Decision; trace: Trace; sentences: Sentence[]; notYetKnown: Sentence[] };
export type ExplainError = { ok: false; error: 'UNKNOWN_CONTACT' | 'UNKNOWN_CHANNEL' | 'UNKNOWN_PURPOSE' | 'BAD_CONFIRMS' };

/**
 * "Why" for a message at a chosen time (AC-f4, D-099): the engine's `explain` over the contact's events, its sends in
 * the window before `at`, and the tombstones as they stood at `at`, as known then or in hindsight.
 */
export async function explainAt(ctx: Ctx, contactId: string, message: { channel: string; purpose: string }, at: string, mode: Mode): Promise<({ ok: true } & Explained) | ExplainError> {
  const bad = checkMessage(message, OPTBOOK.config);
  if (bad) return { ok: false, error: bad };
  return withOrg(
    ctx,
    async (tx) => {
      const { orgId } = ctx;
      if (!(await contactExists(tx, orgId, contactId))) return { ok: false as const, error: 'UNKNOWN_CONTACT' as const };
      const events = await loadEvents(tx, orgId, contactId);
      const input = { at, message, events, recent_sends: await recentSends(tx, orgId, contactId, at), tombstone_match: await tombstoneMatchAt(tx, orgId, contactId, at) };
      const { decision, trace } = explain(input, OPTBOOK.config, mode);
      const byId = new Map(events.map((e) => [e.event_id, e]));
      return {
        ok: true as const,
        decision,
        trace,
        sentences: decisionSentences(decision, { at, ...message }),
        notYetKnown: trace.not_yet_known.map((id) => notYetKnownSentence(byId.get(id)!, at)),
      };
    },
    READ,
  );
}

export type Audience = {
  checked: number;
  outcomes: { allow: string[]; deny: string[] };
  reasons: Record<string, string[]>;
  noIdentifier: string[];
  unknown: string[];
};

/**
 * The eligibility checker (D-100): the decision for each contact in the org, or in a pasted list of ids, for one
 * message at one time. Stores nothing. Contacts are read a page at a time, each page its own read (D-098).
 */
export async function checkAudience(ctx: Ctx, args: { contactIds?: readonly string[]; message: { channel: string; purpose: string }; at: string }): Promise<({ ok: true } & Audience) | { ok: false; error: 'UNKNOWN_CHANNEL' | 'UNKNOWN_PURPOSE' | 'BAD_CONFIRMS' }> {
  const bad = checkMessage(args.message, OPTBOOK.config);
  if (bad) return { ok: false, error: bad };
  const { orgId } = ctx;
  const out: Audience = { checked: 0, outcomes: { allow: [], deny: [] }, reasons: {}, noIdentifier: [], unknown: [] };
  const given = args.contactIds ? [...new Set(args.contactIds)].sort() : null;
  const wanted = given ? given.filter((id) => UUID.test(id)) : null; // a non-uuid id never reaches a uuid column
  let cursor: string | undefined;
  const seen = new Set<string>();
  for (;;) {
    const ids = await withOrg(
      ctx,
      async (tx) =>
        (await tx.contact.findMany({
          where: { orgId, id: { ...(wanted ? { in: wanted } : {}), ...(cursor ? { gt: cursor } : {}) } },
          select: { id: true },
          orderBy: { id: 'asc' },
          take: PAGE,
        })).map((c) => c.id),
      READ,
    );
    if (!ids.length) break;
    for (const contactId of ids) {
      seen.add(contactId);
      const r = await withOrg(
        ctx,
        async (tx) => {
          const has = await tx.contactIdentifier.count({ where: { orgId, contactId, channel: args.message.channel } });
          if (!has) return null;
          return decide(
            {
              at: args.at,
              message: args.message,
              events: await loadEvents(tx, orgId, contactId),
              recent_sends: await recentSends(tx, orgId, contactId, args.at),
              tombstone_match: await tombstoneMatchAt(tx, orgId, contactId, args.at),
            },
            OPTBOOK.config,
          );
        },
        READ,
      );
      out.checked += 1;
      if (!r) {
        out.noIdentifier.push(contactId);
        continue;
      }
      out.outcomes[r.outcome].push(contactId);
      for (const reason of r.reasons) (out.reasons[reason.code] ??= []).push(contactId);
    }
    cursor = ids[ids.length - 1];
    if (ids.length < PAGE) break;
  }
  if (given) out.unknown = given.filter((id) => !seen.has(id));
  return { ok: true, ...out };
}

export type QueueRow = {
  requestId: string;
  contactId: string;
  requestedAt: string;
  dueAt: string;
  completedAt: string | null;
  status: RequestStatus;
  tasks: { id: string; system: string; state: string; attempts: number; requeues: number }[];
};

/** The erasure queue (AC-d6): every request with its computed status, overdue first, then at risk, then by due date. */
export async function erasureQueue(ctx: Ctx, at: string): Promise<QueueRow[]> {
  const rows = await withOrg(ctx, (tx) => tx.erasureRequest.findMany({ where: { orgId: ctx.orgId }, include: { tasks: { orderBy: { system: 'asc' } } } }), READ);
  const out = rows.map((r) => {
    const status = requestStatus({ request_id: r.id, due_at: r.dueAt }, r.tasks.map(taskFromRow), at, OPTBOOK.fanout);
    return {
      requestId: r.id,
      contactId: r.contactId,
      requestedAt: r.requestedAt,
      dueAt: r.dueAt,
      completedAt: r.completedAt,
      status,
      tasks: r.tasks.map((t, i) => ({ id: t.id, system: t.system, state: status.tasks[i]!.state, attempts: status.tasks[i]!.attempts, requeues: t.requeues })),
    };
  });
  return out.sort(queueOrder);
}

/** Overdue, then at risk, then the earliest due date, then request id (a total order, so the page is stable). */
export function queueOrder(a: { requestId: string; dueAt: string; status: { overdue: boolean; at_risk: boolean } }, b: typeof a): number {
  const rank = (x: typeof a) => (x.status.overdue ? 0 : x.status.at_risk ? 1 : 2);
  return rank(a) - rank(b) || toEpoch(a.dueAt) - toEpoch(b.dueAt) || (a.requestId < b.requestId ? -1 : a.requestId > b.requestId ? 1 : 0);
}

type Range = { from?: string; to?: string };
const inRange = (t: string, r: Range = {}) => (!r.from || toEpoch(t) >= toEpoch(r.from)) && (!r.to || toEpoch(t) <= toEpoch(r.to));

export type ExemptionRow = { decisionId: string; contactId: string; at: string; channel: string; purpose: string; outcome: string; exempted: string[] };

/** Every stored decision that used a transactional exemption, with what it set aside (PRD §5b.5). */
export async function exemptionUse(ctx: Ctx, range?: Range): Promise<ExemptionRow[]> {
  const out: ExemptionRow[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await withOrg(ctx, (tx) => tx.decisionRecord.findMany({ where: { orgId: ctx.orgId, ...(cursor ? { id: { gt: cursor } } : {}) }, orderBy: { id: 'asc' }, take: PAGE }), READ);
    for (const row of page) {
      const p = proofFromRow(row);
      const ex = p.reasons.find((r) => r.code === 'TRANSACTIONAL_EXEMPTION');
      if (!ex || !inRange(row.at, range)) continue;
      const exempted = 'exempted' in ex.detail ? [...ex.detail.exempted] : [];
      out.push({ decisionId: row.id, contactId: row.contactId, at: row.at, channel: p.inputs.message.channel, purpose: p.inputs.message.purpose, outcome: row.outcome, exempted });
    }
    if (page.length < PAGE) break;
    cursor = page[page.length - 1]!.id;
  }
  return out.sort((a, b) => toEpoch(b.at) - toEpoch(a.at) || (a.decisionId < b.decisionId ? -1 : 1));
}

export type LateRow = Exposure & { contactId: string };

/** The late-opt-out report (PRD §5f): per contact with sends, `exposure` over its ledger and sends. */
export async function lateOptOuts(ctx: Ctx, range?: Range): Promise<LateRow[]> {
  const { orgId } = ctx;
  const contacts = await withOrg(ctx, (tx) => tx.sendLog.findMany({ where: { orgId }, select: { contactId: true }, distinct: ['contactId'], orderBy: { contactId: 'asc' } }), READ);
  const out: LateRow[] = [];
  for (const { contactId } of contacts) {
    const { events, sends } = await withOrg(
      ctx,
      async (tx) => ({
        events: await loadEvents(tx, orgId, contactId),
        sends: (await tx.sendLog.findMany({ where: { orgId, contactId }, orderBy: [{ sentAt: 'asc' }, { id: 'asc' }] })).map(sendFromRow),
      }),
      READ,
    );
    for (const x of exposure(events, sends, OPTBOOK.config)) if (inRange(x.send.sent_at, range)) out.push({ ...x, contactId });
  }
  return out;
}

export const CONTACTS_PAGE = 50;

/** Contacts, newest first, a page at a time, with the channels they have an identifier on. */
export async function contactList(ctx: Ctx, page: number): Promise<{ rows: { id: string; displayName: string | null; channels: string[]; createdAt: Date }[]; more: boolean }> {
  return withOrg(
    ctx,
    async (tx) => {
      const rows = await tx.contact.findMany({
        where: { orgId: ctx.orgId },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: Math.max(0, page) * CONTACTS_PAGE,
        take: CONTACTS_PAGE + 1,
        select: { id: true, displayName: true, createdAt: true, identifiers: { select: { channel: true }, orderBy: { channel: 'asc' } } },
      });
      return {
        rows: rows.slice(0, CONTACTS_PAGE).map((r) => ({ id: r.id, displayName: r.displayName, createdAt: r.createdAt, channels: r.identifiers.map((i) => i.channel) })),
        more: rows.length > CONTACTS_PAGE,
      };
    },
    READ,
  );
}

/** The contact holding a normalized identifier in this org, or null. */
export async function findByIdentifier(ctx: Ctx, channel: string, value: string): Promise<string | null> {
  return withOrg(ctx, async (tx) => (await tx.contactIdentifier.findFirst({ where: { orgId: ctx.orgId, channel, value }, select: { contactId: true } }))?.contactId ?? null, READ);
}

/** True when the contact has a row in this org (an id from another org, or an erased contact, is not). */
export async function contactInOrg(ctx: Ctx, contactId: string): Promise<boolean> {
  if (!UUID.test(contactId)) return false;
  return withOrg(ctx, (tx) => contactExists(tx, ctx.orgId, contactId), READ);
}

export type BatchSummary = { id: string; sourceLabel: string; importTime: string; status: string; summary: Record<string, number>; supersededById: string | null; createdAt: Date };

/** Import batches, newest first (AC-e6). */
export async function importBatches(ctx: Ctx): Promise<BatchSummary[]> {
  const rows = await withOrg(
    ctx,
    (tx) =>
      tx.importBatch.findMany({
        where: { orgId: ctx.orgId },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: 200,
        select: { id: true, sourceLabel: true, importTime: true, status: true, summary: true, supersededById: true, createdAt: true },
      }),
    READ,
  );
  return rows.map((r) => ({ ...r, summary: r.summary as Record<string, number> }));
}

export type BatchRow = {
  id: string;
  rowNumber: number;
  outcome: string;
  reason: string | null;
  notes: string[];
  planned: { type: string; channel: string | null; purpose: string | null; occurred_at: string }[];
  held: { type: string; channel: string | null; purpose: string | null; occurred_at: string }[];
  resolution: string | null;
  resolvedAt: string | null;
  /** Held rows only: the contact the row is about and the standing opt-outs on its ledger (what approving would overturn). */
  contactId: string | null;
  standing: ConsentEvent[];
};

const STANDING_TYPES: readonly string[] = ['OPT_OUT', 'GLOBAL_UNSUBSCRIBE', 'SUPPRESSION_ADD'];

/** One batch with every stored row (no cell of the file: D-066, D-105), optionally filtered by outcome. */
export async function importBatchPage(ctx: Ctx, batchId: string, outcome?: string): Promise<{ batch: BatchSummary & { previewExpiresAt: string }; rows: BatchRow[] } | null> {
  if (!UUID.test(batchId)) return null;
  return withOrg(
    ctx,
    async (tx) => {
      const b = await tx.importBatch.findFirst({
        where: { orgId: ctx.orgId, id: batchId },
        select: { id: true, sourceLabel: true, importTime: true, status: true, summary: true, supersededById: true, createdAt: true },
      });
      if (!b) return null;
      const rows = await tx.importRow.findMany({ where: { orgId: ctx.orgId, batchId, ...(outcome ? { outcome } : {}) }, orderBy: { rowNumber: 'asc' } });
      const brief = (v: unknown) => draftsFromJson(v as never).map((d) => ({ type: d.type, channel: d.channel, purpose: d.purpose, occurred_at: d.occurred_at }));
      const standing = new Map<string, ConsentEvent[]>();
      for (const cid of new Set(rows.filter((r) => r.outcome === 'HOLD_REVIEW' && r.contactId).map((r) => r.contactId!))) {
        standing.set(cid, (await loadEvents(tx, ctx.orgId, cid)).filter((e) => STANDING_TYPES.includes(e.type)).sort(compareEvents));
      }
      return {
        batch: { ...b, summary: b.summary as Record<string, number>, previewExpiresAt: addSeconds(b.importTime, OPTBOOK.importPolicy.preview_ttl_seconds) },
        rows: rows.map((r) => ({ id: r.id, rowNumber: r.rowNumber, outcome: r.outcome, reason: r.reason, notes: r.notes, planned: brief(r.drafts), held: brief(r.heldDrafts), resolution: r.resolution, resolvedAt: r.resolvedAt, contactId: r.outcome === 'HOLD_REVIEW' ? r.contactId : null, standing: (r.contactId && standing.get(r.contactId)) || [] })),
      };
    },
    READ,
  );
}

/** The CSV a person downloads for a batch (D-105): row number, outcome, reason, notes and planned events, never a cell. */
export function batchCsv(rows: BatchRow[]): string {
  const cell = (v: string) => {
    const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const events = (xs: BatchRow['planned']) => xs.map((d) => [d.type, d.channel, d.purpose, d.occurred_at].filter(Boolean).join(' ')).join('; ');
  const lines = [['row', 'outcome', 'reason', 'notes', 'planned_events', 'held_events', 'resolution'].join(',')];
  for (const r of rows) lines.push([String(r.rowNumber), r.outcome, r.reason ?? '', r.notes.join(' '), events(r.planned), events(r.held), r.resolution ?? ''].map(cell).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

/** The batch's id and status when it is this org's, or null. */
export async function batchInOrg(ctx: Ctx, batchId: string): Promise<{ id: string; status: string; importTime: string } | null> {
  if (!UUID.test(batchId)) return null;
  return withOrg(ctx, (tx) => tx.importBatch.findFirst({ where: { orgId: ctx.orgId, id: batchId }, select: { id: true, status: true, importTime: true } }), READ);
}

/** The row's batch id when the row is this org's, or null. */
export async function rowInOrg(ctx: Ctx, rowId: string): Promise<{ batchId: string } | null> {
  if (!UUID.test(rowId)) return null;
  return withOrg(ctx, (tx) => tx.importRow.findFirst({ where: { orgId: ctx.orgId, id: rowId }, select: { batchId: true } }), READ);
}

/** The task's request when the task is this org's, or null. */
export async function taskInOrg(ctx: Ctx, taskId: string): Promise<{ requestId: string } | null> {
  if (!UUID.test(taskId)) return null;
  return withOrg(ctx, (tx) => tx.erasureTask.findFirst({ where: { orgId: ctx.orgId, id: taskId }, select: { requestId: true } }), READ);
}
