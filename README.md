# optbook

> Cloned from saas-foundation v1.7.0. Port 8400. Upgrade with `npm run foundation:status`; template-owned paths are listed in the template's plan §3.2.

**optbook: Consent & Preference Center.** An append-only consent ledger, a pure send-eligibility decision that reports every applicable reason in a fixed order, a tokenized preference center, erasure fan-out with a clock and tombstones, a consent-history import with a preview, and proof of any past decision. Channels are email and SMS; every send adapter is a mock.

> **optbook is a learning and portfolio project. It is not deployed and has no users.** Every contact, address, phone number, consent record and send in it is synthetic. It never sends a real email or SMS: the send adapters are mocks that write to a table. **optbook is not legal advice.** Its rule sets have invented names and illustrative values and must not be relied on as describing any law, regulation or carrier policy. Passing its tests says nothing about compliance with anything. Anything marked **[legal review]** is a rule a real deployment would need a qualified person to decide. Built by Lab Intelligence as a build-log project.

## What it does

- **One question, answered the same way every time:** may we send this message (purpose, channel) to this contact at this time? The answer is computed from an append-only ledger of consent events, not from a stored status (`consent:lint` fails if the engine under `src/lib/consent/` imports anything but itself, `zod` and `node:crypto`, so it has no database to read a status from), and lists every reason that applies in a fixed order (14 reason codes, `REASON_ORDER` in `src/lib/consent/schema.ts`).
- **For any past moment:** what was known then, and what it looks like in hindsight; a stored decision can be re-verified against its inputs.
- **A preference page with no login** (`/p/…`), a one-click unsubscribe that keeps working from old messages (`/u/…`), and a confirmation link (`/c/…`). The links are signed tokens an admin issues from the contact page; nothing is emailed.
- **Erasure with a clock:** a request fans out to four mock downstream systems, shows what is overdue, and leaves keyed-hash tombstones so an erased address is not re-imported.
- **Consent-history import with a preview:** each row's outcome before anything is written. A row that would turn a no into a yes is held for a person: the import golden cases (IM-01 to IM-20) and a property test over 300 generated ledgers and files (`tests/consent/import.test.ts`) find none that gets through, which shows those cases, not every file. LR-7 (D-152) records the one place a never-exempt state does not stop a (mock) send: a sign-up confirmation to an erased address with no live contact.
- **Admin pages** for contacts, the eligibility checker, imports, the erasure queue, rule sets (with **[legal review]** marks) and two reports.

What optbook is and how it is built: `docs/optbook/PRD.md` (the spec; §2 names the four roles), `docs/optbook/DECISIONS.md` (every call so far) and `CLAUDE.md`. Closeout: `docs/optbook/CLOSEOUT.md`.

## Run it locally

Needs Node 22 and a local Postgres 17 you can create databases in.

```bash
npm ci
npm run db:setup     # creates optbook and optbook_test, writes .env.local and .env.test, migrates both
npm run seed:demo    # template demo accounts, then the optbook demo data in the acme org
npm run dev          # http://localhost:8400/demo (DEMO_MODE=1)
```

Sign in at `/demo` as `admin@acme.demo.test` (marketing ops), `member@acme.demo.test` (campaign builder) or `owner@acme.demo.test` (privacy reviewer). The seed prints what it wrote. It writes once, into an `acme` org with no optbook data; a second run writes nothing (D-173, D-178, D-179).

**The demo time is fixed: `2026-11-20T13:30:00Z`.** Pages default to the real clock, so type the demo time into the eligibility checker's or the contact page's time box to see the demo as the seed meant it (D-165). At that time the checker reports 13 of the 14 reason codes, each for the contact of a named golden case (`Demo WE-13` for quiet hours, and so on, `REASON_SOURCES` in `scripts/seed-optbook-demo-data.ts`). The one exception is WE-29's reason, which comes from a person who re-subscribed after the demo time to an address whose erasure tombstone still stood at it (D-168). The 14th, `NO_RULE_SET_IN_FORCE`, can only occur before 2026-01-01 with the shipped rule sets, so it is shown at `2025-12-15T15:00:00Z` (D-167). The seed also leaves one import row held for review (the PRD sample's row 2), one erasure request overdue at the demo time with a mock system that gave up, a completed erasure with its tombstone, and rows in both reports.

## What was checked

Each line is a count a command in this repository printed, with the command and where it ran. "CI" is the `ci (off)` job on pull request #12 at commit `750b4fb` (the code on `main` since) unless the line says otherwise. Local lines were rerun on 2026-12-07 for the exec brief.

| What | Printed | Command | Where |
|---|---|---|---|
| Decision engine against the golden cases | `consent:eval: decisions 35/35, tokens 9/9, preferences 11/11, identity 4/4, erasure 9/9, import 21/21, audit 6/6, confirmations 15/15; 110/110 OK` | `npm run consent:eval` | local, 2026-12-08 |
| Engine against a second, naive implementation | `oracle: 2000/2000 agree` | `npm run consent:eval` | local, 2026-12-07, and CI |
| Engine unit tests | `Tests 233 passed (233)` | `npm run test:consent` | local, 2026-12-08 |
| Golden cases through Postgres | `golden-db: decisions 35/35, preferences 11/11, audit 3/3` | `npx vitest run` (`tests/optbook/golden-db.test.ts`) | CI |
| Preference services | `preferences 11/11 (services)` | `npx vitest run` (`tests/optbook/public-db.test.ts`) | CI |
| "Why" explainer on stored ledgers | `explain-db: decisions 35/35 (explainAt as known)` | `npx vitest run` (`tests/optbook/explain-db.test.ts`) | CI |
| Demo seed | `demo-seed: reason codes 14/14 (13 at 2026-11-20T13:30:00Z, NO_RULE_SET_IN_FORCE at 2025-12-15T15:00:00Z)` | `npx vitest run` (`tests/optbook/demo-seed.test.ts`) | CI |
| What the demo seed wrote | `contacts 41, identifiers 76, events 174, storedDecisions 15, mockSends 15, erasureRequests 4, erasuresCompleted 2, deadTasks 1, tombstonesActive 6, tombstonesLifted 1, importBatches 1, importRows 19, heldRowsOpen 1` | `npm run seed:demo:test` (run by `e2e/global-setup.ts`) | CI |
| Whole vitest suite | `Test Files  97 passed (97)`; `Tests  963 passed \| 32 skipped (995)` | `npm test` | local, 2026-12-09, and CI |
| Whole vitest suite with row-level security enforced | `Tests  984 passed \| 1 skipped (985)` | `npx vitest run` with `RLS_MODE=enforce` | CI (`ci (enforce)`) |
| Browser paths (production build) | `27 passed`, including one per PRD §2 role in `e2e/users.spec.ts` and an axe WCAG A/AA pass on 24 pages (11 public URLs and after-action states, 13 admin pages including an import batch), each checked twice: light at Playwright's default desktop viewport and dark at 390x844. `48` checks, `0 violations` (`npx playwright test e2e/a11y.spec.ts`, local, 2026-12-09) | `npx playwright test` | CI, both legs |

## What was not checked

- **Not whether the rules are right, complete or lawful.** The golden cases were written by one unattended run and implemented by another; agreement shows the two read the specification the same way, nothing more (PRD §10). The oracle compares two implementations written from the same text: it catches slips, not misunderstandings.
- **No number in optbook is a measurement.** Caps, windows, lifetimes, retry delays and day counts are illustrative.
- **No real provider.** Nothing has been run against a real mail or SMS provider, and nothing will be: every "send" is a row a mock adapter wrote, and every link a person "receives" is shown once to an admin.
- **Row-level security: the suite passes with it enforced, nothing more** (D-142, D-156). The `ci (enforce)` leg runs every test under a database role with no bypass and passed on #12 (`984 passed | 1 skipped`). That shows the code works under the policies; it does not show the policies keep every org's rows apart in every case.
- **Not timing, load or response time**; public neutral responses are not timing-equalised (D-092).
- **No full accessibility audit** and no assistive technology (D-113, D-132).
- **Review notes** (D-131). One was changed: a confirm link confirms only a pending opt-in that occurred and was recorded at or before the link was issued; a later one gets the neutral answer and nothing is appended (D-147, D-151; `confirmOptIn` in `src/lib/optbook/public.ts`) **[legal review]**. Three are kept as limits: the words on `/u/[token]?done=…` come from the query string; per-IP limits trust `x-forwarded-for`; the checker has no cap for a whole org.

**Sign-up is simulated end to end.** The public sign-up form at `/j/<org>` stores a pending row; no message is delivered, and the confirm link is shown once to an admin on the org's Sign-ups page, who passes it on. So the "proof of control" behind a sign-up, and behind lifting an erased address's tombstone, is simulated: an admin who signs up an erased address can confirm it themselves (D-155). **[legal review]**

Everything below this line is the saas-foundation template's README.

---

A Next.js 16 + Prisma 7 + Postgres template with the parts every multi-tenant app rebuilds: magic-link sign-in with TOTP,
orgs and roles, one authorization path, an append-only audit log, share links, cron, and optional billing (Stripe) and
notifications (SMS). Its safety rules are executable: `tests/invariants/` holds INV-01 to INV-28, and CI fails if one breaks.

Releases: `CHANGELOG.md`. The template's design spec and plan stay in the saas-foundation repository; this clone does not carry them (D-199).

## Quickstart (about 10 minutes)

Needs Node 22 and a local Postgres 17 you can create databases in (Homebrew `postgresql@17` works with no password).

```bash
git clone git@github.com:shanelabountyai/saas-foundation.git my-app
cd my-app
git remote rename origin template
git checkout -B main v1.0.0   # -B: a fresh clone already has a main
npm ci
npm run new-project -- my-app 4200   # name and port; rewrites package.json, CI, Playwright, README
npm run db:setup                     # creates my_app and my_app_test, writes .env.local and .env.test, migrates both
npm run seed:demo                    # two orgs, owner/admin/member each; owners and admins have TOTP
npm run dev                          # http://localhost:4200/demo
```

**Do not use GitHub's "Use this template" button.** It drops the shared history, so later fixes can't be merged.
Working on the template itself: `npm run dev:template` serves on :4100.

`db:setup` never overwrites an existing `.env.*` and never prints a value. It uses your OS user against `localhost:5432`;
set `PGUSER`/`PGPASSWORD` or `LOCAL_PG_URL_BASE` for a different Postgres. Real keys (Resend, Stripe, Twilio) are optional
and go in `.env.local`; without them email is captured in the database, billing uses a mock, and SMS is off.

### Row-level security on Neon (optional, `RLS_MODE=enforce`)

`db:setup` gives you two roles locally: the owner (`DATABASE_URL` while RLS is off, `DATABASE_URL_SYSTEM`, `DIRECT_URL`) and
`<name>_app_rw` with `NOBYPASSRLS` (`DATABASE_URL_APP_RW`). To enforce locally, set `DATABASE_URL` to the app_rw URL and
`RLS_MODE=enforce` together: app_rw with RLS off sees no org rows, because off mode sets no org. On Neon, the role the console creates is a `neon_superuser` with `BYPASSRLS`, so the app role is made
in SQL, as the owner, on the branch:

```sql
CREATE ROLE app_rw LOGIN PASSWORD '<generate one>' NOBYPASSRLS NOSUPERUSER;
GRANT USAGE ON SCHEMA public TO app_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_rw;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_rw;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_rw;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO app_rw;
```

Then in Vercel: `DATABASE_URL` = app_rw through the pooler (`-pooler` host), `DATABASE_URL_SYSTEM` = the owner through the pooler,
`DIRECT_URL` = the owner without the pooler, `RLS_MODE=enforce`. Run `npm run rls:policies` once for your own org-owned models and
commit the migration; INV-30 fails until you do. The pooler accepts an SQL-created role (spike S4a ran through it).

## Commands

| Command | What it does |
|---|---|
| `npm test` | vitest against the local test database: unit, integration and all invariants |
| `npm run test:e2e` | Playwright against a production build (`E2E_DEV=1` runs the dev server for debugging one spec) |
| `npm run lint` / `typecheck` | ESLint (including the core-boundary rule) and `tsc` |
| `npm run db:migrate` | create a migration in dev; `db:migrate:test` applies to the test database |
| `npm run seed:demo` | idempotent demo accounts; refuses a cloud database |
| `npm run foundation:drift` | in a clone: fails if a template-owned file was edited |
| `npm run foundation:status` | in a clone: current vs latest release, and any `security:` changelog entries between |
| `npm run foundation:check-modules` | builds a scratch copy with both modules deleted (CI runs it) |

## Layout

- `src/core/`: env, db, auth, tenancy, authz, audit, tokens, email, share links, cron. Never imports from `src/modules` or `src/app` (lint-enforced).
- `src/modules/{billing,notifications}/`: optional, deletable.
- `src/app/`: routes. `src/app/cron-jobs.ts` is where a clone adds its own cron work. `src/app/org-hooks.ts` holds the
  clone's org hooks: `beforeOrgDelete` (runs before an org is deleted; throwing stops it) and `filterListedOrgs` (which of a
  user's orgs `/onboarding` and `/demo` list; default all, and it can only hide, never add — D-22).
- `prisma/schema/`: `core.prisma` plus one file per module. A clone's tables get their own file and migrations.
- `tests/invariants/`: the security rules as tests. `tests/fixtures/app.ts` holds a clone's harness rows.

## Removing a module

Delete the paths listed for it in `scripts/foundation-modules.ts`, and the lines marked `// billing` or `// notifications`
(`{/* billing */}` in `layout.tsx`) in `prisma/schema/core.prisma`, `src/app/cron-jobs.ts` and `src/app/o/[org]/layout.tsx` —
that includes the module's nav link, so it goes with the rest.
`foundation:check-modules` does exactly this in a scratch copy (`removeModule()` in `scripts/foundation-modules.ts`) and
requires validate, typecheck, the module-tooling unit tests, build and drift to pass.
The module's tables stay in the migration history; drop them with a clone migration if you want them gone. Date that
migration after the template's newest migration: the RLS policy migrations up to `20261108000002` `ALTER` module tables
unguarded. Policy migrations from 1.6.2 on skip a module table that no longer exists.

If your own code imports a module outside the marked lines (a clone's own routes or lib files, not just
`cron-jobs.ts`/`org-hooks.ts`), list it in `src/app/required-modules.ts`. `check-modules` leaves a required module in
place and still removes the rest.

## Staying current

Template-owned paths (core, modules, invariants, security routes) are never edited in a clone, so `git merge vX.Y.Z` is clean.
An urgent local patch goes in `FOUNDATION_PATCHES.md` as `` `path` `hash` — reason `` (drift prints the hash to paste in) and moves upstream at the next release. The excuse stops matching, and drift fails again, once that path changes further.
Upgrade steps and versioning rules: `IMPLEMENTATION_PLAN.md` §3.3.

## Not included

Legal pages are stubs (`/legal/privacy`, `/legal/terms`) and are not legal advice. There is no audit-log viewer and no
`/o/[org]/settings/security` page yet.

No cookie banner: the foundation sets only strictly necessary cookies (`session`, `totp_pending`), and those need no consent.
If you add analytics, ads or any other non-essential tracker, you need consent first (spec D-20).
