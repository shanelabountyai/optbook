import Link from 'next/link';
import { requireOrg } from '@/core/authz/guards';
import { CHANNEL_LABEL, label, PURPOSE_LABEL } from '@/app/_optbook/labels';
import { REASON_LABEL } from '@/app/_optbook/plain-words';
import { REASON_ORDER } from '@/lib/consent/schema';
import { isTimestamp } from '@/lib/consent/time';
import { nowTs } from '@/lib/optbook/clock';
import { OPTBOOK } from '@/lib/optbook/config';
import { UUID } from '@/lib/optbook/public';
import { checkAudience, contactNames } from '@/lib/optbook/views';
import { audienceSentence } from '@/lib/optbook/words';

export const metadata = { title: 'Eligibility check' };

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined);

// The eligibility checker (PRD §2 campaign builder, D-100, D-125): a GET form, because a check stores nothing and
// writes nothing. Counts by outcome and by reason, the sentence for each reason, and the contacts behind each count.
export default async function CheckPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireOrg((await params).org);
  const q = await searchParams;
  const { catalog } = OPTBOOK.config;
  const channel = one(q.channel);
  const purpose = one(q.purpose);
  const at = one(q.at) ?? nowTs();
  // Only uuid-shaped lines are kept or echoed back: anything else (an address pasted by mistake) is counted, never
  // shown, so it does not travel further than this request (D-107 kept identifiers out of URLs).
  const lines = (one(q.ids) ?? '')
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const ids = lines.filter((s) => UUID.test(s)).slice(0, 1000);
  const dropped = lines.filter((s) => !UUID.test(s)).length;
  const asked = !!(channel && purpose);
  const badTime = asked && !isTimestamp(at);
  const r = asked && !badTime ? await checkAudience(ctx, { contactIds: ids.length ? ids : undefined, message: { channel: channel!, purpose: purpose! }, at }) : null;
  const names = r?.ok ? await contactNames(ctx, [...r.outcomes.allow, ...r.outcomes.deny, ...r.noIdentifier]) : new Map<string, string>();
  const contacts = (xs: string[]) => (
    <details>
      <summary>{xs.length} contact{xs.length === 1 ? '' : 's'}</summary>
      <ul>
        {xs.map((id) => (
          <li key={id}>
            <Link href={`/o/${ctx.slug}/contacts/${id}`}>{names.get(id) ?? id}</Link>
          </li>
        ))}
      </ul>
    </details>
  );
  return (
    <main>
      <h1>Eligibility check</h1>
      <p>Who in an audience could get a message at a given time, and why not. Nothing is stored or sent.</p>
      <form method="get" action={`/o/${ctx.slug}/check`}>
        <div className="fields">
        <div>
        <label htmlFor="k-channel">Channel</label>{' '}
        <select id="k-channel" name="channel" defaultValue={channel ?? catalog.channels[0]}>
          {catalog.channels.map((c) => (
            <option key={c} value={c}>
              {label(CHANNEL_LABEL, c)}
            </option>
          ))}
        </select>
        </div>
        <div>
        <label htmlFor="k-purpose">Purpose</label>{' '}
        <select id="k-purpose" name="purpose" defaultValue={purpose ?? Object.keys(catalog.purposes)[0]}>
          {Object.keys(catalog.purposes).map((p) => (
            <option key={p} value={p}>
              {label(PURPOSE_LABEL, p)}
            </option>
          ))}
        </select>
        </div>
        <div>
        <label htmlFor="k-at">Time (YYYY-MM-DDTHH:MM:SSZ)</label> <input id="k-at" name="at" defaultValue={at} aria-invalid={badTime || undefined} aria-describedby={badTime ? 'k-at-err' : undefined} />
        </div>
        </div>
        <p>
          <label htmlFor="k-ids">Contact ids, one per line (leave empty for the whole org)</label>
          <br />
          <textarea id="k-ids" name="ids" rows={4} cols={60} defaultValue={ids.join('\n')} />
        </p>
        <button type="submit">Check</button>
      </form>
      {badTime && <p id="k-at-err" role="alert">Write the time as YYYY-MM-DDTHH:MM:SSZ.</p>}
      {dropped > 0 && <p role="alert">{dropped} line{dropped === 1 ? ' was' : 's were'} not a contact id and {dropped === 1 ? 'was' : 'were'} left out. Paste contact ids, not addresses or numbers.</p>}
      {r && !r.ok && <p role="alert">Cannot check that message: {r.error}.</p>}
      {r && r.ok && (
        <section aria-labelledby="result-h">
          <h2 id="result-h">
            {r.checked} checked: {r.outcomes.allow.length} allowed, {r.outcomes.deny.length} denied, {r.noIdentifier.length} with no identifier on {channel}
          </h2>
          <p className="tally">
            <span><b className="yes">{r.outcomes.allow.length}</b>allowed</span>
            <span><b className="no">{r.outcomes.deny.length}</b>denied</span>
            <span><b>{r.noIdentifier.length}</b>no identifier</span>
          </p>
          <h3>Allowed</h3>
          {contacts(r.outcomes.allow)}
          <h3>Denied</h3>
          {contacts(r.outcomes.deny)}
          <h3>No identifier on this channel</h3>
          {contacts(r.noIdentifier)}
          {r.unknown.length > 0 && (
            <>
              <h3>Not found in this org</h3>
              <ul>
                {r.unknown.map((id) => (
                  <li key={id}>{id}</li>
                ))}
              </ul>
            </>
          )}
          <h3>By reason</h3>
          {REASON_ORDER.filter((code) => r.reasons[code]).length === 0 ? (
            <p>No reasons applied.</p>
          ) : (
            <div className="scroll" tabIndex={0} role="region" aria-label="Decisions by reason">
            <table>
              <thead>
                <tr>
                  <th scope="col">Reason</th>
                  <th scope="col">Code</th>
                  <th scope="col">Contacts</th>
                </tr>
              </thead>
              <tbody>
                {REASON_ORDER.filter((code) => r.reasons[code]).map((code) => (
                  <tr key={code}>
                    <td>
                      <strong>{REASON_LABEL[code]}</strong>
                      <br />
                      {audienceSentence(code, { at, channel: channel!, purpose: purpose! })}
                    </td>
                    <th scope="row" className="code">{code}</th>
                    <td>{contacts(r.reasons[code]!)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
