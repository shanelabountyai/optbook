import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireOrg } from '@/core/authz/guards';
import { can } from '@/core/authz/permissions';
import { ActionForm } from '@/core/ui/action-form';
import { IMPORT_OUTCOMES, type ImportNote, type ImportOutcome, type RejectReason } from '@/lib/consent/import';
import { eventWords, NOTE_WORDS, OUTCOME_WORDS, REJECT_WORDS } from '@/app/_optbook/plain-words';
import { contactNames, importBatchPage } from '@/lib/optbook/views';
import { commitBatch, discardBatch, resolveHold } from './actions';

export const metadata = { title: 'Import batch' };

// One batch (AC-e6): every row with its outcome, reason and notes, filterable by outcome; the summary; commit and
// discard while previewed; held rows resolved once committed (rule 14). No cell of the file is shown (D-105).
export default async function ImportBatch({ params, searchParams }: { params: Promise<{ org: string; id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireOrg((await params).org);
  const { id } = await params;
  const q = await searchParams;
  const filter = typeof q.outcome === 'string' && (IMPORT_OUTCOMES as readonly string[]).includes(q.outcome) ? q.outcome : undefined;
  const page = await importBatchPage(ctx, id, filter);
  if (!page) notFound();
  const { batch, rows } = page;
  const names = await contactNames(ctx, rows.flatMap((r) => (r.contactId ? [r.contactId] : [])));
  const admin = can(ctx.role, 'org.update');
  const base = `/o/${ctx.slug}/imports/${id}`;
  return (
    <main>
      <h1>Import batch</h1>
      <p>
        <Link href={`/o/${ctx.slug}/imports`}>All imports</Link> · <a href={`${base}/csv`}>Download the rows as CSV</a>
      </p>
      <p>
        Source {batch.sourceLabel} · status <strong>{batch.status}</strong> · import time {batch.importTime}
        {batch.status === 'previewed' && ` · the preview can be committed until ${batch.previewExpiresAt}`}
        {batch.supersededById && (
          <>
            {' '}
            · replaced by <Link href={`/o/${ctx.slug}/imports/${batch.supersededById}`}>a fresh preview</Link>
          </>
        )}
      </p>
      {admin && batch.status === 'previewed' && (
        <section aria-labelledby="commit-h">
          <h2 id="commit-h">Commit or discard</h2>
          <ActionForm action={commitBatch.bind(null, ctx.slug)}>
            <input type="hidden" name="batchId" value={batch.id} />
            <button type="submit">Commit this preview</button>
          </ActionForm>
          <ActionForm action={discardBatch.bind(null, ctx.slug)}>
            <input type="hidden" name="batchId" value={batch.id} />
            <button type="submit" className="secondary">Discard this preview</button>
          </ActionForm>
        </section>
      )}
      <h2>Rows</h2>
      <nav aria-label="Filter rows by outcome">
        <ul className="chips">
          <li>
            <Link href={base} aria-current={filter ? undefined : 'page'}>All rows</Link>
          </li>
          {IMPORT_OUTCOMES.map((o) => (
            <li key={o}>
              <Link href={`${base}?outcome=${o}`} aria-current={filter === o ? 'page' : undefined}>
                {o}: {batch.summary[o] ?? 0}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="scroll" tabIndex={0} role="region" aria-label="Import rows">
      <table>
        <caption>{filter ? `Rows with outcome ${filter}` : 'Every row'}: {rows.length}</caption>
        <thead>
          <tr>
            <th scope="col">Row</th>
            <th scope="col">Outcome</th>
            <th scope="col">Why</th>
            <th scope="col">Notes</th>
            <th scope="col">Planned events</th>
            <th scope="col">Review</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={r.outcome === 'HOLD_REVIEW' ? 'held' : undefined}>
              <td>
                {r.rowNumber}
                {r.contactId && (
                  <>
                    {' '}
                    <Link href={`/o/${ctx.slug}/contacts/${r.contactId}`}>{names.get(r.contactId) ?? `Contact for row ${r.rowNumber}`}</Link>
                  </>
                )}
              </td>
              <td>{r.outcome}</td>
              <td>
                {r.reason ? REJECT_WORDS[r.reason as RejectReason] : OUTCOME_WORDS[r.outcome as ImportOutcome]}
                {r.reason && <span className="code">{r.reason}</span>}
              </td>
              <td>
                {r.notes.map((n) => (
                  <span key={n}>
                    {NOTE_WORDS[n as ImportNote]}
                    <span className="code">{n}</span>
                  </span>
                ))}
              </td>
              <td>{(r.outcome === 'HOLD_REVIEW' ? r.held : r.planned).map((d) => [d.type, d.channel, d.purpose, d.occurred_at].filter(Boolean).join(' ')).join('; ')}</td>
              <td>
                {r.outcome !== 'HOLD_REVIEW' ? (
                  ''
                ) : r.resolution ? (
                  `${r.resolution} at ${r.resolvedAt}`
                ) : admin && batch.status === 'committed' ? (
                  <ActionForm action={resolveHold.bind(null, ctx.slug)}>
                    <p>
                      {r.standing.length ? 'Opt-outs and suppressions on this contact’s ledger (some may no longer apply, and suppressions are never cleared by an opt-in):' : 'No opt-outs or suppressions are on this contact’s ledger.'}
                    </p>
                    {r.standing.length > 0 && (
                      <ul>
                        {r.standing.map((e) => (
                          <li key={e.event_id}>
                            {eventWords(e)}, {e.occurred_at}
                          </li>
                        ))}
                      </ul>
                    )}
                    <input type="hidden" name="rowId" value={r.id} />
                    <label htmlFor={`note-${r.id}`}>Evidence note for row {r.rowNumber}</label> <input id={`note-${r.id}`} name="note" maxLength={500} />{' '}
                    <button type="submit" name="decision" value="approve" className="danger">
                      Approve row {r.rowNumber}
                    </button>{' '}
                    <button type="submit" name="decision" value="decline" className="secondary">
                      Decline row {r.rowNumber}
                    </button>
                  </ActionForm>
                ) : (
                  'held for review'
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </main>
  );
}
