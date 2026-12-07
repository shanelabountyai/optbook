'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { orgAction, ref } from '@/core/authz/action';
import { ownSignup } from '@/app/_optbook/guards';
import { nowTs } from '@/lib/optbook/clock';
import { issueSignupLink } from '@/lib/optbook/signup';

// An admin issues a sign-up's confirm link (D-137): shown once here, stored nowhere. The service writes the audit rows.
export const issueSignupLinkAction = orgAction('org.update', z.object({ signupId: ref('pendingSignup') }), async (ctx, i) => {
  await ownSignup(ctx, i.signupId);
  const r = await issueSignupLink(ctx, i.signupId, ctx.userId, nowTs());
  if (!r.ok) {
    return {
      error:
        r.error === 'SIGNUP_SUPPRESSED'
          ? 'Not issued: a contact with this address or number has a complaint, a hard bounce or an open erasure on this channel (SIGNUP_SUPPRESSED).'
          : 'Not issued: this sign-up has expired or was already confirmed.',
    };
  }
  revalidatePath(`/o/${ctx.slug}/signups`);
  return { notice: `Shown once, stored nowhere. Pass it to the person (every send here is a mock): ${r.url}` };
});
