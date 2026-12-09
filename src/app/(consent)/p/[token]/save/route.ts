// public: the preference token is the credential (D-091); same-origin form post only
import { clientIp, isSameOrigin } from '@/core/http';
import { formOf, sameOriginForm, toSubmission } from '@/app/_optbook/forms';
import { forbiddenResponse, neutralResponse, seeOther, tooManyResponse } from '@/app/_optbook/public-ui';
import { nowTs } from '@/lib/optbook/clock';
import { publicLimit } from '@/lib/optbook/guard';
import { savePreferences } from '@/lib/optbook/public';

// The preference save (PRD §5c): parse the form, append only the difference, then 303 back to the page.
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await publicLimit('preferences', clientIp(request.headers), token))) return tooManyResponse();
  if (!sameOriginForm(request.headers, isSameOrigin)) return forbiddenResponse();
  const form = await formOf(request);
  const submission = form && toSubmission(form);
  if (!submission) return neutralResponse(); // an unparseable body is neutral, not 400 (D-092)
  const r = await savePreferences(token, submission, nowTs);
  if ('kind' in r) return neutralResponse();
  if (!r.ok) return seeOther(`/p/${encodeURIComponent(token)}?error=${encodeURIComponent(r.error)}`);
  return seeOther(`/p/${encodeURIComponent(token)}?saved=1`);
}
