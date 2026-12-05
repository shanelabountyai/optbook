import Link from 'next/link';
import { requireOrg } from '@/core/authz/guards';

export const metadata = { title: 'Home' };

// optbook's org home (work item 3.9): a short index of its pages.
export default async function OrgHome({ params }: { params: Promise<{ org: string }> }) {
  const ctx = await requireOrg((await params).org);
  const base = `/o/${ctx.slug}`;
  return (
    <main>
      <h1>optbook</h1>
      <p>Consent and preferences for this org, on synthetic data. Every send is a row written by a mock adapter.</p>
      <ul>
        <li>
          <Link href={`${base}/contacts`}>Contacts</Link>: each contact&apos;s consent, ledger timeline and the reasons behind any decision
        </li>
        <li>
          <Link href={`${base}/check`}>Eligibility check</Link>: who in an audience could get a message, and why not
        </li>
        <li>
          <Link href={`${base}/imports`}>Imports</Link>: consent history from a file, previewed before anything is written
        </li>
        <li>
          <Link href={`${base}/erasure`}>Erasure queue</Link>: requests, per-system progress and deadlines
        </li>
        <li>
          <Link href={`${base}/rules`}>Rule sets</Link>: the illustrative rules, read-only
        </li>
        <li>
          <Link href={`${base}/reports`}>Reports</Link>: transactional exemptions used, and late opt-outs
        </li>
      </ul>
    </main>
  );
}
