// Row checks for optbook's admin pages and actions (INV-02 to INV-04): a row id from another org, an erased contact
// or a malformed id is notFound() before any other answer.
import { notFound } from 'next/navigation';
import { signupInOrg } from '@/lib/optbook/signup';
import { batchInOrg, contactInOrg, rowInOrg, taskInOrg } from '@/lib/optbook/views';

export async function ownContact(ctx: { orgId: string }, contactId: string): Promise<void> {
  if (!(await contactInOrg(ctx, contactId))) notFound();
}

export async function ownBatch(ctx: { orgId: string }, batchId: string) {
  const b = await batchInOrg(ctx, batchId);
  if (!b) notFound();
  return b;
}

export async function ownRow(ctx: { orgId: string }, rowId: string) {
  const r = await rowInOrg(ctx, rowId);
  if (!r) notFound();
  return r;
}

export async function ownTask(ctx: { orgId: string }, taskId: string) {
  const t = await taskInOrg(ctx, taskId);
  if (!t) notFound();
  return t;
}

export async function ownSignup(ctx: { orgId: string }, signupId: string): Promise<void> {
  if (!(await signupInOrg(ctx, signupId))) notFound();
}
