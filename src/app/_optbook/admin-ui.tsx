// Presentational pieces of optbook's admin pages. They render what a service returned and compute nothing: no
// status, reason or sentence is worked out here (PHASE-3-PLAN ground rules). Statuses are words, never colour alone.
import type { ConsentEvent } from '@/lib/consent/schema';
import type { PreferenceView } from '@/lib/consent/preferences';
import type { Sentence } from '@/lib/optbook/words';
import { CHANNEL_LABEL, label, PURPOSE_LABEL, STATUS_WORDS } from './labels';
import type { ReasonCode } from '@/lib/consent/schema';
import { eventWords, REASON_LABEL } from './plain-words';

/** Sentences, each linked to the timeline anchor of the event it rests on (`base` is the contact page, when elsewhere). */
export function Sentences({ items, base = '' }: { items: Sentence[]; base?: string }) {
  return (
    <ul>
      {items.map((s, i) => (
        <li key={`${s.key}-${i}`}>
          {s.text}
          {s.eventId && (
            <>
              {' '}
              <a href={`${base}#event-${s.eventId}`}>See event {s.eventId}</a>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

export function PairTable({ view, purposes, channels }: { view: PreferenceView; purposes: string[]; channels: string[] }) {
  return (
    <table>
      <caption>Marketing consent by channel and purpose, as known now</caption>
      <thead>
        <tr>
          <th scope="col">Purpose</th>
          {channels.map((c) => (
            <th scope="col" key={c}>
              {label(CHANNEL_LABEL, c)}
              {!view.channels[c]!.offered && ' (no identifier)'}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {purposes.map((p) => (
          <tr key={p}>
            <th scope="row">{label(PURPOSE_LABEL, p)}</th>
            {channels.map((c) => (
              <td key={c}>{STATUS_WORDS[view.channels[c]!.purposes[p]!]}</td>
            ))}
          </tr>
        ))}
        <tr>
          <th scope="row">Frequency</th>
          {channels.map((c) => (
            <td key={c}>{view.channels[c]!.frequency}</td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

const actorText = (e: ConsentEvent) => (e.actor.id ? `${e.actor.kind} ${e.actor.id}` : e.actor.kind);

/**
 * The ledger as a timeline: every event with both times, source, method, actor and evidence, anchored by event id.
 * With `knownAt`, events recorded after that moment follow a labelled line: they were not known then (D-189).
 */
export function Timeline({ events, knownAt }: { events: ConsentEvent[]; knownAt?: string }) {
  if (!events.length) return <p>No events.</p>;
  const later = knownAt ? events.filter((e) => e.recorded_at > knownAt) : [];
  const item = (e: ConsentEvent, cls?: string) => (
    <li key={e.event_id} id={`event-${e.event_id}`} className={cls}>
      <span>
        <span className="code">occurred </span>
        {e.occurred_at}
      </span>
      <span>
        <span className="code">recorded </span>
        {e.recorded_at}
      </span>
      <span>
        <strong>{eventWords(e)}</strong>
        <span className="code">
          {e.type} · source {e.source} · method {e.method} · actor {actorText(e)}
          {e.evidence_ref && ` · evidence ${e.evidence_ref}`} · event {e.event_id}
        </span>
      </span>
    </li>
  );
  return (
    <ol className="ledger">
      {events.filter((e) => !later.includes(e)).map((e) => item(e))}
      {later.length > 0 && <li className="cut">Asked about {knownAt}. Recorded after this, so not known then:</li>}
      {later.map((e) => item(e, 'later'))}
    </ol>
  );
}

/** A reason as its plain label with the code small beneath (D-190, PRD G item 11). */
export function Reason({ code }: { code: string }) {
  return (
    <>
      {REASON_LABEL[code as ReasonCode] ?? code}
      <span className="code">{code}</span>
    </>
  );
}

/** Reasons as a list of {@link Reason}s. */
export function Reasons({ codes }: { codes: readonly string[] }) {
  return (
    <ul className="plain">
      {codes.map((c) => (
        <li key={c}>
          <Reason code={c} />
        </li>
      ))}
    </ul>
  );
}
