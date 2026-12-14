# optbook demo script

About 10 minutes. Screens and sentences below were walked on 2026-12-07.

**Say first:** "This is a learning and portfolio project. It is not deployed and has no users. All the data is synthetic, every send is a mock that writes a row, and it is not legal advice."

## Before the demo

Needs Node 22 and a local Postgres 17.

```bash
npm ci
npm run db:setup     # creates the databases and .env files if missing, then migrates
npm run seed:demo    # demo accounts, then the optbook data in the acme org
npm run dev          # http://localhost:8400/demo
```

- **Sign-in:** no password and no email. `/demo` has one button per account. It works only with `DEMO_MODE=1`, which `db:setup` writes to `.env.local` (check: `grep DEMO_MODE .env.local`).
- **Accounts:** `owner@acme.demo.test` (privacy reviewer, used for almost everything), `member@acme.demo.test` (campaign builder, read-only).
- **After signing in** you land on "Your orgs". Click **Acme Studio**.
- **Seed check:** `npm run seed:demo` prints `contacts 41, identifiers 76, events 174, storedDecisions 15, mockSends 15, erasureRequests 4, erasuresCompleted 2, deadTasks 1, tombstonesActive 6, tombstonesLifted 1, importBatches 1, importRows 19, heldRowsOpen 1`. `heldRowsOpen 0` means stop 6 was already used: see "Reset".
- **Copy this, you will paste it often:** `2026-11-20T13:30:00Z` (the demo time). Pages default to the real clock.

## The walk

Use two windows: yours (signed in) and a private window for "the person".

### 1. One question, every reason (Eligibility check)

Channel **Text messages (SMS)**, purpose **Offers and promotions**, time `2026-11-20T13:30:00Z`, **Check**.

You see `41 checked: 0 allowed, 35 denied, 6 with no identifier on sms` and a table of reasons in a fixed order. (This count and the two below are asserted by "DEMO.md stop 1: the checker counts at the demo time" in `tests/optbook/demo-seed.test.ts`.)

**Say:** "One question: may we send this, now? The answer is computed from an append-only ledger, not read from a status column, and it gives every reason that applies, not just the first."

Then try **Email** + **Newsletter** (11 allowed, 30 denied) and **Email** + **Transactional** (35 allowed, with `TRANSACTIONAL_EXEMPTION` listed). **Say:** "Transactional sets some reasons aside, but not an erasure, a complaint or a hard bounce." Evidence, if asked: golden cases WE-23 (erasure) and WE-26 (complaint); for all of them, including a hard bounce, the generated-input test "a transactional message is never allowed when a never-exempt reason applies" in `tests/consent/decide.test.ts`, and the rule-set loader, which refuses a rule set that lists one of them as exempt (`NEVER_EXEMPT_REASON`). Those are tests over the cases they generate, not a proof (PRD §10).

### 2. Why this person (contact page)

**Contacts** → **Demo WE-13**. Under "Why": SMS, Offers and promotions, `2026-11-20T13:30:00Z`, As known, **Explain**.

You see: inside quiet hours, next allowed time `2026-11-20T14:00:00Z`, and the rule set version used. Scroll to the **Ledger timeline**, which says each event in words with its code underneath.

**Say:** "The rule set values are invented. The point is that they are data with versions, so an old decision is explained under the rules of that day."

### 3. What we knew, and what had happened (the best stop)

**Contacts** → **Demo WE-27**. Email, Newsletter, `2026-11-20T15:00:00Z`.

- View **As known at that time** → **Allowed**, with an event listed as "Not yet known at that time". In the timeline a dashed line separates it from what was known.
- View **In hindsight** → **Denied**: the person had opted out on 11-10, and it was only recorded on 11-21.

**Say:** "Both answers are true. 'Why did you message me?' needs the first; 'should you have?' needs the second. A status column can give you neither."

### 4. Where that shows up (Reports)

**Reports.** "Late opt-outs" lists that send. "Transactional exemptions used" lists one use that set aside a global unsubscribe.

### 5. The person's side (preference page and one-click)

**Contacts** → **Demo WE-01** → "Record and act" → open **Issue a link**: kind **Preference center**, channel **Email**. Copy the URL (it is shown once) into the private window.

Tick **Product updates by email**, **Save my choices** → "These are your choices as recorded now." Reload your contact page to show the new ledger events.

Back on the contact page, open **Issue a link** again: kind **One-click unsubscribe**, **Email**, purpose **Newsletter**. Open it, press **Unsubscribe** → "You are unsubscribed".

**Say:** "No login. Nothing is emailed: an admin sees the link once, which stands in for the message. The unsubscribe link keeps working after it expires."

### 6. An import does not turn a no into a yes (Imports)

**Imports** → open the `crm_import` batch. 19 rows, each with an outcome. Row 2 is `HOLD_REVIEW`: an opt-in for someone whose ledger says no.

Type any note in "Evidence note for row 2", **Approve row 2** → "approved at …". *Works once per seed.*

**Say:** "The file cannot overrule the person. A named admin can, with a note." Evidence, if asked: the import golden cases (IM-01 to IM-20) and a property test over 300 generated ledgers and files (the "an import never turns a no into a yes" block in `tests/consent/import.test.ts`) find no contact whose "no", or pending opt-in, for a channel and purpose becomes a yes after the import. They show the cases they generate, not every file (PRD §10). The one place a never-exempt state does not stop a (mock) send is a sign-up confirmation to an erased address with no live contact (LR-7, D-152), and that is a sign-up, not an import.

Point at the `REJECT` and `SKIP_ERASED` rows: an erased address is not re-imported.

### 7. Erasure with a clock (Erasure queue)

**Erasure queue.** The top request is `OVERDUE` and blocked: `warehouse_mock` gave up after 6 attempts and has a **Requeue** button. Below it: completed requests and one in progress.

**Say:** "Four downstream systems, all mocks. The request is not done until each one acknowledges, and the clock does not pause."

### 8. Sign-up with confirmation (optional)

*Adds a contact, so stop 1 then counts 42, not 41. "Reset" after rehearsing this.*

Private window: `http://localhost:8400/j/acme`. Enter `new.person@example.com`, **Sign up** → a neutral "Thank you". Yours: **Sign-ups** → **Issue confirm link** → open it → **Confirm newsletter on email**.

**Say:** "Proof of control is simulated here, because nothing is delivered."

### 9. The same app for a member (optional)

Private window: `/demo` → `member@acme.demo.test` → **Erasure queue**. No Requeue button.

## If asked "how do you know it works?"

Run these (no browser; all passed on 2026-12-07):

```bash
npm run consent:eval   # ends: 110/110 OK, after "oracle: 2000/2000 agree"
npm run test:consent   # Tests 226 passed (226)
npm run consent:lint   # 12 files, 0 problem(s): the engine imports no clock, network or database
npm run fixtures:check # golden values unchanged
```

The full suites take longer and use the test database, so run them before, not during: `npm test` (`953 passed | 32 skipped`) and `npm run test:e2e` (`27 passed`).

**Say:** "These show the code does what I specified, on synthetic data. They do not show the specification is right or lawful."

## Concede these before you are asked

- Not deployed, no users, no real provider, ever.
- Rule sets are invented and illustrative. Not legal advice; several fields are marked **[legal review]**.
- The golden cases and the engine come from the same specification, and so does the second "oracle" implementation. Agreement catches slips, not misreadings.
- Nothing was measured for load, speed or timing. The accessibility check is an automated axe rule pass, not an audit with assistive technology.
- Anyone with admin access can complete a sign-up themselves, because the link is shown to them.
- The admin pages are plain, sentences and timeline links still carry event ids, and the dark theme has not had a contrast check.

## Reset

The seed writes once. To get a fresh demo (**this deletes everything in the local `optbook` database**):

```bash
npx dotenv -e .env.local -- prisma migrate reset --force
npm run seed:demo
```

Re-run on 2026-12-14 (after PRDs C, F, G) with Shane's consent: `prisma migrate reset --force` exited 0, then `npm run seed:demo` exited 0 and printed exactly the counts in "Seed check". Earlier, on 2026-12-08: `Database reset successful`, then the seed printed exactly the counts in "Seed check" above. Prisma asks for the user's explicit consent when an AI agent runs `migrate reset`.

## Running the sweeps locally

The erasure worker, import-preview expiry and sign-up expiry normally run from `/api/cron`, which answers 401 unless `CRON_SECRET` is set. Locally, skip the route:

```bash
npm run sweeps:local
```

It prints one JSON object, a key per job. It uses today's clock, so on the seeded demo it moves the erasure clocks the seed back-dated and the "Seed check" counts no longer hold: "Reset" before a demo. On 2026-12-09 the script was run once, as `npx dotenv -e .env.test -e .env.local -- tsx scripts/optbook-sweeps.ts` (the test database), exit 0. `npm run sweeps:local` itself, on the demo database, has not been run.

## Troubleshooting

| What you see | Why | Fix |
|---|---|---|
| Nearly everything is allowed or denied differently | The time box holds the real clock | Paste `2026-11-20T13:30:00Z` |
| `/demo` is not found or has no accounts | `DEMO_MODE=1` missing, or not seeded | `grep DEMO_MODE .env.local`; `npm run seed:demo` |
| No **Approve row 2** button | Already approved | "Reset" |
| The in-progress erasure moves above the completed ones, marked at risk | From 2026-12-13 it is within 5 days of its due date on the real clock | Expected; say so |
| Counts differ by one in stop 1 | A sign-up from stop 8 was confirmed | "Reset" |
| Two erasures overdue | After 2026-12-18 the in-progress request is past its due date on the real clock | Expected; say so |
| Port 8400 in use | An earlier server or e2e run | `lsof -ti :8400 \| xargs kill` |
| Seed refuses: org "already holds optbook data" | Leftover rows without a finished seed | "Reset" |
| An e2e a11y test times out at 30s | Seen when e2e runs again over data from an earlier run | Run `npm test` first (it empties the test database), then `npm run test:e2e` |
