// The rule sets as rows for the read-only rules page (work item 3.9, Q-8): every field of every version, flattened,
// with the [legal review] mark PRD §4.5 puts on a field. Data only; nothing here decides anything.
import type { RuleSet } from '@/lib/consent/schema';
import { OPTBOOK } from './config';

/** The fields PRD §4.5 marks **[legal review]** (and every field under them). */
export const LEGAL_REVIEW_FIELDS = ['lawful_basis', 'double_opt_in.required_channels', 'quiet_hours', 'transactional_exempt_from', 'confirmation_exempt_from', 'erasure.sla_days', 'one_click.scope'] as const;

export type RuleRow = { field: string; value: string; legalReview: boolean };

const marked = (field: string) => LEGAL_REVIEW_FIELDS.some((f) => field === f || field.startsWith(`${f}.`));

function flatten(value: unknown, path: string, out: RuleRow[]) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const entries = Object.entries(value as Record<string, unknown>);
    if (!entries.length) out.push({ field: path, value: '(none)', legalReview: marked(path) });
    for (const [k, v] of entries) flatten(v, path ? `${path}.${k}` : k, out);
    return;
  }
  const text = Array.isArray(value) ? (value.length ? value.join(', ') : '(none)') : String(value);
  out.push({ field: path, value: text, legalReview: marked(path) });
}

export function ruleRows(rs: RuleSet): RuleRow[] {
  const out: RuleRow[] = [];
  flatten(rs, '', out);
  return out;
}

/** Rule sets by id, each version in effective order. */
export function ruleSetVersions(): { id: string; versions: RuleSet[] }[] {
  const ids = [...new Set(OPTBOOK.config.rule_sets.map((r) => r.id))].sort();
  return ids.map((id) => ({ id, versions: OPTBOOK.config.rule_sets.filter((r) => r.id === id).sort((a, b) => a.version - b.version) }));
}
