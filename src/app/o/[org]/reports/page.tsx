import Link from 'next/link';
import { requireOrg } from '@/core/authz/guards';
import { Reasons } from '@/app/_optbook/admin-ui';
import { contactNames, exemptionUse, lateOptOuts } from '@/lib/optbook/views';

export const metadata = { title: 'Reports' };

// Two reports (PRD §5b.5, §5f): every stored decision that used a transactional exemption, with what it set aside;
// and every mock send that was allowed on what was known but would have been denied on what was true.
export default async function ReportsPage({ params }: { params: Promise<{ org: string }> }) {
  const ctx = await requireOrg((await params).org);
  const [exempt, late] = await Promise.all([exemptionUse(ctx), lateOptOuts(ctx)]);
  const names = await contactNames(ctx, [...exempt, ...late].map((r) => r.contactId));
  const contact = (id: string) => <Link href={`/o/${ctx.slug}/contacts/${id}`}>{names.get(id) ?? id}</Link>;
  return (
    <main>
      <h1>Reports</h1>
      <section aria-labelledby="ex-h">
        <h2 id="ex-h">Transactional exemptions used</h2>
        <p>Only an admin can mark a message transactional. Each use is a stored decision. What counts as transactional is <strong>[legal review]</strong>.</p>
        {exempt.length ? (
          <div className="scroll" tabIndex={0} role="region" aria-label="Transactional exemptions used"><table>
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Contact</th>
                <th scope="col">Message</th>
                <th scope="col">Outcome</th>
                <th scope="col">Set aside</th>
              </tr>
            </thead>
            <tbody>
              {exempt.map((r) => (
                <tr key={r.decisionId}>
                  <td>
                    <Link href={`/o/${ctx.slug}/contacts/${r.contactId}/decisions/${r.decisionId}`}>{r.at}</Link>
                  </td>
                  <td>{contact(r.contactId)}</td>
                  <td>
                    {r.channel} {r.purpose}
                  </td>
                  <td>{r.outcome === 'allow' ? 'allowed' : 'denied'}</td>
                  <td><Reasons codes={r.exempted} /></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : (
          <p>None.</p>
        )}
      </section>
      <section aria-labelledby="late-h">
        <h2 id="late-h">Late opt-outs</h2>
        <p>Mock sends allowed on what was recorded at the time that would have been denied on what had happened by then.</p>
        <p>Known limit (D-155): this report rebuilds each message from its send row, which does not record which opt-in a confirmation was for. A confirmation sent under a rule set&rsquo;s confirmation exemption is therefore checked as a plain transactional message and is not listed here.</p>
        {late.length ? (
          <div className="scroll" tabIndex={0} role="region" aria-label="Late opt-outs"><table>
            <thead>
              <tr>
                <th scope="col">Sent</th>
                <th scope="col">Contact</th>
                <th scope="col">Message</th>
                <th scope="col">Denied in hindsight by</th>
                <th scope="col">Late events (occurred, recorded)</th>
              </tr>
            </thead>
            <tbody>
              {late.map((r, i) => (
                <tr key={`${r.contactId}-${r.send.sent_at}-${i}`}>
                  <td>{r.send.sent_at}</td>
                  <td>{contact(r.contactId)}</td>
                  <td>
                    {r.send.channel} {r.send.purpose}
                  </td>
                  <td><Reasons codes={r.hindsight_reasons} /></td>
                  <td>
                    {r.late_events.map((e) => (
                      <span key={e.event_id}>
                        <Link href={`/o/${ctx.slug}/contacts/${r.contactId}#event-${e.event_id}`}>{e.event_id}</Link> ({e.occurred_at}, {e.recorded_at}){' '}
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : (
          <p>None.</p>
        )}
      </section>
    </main>
  );
}
