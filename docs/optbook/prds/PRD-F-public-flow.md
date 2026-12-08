# PRD F: the public pages say what the ledger says

Status: **approved (D-200, 2026-12-08). Not built.** Nothing is deployed; synthetic data only; every send is a mock; not legal advice.

Source: `docs/reviews/FIVE-LENS-2026-12-07.md` on branch `review/five-lens-2026-12-07` (pull request #14, commit `72e20c6`), which read `main` at `1186d48`. Line numbers under `src/`, `tests/` and `e2e/` are the review's; `git diff 1186d48..66978e5 --stat -- src tests` is empty, and under `e2e/` the only change is one added file (`e2e/brief-shots.spec.ts`), so they still hold on `main`. Items marked "re-read" were read again in the run that wrote this PRD (2026-12-07); the rest rest on the review. Items 9 and 13.

## Problem

The public pages do not name who is asking, word their confirmations from the query string instead of from the ledger, and accept a malformed sign-up with the same "Thank you" as a good one.

## Evidence (the review's, by reading; the built UI was not run)

| Where | Observed |
|---|---|
| `src/app/(consent)/j/[org]/page.tsx:31`; `p/[token]/page.tsx:46-47`; `u/[token]/page.tsx:26-30` | Headings are "Sign up", "Your message preferences", "Unsubscribe"; no org name |
| `u/[token]` and `p/[token]` | "You are unsubscribed" whenever `done` is any string; "Your choices are saved." whenever `saved=1` (D-131 (2) records the first as a kept note) |
| `src/lib/consent/preferences.ts:42`, `:107` | `global_unsubscribe` is computed and shown nowhere under `src/app/(consent)` |
| `src/app/(consent)/j/[org]/submit/route.ts:20-21` | The route redirects to `?sent=1` without reading `createSignup`'s result |
| `src/app/o/[org]/contacts/[id]/page.tsx:105`, `:116`; `check/page.tsx:77-88` | No `aria-describedby` or `aria-invalid` under `src/app`; timestamps are typed by hand |

## Change

1. Name the sender (the org's display name) on the four public pages.
2. Word each confirmation from the replayed state, and show a standing global unsubscribe on the preference page.
3. Reject malformed sign-up input with a field-level message; keep the single neutral answer for every well-formed input, so the form still does not reveal who is known.
4. Tie errors to fields on the optbook-owned forms. `src/core/ui/action-form.tsx` is template-owned and is not edited.

## Acceptance criteria

- A public page reached with a hand-edited query string never states something the ledger does not.
- The neutral-answer tests still pass unchanged; a malformed address gets a message that says only that the input is malformed.
- The axe pass covers the changed pages with 0 violations, as printed by the run.
- Every new sentence is first-draft copy for Shane (D-099), and anything about what a confirmation may state is marked **[legal review]**.

Size M (estimate). Open question: does naming the org on a neutral page reveal anything the token did not already?
