# PRD H: test and tooling coverage

Status: **approved (D-200, 2026-12-08). Built 2026-12-09 (D-207); item 17 waits on the owner (D-208).** Nothing is deployed; synthetic data only; every send is a mock; not legal advice.

Source: `docs/reviews/FIVE-LENS-2026-12-07.md` on branch `review/five-lens-2026-12-07` (pull request #14, commit `72e20c6`), which read `main` at `1186d48`. Line numbers under `src/`, `tests/` and `e2e/` are the review's; `git diff 1186d48..66978e5 --stat -- src tests` is empty, and under `e2e/` the only change is one added file (`e2e/brief-shots.spec.ts`), so they still hold on `main`. Items marked "re-read" were read again in the run that wrote this PRD (2026-12-07); the rest rest on the review. Items 15, 16, 17, 23, 24 and 25. **Items 15, 24 and 25 are suspected, not confirmed:** nobody has reproduced them. The first step for each is to confirm it with a database.

## Evidence

| Item | Where | Observed | Verified? |
|---|---|---|---|
| 15 | `src/lib/optbook/send.ts:49`, `:60`; `public.ts:56`, `:129` | The decision time is taken before the contact lock, so an opt-out or erasure that commits first with a later timestamp could be left out of a send's decision | Suspected, by reading |
| 16 | `e2e/a11y.spec.ts:82-124`; `playwright.config.ts:12` | 7 public and 12 admin URLs. Not covered: the import batch page, after-action states, dark scheme, any other viewport (`grep` for `imports/` and `colorScheme` in the two files prints nothing; re-run in this run) | Read; suite not run |
| 17 | `package-lock.json` | The review's security lens ran `npm audit --omit=dev` and quotes its summary line in section 6 of the review. The advisories were not read. Not re-run here | Lens only |
| 23 | `.github/workflows/ci.yml` | No `permissions:` block (`grep` prints nothing; re-run in this run); actions pinned by tag | Read |
| 24 | `src/lib/optbook/send.ts:89-96` | Two inbound STOPs for one unknown number may surface a raw unique-index error; nothing wrong is written | Suspected |
| 25 | `src/app/(consent)/u/[token]/unsubscribe/route.ts:22-25` | A GET redirect uses an unvalidated token segment and may answer 500 where one neutral answer is promised | Suspected |

## Change

1. Confirm 15, 24 and 25 against Postgres. For each that is real: a failing test in `tests/optbook/concurrency.test.ts` (or the route's test), then the fix. For each that is not: one line in the decisions log saying so.
2. Add the missing URLs and one dark, phone-width pass to the axe spec, and state what the pass covers next to the "0 violations" line in the README.
3. Read the advisories; take the available fix for the most severe if it is a patch-level change, and record why the rest are accepted. **A dependency change needs Shane's yes** (CLAUDE.md working rules).
4. Add `permissions: contents: read` to CI and pin actions by commit.

## Acceptance criteria

- Each suspected item ends as "confirmed and fixed, with a test" or "not reproducible, recorded".
- The README's accessibility line names the pages, schemes and widths the pass covered, with the count the run printed.
- `npm audit` output is pasted as printed, before and after.
- No test is skipped, weakened or deleted; no template-owned path changes; `foundation:drift` passes.

Size M (estimate). Open question: is a patch-level bump in the Prisma chain allowed without a hand port of the template (D-005)?
