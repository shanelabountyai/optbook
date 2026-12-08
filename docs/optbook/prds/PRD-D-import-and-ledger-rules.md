# PRD D: import and ledger rules

Status: **awaiting Shane's go. Not built.** Needs the review's decisions 2 and 3 first. Engine work: a new reason code, hold outcome or golden case needs its own `DECISIONS.md` row before code (non-negotiables 5 and 10). Nothing is deployed; synthetic data only; every send is a mock; not legal advice.

Source: `docs/reviews/FIVE-LENS-2026-12-07.md` on branch `review/five-lens-2026-12-07` (pull request #14, commit `72e20c6`), which read `main` at `1186d48`. Line numbers under `src/`, `tests/` and `e2e/` are the review's; `git diff 1186d48..66978e5 --stat -- src tests` is empty, and under `e2e/` the only change is one added file (`e2e/brief-shots.spec.ts`), so they still hold on `main`. Items marked "re-read" were read again in the run that wrote this PRD (2026-12-07); the rest rest on the review. Items 4, 5 and 14.

## Problem

Three places where the engine's behaviour is narrower or wider than the rule written for it.

## Evidence

| Item | Where | Observed |
|---|---|---|
| 4 | `src/lib/consent/import.ts:347` (re-read); property test at `tests/consent/import.test.ts:74` | An imported permissive row with a confirmation date appends `OPT_IN_CONFIRM`. The review's probe: a pending form opt-in under the strict rule set, then a file row with a later confirmation date, went from `deny ["PENDING_DOUBLE_OPT_IN"]` to `allow []`, outcome `APPEND`, no hold. Not re-run here |
| 5 | `src/lib/consent/schema.ts:174-175`, `:193`; entry points `src/app/o/[org]/contacts/actions.ts:47`, `:58`, `src/app/o/[org]/imports/actions.ts:19` | The identifier guard is two patterns. The review's probes had `validateEvent` accept a region and a source label holding free text that the rule's wording ("an address, a number or a name") forbids. The code matches PRD AC-a4; it does not match non-negotiable 8. Not re-run here |
| 14 | `src/lib/consent/schema.ts:266` (re-read; also `:244`, `src/lib/consent/preferences.ts:81`) | `e.choice in catalog.frequency_choices` accepts inherited keys; the review's probe had `FREQUENCY_SET` accept `constructor`. The public preference path is not affected |

## Change

1. **Item 4**, if Shane picks (a): an import row whose confirmation would confirm a person's own pending opt-in is held for a person, like a no-to-yes row, and the case joins the property test and the import golden cases. This matches D-151's reasoning for confirm links.
2. **Item 5**, if Shane picks (a): `region` must be a key of the region map and the source label a slug; otherwise reword the rule and list the gap in PRD §10.
3. **Item 14:** `Object.hasOwn` in the three places, with cases in `tests/consent/schema.test.ts`.

## Acceptance criteria

- Each item has a failing test first, written against a golden case or a new one the owner has seen; no existing expected value is edited.
- `npm run consent:eval` matches every golden case and prints its new totals; `consent:lint` and `fixtures:check` are clean; `src/lib/consent/` gains no import outside itself, `zod` and `node:crypto`.
- The order-independence property still holds for the changed import plan.
- Anything a real deployment would need a lawyer for is marked **[legal review]**.

## Decisions Shane must make first

- Decision 2: does "an import never turns a no into a yes" include a pending opt-in? (a) hold, (b) allow and say so in the limits, (c) append with a note. The review recommends (a).
- Decision 3: tighten the code (a) or the words (b). The review recommends (a).

Size M (estimate). Item 14 does not depend on either decision and could go first.
