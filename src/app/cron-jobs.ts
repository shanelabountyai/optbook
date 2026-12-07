import { drainOutbox, sweepOutbox } from '@/modules/notifications/outbox'; // notifications
import { recheckSsoDomains, sweepSsoStates } from '@/modules/sso/hooks'; // sso
import { cronWebhooks } from '@/modules/apikeys/webhooks'; // apikeys
import { nowTs } from '@/lib/optbook/clock';
import { runErasureWorker } from '@/lib/optbook/erasure-worker';
import { sweepImportPreviews } from '@/lib/optbook/import';
import { expireSignups } from '@/lib/optbook/signup';

// Clone-owned (plan §3.2): /api/cron calls this after its own core sweeps. A clone adds its jobs here,
// and removing the notifications module deletes the lines marked `// notifications`.
export async function cronJobs(): Promise<Record<string, unknown>> {
  const jobs: Record<string, unknown> = {};
  jobs.outbox = { ...(await drainOutbox()), swept: await sweepOutbox() }; // notifications
  jobs.ssoStates = await sweepSsoStates(); // sso
  jobs.ssoDomains = await recheckSsoDomains(); // sso
  jobs.webhooks = await cronWebhooks(); // apikeys
  jobs.erasure = await runErasureWorker(nowTs()); // optbook: erasure fan-out to the mock downstream systems
  jobs.importPreviews = await sweepImportPreviews(nowTs()); // optbook: expire previewed import files (D-066)
  jobs.signups = await expireSignups(nowTs()); // optbook: null expired sign-up identifiers (D-136)
  return jobs;
}
