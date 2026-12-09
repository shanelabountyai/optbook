// PRD E item 3: runs the clone's cron jobs (erasure worker, import-preview and sign-up expiry, and the kept modules'
// sweeps) against the local database, without /api/cron and so without CRON_SECRET. The template's own core sweeps
// (rate limits, exports) stay on the route. "Now" is the real clock, as on the route.
import { db } from '@/core/db'; // importing it is what refuses a cloud database (INV-18, INV-27)
import { cronJobs } from '@/app/cron-jobs';

console.log(JSON.stringify(await cronJobs(), null, 2));
await db.$disconnect();
