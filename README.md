# optbook

**Consent & Preference Center.** A marketing team's record of who may be contacted usually lives in several systems, and none of them can say why it believes what it believes. optbook is one place that answers a single question, the same way every time, with its reasons: **may we send this message, of this purpose, on this channel, to this contact, at this time?** It answers from an append-only ledger of consent events, never from a stored status, so the answer can be re-derived for any past moment. Channels are email and SMS; every send adapter is a mock.

> **optbook is a learning and portfolio project. It is not deployed and has no users.** Every contact, address, phone number, consent record and send in it is synthetic. It never sends a real email or SMS: the send adapters are mocks that write to a table. **optbook is not legal advice.** Its rule sets have invented names and illustrative values and must not be relied on as describing any law, regulation or carrier policy. Passing its tests says nothing about compliance with anything. Anything marked **[legal review]** is a rule a real deployment would need a qualified person to decide. Built by Lab Intelligence as a build-log project.

**A sentence the block above does not carry:** optbook's own consent sends are mocks. The template it is built on (below) keeps its sign-in mail transport, which has a provider path that is off unless keys are supplied (D-006). No keys are set in this repository, and `npm run mocks:lint` checks optbook's own files, not the template's `src/core` or `src/modules`.

## See it without a database

```bash
npm ci
npm run consent:eval
```

`consent:eval` runs every golden case through the pure engine and needs no database. It prints one line per case, then totals. Three lines of its output, and the last one, as printed on 2026-12-14:

```
WE-02 deny [PENDING_DOUBLE_OPT_IN] OK
WE-08 deny [GLOBAL_UNSUBSCRIBE] OK
CF-15 deny [ERASED_SUPPRESSED,TRANSACTIONAL_EXEMPTION] OK
...
consent:eval: decisions 35/35, tokens 9/9, preferences 11/11, identity 4/4, erasure 9/9, import 21/21, audit 6/6, confirmations 15/15; 110/110 OK
```

How to read a line: the case id, the decision (`allow` or `deny`), the reasons that apply, in a fixed order, in brackets, then `OK` if the engine and the frozen expected value agree. `[]` means no reason applies. A case id is `WE-` for the worked examples and `CF-` for the confirmation cases. `OK` shows the engine matches what its authors wrote down, not that the rule is right (PRD §10).

## Run the demo

The full walkthrough, with the accounts, the sample data and what to say at each stop, is **[docs/DEMO.md](docs/DEMO.md)**. To run it you need a local Postgres (next section). Two screens from the seeded demo:

![The eligibility checker, showing a decision with its reasons](docs/optbook/brief/check.png)

![A contact's preference page](docs/optbook/brief/preferences.png)

## Reading order

1. This file, then [docs/DEMO.md](docs/DEMO.md).
2. [docs/optbook/PRD.md](docs/optbook/PRD.md): what it does and the limits of what is claimed (§10).
3. [docs/optbook/DECISIONS.md](docs/optbook/DECISIONS.md): every call, and it outranks the PRD where they differ.
4. [CLAUDE.md](CLAUDE.md): the non-negotiables and the working rules.
5. [docs/optbook/CLOSEOUT.md](docs/optbook/CLOSEOUT.md).

## Six words

| Word | Meaning here |
|---|---|
| Ledger | The append-only list of consent events. Nothing is edited or deleted. |
| Decision | The answer to the one question: allow or deny, plus every reason that applies. |
| Reason | One of 14 fixed codes (`REASON_ORDER` in `src/lib/consent/schema.ts`). All that apply are reported. |
| Tombstone | A keyed hash of an erased address, so it is not re-imported. The address itself is not kept. |
| Hold | An import row that would turn a no into a yes. It waits for a person. |
| Golden case | A frozen expected decision, written down before the code. Never edited to pass a test. |

## The decisions that matter most

- **D-005, D-006:** a tree copy of the template with no shared history; only `billing` removed, the rest kept and unwired.
- **D-007:** time is UTC strings at second precision, and the engines never read a clock.
- **D-009, D-010:** latest fact wins, restrictive wins ties; a person's own later opt-in revives a pair, an import never does.
- **D-013:** transactional exemptions are data, and erasure, complaint and hard bounce can never be exempted.
- **D-018:** erasure keeps pseudonymous ledger rows and writes keyed-hash tombstones.
- **D-078:** pull requests merge when every named check is clean.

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

## Built on saas-foundation v1.7.0

optbook is a tree copy of the saas-foundation template at v1.7.0 (Next.js 16, Prisma 7, PostgreSQL 17, vitest, Playwright; port 8400), with `billing` removed. The template supplies sign-in with TOTP, orgs and roles, one authorization path, an append-only audit log, share links and cron. Its own README, plan and changelog are not carried here (D-199); `CHANGELOG.md` and `BACKLOG.md` are the template's.

Template-owned paths (`src/core/**`, `src/modules/**`, `prisma/schema/core.prisma`, core migrations, `tests/invariants/**`, `scripts/foundation-*.ts`, the security routes) are never edited; `npm run foundation:drift` fails if one is. `npm run foundation:status` compares the version to the latest release.

**What optbook added:** the pure engines in `src/lib/consent/` (checked by `npm run consent:lint`), the services in `src/lib/optbook/`, the admin and public pages under `src/app/`, the mock send adapters (checked by `npm run mocks:lint`), the consent tables in their own `prisma/schema/` file, the golden fixtures in `fixtures/`, and the demo seed (`npm run seed:demo`).

Licence: MIT, see [LICENSE](LICENSE) (D-211).
