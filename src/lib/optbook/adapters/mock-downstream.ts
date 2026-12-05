// Mock downstream systems for erasure fan-out (D-065). A pure function: given the system's script, the attempt number
// and the attempt time, the response that has arrived by `at`, if any. No randomness, no network, no timer.
import { fromEpoch, toEpoch } from '../../consent/time';
import type { ScriptStep } from '../config';

export type DownstreamResponse = { outcome: 'ack' | 'nack'; arrives_at: string };

/**
 * `attempt` counts from 1 over every attempt ever made, requeues included (`requeues * max_attempts + attempts`). The
 * script's last step repeats for later attempts. `silent` never answers; an answer due after `at` has not arrived.
 */
export function respond(script: readonly ScriptStep[], attempt: number, attemptAt: string, at: string): DownstreamResponse | null {
  if (!script.length || attempt < 1) return null;
  const step = script[Math.min(attempt, script.length) - 1]!;
  if (step.outcome === 'silent') return null;
  const arrives = toEpoch(attemptAt) + step.after_seconds;
  return arrives <= toEpoch(at) ? { outcome: step.outcome, arrives_at: fromEpoch(arrives) } : null;
}
