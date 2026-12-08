# PRD: five-lens must-fix, 2026-12-07

Status: **approved and built in this pull request.** Shane approved "all must-fixes become PRDs + fixes" in chat on 2026-12-07 at about 7:35 PM CT (as relayed by the scheduled task's prompt; recorded in D-197). Nothing is deployed; synthetic data only; every send is a mock; not legal advice.

Source: `docs/reviews/FIVE-LENS-2026-12-07.md` on branch `review/five-lens-2026-12-07` (pull request #14, commit `72e20c6`), items 1 to 3. The review read `main` at `1186d48`. This PRD was checked against `main` at `66978e5`, which also holds pull request #13 (`closure-2`). That pull request had already done most of items 2 and 3, so each line below says what was still wrong on `main`.

## 1. Problem

Three things stood between optbook and a README a visitor can trust:

1. This public repository carried three paths that came with the template copy and are not about optbook: `audit/`, `CLONES.md` and `docs/audits/`. They hold material about other projects. What they say is deliberately not repeated here, in the decisions log or in the pull request.
2. The README's "What was checked" table printed counts the commands no longer print.
3. The README, the closeout, the build-log draft and the PRD said things `main` contradicts.

## 2. Evidence

| # | Where (on `main` at `66978e5`) | State before this change | How it was checked |
|---|---|---|---|
| 1 | `audit/` (51 tracked files), `CLONES.md`, `docs/audits/AUDIT-2026-11-17.md` | Present, tracked, in a public repository; none is about optbook (the review's finding, PO-verified) | `git ls-files audit \| wc -l` printed `51`; `git ls-files docs/audits CLONES.md` printed the two paths |
| 1 | `scripts/foundation-drift.ts` (`OWNED`) and `scripts/foundation-check-modules.ts:19` | None of the three paths is template-owned: `OWNED` does not list them, and the module check already excludes `audit` | read in this run; `npm run foundation:drift` result in the pull request |
| 2 | `README.md:41`, `:43`, `:49` to `:51` | **Already corrected by pull request #13.** The table gives `108/108 OK`, `Tests 226 passed (226)`, `953 passed \| 32 skipped (985)`, `984 passed \| 1 skipped (985)` and `27 passed` | This run re-ran the two that need no database; output in section 5. The other three are CI's numbers and were not re-run here |
| 3 | `README.md:58` (row-level security) | **Already corrected by pull request #13** (D-142, D-156) | read |
| 3 | `README.md:61` | Still said a confirm link "confirms whichever opt-in for its pair is pending, including one that began after it was issued" | `src/lib/optbook/public.ts:212` returns the neutral answer when the opt-in occurred or was recorded after the link was issued (D-147, D-151) |
| 3 | `docs/optbook/CLOSEOUT.md:9`, `:22`, `:45` | **Already corrected by pull request #13** | read |
| 3 | `docs/optbook/CLOSEOUT.md:12` | Still said "the template's plain pages" | pull request #12 (`1186d48`) merged `src/app/optbook.css` (D-189, D-190) |
| 3 | `docs/optbook/CLOSEOUT.md:23` | Phase 4 row still said "PR #10", as if open | `git log --merges`: `1536ad6 Merge pull request #10` |
| 3 | `docs/optbook/CLOSEOUT.md:43` | Still said "PR #9 proposes an answer" on the confirm-link question | `8e1aa7b Merge pull request #9`; D-147, D-151 |
| 3 | `docs/optbook/BUILD-LOG-DRAFT.md:10`, `:38` | "a sign-up form (built on a separate branch, not merged yet)"; "turn on row-level security enforcement once its leg is green" | as above; D-142, D-156 |
| 3 | `docs/optbook/PRD.md:3` | "Nothing is built yet." | `git log --merges`: pull requests #1 to #13 |
| new | `README.md:73` | The template half of the README pointed readers to `CLONES.md` | removed with the file |

## 3. Who it affects

Anyone who opens the public repository, and the owners of the other projects those files describe.

## 4. The change

1. **Remove `audit/`, `CLONES.md` and `docs/audits/` from `main`** (Shane's default for the review's decision 1). 53 files deleted. **History is not rewritten:** the files stay in earlier commits, because a rewrite needs a force-push, which this repository forbids and which is Shane's call. Remove the one README pointer to `CLONES.md`.
2. **README counts:** no edit needed after pull request #13; re-run and paste the two engine commands.
3. **Stale statements:** correct `README.md:61`; in `CLOSEOUT.md` add a dated note and correct the design line, the Phase 4 row (and add a row for the design pull request) and the confirm-link line; in `PRD.md` say nothing was built *at that date* and add a dated note; in `BUILD-LOG-DRAFT.md` add a dated note that names the two stale statements and leave the draft's sentences alone, because the wording is Shane's.
4. `DECISIONS.md` row D-197.

**Out of scope.** Rewriting history. Whether the things those files describe about other projects have been dealt with (the review recommends treating them as disclosed; that is Shane's, outside this repository). The same three paths in the template or in other clones. Mentions of the removed paths by name that are only names in prose, with no link and no import (`CHANGELOG.md`, `docs/v1.6.0-KICKOFF.md`, `docs/optbook/PHASE-0-PLAN.md`, D-001, older `NEXT.md` sections, a comment in `tests/integration/low-2026-09-28.test.ts`, a checklist line in `scripts/new-project.ts`). **And the template's own planning documents, which is a gap: see section 7.** Any file under `src/`, `tests/`, `prisma/`, `fixtures/` or `scripts/`.

## 5. Acceptance criteria

- AC-1. `git ls-files audit docs/audits CLONES.md` prints nothing on the branch.
- AC-2. `npm run foundation:drift` passes, or the reason it could not run is recorded with the command and the error. No template-owned path is in `git diff --stat origin/main`.
- AC-3. `npm run consent:eval` and `npm run test:consent` print the lines the README quotes (`108/108 OK`, `oracle: 2000/2000 agree`, `Tests  226 passed (226)`). `consent:lint` and `fixtures:check` are clean.
- AC-4. No Markdown link in the repository points at a removed path (`grep` for `](` links to `audit/`, `audits/` or `CLONES.md`: no match).
- AC-5. Nothing in this pull request, its decisions row or its description repeats what the removed files said.
- AC-6. The scope-honesty block in `README.md` is unchanged.

## 6. Dependencies, size, open questions

Size S (estimate). Open, for Shane: **the history decision** (leave the files in history, or rewrite it himself), and whether the template and the other clones need the same removal.

## 7. Found by the independent review of this change; fixed in a follow-up (D-199)

**2026-12-08:** Shane picked option (a). The four documents are removed on this branch (D-199), so problem statement 1 is now met on `main` once this merges. History is kept; the sibling check is the next step.

The review of this pull request (D-198) found that removing the three paths does not finish the job. Four of the template's own documents, which also came with the tree copy, describe other projects in the same way the removed files did, some of it in the same sentences that name `audit/`:

| File | Lines naming other projects (a `grep` count made in this run) |
|---|---|
| `FOUNDATION_SPEC.md` | 31 |
| `OLD_DO_NOT_USE_FOUNDATION_SPEC.drizzle-draft.md` | 22 |
| `IMPLEMENTATION_PLAN.md` (the root one, the template's; not `docs/optbook/IMPLEMENTATION_PLAN.md`) | 13 |
| `docs/v1.6.0-ADDENDUM.md` | 13 (counted, not read line by line) |

What they say is not repeated here. So problem statement 1 is **only partly met** by this pull request.

Why it is not fixed here: Shane's go covered the three named paths. These four are the template's specification and plan; removing or redacting them is a bigger call (about 80 lines, or four whole documents the README's template half points to), it overlaps the review's decision 4 and PRD C, and a partial redaction by an unattended run would look complete without being so. None of the four is template-owned in the `foundation:drift` sense (`OWNED` does not list them), so nothing technical stops their removal.

**Options for Shane:** (a) remove the four documents from this clone in a follow-up pull request (recommended: they are the template's, not optbook's, and the template keeps its own copies); (b) redact the lines; (c) leave them. Whichever he picks, the history question in section 6 covers these files too.
