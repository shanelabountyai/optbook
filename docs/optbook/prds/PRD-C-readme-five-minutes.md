# PRD C: a README a visitor can use in five minutes

Status: **awaiting Shane's go. Not built.** Needs the review's decisions 4 and 5 first. Nothing is deployed; synthetic data only; every send is a mock; not legal advice.

Source: `docs/reviews/FIVE-LENS-2026-12-07.md` on branch `review/five-lens-2026-12-07` (pull request #14, commit `72e20c6`), which read `main` at `1186d48`. Line numbers under `src/`, `tests/` and `e2e/` are the review's; `git diff 1186d48..66978e5 --stat -- src tests` is empty, and under `e2e/` the only change is one added file (`e2e/brief-shots.spec.ts`), so they still hold on `main`. Items marked "re-read" were read again in the run that wrote this PRD (2026-12-07); the rest rest on the review. Items 7, 8 and 19.

## Problem

The README's first screen starts with a template note, shows nothing a reader can see, and offers only a run path that needs Postgres. Below line 65 it is the template's own README. A reader cannot tell optbook's work from the template's, and "never sends" sits beside template code that can reach a mail provider when keys are supplied.

## Evidence

| Where | Observed |
|---|---|
| `README.md:3` (re-read) | The first line after the title is a template note about a port and an upgrade command |
| `README.md` (re-read) | `grep -c "DEMO.md" README.md` prints `0`: the walkthrough is not linked |
| Repository | No image was tracked when the review ran; `docs/optbook/brief/` now holds two screenshots (pull request #13) |
| `README.md:65` to `:168` (re-read) | "Everything below this line is the saas-foundation template's README": a quickstart for a different repository, hosting and provider setup |
| Root | `IMPLEMENTATION_PLAN.md`, `CHANGELOG.md`, `BACKLOG.md`, `FOUNDATION_SPEC.md`, `OLD_DO_NOT_USE_FOUNDATION_SPEC.drizzle-draft.md`, `spikes/`, `docs/v1.5.0-*`, `docs/v1.6.0-*`, `vercel.json` are the template's. Some still name the paths removed by the must-fix PRD |
| `src/core/email/transport.ts:12-13`, `:22` (review) | The template's sign-in mail transport has a provider path, off unless keys are supplied (D-006). `mocks:lint` covers optbook's files, not `src/core` or `src/modules` |
| `src/app/page.tsx:10` (re-read) | `/` renders `<h1>SaaS Foundation</h1>` |
| Root (re-read) | `ls LICENSE*`: no such file |

## Change

1. Open with the problem from PRD §1, then a "see it without a database" block: `npm run consent:eval` with a few annotated lines and a short legend.
2. Link `docs/DEMO.md`; use the two screenshots already in `docs/optbook/brief/`; add a reading order, a six-line glossary and a short list of the decisions that matter most.
3. Cut the template half to a short "Built on saas-foundation v1.7.0" section with a list of what optbook added.
4. Qualify "never sends": optbook's consent sends are mocks; the template's sign-in mail keeps its provider path, off unless keys are supplied (D-006). This is a README sentence, not a code change: `src/core/**` is template-owned.
5. Give each template root document a one-line header saying it is the template's, or remove those `foundation:drift` does not require.
6. Title the landing page for optbook, if `src/app/page.tsx` is not template-owned (it is not in `OWNED` in `scripts/foundation-drift.ts`, read in this run; confirm with `foundation:drift`).
7. A licence, per Shane's choice.

## Acceptance criteria

- The scope-honesty block is byte-identical to the PRD's.
- Every output line quoted in the README is printed by the command beside it, run in the pull request.
- `npm run foundation:drift` passes; no template-owned path changes.
- No statement that optbook is live, launched or in production, and no number a command did not print.

## Decisions Shane must make first

- Decision 4: cut the template half (the review's recommendation) or leave it.
- Decision 5: a permissive licence, or a line saying the code is published for reading only. The review makes no recommendation.
- The "how this was built" paragraph and the opening sentences are his copy.

Size M (estimate).
