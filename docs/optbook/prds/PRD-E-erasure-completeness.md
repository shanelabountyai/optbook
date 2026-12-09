# PRD E: erasure completeness and local sweeps

Status: **approved (D-200, 2026-12-08). Built 2026-12-09 (D-206), branch `feat/prd-e-erasure-completeness`, PR #21.** Nothing is deployed; synthetic data only; every send is a mock; not legal advice.

Source: `docs/reviews/FIVE-LENS-2026-12-07.md` on branch `review/five-lens-2026-12-07` (pull request #14, commit `72e20c6`), which read `main` at `1186d48`. Line numbers under `src/`, `tests/` and `e2e/` are the review's; `git diff 1186d48..66978e5 --stat -- src tests` is empty, and under `e2e/` the only change is one added file (`e2e/brief-shots.spec.ts`), so they still hold on `main`. Items marked "re-read" were read again in the run that wrote this PRD (2026-12-07); the rest rest on the review. Item 6.

## Problem

A pending sign-up holds an identifier. Completing an erasure does not clear it, and the table was added after the erasure scan test was written, so the test does not look there. The sweeps that would expire it run only from a cron route that the documented local setup cannot call.

## Evidence

| Where | Observed |
|---|---|
| `src/lib/optbook/erasure-worker.ts:56-67` | `complete` deletes the contact, evidence, task payloads and previewed import files. `grep -n pendingSignup` over the worker and `tests/optbook/erasure-scan.test.ts` prints nothing (re-run in this run) |
| Cron route (review, read only) | The expiry sweeps run only from the cron route, which answers 401 without a secret that `db:setup` does not write |

Not run against a database by the review or by this run.

## Change

1. At erasure completion, expire or delete pending sign-ups that match the erased identifiers, inside the same transaction as the rest, with the change logged; or record in `DECISIONS.md` why they stay.
2. Add a pending sign-up row to the erasure scan test.
3. Document how to run the sweeps locally without adding a secret to the repository or an environment variable to any host.

## Acceptance criteria

- The scan test fails on `main` with a pending row for an erased identifier and passes after.
- No identifier reaches the ledger; tombstone behaviour and its golden cases are unchanged.
- Migrations, if any, are optbook's own; `foundation:drift` passes. The cron route is template-owned (`src/app/api/cron`) and is not edited.
- **[legal review]** on how long a pending sign-up may be kept.

Size M (estimate). Open question: delete the row or keep a tombstoned one for proof?
