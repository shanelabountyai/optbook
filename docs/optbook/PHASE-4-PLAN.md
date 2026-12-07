# Phase 4 — Demo seed, e2e per user, closeout

Goal: someone can open optbook, sign in to a demo org and see every capability on synthetic data, and the README says only what a command printed. Written 2026-12-05 by the unattended run at the Phase 3 gate (`phase-3`, draft PR #8, stacked on #7 and #6). It is a plan: nothing in it has been built or run. **No new table, migration, reason code, rule-set field, event type, import outcome or dependency; no change under `src/lib/consent/` or `fixtures/`; no real send; no deployment.**

**Start condition (amended 2026-12-05, D-141).** Branch `phase-4` from `phase-3b` (`PHASE-3B-PLAN.md`), not `main`; "no change under `src/lib/consent/`, no schema change" below is measured against `phase-3b`. Owner answers D-134 to D-149 replace the defaults: also add `@axe-core/playwright` to `e2e/a11y.spec.ts` (D-139) and hide the Projects example from the org navigation (D-144); demo size A and fixed demo time (D-148, D-149). **Original:** #6, #7 and #8 merged to `main` (or #8 retargeted and merged), CI green on `main`. Branch `phase-4` from `main`. If Shane has answered any of the Phase 3 "Decisions for Shane" (D-109 to D-121 record the defaults the build used) or the D-131 review notes, those answers win and are recorded first.

## What exists after Phase 3

Public routes `/p`, `/u`, `/c` (D-091); admin pages under `/o/[org]/`: contacts, contact detail with the "why" explainer, stored decision, eligibility check, imports with held rows and CSV, erasure queue, rule sets, reports; services in `src/lib/optbook/{public,views,words,holds,admin,links,rules}.ts`; `e2e/consent-public.spec.ts` and `e2e/a11y.spec.ts`. The demo seed (`scripts/seed-demo.ts`, template-shaped, clone-owned) seeds no optbook data yet; `e2e/a11y.spec.ts` inserts one contact itself.

## Order of work

- [ ] **4.1 Demo seed (optbook part).** `scripts/seed-optbook-demo.ts`, called by `seed:demo` after the template seed, with a fixed seed and stated counts (printed by the script, not claimed): for the `acme` demo org, contacts whose ledgers between them make every reason code in `REASON_ORDER` appear at one fixed "demo time" (reuse the golden ledgers WE-01..WE-35 with new uuids, so each reason's source case is named); one committed import of the PRD's IM sample with IM-02 still held; one erasure request overdue at the demo time with one `DEAD` task; one completed erasure with a tombstone; stored decisions and mock sends so both reports have rows (WE-20, AU-03). Idempotent (re-running gives the same rows). Seeded through the services (not raw SQL) so every row is one the product could have written.
  *Acceptance:* `tests/optbook/demo-seed.test.ts`: the checker at the demo time over the seeded org reports every reason code at least once; the held row, the overdue request and both report rows exist; a second run changes nothing (row counts and contents equal).
- [ ] **4.2 Playwright paths, one per PRD §2 user** (`e2e/users.spec.ts`), against the seeded demo: the marketing ops admin previews and commits an import and approves the held row with a note; the campaign builder (a `member`) runs the checker and reads the reason sentences, and cannot see admin forms; the contact opens a preference link issued from the contact page, saves, then unsubscribes from an old (expired) link; the privacy reviewer explains a past moment as known and in hindsight and opens the overdue erasure.
- [ ] **4.3 README and closeout.** README: what optbook is, the scope block (unchanged, verbatim), how to run it locally, and a "What was checked" section that quotes only counts printed by commands in this repository (`consent:eval`, `golden-db`, `preferences 11/11 (services)`, the Playwright count), each with its command; "What was not checked" from PRD §10 and D-131. `docs/optbook/CLOSEOUT.md` and a build-log draft (Lab Intelligence branding; no invented numbers, no users, no testimonials).
- [ ] **4.4 Gate.** Every command below recorded in `NEXT.md`; CI green; an independent review of the diff; stop.

## Exit criteria

1. `tests/optbook/demo-seed.test.ts` passes (every reason code present at the demo time; idempotent).
2. `e2e/users.spec.ts` passes in CI, one test per PRD §2 user.
3. Every Phase 3 exit criterion still holds (`preferences 11/11 (services)`, `explain-db: decisions 35/35`, AC-c4 to AC-c6, AC-d6, AC-e6, the action harness and `admin-roles.test.ts`).
4. Phase 1 and 2 unchanged: `test:consent` 196/196, `consent:eval` `93/93 OK`, `oracle: 2000/2000 agree`, `fixtures:check` clean, `golden-db` as before; `git diff --exit-code origin/main -- src/lib/consent fixtures` empty.
5. `foundation:drift` clean; no template-owned path changed; `package.json` dependencies unchanged.
6. README: every number in it is printed by a named command; the scope block is verbatim (`public-routes.test.ts` already checks it).

## Decisions for Shane (Phase 4)

1. Demo size: (A) one contact per golden decision case plus the import and erasure rows, recommended; (B) a larger generated set. Default A.
2. Demo time: (A) a fixed timestamp written into the seed (pages show "as of" that time through the "why" form), recommended; (B) the real clock (counts drift as time passes). Default A.
3. Still open from Phase 3: the 13 defaults (D-109 to D-121), the review notes in D-131 (in particular whether a confirm link may confirm an opt-in made after it was issued), RLS enforcement (D-117).

## Not in Phase 4

Deployment, hosting, accounts, environment variables or secrets; any real provider; a sign-up form or `PendingSignup` (D-111); a rule-set editor; any engine change.
