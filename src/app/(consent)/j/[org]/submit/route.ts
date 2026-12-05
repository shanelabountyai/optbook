// public: anyone may sign up; same-origin form post only, rate-limited per IP, one answer whatever was entered
import { clientIp, isSameOrigin } from '@/core/http';
import { formOf, sameOriginForm } from '@/app/_optbook/forms';
import { forbiddenResponse, neutralResponse, seeOther, tooManyResponse } from '@/app/_optbook/public-ui';
import { nowTs } from '@/lib/optbook/clock';
import { publicIpLimit } from '@/lib/optbook/guard';
import { orgIdBySlug } from '@/lib/optbook/orgs';
import { createSignup } from '@/lib/optbook/signup';

// The sign-up POST (D-136): stores a pending row when the input is valid, then answers the same "sent" page either way,
// so a caller learns nothing about the address. An unknown org is neutral.
export async function POST(request: Request, { params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  if (!(await publicIpLimit('signup', clientIp(request.headers)))) return tooManyResponse();
  if (!sameOriginForm(request.headers, isSameOrigin)) return forbiddenResponse();
  const orgId = await orgIdBySlug(org);
  if (!orgId) return neutralResponse();
  const form = await formOf(request);
  const field = (k: string) => (form && typeof form[k] === 'string' ? (form[k] as string) : '');
  await createSignup({ orgId }, { channel: field('channel'), identifier: field('identifier'), purpose: field('purpose') }, nowTs());
  return seeOther(`/j/${encodeURIComponent(org)}?sent=1`);
}
