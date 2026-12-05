// public: the unsubscribe token is the credential (D-091); the org comes from the verified token, never the URL
import { headers } from 'next/headers';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { clientIp } from '@/core/http';
import { CHANNEL_LABEL, label, PURPOSE_LABEL } from '@/app/_optbook/labels';
import { TooMany } from '@/app/_optbook/public-ui';
import { nowTs } from '@/lib/optbook/clock';
import { publicLimit } from '@/lib/optbook/guard';
import { resolveToken } from '@/lib/optbook/public';

// One-click unsubscribe (PRD §5c, D-021): one button. After the POST it says what was opted out of, offers the wider
// choice, and links to the preference page only when the token also allows viewing it (D-107).
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Unsubscribe', robots: { index: false, follow: false } };

export default async function UnsubscribePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token } = await params;
  if (!(await publicLimit('unsubscribe', clientIp(await headers()), token))) return <TooMany />;
  const r = await resolveToken(token, nowTs());
  if (r.kind !== 'ok' || !r.allows.includes('unsubscribe')) notFound();
  const done = (await searchParams).done;
  const ch = label(CHANNEL_LABEL, r.payload.ch).toLowerCase();
  const what =
    done === 'global' ? 'all marketing on every channel' : done === 'purpose' && r.payload.pur ? `${label(PURPOSE_LABEL, r.payload.pur).toLowerCase()} on ${ch}` : `all marketing on ${ch}`;
  if (typeof done === 'string') {
    return (
      <main>
        <h1>You are unsubscribed</h1>
        <p role="status">You will no longer get {what}.</p>
        {done !== 'global' && (
          <form method="post" action={`/u/${token}/unsubscribe`}>
            <input type="hidden" name="scope" value="global" />
            <button type="submit">Also unsubscribe from all marketing on every channel</button>
          </form>
        )}
        {r.allows.includes('view') && (
          <p>
            <Link href={`/p/${token}`}>Choose what you get instead</Link>
          </p>
        )}
      </main>
    );
  }
  return (
    <main>
      <h1>Unsubscribe</h1>
      <p>Press the button to stop marketing on {ch}. There are no further questions.</p>
      <form method="post" action={`/u/${token}/unsubscribe`}>
        <button type="submit">Unsubscribe</button>
      </form>
    </main>
  );
}
