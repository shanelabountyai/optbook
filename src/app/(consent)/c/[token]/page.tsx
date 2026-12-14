// public: the confirm token is the credential (D-091); the org comes from the verified token, never the URL
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { clientIp } from '@/core/http';
import { CHANNEL_LABEL, label, PURPOSE_LABEL } from '@/app/_optbook/labels';
import { Sender, TooMany } from '@/app/_optbook/public-ui';
import { nowTs } from '@/lib/optbook/clock';
import { publicLimit } from '@/lib/optbook/guard';
import { orgName } from '@/lib/optbook/orgs';
import { confirmSubject, resolveToken } from '@/lib/optbook/public';
import { resolveSignupToken } from '@/lib/optbook/signup';

// A confirmation link (D-094): names the channel and purpose, one button. Only a valid confirm token gets here.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Confirm your subscription', robots: { index: false, follow: false } };

export default async function ConfirmPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token } = await params;
  if (!(await publicLimit('confirm', clientIp(await headers()), token))) return <TooMany />;
  const at = nowTs();
  const done = (await searchParams).done === '1';
  const r = await resolveToken(token, at);
  // A confirm token's cid names a contact, or a pending sign-up (D-097); anything else is neutral.
  let s: { channel: string; purpose: string | null };
  let orgId: string;
  if (r.kind === 'ok') {
    if (!r.allows.includes('confirm')) notFound();
    s = confirmSubject(r);
    orgId = r.ctx.orgId;
  } else {
    // not a contact's token: perhaps a pending sign-up's (D-097); anything else is neutral
    const sign = await resolveSignupToken(token, at, { confirmed: done });
    if (sign.kind !== 'signup') notFound();
    s = { channel: sign.channel, purpose: sign.purpose };
    orgId = sign.ctx.orgId;
  }
  const sender = <Sender name={await orgName(orgId)} />;
  const what = `${s.purpose ? label(PURPOSE_LABEL, s.purpose).toLowerCase() : 'messages'} on ${label(CHANNEL_LABEL, s.channel).toLowerCase()}`;
  if (done) {
    return (
      <main>
        <h1>Confirmed</h1>
        {sender}
        <p role="status">Thank you. If {what} was waiting for confirmation, it is now confirmed.</p>
      </main>
    );
  }
  return (
    <main>
      <h1>Confirm your subscription</h1>
      {sender}
      <p>Press the button to confirm that you want {what}.</p>
      <form method="post" action={`/c/${token}/confirm`}>
        <button type="submit">Confirm {what}</button>
      </form>
    </main>
  );
}
