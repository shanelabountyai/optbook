'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { orgAudit } from '@/lib/optbook/ledger';
import { orgAction, ref } from '@/core/authz/action';
import type { OrgCtx } from '@/core/authz/guards';
import { ownContact } from '@/app/_optbook/guards';
import { REASON_LABEL } from '@/app/_optbook/plain-words';
import { recordRestrictive, setFacts } from '@/lib/optbook/admin';
import { nowTs } from '@/lib/optbook/clock';
import { OPTBOOK } from '@/lib/optbook/config';
import { requestErasure } from '@/lib/optbook/erasure';
import { adminSend, issueLink, requestConfirmation } from '@/lib/optbook/links';
import { marketingPurposes } from '@/lib/consent/schema';

// Admin writes on one contact (work item 3.7, D-090, D-101). Each is orgAction('org.update', …); the contact must be
// this org's (notFound otherwise) before any other answer. No action here records an opt-in. Links are shown once and
// stored nowhere (D-093).
const { catalog } = OPTBOOK.config;
const channel = z.enum(catalog.channels as [string, ...string[]]);
const purpose = z.enum(Object.keys(catalog.purposes) as [string, ...string[]]);
const marketing = z.enum(marketingPurposes(catalog) as [string, ...string[]]);
const page = (ctx: OrgCtx, id: string) => `/o/${ctx.slug}/contacts/${id}`;

const CODES: Record<string, string> = {
  MISSING_EVIDENCE: 'Add a note saying where this comes from (a ticket or a request).',
  COMPLAINT_NOT_CLEARABLE: 'A complaint suppression cannot be cleared.',
  'BAD_FIELD:value': 'The value is out of range (a UTC offset is between -720 and 840 minutes).',
  'MISSING_FIELD:channel': 'Choose a channel.',
  'MISSING_FIELD:kind': 'Choose the suppression kind.',
  NO_IDENTIFIER: 'This contact has no identifier on that channel.',
  NOT_PENDING: 'That pair is not waiting for confirmation, so no confirmation was requested.',
  PURPOSE_NOT_CONSENTABLE: 'Transactional is not a purpose a person subscribes to.',
  PURPOSE_REQUIRED: 'A confirm link names one purpose.',
  CONTACT_ERASED: 'This contact has been erased.',
  ERASURE_ALREADY_OPEN: 'An erasure request is already open for this contact.',
  NO_RULE_SET_IN_FORCE: 'No rule set is in force for this contact, so an erasure deadline cannot be set.',
};
const say = (code: string) => ({ error: CODES[code] ?? `Refused: ${code}` });

export const recordRestrictiveFact = orgAction(
  'org.update',
  z.object({
    contactId: ref('contact'),
    kind: z.enum(['global_unsubscribe', 'suppression_add', 'suppression_clear']),
    channel: channel.optional(),
    suppression: z.enum(['hard_bounce', 'complaint']).optional(),
    note: z.string().trim().max(500),
  }),
  async (ctx, i) => {
    await ownContact(ctx, i.contactId);
    const r = await recordRestrictive(ctx, { contactId: i.contactId, kind: i.kind, channel: i.kind === 'global_unsubscribe' ? undefined : i.channel, suppression: i.kind === 'global_unsubscribe' ? undefined : i.suppression, note: i.note }, ctx.userId, nowTs());
    if (!r.ok) return say(r.error);
    revalidatePath(page(ctx, i.contactId));
    return { notice: 'Recorded.' };
  },
);

// The offset is checked in the body, after the row check: a schema refusal would answer before notFound (INV-02).
export const setContactFacts = orgAction(
  'org.update',
  z.object({ contactId: ref('contact'), region: z.string().trim().max(40).optional(), utcOffsetMinutes: z.string().trim().max(6).optional() }),
  async (ctx, i) => {
    await ownContact(ctx, i.contactId);
    if (i.utcOffsetMinutes && !/^-?\d{1,4}$/.test(i.utcOffsetMinutes)) return { error: 'The UTC offset is a whole number of minutes, for example -300.' };
    const utcOffsetMinutes = i.utcOffsetMinutes ? Number(i.utcOffsetMinutes) : undefined;
    const r = await setFacts(ctx, { contactId: i.contactId, region: i.region || undefined, utcOffsetMinutes }, ctx.userId, nowTs());
    if (!r.ok) return say(r.error);
    revalidatePath(page(ctx, i.contactId));
    return { notice: r.appended ? 'Facts recorded.' : 'Nothing to record.' };
  },
);

export const mockSend = orgAction('org.update', z.object({ contactId: ref('contact'), channel, purpose }), async (ctx, i) => {
  await ownContact(ctx, i.contactId);
  const r = await adminSend(ctx, { contactId: i.contactId, channel: i.channel, purpose: i.purpose }, ctx.userId, nowTs);
  if (!r.ok) return say(r.error);
  revalidatePath(page(ctx, i.contactId));
  const why = r.decision.reasons.map((x) => `${REASON_LABEL[x.code]} [${x.code}]`).join(', ');
  return { notice: r.decision.outcome === 'allow' ? `Allowed; the mock adapter wrote a row${why ? ` (${why})` : ''}. Nothing was sent anywhere.` : `Denied: ${why}. The decision is stored.` };
});

export const issueContactLink = orgAction(
  'org.update',
  z.object({ contactId: ref('contact'), scope: z.enum(['preferences', 'unsubscribe', 'confirm']), channel, purpose: z.union([marketing, z.literal('')]).optional() }),
  async (ctx, i) => {
    await ownContact(ctx, i.contactId);
    const r = await issueLink(ctx, { contactId: i.contactId, scope: i.scope, channel: i.channel, purpose: i.purpose || null }, ctx.userId, nowTs());
    if (!r.ok) return say(r.error);
    return { notice: `Shown once, stored nowhere: ${r.url}` };
  },
);

export const requestContactConfirmation = orgAction('org.update', z.object({ contactId: ref('contact'), channel, purpose: marketing }), async (ctx, i) => {
  await ownContact(ctx, i.contactId);
  const r = await requestConfirmation(ctx, { contactId: i.contactId, channel: i.channel, purpose: i.purpose }, ctx.userId, nowTs);
  if (!r.ok) return say(r.error);
  revalidatePath(page(ctx, i.contactId));
  if (!r.url) return { notice: `The confirmation message was denied (${r.decision.reasons.map((x) => x.code).join(', ')}); no link was issued. The decision is stored.` };
  return { notice: `Confirmation allowed (a mock adapter wrote a row). The link that message would carry, shown once: ${r.url}` };
});

export const requestContactErasure = orgAction('org.update', z.object({ contactId: ref('contact'), confirmation: z.string().trim().max(64) }), async (ctx, i) => {
  await ownContact(ctx, i.contactId);
  if (i.confirmation !== i.contactId) return { error: 'Type the contact id exactly to confirm the erasure request.' };
  const r = await requestErasure(ctx, i.contactId, { kind: 'user', id: ctx.userId }, nowTs());
  if (!r.ok) return say(r.error);
  await orgAudit(ctx, 'optbook.erasure.requested', { targetType: 'contact', targetId: i.contactId, data: { requestId: r.requestId, dueAt: r.dueAt } });
  revalidatePath(page(ctx, i.contactId));
  return { notice: `Erasure requested; due ${r.dueAt}. The mock downstream systems are worked by the erasure job.` };
});
