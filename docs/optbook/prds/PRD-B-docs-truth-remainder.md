# PRD B (remainder): demo counts with a command behind them; rules stated with their evidence

Status: **approved (D-200, 2026-12-08). Built 2026-12-12 (D-212).** Nothing is deployed; synthetic data only; every send is a mock; not legal advice.

Source: `docs/reviews/FIVE-LENS-2026-12-07.md` on branch `review/five-lens-2026-12-07` (pull request #14, commit `72e20c6`), which read `main` at `1186d48`. Line numbers under `src/`, `tests/` and `e2e/` are the review's; `git diff 1186d48..66978e5 --stat -- src tests` is empty, and under `e2e/` the only change is one added file (`e2e/brief-shots.spec.ts`), so they still hold on `main`. Items marked "re-read" were read again in the run that wrote this PRD (2026-12-07); the rest rest on the review. Items 18 and 20. Items 2 and 3 of the review's group B were must-fix and are done in `PRD-five-lens-must-fix-2026-12-07.md`.

## Problem

Honesty rule 1 asks for the command behind every number, and rule 7 asks that a design rule is not written as a fact. Two places fall short.

## Evidence

| Where | Observed |
|---|---|
| `docs/DEMO.md:32` (re-read) | "41 checked: 0 allowed, 35 denied, 6 with no identifier on sms" |
| `docs/DEMO.md:36` (re-read) | "(11 allowed, 30 denied)" and "35 allowed" |
| tests | The review's honesty lens found no test asserting those counts; `NEXT.md` says the demo document was "not re-walked line by line" |
| `README.md:15` (re-read) | "an import never turns a no into a yes" stated as a fact; `docs/DEMO.md` uses "never" the same way. PRD LR-7 (D-152) records one exception |

## Change

1. Assert the three demo counts in a database-backed test of the demo seed at the demo time and cite the test beside the numbers, **or** label them "as walked on <date>". The first is better.
2. Reword the "never" sentences as the rule plus its evidence ("the import golden cases and a property test show no row turning a no into a yes; LR-7 records one exception").

## Acceptance criteria

- Each count in `docs/DEMO.md` is either printed by a named test or carries a date and the word "walked".
- No sentence in the README or the demo states "never" about behaviour without naming the test that shows it and what the test does not show (PRD §10). The scope-honesty block stays verbatim.
- `consent:eval`, `consent:lint`, `fixtures:check` clean; the new test passes in CI (it needs Postgres).

Size S (estimate). Open question: the README sentence is product copy; Shane may prefer his own wording.
