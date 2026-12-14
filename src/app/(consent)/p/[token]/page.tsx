// public: the preference token is the credential (D-091); the org comes from the verified token, never the URL
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { clientIp } from '@/core/http';
import { CHANNEL_LABEL, label, PURPOSE_LABEL, STATUS_WORDS } from '@/app/_optbook/labels';
import { Sender, TooMany } from '@/app/_optbook/public-ui';
import { nowTs } from '@/lib/optbook/clock';
import { OPTBOOK } from '@/lib/optbook/config';
import { publicLimit } from '@/lib/optbook/guard';
import { orgName } from '@/lib/optbook/orgs';
import { preferencePage, resolveToken } from '@/lib/optbook/public';

// The preference center (PRD §5c). GET never writes an optbook table (AC-c4); the save is a POST to ./save.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your message preferences', robots: { index: false, follow: false } };

const SAVE_ERRORS: Record<string, string> = {
  NO_RULE_SET_IN_FORCE: 'Your preferences cannot be changed here right now. You can still unsubscribe.',
  NO_IDENTIFIER: 'One of the choices is for a channel we have no address or number for, so nothing was saved.',
};

export default async function PreferencesPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token } = await params;
  if (!(await publicLimit('preferences', clientIp(await headers()), token))) return <TooMany />;
  const at = nowTs();
  const r = await resolveToken(token, at);
  if (r.kind !== 'ok' || !r.allows.includes('unsubscribe')) notFound();
  const q = await searchParams;
  const page = await preferencePage(r, at);
  const sender = <Sender name={await orgName(r.ctx.orgId)} />;

  if (page.kind === 'unsubscribe_only') {
    return (
      <main>
        <h1>Unsubscribe</h1>
        {sender}
        <p>{page.viewAllowed ? 'Your preferences cannot be changed here right now.' : 'This link can no longer change your preferences.'} It can still unsubscribe you from marketing on {label(CHANNEL_LABEL, page.channel).toLowerCase()}.</p>
        <form method="post" action={`/u/${token}/unsubscribe`}>
          <button type="submit">Unsubscribe from {label(CHANNEL_LABEL, page.channel).toLowerCase()} marketing</button>
        </form>
      </main>
    );
  }

  const offered = page.channels.filter((c) => page.view.channels[c]!.offered);
  const error = typeof q.error === 'string' ? (SAVE_ERRORS[q.error] ?? 'Nothing was saved. Check your choices and try again.') : null;
  return (
    <main>
      <h1>Your message preferences</h1>
      {sender}
      {q.saved === '1' && <p role="status">These are your choices as recorded now.</p>}
      {page.view.global_unsubscribe && <p role="status">You are unsubscribed from all marketing on every channel.</p>}
      {error && <p role="alert">{error}</p>}
      <form method="post" action={`/p/${token}/save`}>
        {offered.map((c) => (
          <fieldset key={c}>
            <legend>{label(CHANNEL_LABEL, c)}</legend>
            <input type="hidden" name="c" value={c} />
            <ul>
              {page.purposes.map((p) => {
                const status = page.view.channels[c]!.purposes[p]!;
                const id = `p-${c}-${p}`;
                return (
                  <li key={p}>
                    <input type="checkbox" id={id} name={`p.${c}.${p}`} defaultChecked={status !== 'off'} />{' '}
                    <label htmlFor={id}>
                      {label(PURPOSE_LABEL, p)} by {label(CHANNEL_LABEL, c).toLowerCase()} (now {STATUS_WORDS[status]})
                    </label>
                  </li>
                );
              })}
            </ul>
            <label htmlFor={`f-${c}`}>How often by {label(CHANNEL_LABEL, c).toLowerCase()}</label>{' '}
            <select id={`f-${c}`} name={`f.${c}`} defaultValue={page.view.channels[c]!.frequency}>
              {Object.keys(OPTBOOK.config.catalog.frequency_choices).map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </fieldset>
        ))}
        {page.pending.length > 0 && (
          <section aria-labelledby="pending-h">
            <h2 id="pending-h">Waiting for confirmation</h2>
            <ul>
              {page.pending.map((x) => (
                <li key={`${x.channel}-${x.purpose}`}>
                  {label(PURPOSE_LABEL, x.purpose)} on {label(CHANNEL_LABEL, x.channel).toLowerCase()}: the confirmation comes in a message sent to that {x.channel === 'sms' ? 'number' : 'address'}. Saving this page does not send one.
                </li>
              ))}
            </ul>
          </section>
        )}
        {!page.view.global_unsubscribe && (
          <p className="stop">
            <input type="checkbox" id="global" name="global" />{' '}
            <label htmlFor="global">Unsubscribe from all marketing on every channel</label>
          </p>
        )}
        <p>Transactional messages (receipts and account notices) are not marketing and are not set on this page.</p>
        <button type="submit">Save my choices</button>
      </form>
    </main>
  );
}
