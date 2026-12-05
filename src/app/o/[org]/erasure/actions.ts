'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { orgAudit } from '@/lib/optbook/ledger';
import { orgAction, ref } from '@/core/authz/action';
import { ownTask } from '@/app/_optbook/guards';
import { nowTs } from '@/lib/optbook/clock';
import { requeueTask } from '@/lib/optbook/erasure';

// A person sends a DEAD erasure task back for another round of attempts (PRD §5d, D-050), as the user.
export const requeueErasureTask = orgAction('org.update', z.object({ taskId: ref('erasureTask') }), async (ctx, i) => {
  await ownTask(ctx, i.taskId);
  const r = await requeueTask(ctx, i.taskId, { kind: 'user', id: ctx.userId }, nowTs());
  if (!r.ok) return { error: r.error === 'INVALID_TRANSITION' ? 'Only a task that has given up (DEAD) can be requeued.' : `Refused: ${r.error}` };
  await orgAudit(ctx, 'optbook.task.requeued', { targetType: 'erasureTask', targetId: i.taskId });
  revalidatePath(`/o/${ctx.slug}/erasure`);
  return { notice: 'Requeued; the erasure job will attempt it again.' };
});
