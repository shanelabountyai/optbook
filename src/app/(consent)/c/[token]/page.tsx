// public: the confirm token is the credential (D-091); the org comes from the verified token, never the URL
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { clientIp } from '@/core/http';
import { CHANNEL_LABEL, label, PURPOSE_LABEL } from '@/app/_optbook/labels';
import { TooMany } from '@/app/_optbook/public-ui';
import { nowTs } from '@/lib/optbook/clock';
import { publicLimit } from '@/lib/optbook/guard';
import { confirmSubject, resolveToken } from '@/lib/optbook/public';

// A confirmation link (D-094): names the channel and purpose, one button. Only a valid confirm token gets here.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Confirm your subscription', robots: { index: false, follow: false } };

export default async function ConfirmPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token } = await params;
  if (!(await publicLimit('confirm', clientIp(await headers()), token))) return <TooMany />;
  const r = await resolveToken(token, nowTs());
  if (r.kind !== 'ok' || !r.allows.includes('confirm')) notFound();
  const s = confirmSubject(r);
  const what = `${s.purpose ? label(PURPOSE_LABEL, s.purpose).toLowerCase() : 'messages'} on ${label(CHANNEL_LABEL, s.channel).toLowerCase()}`;
  if ((await searchParams).done === '1') {
    return (
      <main>
        <h1>Confirmed</h1>
        <p role="status">Thank you. If {what} was waiting for confirmation, it is now confirmed.</p>
      </main>
    );
  }
  return (
    <main>
      <h1>Confirm your subscription</h1>
      <p>Press the button to confirm that you want {what}.</p>
      <form method="post" action={`/c/${token}/confirm`}>
        <button type="submit">Confirm {what}</button>
      </form>
    </main>
  );
}
