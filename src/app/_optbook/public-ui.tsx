// Shared pieces of optbook's public pages (D-091, D-092). A private folder (`_optbook`): not a route.
import { SCOPE_BLOCK } from '@/lib/optbook/scope-block';
import { PURPOSE_LABEL, CHANNEL_LABEL } from './labels';

export { PURPOSE_LABEL, CHANNEL_LABEL };

/** The README scope block, bold where README is bold. */
export function ScopeBlock() {
  const parts = SCOPE_BLOCK.split('**');
  return <p>{parts.map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : <span key={i}>{p}</span>))}</p>;
}

/** The one neutral text (D-092): every public GET and POST that resolves to neutral shows exactly this. */
export const NEUTRAL_TITLE = 'This link cannot be used';
export const NEUTRAL_BODY = 'Check that you opened the whole link from the message. Nothing was changed.';

export function NeutralMain() {
  return (
    <main>
      <h1>{NEUTRAL_TITLE}</h1>
      <p>{NEUTRAL_BODY}</p>
    </main>
  );
}

/** Who is asking (PRD F). The name comes from the verified token's org or the slug, never from a query string. */
export function Sender({ name }: { name: string | null }) {
  return name ? <p className="sender">From {name}.</p> : null;
}

/** The one answer to a sign-up POST, whatever was entered (D-136). */
export const SIGNUP_SENT = 'If this can receive messages, a confirmation will follow.';

export const TOO_MANY_TITLE = 'Too many requests';
export const TOO_MANY_BODY = 'Wait a few minutes and try again.';

export function TooMany() {
  return (
    <main>
      <h1>{TOO_MANY_TITLE}</h1>
      <p>{TOO_MANY_BODY}</p>
    </main>
  );
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** A small HTML page for a route handler's answer: the same `main` text as the pages. */
export function htmlPage(title: string, body: string, status: number): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)} · optbook</title><style>:root{color-scheme:light dark}body{font:15px/1.5 system-ui,sans-serif;margin:0}main{max-width:30rem;margin:0 auto;padding:1.5rem 1rem}h1{font:700 1.75rem/1.2 Charter,Cambria,Georgia,serif}</style></head><body><main><h1>${escape(title)}</h1><p>${escape(body)}</p></main></body></html>`;
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

export const neutralResponse = () => htmlPage(NEUTRAL_TITLE, NEUTRAL_BODY, 404);
export const tooManyResponse = () => htmlPage(TOO_MANY_TITLE, TOO_MANY_BODY, 429);
export const forbiddenResponse = () => htmlPage('This form must be sent from its own page', 'Open the link again and use the button on that page.', 403);

/** A 303 to a path on this site (relative Location). */
export const seeOther = (path: string) => new Response(null, { status: 303, headers: { location: path } });
