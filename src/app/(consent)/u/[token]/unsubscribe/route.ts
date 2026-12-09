// public: the one-click target a message carries; the token is the credential (D-091). No origin check: a mail
// client's own POST has no page origin; the write is restrictive and idempotent.
import { clientIp } from '@/core/http';
import { oneClickBody } from '@/app/_optbook/forms';
import { neutralResponse, seeOther, tooManyResponse } from '@/app/_optbook/public-ui';
import { nowTs } from '@/lib/optbook/clock';
import { publicLimit } from '@/lib/optbook/guard';
import { oneClickUnsubscribe } from '@/lib/optbook/public';

// One-click unsubscribe (PRD §5c, D-020, D-021). Valid or expired tokens that allow `unsubscribe` both work.
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await publicLimit('unsubscribe', clientIp(request.headers), token))) return tooManyResponse();
  const body = await oneClickBody(request);
  if (!body) return neutralResponse();
  const r = await oneClickUnsubscribe(token, nowTs, body);
  if ('kind' in r || !r.ok) return neutralResponse();
  return seeOther(`/u/${encodeURIComponent(token)}?done=${r.scope}`);
}

/** A GET on the one-click target writes nothing: it sends the person to the page with the button. */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return seeOther(`/u/${encodeURIComponent(token)}`); // D-207: any segment is a valid header value
}
