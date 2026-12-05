// Mock email adapter (PRD O-3, D-064). It sends nothing: "sent" means this function wrote a SendLog row, always with
// the id of the decision that allowed it, in the caller's transaction. No provider SDK, no network, ever.
import type { Tx } from '@/core/db/rls';

export type MockSend = { orgId: string; contactId: string; purpose: string; sentAt: string; decisionId: string; messageId: string | null };

export async function sendEmail(tx: Tx, s: MockSend): Promise<string> {
  const row = await tx.sendLog.create({
    data: { orgId: s.orgId, contactId: s.contactId, channel: 'email', purpose: s.purpose, sentAt: s.sentAt, decisionId: s.decisionId, messageId: s.messageId, adapter: 'mock-email' },
    select: { id: true },
  });
  return row.id;
}
