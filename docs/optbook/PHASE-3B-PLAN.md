# Phase 3b: confirmations after a channel opt-out, public sign-up, late-confirm check

Goal: build the three things Shane decided at the Phase 4 start that change the engine or the schema (D-136, D-145, D-147), in their own pull request, so Phase 4 stays a seed-and-docs phase measured against this branch (D-141). Written 2026-12-05 in a local session. It is a plan: nothing in it is built until Shane says go.

**Start condition.** Branch `phase-3b` from `main` (`e42f23a`); D-134 to D-149 committed first. The local gate was green on `main` before any change (counts in `NEXT.md`). `RLS_ENFORCE=1` is set (D-142), so this pull request is the first to run the CI `enforce` leg; any failure it finds on unchanged code is fixed here first, as its own commit.

## Work items (one concern per commit, failing test first)

- [ ] **3b.1 PRD and fixture docs (D-145).** PRD §5b.5 gains the `confirmation_exempt_from` paragraph and the CF table below; §7 gains an LR row; `fixtures/README.md` lists the new file. Docs only.
- [ ] **3b.2 Golden confirmation cases.** `docs/optbook/GOLDEN-CONFIRMATIONS.md` (a fenced JSON block, extracted like `GOLDEN-DECISIONS.md`) and `fixtures/golden/confirmations.json`; `fixtures:check` extended to compare this block and its SHA-256 too. `decisions.json` and its SHA-256 (`63d21b97…bb64`) do not change.
- [ ] **3b.3 Engine (D-145).** `src/lib/consent/`:
  - `RuleSetSchema` gets optional `confirmation_exempt_from: Record<channel, Reason[]>`. Validation refuses an unknown channel, a never-exempt reason (`NEVER_EXEMPT_REASON`), and anything other than `CHANNEL_OPT_OUT` (`BAD_FIELD`).
  - `DecisionInput.message` gets optional `confirms: purpose`. `checkMessage` refuses `confirms` unless `purpose` is transactional-class and `confirms` names a marketing purpose (a new service error `BAD_CONFIRMS`, not a reason code).
  - In `decide`, step 13: when `confirms` is present and `pairStatus(channel, confirms) === 'pending'`, the rule set's `confirmation_exempt_from[channel]` joins the exemptable list. Everything else is unchanged.
  - An absent `confirms` field leaves the input fingerprint byte-identical, so `audit 6/6` and the stored proofs stay as they are.
  - The oracle (`tests/consent/oracle`) gets the same rule, so `oracle: 2000/2000 agree` still holds with `confirms` in the generator.
- [ ] **3b.4 Rule-set data.** A new version, `RS-STRICT` v3: v2 plus `"confirmation_exempt_from": {"sms": ["CHANNEL_OPT_OUT"]}`, illustrative, **[legal review]**. Its effective date is after every `at` in every existing golden file, and a test asserts that, so no existing case changes rule set. `RS-BASELINE` is unchanged.
- [ ] **3b.5 Schema (one migration, hand-written SQL like migration 1).**
  - `PendingSignup`: id, orgId, channel, purpose, identifier (nullable; nulled at confirmation or expiry), status (`pending`, `confirmed`, `expired`), createdAt, expiresAt, confirmedAt, contactId (nullable).
  - A nullable `confirms` column on the stored-decision and mock-send rows.
  - RLS policy like the other optbook tables. `seedApp` and `export-hooks.ts` are updated in the same commit (INV-29, INV-34). Back-relation on `Org` with `// app` (D-056).
  - The D-087 migrations-vs-schema step must still name only `BillingAccount` and `StripeEvent`.
- [ ] **3b.6 Confirmation sends use `confirms`.** `requestConfirmation` sends `{channel, purpose: 'transactional', confirms: <purpose>}`, and the stored decision and send keep it. `proof` re-derives with it. A DB test shows: after an SMS `STOP` and a new own opt-in, under v3 the confirmation SMS is allowed with `TRANSACTIONAL_EXEMPTION {exempted:[CHANNEL_OPT_OUT]}`, and under v2 it is denied as before.
- [ ] **3b.7 Late-confirm check (D-147).** `confirmOptIn` appends nothing and answers neutral when the pending opt-in for the pair `occurred_at` > the token's `iat`. Test: a link issued, then an opt-out, then a new opt-in, then the old link is used: nothing is appended, and the response is neutral.
- [ ] **3b.8 Sign-up services (D-136, D-097).** `src/lib/optbook/signup.ts`:
  - `createSignup(org, channel, identifier, purpose, at)` stores a pending row (marketing purposes only; identifier normalised as `createContact` does). It returns the same result whether or not a tombstone or contact matches, so a caller learns nothing.
  - `issueSignupLink(admin, signupId, at)` returns a `confirm` token whose `cid` is the pending row's id and whose `ch` is its channel, shown once, never stored (D-137, D-110). It writes an audit row.
  - `confirmSignup(token, at)`: the row must be pending, unexpired and `ch`-matching. An identifier with an active tombstone goes to `resubscribeAfterErasure(verifiedChannel = token.ch, evidenceRef = token/confirm/<mid>/<iat>)`. Otherwise `createContact`, an own `OPT_IN` (`method: form`, `source: signup`) and `OPT_IN_CONFIRM`. Then the identifier is nulled and the row marked confirmed. An identifier that already belongs to a live contact gets the opt-in and confirm on that contact.
  - `expireSignups(at)` nulls identifiers past `expiresAt`, run from `cron-jobs.ts`.
  - Lifetime and caps come from config (`token-policy.json` lifetime for `confirm`; a `signup` family in `public-limits.json`). Values are illustrative.
- [ ] **3b.9 Routes and pages.**
  - Public `GET/POST /j/[org]` (org by slug; unknown org gets the neutral 404). The form has channel, address or number, and a topic. The POST always answers "If this can receive messages, a confirmation will follow." Rate-limited per IP; `sameOriginForm`; the `/s/` header set.
  - `/c/[token]` and its confirm POST resolve a `cid` that names a pending sign-up as well as a contact, and stay neutral for everything else.
  - Admin `/o/[org]/signups` lists pending rows (channel, topic, masked identifier, age) and has an "issue link" action (`org.update`).
  - The closed list in `public-routes.ts`, `mocks:lint` directories (D-124), and the org navigation are updated.
- [ ] **3b.10 Tests and e2e.**
  - Services: create (no enumeration), confirm both branches, expired, wrong channel, erased identifier lifted only through the token, identifier nulled after.
  - Invariant harness and `admin-roles.test.ts` include the new action.
  - `consent-public.spec.ts`: `/j` writes nothing on GET (AC-c4), stays neutral on unknown org (AC-c5) and is rate-limited (AC-c6).
  - One e2e flow: sign up, then the admin issues the link, then the link confirms.
- [ ] **3b.11 Gate, review, stop.** Local gate and CI (both RLS legs), an independent review of the diff, `NEXT.md`, draft PR. Merge-if-green (D-078) does **not** apply: this changes the engine and the golden set, so Shane merges.

## Proposed golden cases (for Shane to check before 3b.2 is written)

Shared ledger, `ctx` (one ledger reused by every case):

| Event | Detail |
|---|---|
| Facts | region `R-NORTH`, offset `-360` |
| e3 | `OPT_IN` sms/newsletter at 2026-03-01T10:00Z (form) |
| e4 | `OPT_IN_CONFIRM` sms |
| e5 | `CHANNEL_OPT_OUT` sms at 2026-06-01 (`STOP`) |
| e6 | `OPT_IN` sms/promotional, the person's own, at a time inside v3. This opt-in is pending. |

Message `{sms, transactional, confirms: promotional}` at a daytime local `at` inside v3, unless the case says otherwise.

| Case | Change to `ctx` | Expected | Derivation |
|---|---|---|---|
| CF-01 | none | allow; `TRANSACTIONAL_EXEMPTION {exempted:[CHANNEL_OPT_OUT]}` | `CHANNEL_OPT_OUT` applies. Transactional SMS doesn't exempt it, but the pair is pending and v3's `confirmation_exempt_from.sms` lists it. |
| CF-02 | no `confirms` | deny; `CHANNEL_OPT_OUT` | Today's O-12 behaviour; a plain transactional SMS gets no confirmation exemption. |
| CF-03 | `confirms: product_updates` (never opted in) | deny; `CHANNEL_OPT_OUT` | The pair isn't pending. |
| CF-04 | `confirms: newsletter` (confirmed in March) | deny; `CHANNEL_OPT_OUT` | The pair isn't pending. |
| CF-05 | `+ SUPPRESSION_ADD sms hard_bounce` | deny; `SUPPRESSED_BOUNCE`, `TRANSACTIONAL_EXEMPTION {exempted:[CHANNEL_OPT_OUT]}` | A hard bounce is never exempt (non-negotiable 7). The exemption is still reported, as in WE-26. |
| CF-06 | `at` at 23:00 local | allow; `TRANSACTIONAL_EXEMPTION {exempted:[CHANNEL_OPT_OUT, QUIET_HOURS]}` | Both are exempt; reported in reason order. |
| CF-07 | `at` inside v2 (e6 moved before it) | deny; `CHANNEL_OPT_OUT` | v2 has no field. |
| CF-08 | `+ ERASURE_REQUEST` | deny; `ERASURE_IN_PROGRESS`, `TRANSACTIONAL_EXEMPTION {exempted:[CHANNEL_OPT_OUT]}` | Erasure is never exempt. |

Config cases (validation, not decisions):
- `confirmation_exempt_from.sms: ["SUPPRESSED_BOUNCE"]` is refused with `NEVER_EXEMPT_REASON`.
- `["GLOBAL_UNSUBSCRIBE"]` is refused with `BAD_FIELD` (D-145: `CHANNEL_OPT_OUT` only).
- `confirms` on a marketing-purpose message is refused with `BAD_CONFIRMS`.

## Exit criteria

1. `consent:eval` prints the existing lines unchanged plus `confirmations 8/8`, and `decisions 35/35`. `decisions.json` sha256 is still `63d21b97…bb64`. `oracle: 2000/2000 agree`.
2. `test:consent` is green, with the new validation and `checkMessage` tests. `consent:lint` is clean (no new import).
3. CI is green on both RLS legs (`off` and `enforce`).
4. The 3b.6, 3b.7, 3b.8 and 3b.10 tests pass. AC-c4, AC-c5 and AC-c6 hold for `/j`. Every Phase 3 exit criterion still holds.
5. `foundation:drift` is clean. The only template-owned change is the `// app` back-relation line (D-056).
6. No dependency is added (axe is Phase 4, D-139).

## Not in Phase 3b

The demo seed, per-user e2e, the README and axe (all Phase 4). A rule-set editor. Any real delivery: "a confirmation will follow" means a mock row and a link shown to an admin.
