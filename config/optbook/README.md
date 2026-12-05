# optbook configuration (data)

Every value in these files is **illustrative**: invented names, caps, windows, lifetimes, delays and day counts chosen to make the examples readable. None is a measurement, a recommendation or a legal requirement. optbook is not legal advice (`CLAUDE.md` honesty rule 6).

The files carry no note field of their own, because three of them must equal the golden configuration exactly (D-070). `src/lib/optbook/config.ts` imports all ten and validates them when it loads; an invalid file throws an error that names the file and the field.

| File | What it holds | Checked against |
|---|---|---|
| `catalog.json` | channels, purposes (marketing or transactional), frequency choices | deep-equals `catalog` in `fixtures/golden/decisions.json` |
| `region-map.json` | invented region codes to rule-set ids, and the default | deep-equals `region_map` in the same file |
| `rule-sets.json` | the two invented rule sets, by version and `effective_from` | deep-equals `rule_sets` in the same file |
| `fanout-policy.json` | erasure acknowledgement timeout, retry delays, attempts, warning days | `validateFanoutPolicy` (`max_attempts = backoff_seconds.length + 1`) |
| `downstream.json` | the registry of four **mock** downstream systems and, per system, a script: for each attempt, `ack`, `nack` or `silent` and the seconds after the attempt at which the answer arrives (the last entry repeats) | no network, no randomness (D-065) |
| `status-vocabulary.json` | import status words by class | deep-equals `DEFAULT_STATUS_VOCABULARY` in `src/lib/consent/import.ts` |
| `token-policy.json` | token lifetimes per scope, in seconds | the token fixture's policy |
| `import-policy.json` | `preview_ttl_seconds`: how long a previewed file is kept; `max_file_bytes` and `max_rows`: the largest upload the admin page accepts before it previews anything (D-098; `max_file_bytes` sits below the server-action body limit set in `next.config.ts`) | integers of at least 1 |
| `public-limits.json` | rate limits for the public preference, one-click, confirm and sign-up routes: per client IP for each route family (sign-up has no token, so IP only), and per token (keyed by the token's SHA-256, never the token), each `{ limit, window_seconds }` (D-102). Illustrative: chosen to be generous for a person and tight for a guesser, not measured | integers of at least 1 |
| `keys.json` | the current key id (`kid`) per purpose (`token`, `tombstone`): an id, never a key. Keys are derived from `AUTH_SECRET` (D-058) | both purposes present |

A change to any of these files is a pull request; the review of a rule change is that pull request (D-024).
