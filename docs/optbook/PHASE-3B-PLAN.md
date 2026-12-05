# Phase 3b: confirmations after a channel opt-out, public sign-up, late-confirm check

Goal: build the three things Shane decided at the Phase 4 start that change the engine or the schema (D-136, D-145, D-147), in their own pull request, so Phase 4 stays a seed-and-docs phase measured against this branch (D-141). Written 2026-12-05 in a local session and revised the same day after an independent review: 3 must-fix and 8 should-fix items applied, recorded as D-150 to D-155 (the RLS fix is D-156). It is a plan: nothing in it is built until Shane says go.

**Start condition.** Branch `phase-3b` from `main` (`e42f23a`); D-134 to D-156 committed first. The local gate was green on `main` before any change (counts in `NEXT.md`). `RLS_ENFORCE=1` is set (D-142). The first `enforce` run on PR #9 failed on code identical to `main`; 3b.0 fixed it (D-156).

## Work items (one concern per commit, failing test first)

- [x] **3b.0 RLS enforce leg (D-156).** Done 2026-12-05: `orgAudit` writes org-scoped audit rows inside `withOrg` (8 call sites), and `import.test.ts`'s trigger is `SECURITY DEFINER`. No template-owned path or policy changed.
- [ ] **3b.1 PRD and fixture docs (D-145).**
  - PRD §5b.5 gains the `confirmation_exempt_from` paragraph and the CF table below.
  - PRD §7 gains row LR-17 (the confirmation exemption) and notes the sign-up rules of D-152 under LR-7.
  - `fixtures/README.md` lists the new file. Docs only.
- [ ] **3b.2 Golden confirmation cases.**
  - `docs/optbook/GOLDEN-CONFIRMATIONS.md`: a fenced JSON block, extracted like `GOLDEN-DECISIONS.md`, holding CF-01 to CF-15 in full. Each case gives every event with all fields, and each expected value freezes `outcome`, `reasons`, `rule_set` and `basis`.
  - `fixtures/golden/confirmations.json` holds the extracted block.
  - `fixtures:check` is extended to compare this block and its SHA-256 too.
  - `decisions.json` and its SHA-256 (`63d21b97…bb64`) do not change.
  - If the engine disagrees with any expected value, stop and show Shane both derivations.
- [ ] **3b.3 Engine (D-145, D-154).** `src/lib/consent/`:
  - `RuleSetSchema` gets an optional field `confirmation_exempt_from: Record<channel, Reason[]>`. Validation refuses three things:
    - an unknown channel (`UNKNOWN_CHANNEL`)
    - a never-exempt reason (`NEVER_EXEMPT_REASON`)
    - anything other than `CHANNEL_OPT_OUT` (`BAD_FIELD`)
  - `DecisionInput.message` gets an optional `confirms: purpose`. `checkMessage` handles it like this:
    - `confirms` naming an unknown purpose returns `UNKNOWN_PURPOSE`.
    - `confirms` on a message that isn't transactional-class, or naming a purpose that isn't marketing-class, returns `BAD_CONFIRMS`.
    - `BAD_CONFIRMS` joins `SendError` and the services' error lists; it is not a reason code.
  - `decide`, step 13: when `confirms` is present and `pairStatus(channel, confirms) === 'pending'`, the rule set's `confirmation_exempt_from[channel]` joins the exemptable list. The merged list is de-duplicated, and `exempted` stays in `REASON_ORDER`.
  - **The key is omitted when unset (D-154).** Callers never pass `confirms: undefined` or `null`: `canonicalJson` throws on `undefined`, and a `null` changes the fingerprint. Two tests guard this:
    - A message without `confirms` fingerprints byte-identically to today's.
    - A stored proof made before this change still verifies (`verifyStoredDecision` gives `MATCH`).
  - The oracle (`tests/consent/oracle`) gets the same rule and the generator emits `confirms`. `oracle: 2000/2000 agree` must still hold. The seeded sequence shifts, so a different 2000 inputs are tested; `decide.test.ts:92` shares the seed (D-155).
- [ ] **3b.4 Rule-set data (D-150).** A new version, `RS-STRICT` v3, effective `2026-12-04T00:00:00Z`: v2 plus `"confirmation_exempt_from": {"sms": ["CHANNEL_OPT_OUT"]}`. Illustrative, **[legal review]**. A test asserts two things:
  - v3's effective date is later than every `at` in the decision, audit and erasure golden files, the ones that output a rule-set version. The latest are 2026-12-02T15:00Z, 2026-11-21T08:00Z and 2026-12-03T10:00Z.
  - v3 equals v2 on every field the preference engine reads, so preferences OC-03 and the token cases, whose `at` runs to 2027-12-25, are unaffected.

  `RS-BASELINE` is unchanged. No existing DB or e2e test asserts v2 as the current version (checked by grep, 2026-12-05).
- [ ] **3b.5 Schema (one migration, hand-written SQL like migration 1).**
  - `PendingSignup` has id, orgId, channel, purpose, identifier (nullable; nulled at confirmation or expiry), status (`pending`, `confirmed`, `expired`), createdAt, expiresAt, confirmedAt, and contactId (nullable).
  - It gets an RLS policy like the other optbook tables, and `onDelete: Cascade` from `Org`, checked by the org-deletion invariant.
  - `seedApp` and `export-hooks.ts` are updated in the same commit (INV-29, INV-34). The back-relation on `Org` carries `// app` (D-056).
  - **No `confirms` column (D-154).** `DecisionRecord.inputs` already holds `message` as JSON (`repo.ts:110,122`), so `confirms` is stored and re-derived with no schema change. `SendLog` gets no column, and `sendFromRow` stays as it is, so `recent_sends` and later fingerprints don't change.
  - The D-087 migrations-vs-schema step must still name only `BillingAccount` and `StripeEvent`.
- [ ] **3b.6 Confirmation sends use `confirms`.**
  - `requestConfirmation` sends `{channel, purpose: 'transactional', confirms: <purpose>}`. The stored decision's `inputs.message` keeps it, and `proof` re-derives with it.
  - A DB test: after an SMS `STOP` and a new own opt-in, under v3 the confirmation SMS is allowed with `TRANSACTIONAL_EXEMPTION {exempted:[CHANNEL_OPT_OUT]}`; under v2 it is denied as before.
  - Known limit (D-155): `exposure()` (`audit.ts:84`) rebuilds messages from sends without `confirms`, so a confirmation send never appears in the late-opt-out report. The report page says so.
- [ ] **3b.7 Late-confirm check (D-147, D-151).**
  - `confirmOptIn` appends nothing and answers neutral unless the pending opt-in for the pair has both `occurred_at <= iat` and `recorded_at <= iat`. Equal timestamps confirm.
  - Tests:
    - a link issued, then an opt-out, then a new opt-in, then the old link used: nothing appended
    - an opt-in that occurred before `iat` but was recorded (imported) after it: nothing appended
    - `occurred_at == recorded_at == iat`: confirms
- [ ] **3b.8 Sign-up services (D-136, D-097, D-152, D-153).** `src/lib/optbook/signup.ts`:
  - **`createSignup(org, channel, identifier, purpose, at)`** stores a pending row. Marketing purposes only; the identifier is normalised as `createContact` does. It returns the same result whatever matches, so a caller learns nothing.
  - **`issueSignupLink(admin, signupId, at)`** returns a `confirm` token whose `cid` is the pending row's id and whose `ch` is its channel. The link is shown once and never stored (D-137, D-110). It writes an audit row and a mock-send row.
    - It refuses (`SIGNUP_SUPPRESSED`, shown to the admin only) when a live contact holding the identifier has a never-exempt state on that channel: a complaint or hard-bounce suppression, or an open erasure.
    - A tombstoned identifier with no live contact is **not** refused, because a tombstone can only be lifted if the person can be reached. That one exception is D-152, **[legal review]**.
  - **`confirmSignup(token, at)`**: the row must be pending, unexpired and match the token's `ch`. Then, in order:
    1. If a live contact holds the identifier and has an open erasure: neutral, nothing appended (D-153, as `liveContact` does, D-107).
    2. If the identifier matches an active tombstone: `resubscribeAfterErasure(verifiedChannel = token.ch, evidenceRef = token/confirm/<mid>/<iat>)`.
    3. If a live contact holds it: an own `OPT_IN` (`method: form`, `source: signup`) and an `OPT_IN_CONFIRM` on that contact.
    4. Otherwise: `createContact`, then the same two events.

    Afterwards the identifier is nulled and the row marked confirmed.
  - **`expireSignups(at)`** nulls identifiers past `expiresAt`. It runs from `cron-jobs.ts`.
  - Lifetime and caps come from config: the `token-policy.json` lifetime for `confirm`, and a `signup` family in `public-limits.json`. Values are illustrative.
- [ ] **3b.9 Routes and pages.**
  - **Public `GET` and `POST /j/[org]`.** The org is found by slug; an unknown org gets the neutral 404. The form takes channel, address or number, and a topic. The POST always answers "If this can receive messages, a confirmation will follow." Rate-limited per IP; `sameOriginForm`; the `/s/` header set.
  - **`/c/[token]` and its confirm POST** resolve a `cid` that names a pending sign-up as well as one that names a contact, and stay neutral for everything else.
  - **Admin `/o/[org]/signups`** lists pending rows (channel, topic, masked identifier, age) and has an "issue link" action (`org.update`) that shows `SIGNUP_SUPPRESSED` in words.
  - **`LEGAL_REVIEW_FIELDS`** (`src/lib/optbook/rules.ts:7`) gains `confirmation_exempt_from`, so the rules page marks it **[legal review]**.
  - The closed list in `public-routes.ts`, the `mocks:lint` directories (D-124) and the org navigation are updated.
- [ ] **3b.10 Tests and e2e.**
  - Services:
    - `createSignup`: same result for known, unknown and tombstoned identifiers
    - `issueSignupLink`: refused for complaint, hard bounce and open erasure; allowed for a tombstone
    - `confirmSignup`: all four branches, expired, wrong channel
    - an erased identifier is lifted only through the token
    - the identifier is nulled afterwards
  - The invariant harness and `admin-roles.test.ts` include `issueSignupLink` (a `member` is refused, no row changes).
  - `consent-public.spec.ts` covers `/j`: no write on GET (AC-c4), neutral for an unknown org (AC-c5), rate-limited (AC-c6).
  - One e2e flow: sign up, an admin issues the link, the link confirms.
- [ ] **3b.11 Gate, review, stop.**
  - The local gate and CI on both RLS legs, an independent review of the diff, `NEXT.md`, the draft PR.
  - The PR and the README scope block say that the proof of control for a sign-up, and so a tombstone lift, is simulated: an admin who signs up an erased address can confirm it themselves (D-155).
  - Merge-if-green (D-078) does **not** apply, because this changes the engine and the golden set. Shane merges.

## Proposed golden cases (for Shane to check before 3b.2 is written)

CF-01 to CF-08 were checked against `decide.ts` and `ledger.ts` by the independent review, which agreed with all eight. CF-09 to CF-15 are the review's additions; their expected values are its derivations, confirmed when the fixture is written (3b.2's stop rule applies).

**Shared ledger `ctx`.** Every timestamp has `occurred_at = recorded_at` unless a case says otherwise.

| Event | Type | Channel / purpose | Time (UTC) | Method / source / actor | Other fields |
|---|---|---|---|---|---|
| e1 | `FACT_SET` | — | 2026-01-05T00:00:00Z | `api` / `crm` / system | `fact: region`, `value: R-NORTH` |
| e2 | `FACT_SET` | — | 2026-01-05T00:00:00Z | `api` / `crm` / system | `fact: utc_offset_minutes`, `value: -360` |
| e3 | `OPT_IN` | sms / newsletter | 2026-03-01T10:00:00Z | `form` / `web_form` / contact | `evidence_ref: ev/form/2026-03-01`, `verified_channel: null` |
| e4 | `OPT_IN_CONFIRM` | sms / null | 2026-03-01T10:05:00Z | `double_opt_in_confirm` / `confirm_link` / contact | — |
| e5 | `CHANNEL_OPT_OUT` | sms / null | 2026-06-01T12:00:00Z | as WE-21's channel opt-out (inbound `STOP`) | — |
| e6 | `OPT_IN` | sms / promotional | 2026-12-10T16:00:00Z | **`form`** / `web_form` / contact | `evidence_ref: ev/form/2026-12-10`, **`verified_channel: null`**. Not self-confirming, so the pair is pending. |

**Message and expected defaults.**
- Message: `{channel: sms, purpose: transactional, confirms: promotional}`.
- `at`: `2026-12-10T18:00:00Z` (12:00 local); `recent_sends: []`; `tombstone_match: false`.
- Expected `rule_set`: `{id: RS-STRICT, version: 3}`.
- Expected `basis`: `{lawful_basis: contract, opt_in_event_id: null, confirm_event_id: null}`.

| Case | Change to `ctx` | Expected outcome and reasons | Derivation |
|---|---|---|---|
| CF-01 | none | allow; `TE {exempted:[CHANNEL_OPT_OUT]}` | `CHANNEL_OPT_OUT` applies. Transactional SMS doesn't exempt it, but the pair is pending and v3's `confirmation_exempt_from.sms` lists it. |
| CF-02 | no `confirms` | deny; `CHANNEL_OPT_OUT` | Today's O-12 behaviour (as WE-21). |
| CF-03 | `confirms: product_updates` | deny; `CHANNEL_OPT_OUT` | The pair has never been opted in, so it isn't pending. |
| CF-04 | `confirms: newsletter` | deny; `CHANNEL_OPT_OUT` | e5 is later than e3, so the newsletter pair is off, not pending. |
| CF-05 | + `SUPPRESSION_ADD` sms `kind: hard_bounce` at 2026-12-10T17:00:00Z | deny; `SUPPRESSED_BOUNCE`, `TE {exempted:[CHANNEL_OPT_OUT]}` | A hard bounce is never exempt. `pairStatus` ignores suppressions, so the exemption is still reported, as in WE-26. |
| CF-06 | `at` 2026-12-11T05:00:00Z (23:00 local) | allow; `TE {exempted:[CHANNEL_OPT_OUT, QUIET_HOURS]}` | Both are exempt, reported in reason order. `QUIET_HOURS`'s `next_allowed_at` is dropped with it. |
| CF-07 | e6 at 2026-12-02T16:00:00Z, `at` 2026-12-02T18:00:00Z | deny; `CHANNEL_OPT_OUT`; `rule_set` RS-STRICT **v2** | v2 is in force and has no such field. |
| CF-08 | + `ERASURE_REQUESTED` at 2026-12-10T17:00:00Z | deny; `ERASURE_IN_PROGRESS`, `TE {exempted:[CHANNEL_OPT_OUT]}` | Erasure is never exempt. |
| CF-09 | + `GLOBAL_UNSUBSCRIBE` at 2026-08-01T12:00:00Z (before e6) | allow; `TE {exempted:[GLOBAL_UNSUBSCRIBE, CHANNEL_OPT_OUT]}` | SMS transactional already exempts the global unsubscribe; the pending pair adds the channel opt-out. |
| CF-10 | + `GLOBAL_UNSUBSCRIBE` at 2026-12-10T17:00:00Z (after e6) | deny; `CHANNEL_OPT_OUT`, `TE {exempted:[GLOBAL_UNSUBSCRIBE]}` | The global unsubscribe turns the pair off, so it isn't pending. |
| CF-11 | + `OPT_IN_CONFIRM` sms at 2026-12-10T17:00:00Z | deny; `CHANNEL_OPT_OUT` | The pair is on, not pending. "On" doesn't unlock transactional SMS. |
| CF-12 | e6 `recorded_at` 2026-12-10T19:00:00Z (after `at`) | deny; `CHANNEL_OPT_OUT` | The knowledge gate hides e6, so the pair isn't pending. |
| CF-13 | e1 `value: R-SOUTH` | deny; `CHANNEL_OPT_OUT`; `rule_set` RS-BASELINE v1 | RS-BASELINE requires no double opt-in, so the pair is never pending, and it has no field. |
| CF-14 | + `OPT_OUT` sms / promotional at 2026-12-10T17:00:00Z | deny; `CHANNEL_OPT_OUT` | The pair is off. |
| CF-15 | `tombstone_match: true` | deny; `ERASED_SUPPRESSED`, `TE {exempted:[CHANNEL_OPT_OUT]}` | Erasure is never exempt. |

(`TE` = `TRANSACTIONAL_EXEMPTION`.) No email case is included: RS-STRICT email already exempts `CHANNEL_OPT_OUT`, so a confirmation adds nothing there. A unit test checks that the merged list never reports a code twice.

**Config cases (validation, not decisions):**
- `confirmation_exempt_from.sms: ["SUPPRESSED_BOUNCE"]` is refused with `NEVER_EXEMPT_REASON`.
- `["GLOBAL_UNSUBSCRIBE"]` is refused with `BAD_FIELD`.
- `{"fax": [...]}` is refused with `UNKNOWN_CHANNEL`.
- `confirms` on a marketing message is refused with `BAD_CONFIRMS`.
- `confirms: "nonsense"` is refused with `UNKNOWN_PURPOSE`.

## Exit criteria

1. `consent:eval` prints `decisions 35/35, tokens 9/9, preferences 11/11, identity 4/4, erasure 9/9, import 19/19, audit 6/6` unchanged, plus `confirmations 15/15`.
   - `decisions.json` sha256 is still `63d21b97…bb64`.
   - `oracle: 2000/2000 agree`.
   - The stored-proof `MATCH` test passes.
2. `test:consent` is green, with the new validation, `checkMessage` and fingerprint tests. `consent:lint` is clean (no new import).
3. CI is green on both RLS legs (`off` and `enforce`).
4. The 3b.6, 3b.7, 3b.8 and 3b.10 tests pass. AC-c4, AC-c5 and AC-c6 hold for `/j`. Every Phase 3 exit criterion still holds.
5. `foundation:drift` is clean. The only template-owned change is the `// app` back-relation line (D-056).
6. No dependency is added (axe is Phase 4, D-139). No `confirms` column exists.

## Not in Phase 3b

The demo seed, per-user e2e, the README and axe, all of which are Phase 4. A rule-set editor. Any real delivery: "a confirmation will follow" means a mock row and a link shown to an admin.
