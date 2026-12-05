import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireOrg } from '@/core/authz/guards';
import { Sentences } from '@/app/_optbook/admin-ui';
import { verifyStoredDecision } from '@/lib/optbook/proof';
import { UUID } from '@/lib/optbook/public';
import { decisionPage } from '@/lib/optbook/views';

export const metadata = { title: 'Stored decision' };

// One stored decision (PRD §5f): its inputs, outcome, reasons in sentences, and whether it recomputes the same.
export default async function DecisionDetail({ params }: { params: Promise<{ org: string; id: string; decisionId: string }> }) {
  const ctx = await requireOrg((await params).org);
  const { id, decisionId } = await params;
  if (!UUID.test(id) || !UUID.test(decisionId)) notFound();
  const d = await decisionPage(ctx, id, decisionId);
  if (!d) notFound();
  const v = await verifyStoredDecision(ctx, decisionId);
  return (
    <main>
      <h1>Stored decision</h1>
      <p>
        <Link href={`/o/${ctx.slug}/contacts/${id}`}>Back to the contact</Link>
      </p>
      <p>
        {d.at}: {d.channel} {d.purpose}, <strong>{d.outcome === 'allow' ? 'allowed' : 'denied'}</strong>
        {d.ruleSet && ` under ${d.ruleSet.id} version ${d.ruleSet.version}`}.
      </p>
      <h2>Why</h2>
      <Sentences items={d.sentences} base={`/o/${ctx.slug}/contacts/${id}`} />
      <h2>Recomputed from the stored inputs and the ledger</h2>
      <p role="status">{v.ok ? (v.result === 'MATCH' ? 'MATCH: the stored decision recomputes the same.' : `MISMATCH in: ${v.fields.join(', ')}.`) : 'Could not verify.'}</p>
      <h2>Mock sends</h2>
      {d.sends.length ? (
        <ul>
          {d.sends.map((s) => (
            <li key={s.id}>
              {s.sentAt}: the {s.adapter} mock adapter wrote a row (message {s.messageId ?? 'none'})
            </li>
          ))}
        </ul>
      ) : (
        <p>None.</p>
      )}
      <h2>Stored inputs</h2>
      <p>Fingerprint {d.fingerprint}</p>
      <pre>{JSON.stringify(d.inputs, null, 2)}</pre>
    </main>
  );
}
