// The only file under src/lib/optbook/ that reads the clock (D-059). Services take `at` as an argument; a caller
// (the cron jobs, and the Phase 3 routes) turns "now" into a second-precision timestamp string here.
import { now } from '@/core/clock';

/** `now()` from @/core/clock as `YYYY-MM-DDTHH:MM:SSZ` (second precision, UTC). */
export function nowTs(): string {
  return `${now().toISOString().slice(0, 19)}Z`;
}
