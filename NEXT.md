# NEXT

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
