// Row checks for optbook's admin pages and actions (INV-02 to INV-04): a row id from another org, an erased contact
// or a malformed id is notFound() before any other answer.
import { notFound } from 'next/navigation';
import { contactInOrg } from '@/lib/optbook/views';

export async function ownContact(ctx: { orgId: string }, contactId: string): Promise<void> {
  if (!(await contactInOrg(ctx, contactId))) notFound();
}
