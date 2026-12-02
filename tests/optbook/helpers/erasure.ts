// Erasure test setup: the erasure fixture's contact (WE-01's ledger, an email and a phone) in a fresh org, and the
// worker driven along a golden case's timeline with per-test scripts (D-065).
import { withOrg } from '@/core/db/rls';
import { toEpoch } from '@/lib/consent/time';
import type { ScriptStep } from '@/lib/optbook/config';
import { registry } from '@/lib/optbook/config';
import { normalizeIdentifier } from '@/lib/consent/identity';
import { requestErasure } from '@/lib/optbook/erasure';
import { runErasureWorker, type WorkerDeps } from '@/lib/optbook/erasure-worker';
import { decisionCase, loadGolden } from '../../consent/helpers/golden';
import { insertEvents, newOrg, rawContact } from './db';

export const ERASURE = loadGolden('erasure');
export const REQUEST_AT: string = ERASURE.request.at;
export const POLICY = ERASURE.policy;

export async function erasureContact(identifiers = ERASURE.identifiers as { channel: string; raw: string }[]) {
  const { orgId, ctx } = await newOrg();
  const ids = identifiers.map((i) => {
    const n = normalizeIdentifier(i.channel, i.raw);
    if (!n.ok) throw new Error('bad fixture identifier');
    return { channel: i.channel, value: n.value };
  });
  const contactId = await rawContact(orgId, ids);
  await insertEvents(orgId, contactId, decisionCase(ERASURE.start_case).input.events);
  return { orgId, ctx, contactId, ids };
}

export async function requested(c: { ctx: { orgId: string }; contactId: string }, at = REQUEST_AT) {
  const r = await requestErasure(c.ctx, c.contactId, { kind: 'user' }, at);
  if (!r.ok) throw new Error(r.error);
  return r;
}

export const silentScripts = (): Record<string, ScriptStep[]> => Object.fromEntries(registry().map((s) => [s, [{ outcome: 'silent', after_seconds: 0 }]]));
export const ackScripts = (after = 5): Record<string, ScriptStep[]> => Object.fromEntries(registry().map((s) => [s, [{ outcome: 'ack', after_seconds: after }]]));
export const deps = (scripts: Record<string, ScriptStep[]>): WorkerDeps => ({ policy: POLICY, scripts });

type FixtureEvent = { system: string; type: 'ATTEMPT' | 'ACK' | 'NACK' | 'REQUEUE'; at: string };

/**
 * Turns a golden case's event list into what the services see: per system, a script with one step per ATTEMPT (the
 * answer that follows it, and when), the worker run times (attempts and answers), and the answers that follow no
 * attempt of their own (a late ACK on a DEAD task, a second ACK), which arrive through recordTaskResponse.
 */
export function timeline(events: FixtureEvent[]) {
  const scripts = silentScripts();
  for (const s of Object.keys(scripts)) scripts[s] = [];
  const open: Record<string, string | null> = {};
  const runs = new Set<string>();
  const extras: FixtureEvent[] = [];
  for (const e of events) {
    if (e.type === 'ATTEMPT') {
      scripts[e.system]!.push({ outcome: 'silent', after_seconds: 0 });
      open[e.system] = e.at;
      runs.add(e.at);
    } else if ((e.type === 'ACK' || e.type === 'NACK') && open[e.system]) {
      const steps = scripts[e.system]!;
      steps[steps.length - 1] = { outcome: e.type === 'ACK' ? 'ack' : 'nack', after_seconds: toEpoch(e.at) - toEpoch(open[e.system]!) };
      open[e.system] = null;
      runs.add(e.at);
    } else extras.push(e);
  }
  for (const s of Object.keys(scripts)) if (!scripts[s]!.length) scripts[s] = [{ outcome: 'silent', after_seconds: 0 }];
  return { scripts, runs: [...runs].sort(), extras };
}

export async function taskRows(ctx: { orgId: string }, requestId: string) {
  return withOrg(ctx, (tx) => tx.erasureTask.findMany({ where: { orgId: ctx.orgId, requestId }, orderBy: { system: 'asc' } }));
}

export { runErasureWorker };
