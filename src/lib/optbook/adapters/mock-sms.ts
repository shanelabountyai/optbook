// Mock SMS adapter (PRD O-3, §5c, D-064). It sends nothing: "sent" means this function wrote a SendLog row, always with
// the id of the decision that allowed it, in the caller's transaction. No provider SDK, no network, ever.
import type { Tx } from '@/core/db/rls';
import type { MockSend } from './mock-email';

export async function sendSms(tx: Tx, s: MockSend): Promise<string> {
  const row = await tx.sendLog.create({
    data: { orgId: s.orgId, contactId: s.contactId, channel: 'sms', purpose: s.purpose, sentAt: s.sentAt, decisionId: s.decisionId, messageId: s.messageId, adapter: 'mock-sms' },
    select: { id: true },
  });
  return row.id;
}
