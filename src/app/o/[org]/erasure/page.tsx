import { requireOrg } from '@/core/authz/guards';
import { can } from '@/core/authz/permissions';
import { ActionForm } from '@/core/ui/action-form';
import { erasureQueue } from '@/lib/optbook/views';
import { nowTs } from '@/lib/optbook/clock';
import { requeueErasureTask } from './actions';

export const metadata = { title: 'Erasure queue' };

const STATE_WORDS: Record<string, string> = { COMPLETED: 'completed', BLOCKED: 'blocked (a system gave up)', IN_PROGRESS: 'in progress' };
const TASK_WORDS: Record<string, string> = { PENDING: 'not yet attempted', SENT: 'sent, waiting for acknowledgement', RETRY_WAIT: 'waiting to retry', ACKED: 'acknowledged', DEAD: 'gave up' };

// The erasure queue (AC-d6): each request's per-system state, due date and flags in words, overdue first.
export default async function ErasurePage({ params }: { params: Promise<{ org: string }> }) {
  const ctx = await requireOrg((await params).org);
  const at = nowTs();
  const rows = await erasureQueue(ctx, at);
  const admin = can(ctx.role, 'org.update');
  return (
    <main>
      <h1>Erasure queue</h1>
      <p>
        As of {at}. Every downstream system here is a mock. Overdue requests first, then those at risk, then by due date. The clock never pauses <strong>[legal review]</strong>.
      </p>
      {rows.length === 0 ? (
        <p>No erasure requests.</p>
      ) : (
        <ol>
          {rows.map((r) => (
            <li key={r.requestId}>
              <h2>Request {r.requestId}</h2>
              <p>
                Status: {STATE_WORDS[r.status.state]} · requested {r.requestedAt} · due {r.dueAt}
                {r.status.overdue && ' · OVERDUE'}
                {!r.status.overdue && r.status.at_risk && ' · AT RISK'}
                {r.status.state === 'COMPLETED' && ` · completed ${r.status.completed_at}${r.status.completed_late ? ' (late)' : ' (on time)'}`}
              </p>
              <table>
                <caption>Systems for request {r.requestId}</caption>
                <thead>
                  <tr>
                    <th scope="col">System</th>
                    <th scope="col">State</th>
                    <th scope="col">Attempts</th>
                    <th scope="col">Requeues</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {r.tasks.map((t) => (
                    <tr key={t.id}>
                      <th scope="row">{t.system}</th>
                      <td>{TASK_WORDS[t.state] ?? t.state}</td>
                      <td>{t.attempts}</td>
                      <td>{t.requeues}</td>
                      <td>
                        {admin && t.state === 'DEAD' ? (
                          <ActionForm action={requeueErasureTask.bind(null, ctx.slug)}>
                            <input type="hidden" name="taskId" value={t.id} />
                            <button type="submit">Requeue {t.system}</button>
                          </ActionForm>
                        ) : (
                          ''
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}
