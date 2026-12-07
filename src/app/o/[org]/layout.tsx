import Link from 'next/link';
import { can } from '@/core/authz/permissions';
import { requireOrg } from '@/core/authz/guards';
import { db } from '@/core/db';

// Navigation only. Layouts do not re-run on every navigation, so each page calls requireOrg itself.
export default async function OrgLayout({ children, params }: { children: React.ReactNode; params: Promise<{ org: string }> }) {
  const ctx = await requireOrg((await params).org);
  const org = await db.org.findUniqueOrThrow({ where: { id: ctx.orgId }, select: { name: true } });
  const base = `/o/${ctx.slug}`;
  return (
    <>
      <nav aria-label="Org">
        <strong>{org.name}</strong> · <Link href={base}>Home</Link>
        {/* optbook (work item 3.9) */}
        {' · '}<Link href={`${base}/contacts`}>Contacts</Link> · <Link href={`${base}/check`}>Eligibility check</Link> · <Link href={`${base}/imports`}>Imports</Link> · <Link href={`${base}/signups`}>Sign-ups</Link> · <Link href={`${base}/erasure`}>Erasure queue</Link> · <Link href={`${base}/rules`}>Rule sets</Link> · <Link href={`${base}/reports`}>Reports</Link>
        {' · '}<Link href={`${base}/settings/members`}>Members</Link> {/* Projects (template example) hidden, D-144 */}
        {can(ctx.role, 'audit.read') && <> · <Link href={`${base}/settings/audit`}>Audit log</Link> · <Link href={`${base}/settings/security`}>Security</Link></>}
        {ctx.role === 'owner' && <> · <Link href={`${base}/settings/sso`}>SSO</Link></>} {/* sso */}
        {can(ctx.role, 'apikeys.manage') && <> · <Link href={`${base}/settings/apikeys`}>API keys</Link></>} {/* apikeys */}
        {can(ctx.role, 'org.delete') && <> · <Link href={`${base}/settings/danger`}>Export or delete</Link></>}
        {' · '}<Link href="/onboarding">Your orgs</Link> · <Link href="/account/security">Account</Link>
      </nav>
      {children}
    </>
  );
}
