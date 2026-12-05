// Presentational pieces of optbook's admin pages. They render what a service returned and compute nothing: no
// status, reason or sentence is worked out here (PHASE-3-PLAN ground rules). Statuses are words, never colour alone.
import type { ConsentEvent } from '@/lib/consent/schema';
import type { PreferenceView } from '@/lib/consent/preferences';
import type { Sentence } from '@/lib/optbook/words';
import { CHANNEL_LABEL, label, PURPOSE_LABEL, STATUS_WORDS } from './labels';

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

/** The ledger as a timeline: every event with both times, source, method, actor and evidence, anchored by event id. */
export function Timeline({ events }: { events: ConsentEvent[] }) {
  if (!events.length) return <p>No events.</p>;
  return (
    <ol>
      {events.map((e) => (
        <li key={e.event_id} id={`event-${e.event_id}`}>
          <strong>{e.type}</strong>
          {e.channel && ` · ${e.channel}`}
          {e.purpose && ` · ${e.purpose}`}
          {e.kind && ` · ${e.kind}`}
          {e.choice && ` · ${e.choice}`}
          {e.fact && ` · ${e.fact} = ${String(e.value)}`}
          <br />
          occurred {e.occurred_at}, recorded {e.recorded_at} · source {e.source} · method {e.method} · actor {actorText(e)}
          {e.evidence_ref && ` · evidence ${e.evidence_ref}`} · event {e.event_id}
        </li>
      ))}
    </ol>
  );
}
