import { requireOrg } from '@/core/authz/guards';
import { can } from '@/core/authz/permissions';
import { ActionForm } from '@/core/ui/action-form';
import { CHANNEL_LABEL, label, PURPOSE_LABEL } from '@/app/_optbook/labels';
import { nowTs } from '@/lib/optbook/clock';
import { pendingSignups, SIGNUP_LIST_LIMIT } from '@/lib/optbook/signup';
import { issueSignupLinkAction } from './actions';

export const metadata = { title: 'Pending sign-ups' };

const age = (s: number) => (s < 3600 ? `${Math.floor(s / 60)} min` : s < 86400 ? `${Math.floor(s / 3600)} h` : `${Math.floor(s / 86400)} d`);

// Pending sign-ups (D-136, D-137): masked identifiers, and an action that shows the confirm link once.
export default async function SignupsPage({ params }: { params: Promise<{ org: string }> }) {
  const ctx = await requireOrg((await params).org);
  const at = nowTs();
  const rows = await pendingSignups(ctx, at);
  const admin = can(ctx.role, 'org.update');
  return (
    <main>
      <h1>Pending sign-ups</h1>
      <p>
        People who used the public sign-up form at <code>/j/{ctx.slug}</code> and have not confirmed. Nothing is delivered: an admin passes the link on, so the proof of control is simulated <strong>[legal review]</strong>. As of {at}.
      </p>
      {rows.length === SIGNUP_LIST_LIMIT && <p>Showing the oldest {SIGNUP_LIST_LIMIT}; more are waiting.</p>}
      {rows.length === 0 ? (
        <p>No pending sign-ups.</p>
      ) : (
        <table>
          <caption>Pending sign-ups, oldest first</caption>
          <thead>
            <tr>
              <th scope="col">Channel</th>
              <th scope="col">Topic</th>
              <th scope="col">Address or number (masked)</th>
              <th scope="col">Age</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{label(CHANNEL_LABEL, r.channel)}</td>
                <td>{label(PURPOSE_LABEL, r.purpose)}</td>
                <th scope="row">{r.masked}</th>
                <td>{age(r.ageSeconds)}</td>
                <td>
                  {admin ? (
                    <ActionForm action={issueSignupLinkAction.bind(null, ctx.slug)}>
                      <input type="hidden" name="signupId" value={r.id} />
                      <button type="submit">Issue confirm link for {r.masked}</button>
                    </ActionForm>
                  ) : (
                    ''
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
