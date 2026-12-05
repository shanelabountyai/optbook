'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { orgAudit } from '@/lib/optbook/ledger';
import { orgAction } from '@/core/authz/action';
import { normalizeIdentifier } from '@/lib/consent/identity';
import { setFacts } from '@/lib/optbook/admin';
import { nowTs } from '@/lib/optbook/clock';
import { OPTBOOK } from '@/lib/optbook/config';
import { createContact } from '@/lib/optbook/contacts';
import { findByIdentifier } from '@/lib/optbook/views';

// Contacts (work item 3.7): an exact lookup by address or number, posted so the identifier never appears in a URL
// (D-107), and an admin's create form (D-090, D-101). Audit rows carry ids only (D-103).
const channel = z.enum(OPTBOOK.config.catalog.channels as [string, ...string[]]);

export const findContact = orgAction(null, z.object({ channel, identifier: z.string().trim().min(1, 'Type an address or number.').max(320) }), async (ctx, i) => {
  const n = normalizeIdentifier(i.channel, i.identifier);
  const id = n.ok ? await findByIdentifier(ctx, i.channel, n.value) : null;
  if (!id) return { error: 'No contact in this org has that address or number.' };
  redirect(`/o/${ctx.slug}/contacts/${id}`);
});

const optional = z
  .string()
  .trim()
  .max(320)
  .optional()
  .transform((v) => (v ? v : undefined));
const offset = z
  .string()
  .trim()
  .max(5)
  .optional()
  .refine((v) => !v || /^-?\d{1,4}$/.test(v), 'The UTC offset is a whole number of minutes, for example -300.')
  .transform((v) => (v ? Number(v) : undefined));

const CREATE_ERRORS: Record<string, string> = {
  BAD_IDENTIFIER: 'One of the identifiers is not a valid address or number.',
  ERASED_IDENTIFIER: 'That identifier belongs to an erased contact and cannot be added again here.',
  IDENTIFIER_IN_USE: 'Another contact already has that identifier.',
  UNKNOWN_CHANNEL: 'Unknown channel.',
};

export const addContact = orgAction(
  'org.update',
  z.object({ displayName: optional, email: optional, sms: optional, region: optional, utcOffsetMinutes: offset }),
  async (ctx, i) => {
    const identifiers = [
      ...(i.email ? [{ channel: 'email', raw: i.email }] : []),
      ...(i.sms ? [{ channel: 'sms', raw: i.sms }] : []),
    ];
    const at = nowTs();
    const c = await createContact(ctx, { displayName: i.displayName, identifiers }, at);
    if (!c.ok) return { error: CREATE_ERRORS[c.error] ?? c.error };
    await orgAudit(ctx, 'optbook.contact.created', { targetType: 'contact', targetId: c.contactId, data: { channels: identifiers.map((x) => x.channel) } });
    if (i.region !== undefined || i.utcOffsetMinutes !== undefined) {
      const f = await setFacts(ctx, { contactId: c.contactId, region: i.region, utcOffsetMinutes: i.utcOffsetMinutes }, ctx.userId, at);
      if (!f.ok) return { error: `The contact was created, but its facts were refused (${f.error}). Set them on its page.` };
    }
    redirect(`/o/${ctx.slug}/contacts/${c.contactId}`);
  },
);
