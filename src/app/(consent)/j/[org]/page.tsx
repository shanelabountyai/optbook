// public: anyone may sign up; the org comes from the slug, and an unknown slug is the neutral page
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { clientIp } from '@/core/http';
import { CHANNEL_LABEL, label, PURPOSE_LABEL } from '@/app/_optbook/labels';
import { Sender, SIGNUP_SENT, TooMany } from '@/app/_optbook/public-ui';
import { OPTBOOK } from '@/lib/optbook/config';
import { publicIpLimit } from '@/lib/optbook/guard';
import { orgIdBySlug, orgName } from '@/lib/optbook/orgs';
import { marketingPurposes } from '@/lib/consent/schema';

// The public sign-up form (D-136). It writes nothing on GET. The answer to a POST is the same whatever was entered.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sign up', robots: { index: false, follow: false } };

export default async function SignupPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { org } = await params;
  if (!(await publicIpLimit('signup', clientIp(await headers())))) return <TooMany />;
  const orgId = await orgIdBySlug(org);
  if (!orgId) notFound();
  const sender = <Sender name={await orgName(orgId)} />;
  if ((await searchParams).sent === '1') {
    return (
      <main>
        <h1>Thank you</h1>
        {sender}
        <p role="status">{SIGNUP_SENT}</p>
      </main>
    );
  }
  // A malformed entry gets a field message that depends on the input alone, so it reveals nothing about who is known.
  const err = (await searchParams).error;
  const badId = err === 'identifier';
  const badChoice = err === 'choice';
  const { catalog } = OPTBOOK.config;
  return (
    <main>
      <h1>Sign up</h1>
      {sender}
      <p>Choose a topic and where to receive it. You will be asked to confirm before anything is sent.</p>
      <form method="post" action={`/j/${org}/submit`}>
        <p>
          <label htmlFor="channel">Receive by</label>{' '}
          <select id="channel" name="channel">
            {catalog.channels.map((c) => (
              <option key={c} value={c}>
                {label(CHANNEL_LABEL, c)}
              </option>
            ))}
          </select>
        </p>
        <p>
          <label htmlFor="identifier">Email address or mobile number</label>{' '}
          <input id="identifier" name="identifier" type="text" autoComplete="email" maxLength={64} required aria-invalid={badId || undefined} aria-describedby={badId ? 'identifier-err' : undefined} />
          {badId && (
            <span id="identifier-err" role="alert">
              {' '}
              That does not look like an email address or a mobile number for the channel you chose.
            </span>
          )}
        </p>
        <p>
          <label htmlFor="purpose">Topic</label>{' '}
          <select id="purpose" name="purpose">
            {marketingPurposes(catalog).map((p) => (
              <option key={p} value={p}>
                {label(PURPOSE_LABEL, p)}
              </option>
            ))}
          </select>
        </p>
        {badChoice && <p role="alert">Choose a channel and a topic from the lists.</p>}
        <button type="submit">Sign up</button>
      </form>
    </main>
  );
}
