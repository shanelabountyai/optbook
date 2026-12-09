// public: the confirm token is the credential (D-091); same-origin form post only
import { clientIp, isSameOrigin } from '@/core/http';
import { sameOriginForm } from '@/app/_optbook/forms';
import { forbiddenResponse, neutralResponse, seeOther, tooManyResponse } from '@/app/_optbook/public-ui';
import { nowTs } from '@/lib/optbook/clock';
import { publicLimit } from '@/lib/optbook/guard';
import { confirmOptIn } from '@/lib/optbook/public';
import { confirmSignup } from '@/lib/optbook/signup';

// The confirmation (D-094): appends OPT_IN_CONFIRM only while the pair is pending; answers "done" either way. A token
// whose cid is a pending sign-up confirms it instead (D-097).
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await publicLimit('confirm', clientIp(request.headers), token))) return tooManyResponse();
  if (!sameOriginForm(request.headers, isSameOrigin)) return forbiddenResponse();
  const r = await confirmOptIn(token, nowTs);
  if ('kind' in r) {
    // not a contact's token: perhaps a sign-up's (D-097)
    if ('kind' in (await confirmSignup(token, nowTs()))) return neutralResponse();
    return seeOther(`/c/${encodeURIComponent(token)}?done=1`);
  }
  if (!r.ok) return neutralResponse();
  return seeOther(`/c/${encodeURIComponent(token)}?done=1`);
}
