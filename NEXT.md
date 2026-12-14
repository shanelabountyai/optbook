# NEXT

## ▶ 2026-12-14: PRD G built on `feat/prd-g-admin-clarity` (D-215). All of PRDs B, C, F, G are now built; nothing queued.

**Built:** held import rows link to their contact and show the opt-outs they would overturn, above Approve/Decline; `secondary` and `danger` button styles; reason codes come with their plain label on the contact page and both reports; 390px fixes on the contact page and imports. Branched from `main`, so PRs C (#26) and F (`feat/prd-f-public-flow`) are not in it; expect trivial conflicts in `NEXT.md` and `DECISIONS.md`.

**Measured at 390px (built pages, before the fix):** contact 421px, sign-ups 390px, imports 549px of 390px. After: 390px, 390px, 390px (`e2e/admin-clarity.spec.ts` prints them).

**Gate (local, 2026-12-14):** `consent:eval` `110/110 OK`; `npm test` `Tests  965 passed | 32 skipped (997)`; `consent:lint` 12 files, 0 problems; `fixtures:check` clean; typecheck clean; lint 0 errors, 1 template warning. e2e (`admin-clarity`, `users`, `a11y`): `8 passed`, axe 0 violations on every page. Not run locally: full e2e sweep, `foundation:drift`; CI decides.

**Known gaps:** the import batch page has no reason codes in the demo data (its codes are reject reasons), so the labelled-codes test sees 0 there; the contact page and reports show 2 each. Merge-if-green needs an independent review first; none was run.

**Open, yours:** all new sentences are first-draft copy (D-099).

---
## ▶ 2026-12-14: PRD F built on `feat/prd-f-public-flow` (D-214). Next item: PRD G (admin clarity), on Sonnet.

**Built:** the four public pages name the org; `/u` words its confirmation from the replayed ledger (`unsubscribeStanding`); `/p?saved=1` no longer claims a save and shows a standing global unsubscribe; `/j` shows a field-level message for a malformed entry (`?error=identifier|choice`), tied by `aria-invalid`/`aria-describedby`; same on the two admin time fields. Branched from `main`, so PR C (#26, still a draft) is not in it; both touch `NEXT.md` and `DECISIONS.md` only at the top / after D-212, so expect a trivial merge conflict there.

**Changed an existing test (D-214):** the `/j` identical-answer e2e lost `'not-an-address'` from its set (the PRD says that input gets a message); a new assertion checks its redirect and that nothing is stored. Wording tests for "saved" updated in `e2e/consent-public.spec.ts`, `e2e/users.spec.ts`, `docs/DEMO.md`.

**Gate (local, 2026-12-14):** `consent:eval` `110/110 OK`; `npm test` `Tests  965 passed | 32 skipped (997)`; `consent:lint` 12 files, 0 problems; `fixtures:check` clean; typecheck clean; lint 0 errors, 1 template warning. e2e (`consent-public`, `a11y`, `users`): `14 passed`, a11y 54 checks, 0 violations. Not run locally: full e2e sweep, `foundation:drift`; CI decides.

**Known gap:** the a11y spec's `/u/...?done=channel` and `?done=global` URLs now render the button page (the ledger has no opt-out for that contact), so the confirmation view of `/u` is covered by the flow test only, not axe.

**Open, yours:** all new sentences are first-draft copy (D-099); what a confirmation may state is **[legal review]**. Merge-if-green needs an independent review first; none was run.

---
## ▶ 2026-12-14: PRD C built on `feat/prd-c-readme` (D-213). Next item: PRD F (public flow), on Sonnet.

**Built:** README rewritten (problem, `consent:eval` block, DEMO.md link, two screenshots, reading order, six words, six decisions, "Built on" section replacing the template half, "never sends" qualified). `/` titled `optbook`. One-line "template's document" headers on 5 root docs.

**Gate (local, 2026-12-14):** `consent:eval` `110/110 OK`; `foundation:drift` clean against v1.7.0; `mocks:lint` `64 files, 0 problem(s)`; typecheck exit 0; lint 0 errors, 1 template warning. Not run locally: `npm test`, e2e (docs plus a one-word heading change); CI decides.

**Open, yours:** the README opening and "Built on" wording are drafts (PRD C); replace if you prefer your own.

---
## ▶ 2026-12-12: PRD B built on `feat/prd-b-docs-truth`, PR #25 (D-212). Next item: PRD C (README in five minutes), on Sonnet.

**Built:** (18) a new case in `tests/optbook/demo-seed.test.ts` asserts the three checker counts in DEMO.md stop 1 at `DEMO_AT`: SMS + promotional `41/0/35/6`; email + newsletter `11/30`; email + transactional `35` allowed with `TRANSACTIONAL_EXEMPTION`. DEMO.md names the test. (20) README and DEMO "never" sentences about behaviour now name their evidence and the limit of that evidence (PRD §10), with LR-7/D-152 as the one exception. README template lines (`db:setup`, layout) left for PRD C. Renumbered D-210 to D-212 after merging `main` (the five-lens run took D-210 and D-211).

**Gate (local, 2026-12-12):** `consent:eval` `110/110 OK`; `demo-seed.test.ts` `8 passed (8)`; `consent:lint` `12 files, 0 problem(s)`; `fixtures:check` clean; typecheck exit 0; lint 0 errors, 1 template warning. Full `npm test` and e2e not run locally (one test file and docs changed); CI decides.

**Independent review:** no must-fix. Should-fix (DEMO.md quoted a `describe` title as a test name) and 3 nits fixed.

**Open, yours:** the README wording is product copy; replace it if you prefer your own (PRD B open question). The open items from the entry below still stand.

---

## ▶ 2026-12-11 (unattended five-lens fixes run): the review's 3 must-fixes were already closed on `main`; `LICENSE` added (MIT, D-211); nothing else changed (D-210). Next item unchanged: PRD B, on Sonnet.

**Done:** re-checked each must-fix of PR #14 at `14edfe8`: all three closed by #16 and #17 (D-197, D-199). Added the root `LICENSE` that D-200 decision 5 asked for; holder `Lab Intelligence, LLC`, as in scorebook (D-211). Should-fix items still open are in PRDs B, C, F and G, left for the sessions Shane set (D-210). Branch `fix/five-lens-2026-12-11`, draft PR "Five-lens fixes 2026-12-11".

**Gate (cloud, this branch), as printed:** `npm ci` failed at `postinstall` (`prisma generate`: `Failed to fetch sha256 checksum at https://binaries.prisma.sh/... - 403 Forbidden`); `consent:eval` `110/110 OK`, `oracle: 2000/2000 agree`; `test:consent` `Tests  233 passed (233)`; `consent:lint` `12 files, 0 problem(s)`; `fixtures:check` clean; `mocks:lint` `64 files, 0 problem(s)`; `lint` `0 errors, 1 warning` (template warning). Could not run here: `typecheck` (exit 1, 296 `error TS` lines, 29 naming the missing `@/generated/prisma` client), `npm test`, `build`, `test:e2e` (no Prisma client, no Postgres), `foundation:drift` (`fatal: bad revision 'v1.7.0'`; the diff against `origin/main` touches only `LICENSE`, `NEXT.md` and `docs/optbook/DECISIONS.md`). CI decides; its result is on the PR.

**You:**

- You: check the licence holder (D-211); say so if it should be `Shane LaBounty` instead.
- You: PRD B is still the next item, on Sonnet; then C, F and G.
- You: decision 6 of the review (cross-channel opt-in through an email link, S-07) is still open.
- You: close PR #14 once PRDs B, C, F and G are built.

---

## ▶ 2026-12-11: D-207 known limit checked on `fix/d207-writer-clock` (D-209): does not reproduce, no code change. Next item: PRD B (docs truth remainder), on Sonnet.

**Done:** Shane picked "fix it first". A test of the reverse interleaving (send stores `allow` at 15:00:00, then an admin opt-out whose clock read 14:59:00) passes with no code change: `appendDraftsTx`'s `recordTime` (D-074) records the opt-out at 15:00:01, so proof still matches. All 9 ledger write sites go through it. The known limit is withdrawn (D-209); the test stays as a regression check.

**Gate (local, 2026-12-11):** `consent:eval` `110/110 OK`; `npm test` `964 passed | 32 skipped (996)`; `consent:lint` 0 problems; `fixtures:check` clean; typecheck exit 0; lint 0 errors, 1 template warning; `foundation:drift` clean. e2e not run (no UI change).

**Next item:** PRD B, `docs/optbook/prds/PRD-B-docs-truth-remainder.md`. Shane picked Sonnet for it. PR #14 is still a draft.

---

## ▶ 2026-12-09: PRD H built on `feat/prd-h-test-tooling` (D-207, D-208). Next item: PRD B (docs truth remainder), Sonnet will do.

**Built:** all three suspected items reproduced before they were fixed. (15) A send allowed after an opt-out that committed while it waited on the contact lock; the send and the public write paths now read the clock after the lock (`When`, `timeOf`). (24) A second inbound STOP for an unknown number threw a raw P2002; `inboundStop` now locks the number first. (25) `GET /u/<snowman>/unsubscribe` was a 500; 5 token redirects now encode the segment. (23) CI `permissions: contents: read`, actions pinned by commit. (16) The axe spec checks 24 pages, light at the desktop viewport and dark at 390x844; its first run found 3 keyboard-unreachable scroll regions on `/erasure`, and all 5 `.scroll` wrappers are now focusable named regions. (17) Shane picked "Lockfile fix": cross-spawn 7.0.6 to 7.1.2; effect (prisma@6 downgrade only) accepted.

**Gate (local, 2026-12-09):** `consent:eval` `110/110 OK`, `oracle: 2000/2000 agree`; `npm test` `963 passed | 32 skipped (995)` (after `npm ci` on the new lockfile); `consent:lint` 0 problems; `fixtures:check` clean; `mocks:lint` 0 problems; typecheck exit 0; lint 0 errors, 1 template warning; `foundation:drift` clean. `npx playwright test e2e/a11y.spec.ts` `2 passed`, 48 checks, `0 violations`. Full e2e not run locally; CI decides. `npm audit --omit=dev`: before `4 vulnerabilities (3 high, 1 critical)`, after `3 high severity vulnerabilities`.

**Independent review:** no must-fix. Should-fix taken: STOP shares the sign-up `identifierLock`; both new concurrency tests poll `pg_locks` instead of sleeping or racing a flag; JSDoc order; erasure regions `aria-labelledby` their captions; README vitest row 963/995. Recorded, not fixed: writers other than the send and public paths (admin, holds, imports, STOP) still stamp `recorded_at` before the contact lock, so a proof mismatch is possible in the reverse interleaving (D-207 known limit).

**Open, yours:** whether to fix the D-207 known limit (pass `When` to the remaining writers) before PRD B. The effect advisory waits on Prisma (D-208 restore note). PR #14 is still a draft.

---

## ▶ 2026-12-09: PRD E built on `feat/prd-e-erasure-completeness`, PR #21 (D-206). Next item: PRD H (test and tooling coverage), on Opus.

**Built:** erasure completion marks the contact's pending sign-ups `erased` and nulls the identifier, in the same transaction, with one `optbook.signup.erased` audit row (count only). Migration `20261209000000_optbook_pending_signup_erased` (applied to the local test and dev databases). The erasure scan test now holds a pending sign-up; it failed before the fix with a `PendingSignup.identifier` hit. `npm run sweeps:local` runs `cronJobs()` with no `CRON_SECRET`. LR-18 (how long a pending sign-up may be kept) added to PRD §7. PRD's open question (delete or keep) defaulted to keep; reversible (D-206).

**Gate (local, 2026-12-09):** `consent:eval` `110/110 OK`, `oracle: 2000/2000 agree`; `test:consent` 233 passed; `npm test` `960 passed | 32 skipped (992)`; `consent:lint` 0 problems; `fixtures:check` clean; typecheck exit 0; lint 0 errors, 1 template warning; `foundation:drift` clean. e2e not run locally; CI decides. `sweeps:local` not run on the demo database (it would move the seeded erasure clocks).

**Independent review:** no must-fix. The should-fix (DEMO.md overstated what ran) and two nits were fixed; the nit about `$disconnect` on throw was left as is.

**Open, yours:** say "delete" if you would rather erased sign-up rows go entirely (D-206). PR #14 is still a draft.

---

## ▶ 2026-12-08: PRD D built on `feat/prd-d-import-ledger-rules`, PR #20 (D-201 to D-204). IM-19 and IM-20 accepted (D-205); merged under D-078. Next item: PRD E (erasure completeness), on Opus.

**Built:** item 14: `Object.hasOwn` in 3 catalog lookups. Item 5: `source` must be a slug and `region` a region-map key (a slug can still spell a name; listed in PRD §10, D-202). Item 4: an import row whose confirmation date would confirm a pending opt-in is `HOLD_REVIEW` with the note `CONFIRMS_PENDING_OPT_IN` (golden IM-19). An independent review signed off IM-19 and found that rule 5b missed pending rows dated later in the same file. Shane picked "fix the code" (D-204): the plan is repeated until stable (golden IM-20).

**Gate (local, 2026-12-08):** `consent:eval` `110/110 OK` (import 21/21), `oracle: 2000/2000 agree`; `test:consent` 233 passed; `npm test` `960 passed | 32 skipped (992)`; `consent:lint` 0 problems; `fixtures:check` clean; typecheck 0 errors; lint 0 errors, 1 template warning; `foundation:drift` clean (earlier in the session). e2e not run locally; CI decides.

**Open, yours:** the wording drafts in `plain-words.ts` are yours. PR #14 is still a draft.

---

## ▶ 2026-12-08: PRDs B to H approved and decisions 2 to 5 answered (D-200). Next item: build PRD D (import and ledger rules), on Opus.

**Decided:** every PRD from B to H gets a go. Decision 2 (a): an import that confirms a pending opt-in is held. Decision 3 (a): `region` and the source label are restricted to closed values. Decision 4 (a): the README template half is cut to a "Built on" section. Decision 5: MIT. Decision 6 (S-07) is still open.

**Build order:** D, then E, then H (correctness, Opus), then B, then C, F and G (copy and UI, Sonnet will do). One PRD per branch and per pull request. In D, item 14 (`Object.hasOwn`) has no dependency and goes first. Items 4 and 5 each need a `D-` row before their golden case.

**Still open:** PR #14 (the review) is a draft; close it or merge it once its PRDs are built.

---

## ▶ 2026-12-08: the sibling check is done. Its result is kept outside this public repo, in the owner's notes, as the previous item asked. Next item: Shane's go/no-go on PRDs B to H.

**Done:** For each finding in the removed audits, the fixing release and whether each sibling took it. Template findings: closed in every clone that carries the affected modules, and in the deployed ones' production builds. Scorecard cells: the fix PRs merged; the cells left open each wait on an owner decision. Nothing in this repo changed apart from this file.

**Next item:** say go or no for PRDs B to H in `docs/optbook/prds/`, and answer the review's decisions 2 to 5 (they gate C and D). PR #14 (the review) is still a draft.

---

## ▶ 2026-12-08: the open must-fix is closed (D-199) on `fix/five-lens-must-fix-2026-12-07` (PR #16). Next item: the sibling check.

**Done:** Shane picked "remove all four". `FOUNDATION_SPEC.md`, `OLD_DO_NOT_USE_FOUNDATION_SPEC.drizzle-draft.md`, the root `IMPLEMENTATION_PLAN.md` and `docs/v1.6.0-ADDENDUM.md` are removed (1,638 lines); the README pointer is updated. A sweep of the remaining tracked files found no home-directory paths or hosting ids, only provenance names (CHANGELOG, BACKLOG, v1.6.0-KICKOFF, code comments). History is kept (Shane's pick).

**Gate (local):** `foundation:drift: clean against v1.7.0 (modules removed: billing)`; no links point at the removed files. Docs and deletions only.

**Next item (Shane's pick, own session, Opus):** check that the weaknesses the removed audits describe are closed in the sibling projects. Sources, still readable at `main` before #16 merges, or at `14cabaa` after: `docs/audits/AUDIT-2026-11-17.md` (template findings A-01 to A-14, A-01 high: webhook SSRF filter misses IPv6-mapped private IPv4) and the per-project files in `audit/*.md`. For each finding: the fixing release or commit in saas-foundation, and whether each clone took it. Record the result outside this public repo (the template's or the owner's notes), not here.

**Still open (unchanged):** PRDs B to H await go/no-go; the review's decisions 2 to 5; PR #14 (the review) is a draft.

---

## ▶ 2026-12-07: five-lens must-fixes built (D-197, D-198) on `fix/five-lens-must-fix-2026-12-07`, one of them only in part; seven PRDs await Shane. Unattended cloud run. Not deployed.

**Built (the review's three must-fix items):** `audit/`, `CLONES.md` and `docs/audits/` removed from `main` (53 files; history not rewritten). README confirm-link note, three `CLOSEOUT.md` lines and the PRD's status line corrected, each with a dated note; `BUILD-LOG-DRAFT.md` has a note only. README counts were already current after #13 and are unchanged. PRD: `docs/optbook/prds/PRD-five-lens-must-fix-2026-12-07.md`. Docs and deletions only: nothing under `src/`, `tests/`, `prisma/`, `fixtures/` or `scripts/` changed.

**Gate (cloud session, this branch), as printed:**

- `npm ci`: **failed at `postinstall` (`prisma generate`)**: `Failed to fetch sha256 checksum at https://binaries.prisma.sh/.../schema-engine.sha256 - 403 Forbidden`. Packages were installed; the Prisma client was not generated.
- `npm run consent:eval`: `oracle: 2000/2000 agree`; `consent:eval: decisions 35/35, tokens 9/9, preferences 11/11, identity 4/4, erasure 9/9, import 19/19, audit 6/6, confirmations 15/15; 108/108 OK`
- `npm run test:consent`: `Test Files  15 passed (15)`, `Tests  226 passed (226)`
- `npm run consent:lint`: `consent:lint: 12 files, 0 problem(s)`
- `npm run fixtures:check`: both SHA-256 lines, then `clean`
- `npm run mocks:lint`: `mocks:lint: 64 files, 0 problem(s)`
- `npm run lint`: `✖ 1 problem (0 errors, 1 warning)` (`src/app/org-hooks.ts 8:39`, unused `orgId`; not from this change)
- `npm run typecheck`: **could not run meaningfully**: it exits non-zero with 295 `error TS` lines, 29 naming the missing `@/generated/prisma` client; the same count the review recorded on `main`.
- `npm run foundation:drift`: **could not run**: `fatal: bad revision 'v1.7.0'` (the template tag is not in this clone or on `origin`). In its place: `git diff --stat origin/main` over `src/core`, `src/modules`, `prisma`, `tests/invariants`, `scripts` and `src/app` prints nothing.
- `npm test`, `npm run build`, `npm run test:e2e`: not run (no Prisma client, no Postgres). CI decides.

**Independent review (D-198): one must-fix, not fixed, yours.** Four template documents (`FOUNDATION_SPEC.md`, `OLD_DO_NOT_USE_FOUNDATION_SPEC.drizzle-draft.md`, root `IMPLEMENTATION_PLAN.md`, `docs/v1.6.0-ADDENDUM.md`) describe other projects the way the removed paths did. Your go named three paths, so they are listed in the PRD's section 7 with options, not removed. Its should-fix items are fixed. Because a must-fix is open, merge-if-green (D-078) does not apply to this pull request.

**PRDs awaiting Shane's go (written, not built), in `docs/optbook/prds/`:** B remainder (demo counts, "never" wording), C (README in five minutes; needs decisions 4 and 5), D (import and ledger rules; needs decisions 2 and 3), E (erasure completeness), F (public flow), G (admin clarity), H (test and tooling coverage; three items are suspected, not confirmed).

**Not verified:** how the pages render on github.com; `foundation:drift`, typecheck, the full suite and e2e (above); the three CI counts in the README table, which this run did not re-run. The independent review of this diff and CI are reported on the pull request.

**Open:** pull request #14 (the review itself) is still a draft, untouched. (DEMO.md "Reset" was run on `closure-3`, D-196.)

**You:**

- You: **decide about the four template documents** (PRD section 7: remove them from this clone, redact, or leave), then merge this pull request yourself or ask for the follow-up.
- You: **decide about history.** The removed files are still in earlier commits of this public repository. Leaving them or rewriting history is yours; a run will not force-push.
- You: check whether the template and the other clones carry the same three paths.
- You: say go or no for PRDs B to H, and answer the review's decisions 2 to 5 (they gate C and D).
- You: close or merge pull request #14.

---

## ▶ 2026-12-08: closure complete on `closure-3` (D-196). PR #13 merged (`66978e5`).

**Done:** DEMO.md "Reset" run once with Shane's yes: `Database reset successful`, and the re-seed counts match the seed check exactly. The seed's refusal hint now points at DEMO.md "Reset" instead of `db:setup`. All four closure deliverables exist: DEMO.md, the brief, posts 195 and 196, the cost review (D-195).

**Gate (closure-3):** typecheck clean; lint 0 errors, 1 template warning; `foundation:drift` clean. The change is one string in a script plus docs.

**Open:** none. Posting 195 and 196 is Shane's.

---

## ▶ 2026-12-07: cost review done (D-195) on `closure-2`. All four closure deliverables exist. Next: PR merges; then the DEMO.md "Reset" decision.

**Done:** cost review: 0 billable resources (no Vercel project, no Neon project, no scheduled workflow, public repo, no keys). Recorded in `DECISIONS.md` and `CLOSEOUT.md`. `closure-2` PR opened.

**Gate:** not run; docs only, no code changed.

**Open:** DEMO.md "Reset" (`prisma migrate reset` on the local `optbook` database) never run; needs Shane's yes. Seed refusal message names `db:setup`, which does not reset (from the #11 review).

---

## ▶ 2026-12-07: LinkedIn posts written into the Ledger (D-194) on `closure-2`. Next: cost review.

**Done:** posts 195 (MarTech, confirm link, D-147/D-151) and 196 (AI, `{next}`/`{caps}` found by walking the demo, D-187) in the Ledger https://claude.ai/artifact/Ai5xKScgT2sWtqXRQ1ZA8i, queued last after 194 (Impact). Recorded in `CLOSEOUT.md`.

**Gate:** not run; docs only, no code changed.

**Next, in order:** cost review (nothing billable: not deployed, no cron, no LLM key; confirm `vercel.json` crons, GitHub Actions `schedule`, Neon; record keep/off in `DECISIONS.md`), then the BUILD LOG UPDATE block, then open the `closure-2` PR. DEMO.md "Reset" still unrun (needs Shane's yes).

---
## ▶ 2026-12-07: exec brief published (D-193) on `closure-2`. Next: LinkedIn posts.

**Done:** `optbook in Brief` https://claude.ai/artifact/W3YjgW2uebM5Uqd3KfukfG (private until shared; source `docs/optbook/brief/`). Screenshots from `e2e/brief-shots.spec.ts` (`BRIEF_SHOTS=1`, 2 passed). README and `CLOSEOUT.md` counts brought current; the open legal-review rules are not counted in the brief (Shane's pick).

**Gate (local, 2026-12-07):** `npm test` `953 passed | 32 skipped (985)`; `test:consent` `226 passed`; `consent:eval` `108/108 OK`, `oracle: 2000/2000 agree`; `consent:lint` 0 problems; `fixtures:check` clean; typecheck clean; `foundation:drift` clean. Full e2e not rerun (no app code changed; CI on #12: 27 passed both legs).

**Next, in order:** LinkedIn posts (Ledger, pillars alternating; mine the D-147/D-151 confirm-link story and D-187 placeholders first), cost review (nothing billable: not deployed, no cron; record it), then the BUILD LOG UPDATE block. DEMO.md "Reset" still unrun (needs Shane's yes).

---
## ▶ 2026-12-07: PR #12 merged (`1186d48`). Next: exec brief, on Opus (Shane's pick), branch `closure-2`.

**Done:** D-191 (wording approved), D-192 (review fixes, two strings corrected). Gate: `npm test` `953 passed | 32 skipped (985)`; `test:e2e` `27 passed`; `foundation:drift` clean; CI 3/3 on `750b4fb`.

**Next, in order:** `exec-brief` skill (run the gate for its numbers first), LinkedIn posts, cost review (nothing billable: not deployed). README and `CLOSEOUT.md` counts predate the 3b merge and say #9 is open: update them with the brief. `docs/DEMO.md` not re-walked; its "Reset" command is unrun (needs Shane's yes). Record the artifact URL in the repo.

---

## ▶ 2026-12-07 (local session): design built to the brief on branch `design` (D-189, D-190). Not deployed.

**Built:** `src/app/optbook.css` (light and dark), `plain-words.ts` (reason labels, import wording, timeline lines), contact names in checker, erasure queue and reports, the known-at line in the timeline, admin forms folded into `<details>`. `docs/DEMO.md` edited to match.

**Gate (local):** `npm test` `953 passed | 32 skipped (985)`; `test:consent` `226 passed`; `consent:eval` `108/108 OK`; `e2e` `27 passed`, 19 pages `0 violations`; `consent:lint` 0 problems; `foundation:drift` clean; lint 0 errors, 1 template warning; typecheck clean. One earlier `npm test` run failed `INV-40` per-key rate limit (`expected 200 to be 429`), passed on rerun, cause not established. A last wording-only edit in `plain-words.ts` followed; typecheck and the two tests that read that file were rerun.

**Not done:** `docs/DEMO.md` not re-walked line by line; dark theme contrast unchecked; sentences and event links still show event ids.

**Next:** Shane reads the new wording; then exec brief, LinkedIn posts, cost review. DEMO.md "Reset" still unrun (needs Shane's yes).

---

## ▶ (done) Waiting for Shane's review (2026-12-07): design brief and mockups (D-188). No app code yet.

**Review:** `docs/optbook/DESIGN-BRIEF.md` and `docs/optbook/mockups/index.html` (artifact https://claude.ai/artifact/GDZNJVJvZv6iPCU1w3aYCJ). Mockup values are illustrative.

**Open:** brief questions 1 (names instead of ids; recommended yes) and 2 (dark theme; recommended yes). Record the answers in `DECISIONS.md`, then build to the brief. The DEMO.md "Reset" command is still unrun (needs Shane's yes).

**Gate:** not run; docs only.

---

## ▶ Next item (2026-12-07): design brief, then mockups, for review before any code (D-188)

**State:** closure 1/4 (`docs/DEMO.md`) merged to `main` via #11. This branch is `design`.

**To do, in order:** write `docs/optbook/DESIGN-BRIEF.md`; mockups of the preference page and the key admin screens (eligibility check, contact "why" and timeline, erasure queue, import preview); stop for Shane's review; only then build. Then the exec brief, LinkedIn posts and cost review.

**Keep:** statuses in words, never colour alone; the README scope block on public pages; no new dependency without asking; template-owned paths untouched (`foundation:drift`); e2e and a11y rerun after any build. Include names instead of ids in admin lists as a candidate. `docs/DEMO.md` needs a re-walk after the build.

**Open:** the DEMO.md "Reset" command has never been run (needs Shane's yes).

---

## ▶ 2026-12-07 (local session): closure started on branch `closure`. 1 of 4 deliverables done. Not deployed.

**Built:** `docs/DEMO.md`, its screens walked in a browser on the test database. The walk found the eligibility checker printing `{next}` and `{caps}` literally; fixed (D-187). Two e2e couplings fixed: parallel spec files cleared each other's `RateLimit` rows (AC-c6 failed twice locally with 200 for 429), so `workers: 1`; that exposed two specs closing one shared pool.

**Gate (local):** `npm test` `953 passed | 32 skipped (985)`; `npm run test:e2e` `27 passed`, twice; `consent:eval` `108/108 OK`; `test:consent` `226 passed`; `foundation:drift` clean; lint 0 errors, 1 template warning; typecheck 0 errors.

**Review:** independent Opus review of #11, 0 must-fix; two demo-script findings fixed. Left open: the seed's refusal message says reset with `npm run db:setup`, which does not reset (`scripts/seed-optbook-demo.ts`); the banned-words test does not cover `AUDIENCE_WORDS`.

**Not run:** the "Reset" command in `docs/DEMO.md` (`prisma migrate reset` deletes the local `optbook` database; needs Shane's yes).

**Next:** exec brief (`exec-brief` skill), then LinkedIn posts, then the cost review. README and `CLOSEOUT.md` counts predate the 3b merge (93/93 and 196, now 108/108 and 226): update them with the brief.

---

## ▶ 2026-12-07 (local session): D-139 and D-144 built on `phase-4`; PR #10 green on all three CI jobs, merging under D-078. Not deployed.

**Built:** `@axe-core/playwright` `4.14.0` (devDependency, owner-approved D-139); `e2e/a11y.spec.ts` runs an axe WCAG 2.0/2.1 A and AA rule pass on all 19 pages it already checks; Projects link removed from the org nav (D-144; `/projects` routes stay). `tests/optbook/config.test.ts` dependency guard lists the new devDependency. D-186.

**CI on `b77c410`:** `ci (off)` `Test Files 97 passed (97)`, `Tests 952 passed | 32 skipped (984)`, e2e `27 passed`, every a11y line `0 violations`; `ci (enforce)` `Tests 983 passed | 1 skipped (984)`, e2e `27 passed`; `modules-removed` passed. (First push `71b4732` failed only the dependency guard: `1 failed | 951 passed`.)

**Local run 2026-12-07 on `main` `1536ad6` (Shane consented to resetting `optbook_test`):** `npm ci` exit 0; `npm run seed:demo` (dev DB) wrote `contacts 41, identifiers 76, events 174, storedDecisions 15, mockSends 15, erasureRequests 4, erasuresCompleted 2, deadTasks 1, tombstonesActive 6, tombstonesLifted 1, importBatches 1, importRows 19, heldRowsOpen 1`, reason codes 13 of 14 at the demo time plus `NO_RULE_SET_IN_FORCE` at `2025-12-15T15:00:00Z`; `npm run test:e2e` `Running 27 tests`, `27 passed (47.1s)`, `EXIT=0`, 19 a11y lines `0 violations`. Nothing failed; nothing changed.

**Next:** Phase 4 is the last phase, so closure is next (CLAUDE.md definition of done): `docs/DEMO.md`, exec brief, LinkedIn posts, cost review (nothing billable: not deployed). Still yours: D-167/D-168 readings, `BUILD-LOG-DRAFT.md` edit, D-109 to D-121, D-131 (1) **[legal review]**, `words.ts`, the `CLONES.md` row, port 8400 in the port table.

---

## ▶ 2026-12-07 (scheduled run, nobody watching): Phase 4 built on branch `phase-4`, draft PR #10 (base `main`). Not merged. Not deployed.

**Start:** `main` = `e42f23a` (#6, #7, #8 merged); no `phase-4` branch existed; PR #9 (`phase-3b`) left alone and not built on. D-rows start at D-164 because #9 uses up to D-163.

**Built** (`docs/optbook/PHASE-4-PLAN.md`, in order):
- 4.1 `scripts/seed-optbook-demo.ts` (+ `seed-optbook-demo-data.ts`, constants only), called by `scripts/seed-demo.ts` after the template seed. Fills the `acme` org through the services only: 34 golden ledgers (WE-01..WE-35 without WE-29) at their recorded times with their sends, two completed erasures, the PRD import sample (IM-02 left held), an erasure overdue at the demo time with `warehouse_mock` given up, a re-subscription after the demo time (WE-29's reason), and WE-23's open erasure last (the marker). Advisory lock, marker, refuses a non-empty org. `tests/optbook/demo-seed.test.ts` (7 tests). One additive service change: `runErasureWorker(at, deps, { orgIds })` (D-166).
- 4.2 `e2e/users.spec.ts`: one test per PRD §2 role (D-181); `e2e/global-setup.ts` seeds once (D-175).
- 4.3 README (what it does, run it, the demo time, "What was checked" with commands, "What was not checked"); `docs/optbook/CLOSEOUT.md`; `docs/optbook/BUILD-LOG-DRAFT.md` (draft for you to edit; no numbers, users or testimonials).
- 4.4 Gate below; independent review (3 must-fix, 7 should-fix: all must-fix and should-fix done, see the review log in `DECISIONS.md`).

**Decisions:** D-164 (Decision 1: A), D-165 (Decision 2: A, demo time `2026-11-20T13:30:00Z`), D-166 to D-184. Two you should read: **D-167** (`NO_RULE_SET_IN_FORCE` cannot occur at any time on or after 2026-01-01 with the shipped rule sets, so it is shown at `2025-12-15T15:00:00Z`; the plan's "every code at one demo time" is impossible without a config change) and **D-168** (WE-29's suppression comes from a re-subscription after the demo time, because no service can produce WE-29's state as written).

### Exit criteria (evidence: CI job `ci (off)` on `5e8bf54` unless "local")

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | `demo-seed.test.ts` passes | met, under the D-167 reading | `demo-seed: reason codes 14/14 (13 at 2026-11-20T13:30:00Z, NO_RULE_SET_IN_FORCE at 2025-12-15T15:00:00Z)`; `demo-seed: second run wrote nothing (Contact 41, … AuditEvent 0)`; 7 tests passed |
| 2 | `e2e/users.spec.ts` passes in CI, one test per PRD §2 role | met | `npx playwright test`: `24 passed`, the four `users.spec.ts` tests among them |
| 3 | Phase 3 exit criteria still hold | met with RLS off | `preferences 11/11 (services)`, `explain-db: decisions 35/35 (explainAt as known)`, `consent-public.spec.ts` (AC-c4 to AC-c6) and `a11y.spec.ts` passed, `admin-roles.test.ts` and the action harness passed in `ci (off)`. In `ci (enforce)` the action harness fails (D-183) |
| 4 | Phase 1 and 2 unchanged | met | local and CI: `test:consent` 196/196 (local), `consent:eval` `93/93 OK`, `oracle: 2000/2000 agree`, `fixtures:check` clean; CI `golden-db: decisions 35/35, preferences 11/11, audit 3/3`; local `git diff --exit-code origin/main -- src/lib/consent fixtures config` exit 0 |
| 5 | Template intact, dependencies unchanged | met; `npm run foundation:drift` itself could not run | `npm run foundation:drift`: `fatal: bad revision 'v1.7.0'` (the template tag is not fetched here, and this session may read no repository but the seven in scope). Instead, local: `npx tsx scripts/foundation-drift.ts --base origin/main` printed `foundation:drift: clean against origin/main (modules removed: billing)`; `git diff --quiet origin/main -- src/core src/modules tests/invariants prisma package.json package-lock.json 'scripts/foundation-*.ts'` exit 0; CI `modules-removed` passed |
| 6 | README numbers each printed by a named command; scope block verbatim | met | README "What was checked" table; `tests/optbook/public-routes.test.ts` (scope block) passed in CI |

### Gate

| Command | Local (this session) | CI on `5e8bf54` |
|---|---|---|
| `npm ci` | exit 1: `postinstall` `prisma generate` refused, `binaries.prisma.sh … 403 Forbidden (agent proxy: no rule or network setting allows this host)` (D-041). Not worked around | passed (all three jobs) |
| `npm run lint` | exit 0: `✖ 1 problem (0 errors, 1 warning)` (template `src/app/org-hooks.ts`) | passed |
| `npm run typecheck` | not usable: 279 errors from the missing generated client; none in the new files other than types that flow from it | passed |
| `npm test` | not run: needs the generated client and Postgres | `ci (off)`: `Test Files 94 passed (94)`, `Tests 899 passed \| 31 skipped (930)`. `ci (enforce)`: `Test Files 3 failed \| 91 passed (94)`, `Tests 4 failed \| 925 passed \| 1 skipped (930)` (D-183, D-184) |
| `npm run test:consent` | exit 0: `Test Files 14 passed (14)`, `Tests 196 passed (196)` | (inside vitest) |
| `npm run consent:lint` | exit 0: `12 files, 0 problem(s)` | passed, same |
| `npm run consent:eval` | exit 0: `93/93 OK`; `oracle: 2000/2000 agree` | passed, same |
| `npm run fixtures:check` | exit 0: `sha256 63d21b97…bb64; clean` | passed, same |
| `npm run mocks:lint` | exit 0: `58 files, 0 problem(s)` | passed, same |
| `npm run foundation:drift` | could not run: `fatal: bad revision 'v1.7.0'`; with `--base origin/main`: clean | — |
| `npm run foundation:check-modules` | not run (needs the generated client; earlier runs: no rsync) | `modules-removed` passed |
| `npm run build` | not run: needs the generated client | built inside Playwright's web server |
| `npm run test:e2e` | not run: needs the build | `ci (off)`: `24 passed`; `ci (enforce)`: not reached (vitest failed first) |

**Enforce leg (new since Phase 3):** someone set `RLS_ENFORCE=1` after `main`'s last CI run, so `ci (enforce)` now runs. It fails on four tests in three files Phase 4 does not change: row-level security refuses `AuditEvent` inserts (action harness, `links.test.ts`) and the app role is denied a sequence `import.test.ts` creates. Commit `d66711b` on PR #9 fixes exactly this; not ported (the run prompt said not to build on #9). So PR #10 is not green in every job, and merge-if-green should leave it.

**Not verified:** RLS enforcement (above, D-117); `npm run foundation:drift` against the tag; anything in the browser outside the 24 Playwright tests; timing, load, a full accessibility audit; any real provider (none exists). The demo is right at its fixed times; at the real clock it drifts (after 2026-12-18 WE-23's never-attempted request is overdue too; a cron run would complete it, D-178).

**You (Shane):**
- You: merge #9 when you are ready (it fixes the enforce leg), then merge `main` into `phase-4` (or ask the next run to) so #10's `ci (enforce)` can go green; until then #10 waits for you.
- You: read D-167 and D-168 and say if either reading is wrong; confirm or change D-164 and D-165 (a reply naming letters is enough).
- You: record who set `RLS_ENFORCE=1` and when (D-183 could not see it).
- You: edit `docs/optbook/BUILD-LOG-DRAFT.md` before it goes anywhere; it is a draft.
- Still yours from Phase 3: D-109 to D-121, D-131 (1) **[legal review]**, the words in `src/lib/optbook/words.ts`, the optbook row in saas-foundation `CLONES.md`, port 8400 in your port table.

**Update 2026-12-07 (Shane, in this session: "merge #9, then #10"):** #9 merged to `main` (`8e1aa7b`); `main` merged into `phase-4`. That brings the owner decisions D-134 to D-149: D-148/D-149 confirm D-164/D-165, D-142 answers who set `RLS_ENFORCE=1` (so the two "You:" lines above about those are done). Still open for the next run (D-185): `@axe-core/playwright` in `e2e/a11y.spec.ts` (D-139) and hiding the Projects link (D-144).

---

## ▶ 2026-12-05 (local session): Phase 3b built on `phase-3b`, draft PR #9. Not merged (Shane merges, D-078 does not apply). Not deployed.

**Built (3b.1 to 3b.10, one concern per commit, failing test first):** PRD §5b.5 paragraph, CF table, LR-17 (3b.1); `GOLDEN-CONFIRMATIONS.md` and `fixtures/golden/confirmations.json`, CF-01 to CF-15 as approved, `fixtures:check` covers both (3b.2); `confirmation_exempt_from` and `message.confirms` in the engine, oracle and generator (3b.3); RS-STRICT v3 from 2026-12-04T00:00:00Z (3b.4); `PendingSignup` table and RLS (3b.5); confirmation sends carry `confirms` (3b.6); late-confirm check (3b.7); sign-up services (3b.8); `/j/[org]`, `/j/[org]/submit`, `/c` resolving sign-up tokens, admin `/o/[org]/signups` (3b.9); service tests and e2e (3b.10).

**Decided in this session (judgment calls, D-158 to D-163):** two migrations, the second generated by `rls:policies` (D-158); a sign-up's mock send is an audit row, because `SendLog` needs a contact (D-159); `resubscribeTx` so a sign-up confirmation commits as one transaction (D-160); the POST is `/j/[org]/submit`, rate-limited per IP only (D-161); the oracle's agreement on confirmations shows consistency only, since the same session wrote both sides (D-162); independent review: 0 must-fix, 3 should-fix fixed, 1 nit fixed, 2 nits kept as limits (D-163).

**Evidence for the confirmation rule:** CF-01 to CF-15 matched on the first engine run (`confirmations 15/15`). A mutation (pending changed to "not off") failed CF-11 and 4 oracle cases. `oracle: 2000/2000 agree` is consistency only (D-162); `confirms` changes 52 of those decisions.

**Gate (local, final code `640fb0e`, as printed):**

| Command | Result |
|---|---|
| `npm run lint` | exit 0, `✖ 1 problem (0 errors, 1 warning)` (template `org-hooks.ts`) |
| `npm run typecheck` | exit 0 |
| `npm run test:consent` | `Test Files 15 passed (15)`, `Tests 226 passed (226)` |
| `npm run consent:lint` | `12 files, 0 problem(s)` |
| `npm run consent:eval` | `decisions 35/35, tokens 9/9, preferences 11/11, identity 4/4, erasure 9/9, import 19/19, audit 6/6, confirmations 15/15; 108/108 OK`; `oracle: 2000/2000 agree` |
| `npm run fixtures:check` | `decisions.json sha256 63d21b97…bb64, confirmations.json sha256 347d5f54…39eb; clean` |
| `npm run mocks:lint` | `63 files, 0 problem(s)` |
| `npm run foundation:drift` | `clean against v1.7.0 (modules removed: billing)` |
| `npm test` (RLS off) | `Test Files 96 passed (96)`, `Tests 945 passed \| 32 skipped (977)` |
| enforce, as `optbook_app_rw` | `Test Files 96 passed (96)`, `Tests 976 passed \| 1 skipped (977)` |
| `npm run build` | exit 0, `Compiled successfully` |
| `npm run test:e2e` | `23 passed` |
| migrations vs schema | `prisma migrate diff` names only `BillingAccount` and `StripeEvent` |
| `npm run foundation:check-modules` | not rerun this session (exit 0 on `main` earlier today); CI `modules-removed` decides |

**Not verified:** anything about timing, load, or a real delivery (every send is a row or an audit row; every link a person "receives" is shown to an admin once). The sign-up proof of control is simulated: an admin who signs up an erased address can confirm it (D-155, in the README). The erasure-vs-confirm race is fixed by lock order and reasoned about, not tested deterministically.

**CI on PR #9 (`b8bb3dc`):** `ci (off)` pass, `ci (enforce)` pass, `modules-removed` pass.

**Next (go = this):** Shane reviews and merges PR #9 (CI green on both RLS legs). Then Phase 4 on `phase-4`, cut from `phase-3b` (D-141), starting with `PHASE-4-PLAN.md` revised for 3b. Model: Sonnet fits most of Phase 4 (seed and docs); Opus for anything that touches the engine.

**Still yours:** the optbook row in saas-foundation `CLONES.md`; port 8400 in your port table.

---

## ▶ 2026-12-05 (local session with Shane): decisions recorded, Phase 3b planned on branch `phase-3b`. Nothing built yet. Not deployed.

**Decided (D-134 to D-149, in `DECISIONS.md`).** The answers that change the build:
- D-136/D-137: build public sign-up and `PendingSignup` now; the confirm link is shown once to an admin.
- D-139: add `@axe-core/playwright`.
- D-142: `RLS_ENFORCE=1`, set on the repository with `gh variable set` at 2026-12-05T13:29:05Z.
- D-144: hide Projects from the nav.
- D-145: reopen O-12 for double-opt-in confirmations, `CHANNEL_OPT_OUT` only, pair pending, as rule-set data. **[legal review]**
- D-147: a confirm link confirms only an opt-in made at or before its `iat`. **[legal review]**
- D-148/D-149: demo of one contact per golden case, at a fixed demo time.

Everything else confirmed as built.

**Where (D-141).** The engine and schema changes go in their own pull request on `phase-3b` (`docs/optbook/PHASE-3B-PLAN.md`); `phase-4` stacks on it.

**Gate on `main` (`e42f23a`) before any change, local, as printed:**

| Command | Result |
|---|---|
| `npm run lint` | exit 0, `✖ 1 problem (0 errors, 1 warning)` (template `org-hooks.ts`) |
| `npm run typecheck` | exit 0 |
| `npm test` | `Test Files 93 passed (93)`, `Tests 892 passed \| 31 skipped (923)` |
| `npm run test:consent` | `Test Files 14 passed (14)`, `Tests 196 passed (196)` |
| `npm run consent:lint` | `12 files, 0 problem(s)` |
| `npm run consent:eval` | `decisions 35/35, tokens 9/9, preferences 11/11, identity 4/4, erasure 9/9, import 19/19, audit 6/6; 93/93 OK`; `oracle: 2000/2000 agree` |
| `npm run fixtures:check` | `sha256 63d21b97…bb64; clean` |
| `npm run mocks:lint` | `58 files, 0 problem(s)` |
| `npm run foundation:drift` | first run exit 1, `fatal: bad revision 'v1.7.0'` (tag not fetched); after `git fetch --depth 1 https://github.com/shanelabountyai/saas-foundation.git tag v1.7.0`: `clean against v1.7.0 (modules removed: billing)` |
| `npm run foundation:check-modules` | exit 0, `validate, generate, typecheck, unit tests, build and drift all pass` |
| `npm run build` | exit 0, `Compiled successfully` |
| `npm run test:e2e` | `20 passed` |

**Next:** Shane reviews `PHASE-3B-PLAN.md`, especially the proposed golden cases CF-01 to CF-08 and their derivations, then says go. Then build 3b.1 to 3b.11, and after that Phase 4 on `phase-4` from `phase-3b`.

**Design (2026-12-05):**
- Design brief (Claude Doc): https://claude.ai/artifact/5KGs3GuZbjaHPDEtnib8U4
- Round 1 screens (Design canvas, Lab Intelligence Design System): https://claude.ai/artifact/DsbmYxwwf1GHwPbhmEKAoY. Seven artboards: preferences, unsubscribe, sign-up, contact detail, checker, import preview, erasure queue. Round 2 (eight screens) not drawn yet.

**Done since:**
- RLS enforce fixed (D-156, `d66711b`). PR #9 CI on `1b5a7ac`: `ci (off)` pass, `ci (enforce)` pass, `modules-removed` pass. Local `RLS_MODE=enforce` as `optbook_app_rw`: `Test Files 93 passed (93)`, `Tests 922 passed | 1 skipped (923)`; off: `892 passed | 31 skipped (923)`.
- Plan review applied: 3 must-fix and 8 should-fix items (D-150 to D-155, `1b5a7ac`). CF table is now CF-01 to CF-15 with full events.

**Next (go = this):** CF-01 to CF-15 approved (D-157). Build `PHASE-3B-PLAN.md` items 3b.1 to 3b.11 on `phase-3b` (3b.0 done), one concern per commit, failing test first, in plan order. Push to draft PR #9. Stop at 3b.11's gate; Shane merges (D-078 does not apply). Model: Opus (engine and golden changes). Local enforce run: `RLS_MODE=enforce DATABASE_URL=<DATABASE_URL_APP_RW from .env.test> npx dotenv -e .env.test -e .env.local -- vitest run`.

**Still yours:** the optbook row in saas-foundation `CLONES.md`; port 8400 in your port table.

---

## ▶ 2026-12-05 (scheduled run, nobody watching): Phase 3 built on branch `phase-3`, draft PR #8 (base `main`). Not merged. Not deployed.

**Where it was cut (D-108):** #6 and #7 were both open at the start, so `phase-3` was cut from the `phase-3-plan` head (`61f1d82`). Shane merged #6 and #7 later on 2026-12-05, and #8 was retargeted to `main`.

**Built** (one commit or more per work item of `docs/optbook/PHASE-3-PLAN.md`):
- 3.1 `config/optbook/public-limits.json` (illustrative, per IP per route family and per token hash) and `max_file_bytes`/`max_rows` in `import-policy.json`, validated with broken-copy tests; `orgExists`; `publicLimit` (the template's `hit()`; the token's SHA-256 is the key, never the token); `resolveToken`.
- 3.2 `tombstoneMatchAt`; read services in `views.ts` (contact page, decision page, `explainAt`, `checkAudience`, `erasureQueue`, `exemptionUse`, `lateOptOuts`); `words.ts` (one sentence per reason code, checked against `REASON_ORDER`; first-draft copy for Shane to edit, D-099).
- 3.3 `savePreferences`, `oneClickUnsubscribe` (with the wider global choice, D-122), `confirmOptIn` (only while the pair is pending, D-094), `preferencePage`.
- 3.4 `resolveHeldRow` (D-096), `recordRestrictive` and `setFacts` (D-101, D-123). No admin path writes an opt-in.
- 3.5 `issueLink`, `requestConfirmation`, `adminSend`: URLs are returned once and stored nowhere (D-093, D-104).
- 3.6 Public routes `/p/[token]`, `/p/[token]/save`, `/u/[token]`, `/u/[token]/unsubscribe`, `/c/[token]`, `/c/[token]/confirm` under `src/app/(consent)/`, with the neutral 404 (D-092), rate limits, the `/s/` header set and the README scope block; the closed list in `tests/optbook/helpers/public-routes.ts`; `mocks:lint` now covers optbook's app directories (D-124).
- 3.7 to 3.9 Admin pages: contacts (lookup by POST, create), contact detail (consent table, timeline with `#event-` anchors, the "why" form, admin forms), stored decision, eligibility check (GET, D-125), imports (upload as text, preview, commit with `PREVIEW_EXPIRED`, discard, held rows, CSV with no file cell), erasure queue with requeue, rule sets with **[legal review]** marks, reports; org navigation and index; page titles and footer name optbook and Lab Intelligence.
- 3.10 `e2e/consent-public.spec.ts` (AC-c4, AC-c5, AC-c6, headers, scope block, a person's flow). 3.11 `e2e/a11y.spec.ts` (no axe, D-113). 3.12 `docs/optbook/PHASE-4-PLAN.md`.
- `tests/fixtures/app.ts`: seed ids derived from (org, key) so the action harness can drive the new actions (D-126). `e2e/onboarding.spec.ts`: the org home heading is now `optbook` (D-127).

**The 13 "Decisions for Shane", as recorded (you had not answered; each is the plan's default):** D-109 (1) A: `org.update` for admin writes; D-110 (2) A: links shown once to an admin; D-111 (3) B: no sign-up or `PendingSignup` now; D-112 (4) A: default timeout, small transactions, import caps; D-113 (5) B: no axe, hand-written checks (the run prompt said no new dependency); D-114 (6) A: 404 neutral page; D-115 (7) A: optbook's own limits; D-116 (8) A: whole org or pasted ids; D-117 (9) B: RLS stays off, unverified (the run prompt said no change); D-118 (10) A: restrictive admin writes, never an opt-in; D-119 (11) A: Projects example left; D-120 (12) A: D-080 and D-087 stand; D-121 (13) A: a confirmation SMS after an SMS opt-out is denied, reason shown. **[legal review]**

**Other D-rows:** D-108 (the cut), D-122 to D-133 (wider choice, admin evidence ref, lint scope, checker as GET, seed ids, onboarding heading, service and page details, erased contacts have no page, review notes kept, a11y checklist source, `Origin: null` on no-referrer forms).

### Exit criteria (evidence: CI job `ci (off)` on the PR head unless "local")

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | Token-driven paths | met | `public-db.test.ts` printed `preferences 11/11 (services)` (20 tests: PC-01..07, OC-01..04, confirm cases, expiry, neutral tokens, two orgs); `resolve-token.test.ts` 4 tests |
| 2 | AC-a5 (Phase 3 part) | met | `public-a5.test.ts` (save, confirm, one-click), `holds.test.ts` (approval), `admin.test.ts` (restrictive, facts): `contactState` equals the raw-SQL replay; the preference page shows its view |
| 3 | AC-c4 | met | `e2e/consent-public.spec.ts` AC-c4 passed (valid, expired and bad tokens of every accepted scope on every public GET; optbook tables and `AuditEvent` unchanged); `public-routes.test.ts` (9 tests) holds the closed list |
| 4 | AC-c5 | met | same spec: 404 and the same visible text on every GET and POST route for bad signature, malformed, unknown contact, another org's contact, another org's key, erased contact. Bodies not compared byte for byte; timing not compared (D-092) |
| 5 | AC-c6 | met | same spec: after the configured per-IP limit, `429` on POST and the too-many-requests page on GET; another address got through |
| 6 | AC-d6 | met | `erasure-queue.test.ts` (rendered page: overdue, at risk, in progress, states and flags in words); `views.test.ts` (ER-06's four times) |
| 7 | AC-e6 | met | `import-ui.test.ts`: 19 rows, `REJECT` filter 8, CSV 19 data rows with no address or status cell; caps and `PREVIEW_EXPIRED` |
| 8 | AC-f4 | met | `explain-db.test.ts` printed `explain-db: decisions 35/35 (explainAt as known)` plus AU-01, AU-02, AU-03; `admin-actions.test.ts` (rendered sentences link to timeline anchors); `words.test.ts` 5 tests |
| 9 | Held rows (rule 14) | met | `holds.test.ts` 4 tests |
| 10 | Accessibility | met (no axe, D-113) | `e2e/a11y.spec.ts` 2 tests passed (6 public pages, 11 admin pages); checklist below |
| 11 | Guards and tenancy | met (RLS off) | `tests/invariants/inv-01-04-22-actions.test.ts` green with the 13 new actions and the new pages; `admin-roles.test.ts` (a real `member` refused on all 12 admin actions, no row change); two-org test in `public-db.test.ts`; INV-34, INV-42, `tenancy.test.ts` green; no new model. RLS enforced: **unverified** (D-117) |
| 12 | Phase 1 and 2 unchanged | met | local and CI: `test:consent` 196/196, `consent:eval` `93/93 OK`, `oracle: 2000/2000 agree`, `consent:lint` 0, `fixtures:check` clean; CI: `golden-db: decisions 35/35, preferences 11/11, audit 3/3`, `proof: audit 2/2`, `erasure 9/9`, `import 19/19`. `git diff --quiet origin/main -- src/lib/consent fixtures` exit 0 (after #6 and #7 merged) |
| 13 | Template intact | met | local: `foundation:drift: clean against v1.7.0 (modules removed: billing)` (tag fetched); `git diff --quiet origin/main -- src/core src/modules tests/invariants prisma` exit 0; no migration |
| 14 | Mocks and dependencies | met | `mocks:lint: 58 files, 0 problem(s)` (now covers optbook's app directories, D-124); `package.json` and lockfile unchanged |
| 15 | Gates recorded | met in CI; locally partly could not run | table below |
| 16 | Nothing from Phase 4 | met | no demo seed, no per-user Playwright paths, no README change |

### Gate

| Command | Local (this session) | CI (`ci (off)`, `modules-removed`) on `d0c6839` |
|---|---|---|
| `npm ci` | exit 1: `postinstall` `prisma generate` refused, `binaries.prisma.sh … 403 Forbidden (agent proxy: no rule or network setting allows this host)` (D-041). Not worked around | passed |
| `npm run lint` | exit 0: `✖ 1 problem (0 errors, 1 warning)` (template `src/app/org-hooks.ts`) | passed |
| `npm run typecheck` | exit 1: 274 errors, from the missing generated client (`@/generated/prisma/*` and the types that flow from it); new files checked with those filtered out: none | passed |
| `npm test` | exit 1: `Test Files 73 failed \| 20 passed (93)`, `Tests 321 passed (321)`; the failures are files that cannot load without the generated client and `.env.test` | `npx vitest run`: `Test Files 93 passed (93)`, `Tests 892 passed \| 31 skipped (923)` |
| `npm run test:consent` | exit 0: `Test Files 14 passed (14)`, `Tests 196 passed (196)` | (inside vitest) |
| `npm run consent:lint` | exit 0: `12 files, 0 problem(s)` | passed |
| `npm run consent:eval` | exit 0: `93/93 OK`; `oracle: 2000/2000 agree` | passed, same |
| `npm run fixtures:check` | exit 0: `sha256 63d21b97…bb64; clean` | passed |
| `npm run mocks:lint` | exit 0: `58 files, 0 problem(s)` | passed |
| `npm run foundation:drift` | exit 0: `clean against v1.7.0 (modules removed: billing)` | — |
| `npm run foundation:check-modules` | could not run: `spawnSync rsync ENOENT` (no rsync here) | `modules-removed` passed |
| `npm run build` | exit 1: `Turbopack build failed with 8 errors`, `Module not found: Can't resolve '@/generated/prisma/client'` | built inside Playwright's web server |
| `npm run test:e2e` | not run: needs the build | `npx playwright test`: `20 passed` |
| migrations vs schema (D-087 step) | not run (same 403) | passed; diff names only `BillingAccount`, `StripeEvent` |

**Reviewed:** a fresh agent read the diff against the plan, the PRD and CLAUDE.md: 1 must-fix (the a11y spec's Tab check on the neutral page, which has nothing to focus: fixed), 3 should-fix (pasted non-ids echoed into the checker's URL and page: now dropped and counted; six D-rows cited but missing: added; preference controls sharing names: channel added to each label), 4 notes kept as D-131. It found no leak across contacts or orgs on `/p`, `/u`, `/c`, no consent write outside `appendDraftsTx`, and no unnamed control.

**Accessibility checklist** (read from the accessibility trees `e2e/a11y.spec.ts` printed in CI, D-132; not a full audit): every public and optbook admin page has one `h1` and one `main`; every input, select, textarea and button has a name, and the preference center names each control with purpose, channel and current state ("Offers and promotions by text messages (sms) (now off)"); Tab reached every focusable element in document order with a visible focus style (the checker's closed `details` hide 2 links until opened); statuses are words ("waiting for confirmation", "OVERDUE", "AT RISK", "gave up"), no inline colour; the scope block is a named `complementary` region; the neutral page has nothing to focus.

**Not verified:** RLS enforced (D-117); anything about timing (neutral responses are not timing-equalised), load or response time; a full accessibility audit or any assistive technology; any real provider (none exists: every "send" is a row written by a mock adapter, and every link a person "receives" is shown to an admin once). Passing these tests shows the pages render what the tested services return and the public routes behave as listed, on synthetic data. It does not show the rules are right, complete or lawful (PRD §10).

**You (Shane):**
- You: confirm or change D-109 to D-121 (a reply naming letters is enough), and D-131 (1): may a confirm link confirm an opt-in made after it was issued? **[legal review]**
- You: edit the sentences in `src/lib/optbook/words.ts` if you want different wording (D-099).
- You: decide whether to set `RLS_ENFORCE=1` (D-117); RLS stays unverified until then.
- Still yours: the optbook row in saas-foundation `CLONES.md`; port 8400 in your port table.

---

## ▶ 2026-12-04 (scheduled run, nobody watching): Phase 3 plan written on branch `phase-3-plan`, draft PR stacked on #6. Documents only. Not merged. Not deployed.

**Written:** `docs/optbook/PHASE-3-PLAN.md` (what Phase 3 delivers mapped to PRD AC-c4 to AC-c6, AC-d6, AC-e6, AC-f4, AC-a5's Phase 3 part and §5e rule 14; no new table or migration by default; public routes `/p`, `/u`, `/c` and ten admin pages named; a service-contracts table; 12 work items in build order with files and acceptance; 16 exit criteria; Phase 2 items carried; 13 decisions for Shane). `docs/optbook/DECISIONS.md`: D-088 to D-107 and a review-log entry, appended. No PRD change was needed. The plan answers D-068 (proof of control before `resubscribeAfterErasure`: D-097, a `confirm` link tied to a short-lived `PendingSignup` row; not built in Phase 3 by default) and D-082 (keep Prisma's default timeout, keep each transaction to one contact or one capped batch: D-098).

**Reviewed:** one fresh agent checked the draft against the PRD, `DECISIONS.md` and the Phase 2 code: 6 must-fix, 12 should-fix, 12 nits. All must-fix and should-fix items fixed; 10 nits fixed; what was kept is D-107.

**Gate (this session, as printed):**

| Command | Result |
|---|---|
| `npm ci` | exit 1: `postinstall` `prisma generate` refused, `binaries.prisma.sh … 403 Forbidden (agent proxy: no rule or network setting allows this host)` (D-041). Not worked around. |
| `npm run lint` | exit 0: `✖ 1 problem (0 errors, 1 warning)` (template `src/app/org-hooks.ts`) |
| everything else | not run: documents only. CI on the pull request is the gate. |

**Not verified:** nothing in the plan was built or run. Claims about Next 16 behaviour (a page cannot answer `429`; page HTML embeds the route segment) come from reading `node_modules/next` and the template's `/s/[token]` page, not from a running server.

**Decisions for Shane:** the 13 numbered items at the end of `PHASE-3-PLAN.md` ("Decisions for Shane"); each has a recommended default that the build uses if you say nothing.

**You (Shane):**

- You: merge #6 when you are ready; then retarget the Phase 3 plan PR to `main`.
- You: answer the plan's 13 decisions (a reply naming letters is enough); the next run records them as rows before building.
- You: if you approve `@axe-core/playwright` (Decision 5) or want RLS enforced (Decision 9), say so; neither happens otherwise.
- Still yours: D-080 and D-087 (Decision 12), the optbook row in saas-foundation `CLONES.md`, port 8400 in your port table.

---

## ▶ 2026-12-02 (scheduled run, nobody watching): Phase 2 built on branch `phase-2`, draft PR #6, CI green at `5287c2e`. Not merged. Not deployed.

**Built** (one commit or more per work item, `docs/optbook/PHASE-2-PLAN.md`): 2.1 nine config files under `config/optbook/` validated at load; 2.2 `prisma/schema/optbook.prisma` (11 models), hand-written migration `20261128000000_optbook_init`, 11 `// app` lines on `Org`, export lists, `seedApp`; 2.3 migration `20261128000001_optbook_append_only` (4 append-only tables, strict TRUNCATE guard); 2.4 the D-075 engine addition in its own commit, then `repo`, `clock`, `keys`, `lock`, `orgs`, `tombstones`; 2.5 `createContact`, `appendDrafts`; 2.6 golden cases through Postgres; 2.7 `sendMessage`, mock email and SMS adapters, `inboundStop`; 2.8 `verifyStoredDecision`; 2.9 erasure request, scripted mock downstream, worker, requeue, `resubscribeAfterErasure`, one cron line; 2.10 import preview, commit, discard, expiry sweep, second cron line, AC-d4 scan; 2.11 generated RLS migration `20261128000002_rls_policies_optbook`, export test; 2.12 `npm run mocks:lint`, two CI steps. Code in `src/lib/optbook/`, tests in `tests/optbook/` (20 files).

**Exit criteria** (evidence: CI job "ci (off)" on `5287c2e`, unless "local"):

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | Golden results through the database | met | `golden-db: decisions 35/35, preferences 11/11, audit 3/3`; `proof: audit 2/2`; `erasure 9/9` (ER-09 as the engine on the stored row); `import 19/19`. TK (9), ID (4), AU-06 not applicable. |
| 2 | AC-a3 | met | `append-only.test.ts` 14 tests, including the org-deletion cascade |
| 3 | AC-a5 | met | replay-vs-raw-SQL check after `appendDrafts`, `inboundStop`, `requestErasure`, completion, `commitImport`, `resubscribeAfterErasure`; schema test (no state column) |
| 4 | AC-d4 | met | `erasure-scan.test.ts`: found in ContactIdentifier, ImportBatch, ErasureTask, EvidenceSnapshot before; nothing in any table after |
| 5 | AC-d5 | met | `mocks:lint: 20 files, 0 problem(s)` (local and CI); `lint.test.ts` 6 tests |
| 6 | AC-e4 | met | `import.test.ts` 12 tests |
| 7 | Stored decisions | met | `send.test.ts`, `proof.test.ts`, import acceptance 6 |
| 8 | Erasure worker on mocks only | met | `erasure-worker.test.ts` 16 tests |
| 9 | Tombstones | met | `tombstone.test.ts`, `tombstones.test.ts`, old-kid import test, ER-01 in one transaction |
| 10 | Concurrency | met | `concurrency.test.ts` |
| 11 | Tenancy and export | met (RLS off) | INV-42 and INV-34 green; `tenancy.test.ts`; RLS migration regenerates clean; `export.test.ts`. RLS enforced: **unverified** (D-072) |
| 12 | Configuration | met | `config.test.ts` 14 tests (local and CI) |
| 13 | Phase 1 unchanged | met | local and CI: `test:consent` 196/196 (193 + 3 D-075 tests), `consent:eval 93/93 OK`, oracle 2000/2000, `consent:lint` 0, `fixtures:check` clean, `git diff --exit-code origin/main -- fixtures/` empty |
| 14 | Template intact | met | local: `foundation:drift: clean against v1.7.0 (modules removed: billing)` (tag fetched); `core.prisma` diff only `// app` lines; CI invariants green; `modules-removed` green |
| 15 | Gates recorded | met in CI; local partly could not run | see the table below |
| 16 | Nothing from Phase 3 | met | `git diff --stat origin/main -- src/app`: `cron-jobs.ts`, `export-hooks.ts` only; dependencies unchanged (test-enforced) |

### Gate output

| Command | Local (this session) | CI (`5287c2e`) |
|---|---|---|
| `npm ci` | exit 1: `postinstall` `prisma generate` refused, `binaries.prisma.sh … 403 Forbidden (agent proxy …)` (D-041); not worked around | passed |
| `npm run lint` | exit 0: `✖ 1 problem (0 errors, 1 warning)` (template `src/app/org-hooks.ts`) | passed |
| `npm run typecheck` | could not run meaningfully: 247 errors, all from the missing generated client | passed |
| `createdb optbook_test` + `npx prisma migrate deploy` | `migrate deploy` could not run (same 403). All 24 migration files applied with `psql` to a local Postgres 16 instead, without error | passed (Postgres 17) |
| `npx prisma migrate diff …` (new step, D-087) | could not run (same 403) | ran: diff names only `BillingAccount`, `StripeEvent` (template); no optbook table |
| `npx vitest run` | DB tests could not run (no client). `tests/consent` 196/196; `config` + `lint` 20/20 | `Test Files 77 passed (77)`, `Tests 775 passed \| 31 skipped (806)` |
| `npm run consent:lint` / `consent:eval` / `fixtures:check` / `mocks:lint` | all exit 0 (values as in criterion 13 and 5) | passed, same values |
| Playwright (`npx playwright test`, builds through `npm run e2e:server`) | not run | `13 passed` |
| `npm test`, `npm run build` (as named) | could not run (no client, no `.env.test`) | not run as named; CI runs `npx vitest run` and the build inside Playwright's web server |

**D-rows added:** D-079 to D-087 (`docs/optbook/DECISIONS.md`): how the run went (early draft PR, PHASE-3-PLAN not written), STOP from a tombstoned number, service details and codes, no transaction timeout (template-owned), worker locking and errors, lint details, import commit lock, the 2.3 assumption held, the scoped schema-diff CI step.

**Reviewed:** one fresh agent read the diff against the plan (4 must-fix, 6 should-fix, 8 nits). Fixed: schema test order dependence, worker lock order and per-org errors, D-rows for the departures, batch-row lock on commit, explicit channel-to-adapter map, old-kid import test and dead function, lint resolving relative imports, `PURPOSE_NOT_CONSENTABLE` in resubscribe. The migrate-diff concern was right and is D-087. Recorded, not changed: D-082 (timeout), D-083 (late scripted answers, order test limit), D-085 (unswept expired preview); open nits: `inboundStop` racing on one unknown number throws P2002, a duplicate evidence ref throws, a preview inserted while a completion runs is not staled, `NEEDS` by system name in `erasure.ts`.

**Not verified:** behaviour with RLS enforced (INV-29, 30, 33 skipped); anything under load or timing; any real provider (none exists; every "send" is a row written by a mock adapter). Passing these tests shows the engines give the same answers on stored rows as in memory, on synthetic data. It does not show the rules are right, complete or lawful (PRD §10).

**Next:**

1. Shane reviews draft PR #6 (merge-if-green is his call; this run did not merge).
2. At the Phase 2 gate: write `docs/optbook/PHASE-3-PLAN.md` and stop for review. It must say how a route proves control of an address before calling `resubscribeAfterErasure` (D-068) and pick a transaction timeout approach (D-082).

**You (Shane):**

- You: review and merge PR #6 when satisfied; PR #5 (D-078) is separate and untouched.
- You: decide whether to set `RLS_ENFORCE=1` so CI runs the enforce leg (D-072); until then RLS is unverified.
- You: confirm or reverse D-080 (STOP from a tombstoned number records nothing) and D-087 (scoped schema-diff step).
- Still yours from earlier: the optbook row in saas-foundation `CLONES.md`, port 8400 in your port table.

---

## Earlier: 2026-11-28: Shane confirmed the open decisions (O-8 to O-12 in `DECISIONS.md`)

D-056 (the `// app` lines in `core.prisma`, now named in `CLAUDE.md` non-negotiable 12), D-058, D-061, D-066, D-067, D-069, D-074, D-075, D-047, D-048 and the five defaults stand as owner decisions. D-072 stands as written: `RLS_ENFORCE` is not set. PRD IM-17 now writes `OPT_IN_CONFIRM(email, newsletter)` (D-048). The Phase 2 plan (#3) is merged to `main`; the next run builds Phase 2 on branch `phase-2` from `main`.

Still yours: add the optbook row to saas-foundation's `CLONES.md` (text in `PHASE-0-PLAN.md`); add port 8400 to your port table in `~/.claude/CLAUDE.md`; set `RLS_ENFORCE=1` if and when you want the RLS leg in CI.

---

## Earlier: 2026-11-27 (scheduled run, nobody watching): Phase 2 plan written; next run builds Phase 2 on these defaults unless Shane changes a D-row.

State: `main` = `7ce7212` with the PRD kit (#1) and Phase 0 + Phase 1 (#2) merged and CI green (`ci (off)`, `modules-removed`). This run added documents only, on branch `phase-2-plan`, as a draft pull request against `main`. **No product code. Not deployed.**

What was written:

- `docs/optbook/PHASE-2-PLAN.md`: eleven tables (named, not written), three migrations (named), a service-contracts table, thirteen work items in build order with their files and acceptance, 16 exit criteria, the PRD items Phase 2 closes and how each is shown, the Phase 1 items carried with the default that stands, and "Not in Phase 2".
- `docs/optbook/DECISIONS.md`: D-055 to D-077 and a review-log entry (appended; no earlier row changed).
- `docs/optbook/PRD.md`: two one-sentence annotations pointing at D-061 (L-1) and D-074 (§5e), because `DECISIONS.md` requires the PRD to be corrected in the same change.

What was checked: one fresh agent reviewed the first draft against the PRD, `DECISIONS.md`, `IMPLEMENTATION_PLAN.md`, `CLAUDE.md` and the Phase 1 code (6 must-fix, 17 should-fix, 8 nits; it ran no test). Five must-fix items were fixed in the plan; the sixth (D-056 against `CLAUDE.md` non-negotiable 12) is kept as the default and is your first hand step. 15 should-fix items were fixed; what was not changed and why is D-077.

### Gate output (this session, as printed)

| Command | Result |
|---|---|
| `npm ci` | exit 1: `postinstall` `prisma generate` refused by the network policy, as in D-041. `node_modules/` installed. Not worked around. |
| `npm run lint` | exit 0: `✖ 1 problem (0 errors, 1 warning)` (template file `src/app/org-hooks.ts`, `'orgId' is defined but never used`) |
| everything else | not run: this change is documents only. CI on the pull request is the gate. |

Nothing in the plan was run against Postgres. One assumption in it is explicitly untested (work item 2.3: a child table's delete trigger during an org-deletion cascade); the plan says what to do if it fails.

**Next, in order:**

1. Shane reviews the Phase 2 plan pull request and confirms or reverses the D-rows below.
2. The next run builds Phase 2 on branch `phase-2` from `main`, following `docs/optbook/PHASE-2-PLAN.md`, on these defaults unless a D-row has changed.
3. At the Phase 2 gate: write `docs/optbook/PHASE-3-PLAN.md` and stop for review.

**Yours (Shane):**

- You: confirm or reverse D-056 (back-relation lines in `prisma/schema/core.prisma` ending `// app`; `CLAUDE.md` non-negotiable 12 reads stricter). This is the first thing the build needs.
- You: confirm or reverse D-058 (keys derived from `AUTH_SECRET`; rotating it breaks tombstone matching), D-061 (four append-only tables; deleting an org removes its ledger), D-066 (the uploaded import file is kept until commit, discard or expiry), D-067 (preference, one-click, confirm and held-row services wait for Phase 3), D-069 (exports carry no addresses, numbers or names), D-074 (`recorded_at` is the commit time for imports, and one second after a same-second decision), D-075 (two added fields in the Phase 1 import engine).
- You: decide whether to set the repository variable `RLS_ENFORCE=1`; until then RLS behaviour is unverified in CI (D-072).
- You: still open from Phase 1: D-047, D-048 and the five defaults in `DECISIONS.md`.
- You: still open from Phase 0: add the optbook row to saas-foundation's `CLONES.md` (text in `PHASE-0-PLAN.md`) and port 8400 to your port table in `~/.claude/CLAUDE.md`.

---

## Earlier: 2026-11-26 (scheduled run): Phase 0 and Phase 1 built on branch `kickoff`. Since merged to `main` (#1, #2).

What exists:

- `main`: the README stub only.
- `prd`: the PRD and kickoff kit (its own draft pull request, #1). **Review that first.**
- `kickoff` (cut from `prd`, one branch for both phases, D-039):
  - Phase 0, three commits: the saas-foundation v1.7.0 tree (314 files, D-040), `new-project optbook 8400`, `billing` removed by `removeModule`, the scope-honesty block in `README.md` (verbatim, checked with `cmp`).
  - Phase 1: `src/lib/consent/` (12 pure modules), `tests/consent/` (14 test files), `fixtures/golden/*.json` and `fixtures/import/im-sample.csv` (committed before any engine code), `scripts/consent-lint.ts`, `consent-eval.ts`, `fixtures-check.ts`, four npm scripts, three CI steps.

What was decided: D-039 to D-054 in `docs/optbook/DECISIONS.md`. For Shane: D-048 (an imported confirmation carries the row's purpose, which differs from the PRD's IM-17 text) and D-047 (an unknown message channel or purpose throws; no new reason code).

What was checked: an independent agent reviewed the diff against the PRD and Phase 1 plan (2 must-fix, 7 should-fix, 3 nits). Both must-fix items were handled: the proof fingerprint was fixed; the import reject order is recorded (D-049). Six should-fixes were fixed with regression tests (`tests/consent/review-regressions.test.ts`). Open: the nits (caller-input throws, D-047; `fixtures:check` only sees uncommitted fixture edits; the AC-d2 interleaving test cannot fail by construction).

### Gate output (this session, as printed)

| Command | Result |
|---|---|
| `npm ci` | exit 1: `postinstall` `prisma generate` refused, `binaries.prisma.sh ... 403 Forbidden (agent proxy: no rule or network setting allows this host)`. `node_modules/` installed. Not worked around (D-041). |
| `npm run lint` | exit 0: `✖ 1 problem (0 errors, 1 warning)` (template file `src/app/org-hooks.ts`) |
| `npm run typecheck` | exit 2: 177 errors, all from the missing generated Prisma client (`@/generated/prisma/*`); 0 under `src/lib/consent/`, `tests/consent/` or the three scripts |
| `npm test` | exit 1: `Test Files 39 failed \| 18 passed (57)`, `Tests 288 passed (288)`. The 39 are template files that fail to load without `@/generated/prisma/client` and `.env.test` (`Invalid environment: DATABASE_URL, AUTH_SECRET, APP_URL`); none is a consent file. Same 39 as at Phase 0. |
| `npm run build` | exit 1: `Turbopack build failed with 6 errors`, all `Module not found: Can't resolve '@/generated/prisma/...'` |
| `npm run test:consent` | exit 0: `Test Files 14 passed (14)`, `Tests 193 passed (193)` |
| `npm run consent:eval` | exit 0: `decisions 35/35, tokens 9/9, preferences 11/11, identity 4/4, erasure 9/9, import 19/19, audit 6/6; 93/93 OK`; `oracle: 2000/2000 agree` |
| `npm run consent:lint` | exit 0: `12 files, 0 problem(s)` |
| `npm run fixtures:check` | exit 0: `sha256 63d21b97…bb64; clean` |
| `npm run foundation:drift` | exit 0: `clean against v1.7.0 (modules removed: billing)` |

CI is the gate for typecheck, build and the template's tests (it can download Prisma engines and runs Postgres 17).

**Next, in order:**

1. Shane reviews the `prd` pull request, then this one.
2. If CI is red, look at which step: Phase 0 could not run typecheck, build or the template tests here.
3. At the Phase 1 gate: write `docs/optbook/PHASE-2-PLAN.md` (not written in this run, D-054) and stop for review.

**Yours (Shane):**

- Add the optbook row to saas-foundation's `CLONES.md` (text in `PHASE-0-PLAN.md`).
- Add port 8400 to your port table in `~/.claude/CLAUDE.md`.
- Confirm or reverse D-048 and D-047, and the five defaults in `DECISIONS.md`.
