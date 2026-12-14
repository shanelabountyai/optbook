import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireOrg } from '@/core/authz/guards';
import { can } from '@/core/authz/permissions';
import { ActionForm } from '@/core/ui/action-form';
import { PairTable, Reasons, Sentences, Timeline } from '@/app/_optbook/admin-ui';
import { CHANNEL_LABEL, label, PURPOSE_LABEL } from '@/app/_optbook/labels';
import { isTimestamp } from '@/lib/consent/time';
import { marketingPurposes } from '@/lib/consent/schema';
import { nowTs } from '@/lib/optbook/clock';
import { OPTBOOK } from '@/lib/optbook/config';
import { UUID } from '@/lib/optbook/public';
import { contactPage, explainAt } from '@/lib/optbook/views';
import { issueContactLink, mockSend, recordRestrictiveFact, requestContactConfirmation, requestContactErasure, setContactFacts } from './actions';

export const metadata = { title: 'Contact' };

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined);

export default async function ContactDetail({ params, searchParams }: { params: Promise<{ org: string; id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireOrg((await params).org);
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const at = nowTs();
  const c = await contactPage(ctx, id, at);
  if (!c) notFound();
  const q = await searchParams;
  const { catalog } = OPTBOOK.config;
  const channels = catalog.channels;
  const purposes = Object.keys(catalog.purposes);
  const marketing = marketingPurposes(catalog);
  const admin = can(ctx.role, 'org.update');
  const base = `/o/${ctx.slug}/contacts/${id}`;

  // The "why" form is a GET with query parameters: it writes nothing.
  const why = { channel: one(q.channel), purpose: one(q.purpose), at: one(q.at), mode: one(q.mode) === 'hindsight' ? ('hindsight' as const) : ('as_known' as const) };
  const asked = !!(why.channel && why.purpose && why.at);
  const badTime = asked && !isTimestamp(why.at);
  const explained = asked && !badTime ? await explainAt(ctx, id, { channel: why.channel!, purpose: why.purpose! }, why.at!, why.mode) : null;

  return (
    <main>
      <h1>{c.displayName ?? 'Contact'}</h1>
      <p>Contact id {c.contactId}</p>
      {c.openErasure && (
        <p role="status">
          Erasure requested at {c.openErasure.requestedAt}, due {c.openErasure.dueAt}. Nothing is sent while it is open. <Link href={`/o/${ctx.slug}/erasure`}>Erasure queue</Link>
        </p>
      )}

      <section aria-labelledby="ids-h">
        <h2 id="ids-h">Identifiers</h2>
        {c.identifiers.length ? (
          <ul>
            {c.identifiers.map((i) => (
              <li key={i.channel}>
                {label(CHANNEL_LABEL, i.channel)}: {i.value}
              </li>
            ))}
          </ul>
        ) : (
          <p>None on file.</p>
        )}
      </section>

      <section aria-labelledby="state-h">
        <h2 id="state-h">Consent now</h2>
        {c.view && c.ruleSet ? (
          <>
            <p>
              Rule set {c.ruleSet.id} version {c.ruleSet.version}, at {at}. Transactional messages are not subscribed to; each is decided when it is sent.
            </p>
            <PairTable view={c.view} purposes={marketing} channels={[...channels]} />
            <p>Global unsubscribe: {c.view.global_unsubscribe ? 'standing' : 'none'}.</p>
          </>
        ) : (
          <p>No rule set is in force for this contact at {at}.</p>
        )}
      </section>

      <section aria-labelledby="why-h">
        <h2 id="why-h">Why: would a message be allowed?</h2>
        <form method="get" action={base} className="fields">
          <div>
          <label htmlFor="why-channel">Channel</label>{' '}
          <select id="why-channel" name="channel" defaultValue={why.channel ?? channels[0]}>
            {channels.map((ch) => (
              <option key={ch} value={ch}>
                {label(CHANNEL_LABEL, ch)}
              </option>
            ))}
          </select>
          </div>
          <div>
          <label htmlFor="why-purpose">Purpose</label>{' '}
          <select id="why-purpose" name="purpose" defaultValue={why.purpose ?? purposes[0]}>
            {purposes.map((p) => (
              <option key={p} value={p}>
                {label(PURPOSE_LABEL, p)}
              </option>
            ))}
          </select>
          </div>
          <div>
          <label htmlFor="why-at">Time (YYYY-MM-DDTHH:MM:SSZ)</label> <input id="why-at" name="at" defaultValue={why.at ?? at} aria-invalid={badTime || undefined} aria-describedby={badTime ? 'why-at-err' : undefined} />
          </div>
          <div>
          <label htmlFor="why-mode">View</label>{' '}
          <select id="why-mode" name="mode" defaultValue={why.mode}>
            <option value="as_known">As known at that time</option>
            <option value="hindsight">In hindsight (everything that had happened by then)</option>
          </select>
          </div>
          <button type="submit">Explain</button>
        </form>
        {badTime && <p id="why-at-err" role="alert">Write the time as YYYY-MM-DDTHH:MM:SSZ, for example 2026-11-20T15:00:00Z.</p>}
        {explained && !explained.ok && <p role="alert">Cannot explain that message: {explained.error}.</p>}
        {explained && explained.ok && (
          <div>
            <p>
              <strong className={`answer ${explained.decision.outcome === 'allow' ? 'yes' : 'no'}`}>{explained.decision.outcome === 'allow' ? 'Allowed' : 'Denied'}</strong> at {why.at}, {why.mode === 'hindsight' ? 'in hindsight' : 'as known then'}
              {explained.decision.rule_set && `, under ${explained.decision.rule_set.id} version ${explained.decision.rule_set.version}`}.
            </p>
            <Sentences items={explained.sentences} />
            {explained.notYetKnown.length > 0 && (
              <>
                <h3>Not yet known at that time</h3>
                <Sentences items={explained.notYetKnown} />
              </>
            )}
          </div>
        )}
      </section>

      <section aria-labelledby="timeline-h">
        <h2 id="timeline-h">Ledger timeline</h2>
        <Timeline events={c.events} knownAt={explained?.ok && why.mode === 'as_known' ? why.at : undefined} />
      </section>

      <section aria-labelledby="decisions-h">
        <h2 id="decisions-h">Stored decisions and mock sends</h2>
        {c.decisions.length ? (
          <ul>
            {c.decisions.map((d) => (
              <li key={d.id}>
                <Link href={`${base}/decisions/${d.id}`}>
                  {d.at}: {d.channel} {d.purpose}, {d.outcome === 'allow' ? 'allowed' : 'denied'}
                </Link>
                {d.reasons.length > 0 && <Reasons codes={d.reasons} />}
                {d.sends.length > 0 && ` · mock adapter wrote ${d.sends.length} row${d.sends.length > 1 ? 's' : ''}`}
              </li>
            ))}
          </ul>
        ) : (
          <p>No stored decisions.</p>
        )}
      </section>

      {admin && (
        <section aria-labelledby="admin-h">
          <h2 id="admin-h">Record and act (admins)</h2>
          <details className="panel">
          <summary>Record a restrictive fact</summary>
          <ActionForm action={recordRestrictiveFact.bind(null, ctx.slug)}>
            <input type="hidden" name="contactId" value={id} />
            <label htmlFor="r-kind">What</label>{' '}
            <select id="r-kind" name="kind">
              <option value="global_unsubscribe">Global unsubscribe</option>
              <option value="suppression_add">Add a suppression</option>
              <option value="suppression_clear">Clear a hard-bounce suppression</option>
            </select>{' '}
            <label htmlFor="r-channel">Channel (suppressions)</label>{' '}
            <select id="r-channel" name="channel">
              {channels.map((ch) => (
                <option key={ch} value={ch}>
                  {label(CHANNEL_LABEL, ch)}
                </option>
              ))}
            </select>{' '}
            <label htmlFor="r-supp">Suppression kind</label>{' '}
            <select id="r-supp" name="suppression">
              <option value="hard_bounce">Hard bounce</option>
              <option value="complaint">Complaint</option>
            </select>{' '}
            <label htmlFor="r-note">Evidence note (required)</label> <input id="r-note" name="note" required maxLength={500} /> <button type="submit">Record</button>
          </ActionForm>
          </details>

          <details className="panel">
          <summary>Set facts</summary>
          <ActionForm action={setContactFacts.bind(null, ctx.slug)}>
            <input type="hidden" name="contactId" value={id} />
            <label htmlFor="f-region">Region</label>{' '}
            <select id="f-region" name="region" defaultValue="">
              <option value="">unchanged</option>
              {Object.keys(OPTBOOK.config.region_map.map).map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select> <label htmlFor="f-offset">UTC offset in minutes</label>{' '}
            <input id="f-offset" name="utcOffsetMinutes" inputMode="numeric" /> <button type="submit">Set facts</button>
          </ActionForm>
          </details>

          <details className="panel">
          <summary>Mock send</summary>
          <p>Decides and stores the decision; on allow a mock adapter writes a row. Nothing is sent anywhere. Only an admin can mark a message transactional.</p>
          <ActionForm action={mockSend.bind(null, ctx.slug)}>
            <input type="hidden" name="contactId" value={id} />
            <label htmlFor="s-channel">Channel</label>{' '}
            <select id="s-channel" name="channel">
              {channels.map((ch) => (
                <option key={ch} value={ch}>
                  {label(CHANNEL_LABEL, ch)}
                </option>
              ))}
            </select>{' '}
            <label htmlFor="s-purpose">Purpose</label>{' '}
            <select id="s-purpose" name="purpose">
              {purposes.map((p) => (
                <option key={p} value={p}>
                  {label(PURPOSE_LABEL, p)}
                </option>
              ))}
            </select>{' '}
            <button type="submit">Mock send</button>
          </ActionForm>
          </details>

          <details className="panel">
          <summary>Issue a link</summary>
          <p>The link is shown once in the reply and stored nowhere.</p>
          <ActionForm action={issueContactLink.bind(null, ctx.slug)}>
            <input type="hidden" name="contactId" value={id} />
            <label htmlFor="l-scope">Kind</label>{' '}
            <select id="l-scope" name="scope">
              <option value="preferences">Preference center</option>
              <option value="unsubscribe">One-click unsubscribe</option>
              <option value="confirm">Confirmation (one purpose)</option>
            </select>{' '}
            <label htmlFor="l-channel">Channel</label>{' '}
            <select id="l-channel" name="channel">
              {channels.map((ch) => (
                <option key={ch} value={ch}>
                  {label(CHANNEL_LABEL, ch)}
                </option>
              ))}
            </select>{' '}
            <label htmlFor="l-purpose">Purpose (optional except for confirmation)</label>{' '}
            <select id="l-purpose" name="purpose">
              <option value="">None</option>
              {marketing.map((p) => (
                <option key={p} value={p}>
                  {label(PURPOSE_LABEL, p)}
                </option>
              ))}
            </select>{' '}
            <button type="submit">Issue link</button>
          </ActionForm>
          </details>

          <details className="panel">
          <summary>Request a confirmation</summary>
          <p>A transactional mock send on that channel, decided like any other; a confirm link comes back only if it is allowed.</p>
          <ActionForm action={requestContactConfirmation.bind(null, ctx.slug)}>
            <input type="hidden" name="contactId" value={id} />
            <label htmlFor="c-channel">Channel</label>{' '}
            <select id="c-channel" name="channel">
              {channels.map((ch) => (
                <option key={ch} value={ch}>
                  {label(CHANNEL_LABEL, ch)}
                </option>
              ))}
            </select>{' '}
            <label htmlFor="c-purpose">Purpose</label>{' '}
            <select id="c-purpose" name="purpose">
              {marketing.map((p) => (
                <option key={p} value={p}>
                  {label(PURPOSE_LABEL, p)}
                </option>
              ))}
            </select>{' '}
            <button type="submit">Request confirmation</button>
          </ActionForm>
          </details>

          <details className="panel">
          <summary>Request erasure</summary>
          <p>Starts the erasure clock and fan-out to the mock downstream systems. This cannot be undone.</p>
          <ActionForm action={requestContactErasure.bind(null, ctx.slug)}>
            <input type="hidden" name="contactId" value={id} />
            <label htmlFor="e-confirm">Type the contact id to confirm</label> <input id="e-confirm" name="confirmation" autoComplete="off" required />{' '}
            <button type="submit" className="danger">Request erasure</button>
          </ActionForm>
          </details>
        </section>
      )}
    </main>
  );
}
