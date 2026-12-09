# PRD G: admin clarity

Status: **approved (D-200, 2026-12-08). Not built.** Nothing is deployed; synthetic data only; every send is a mock; not legal advice.

Source: `docs/reviews/FIVE-LENS-2026-12-07.md` on branch `review/five-lens-2026-12-07` (pull request #14, commit `72e20c6`), which read `main` at `1186d48`. Line numbers under `src/`, `tests/` and `e2e/` are the review's; `git diff 1186d48..66978e5 --stat -- src tests` is empty, and under `e2e/` the only change is one added file (`e2e/brief-shots.spec.ts`), so they still hold on `main`. Items marked "re-read" were read again in the run that wrote this PRD (2026-12-07); the rest rest on the review. Items 10, 11 and 12.

## Problem

The person approving a held import row cannot see what they are overturning; every button looks the same; reason codes appear raw on most screens; three admin screens may overflow a phone.

## Evidence

| Item | Where | Observed |
|---|---|---|
| 10 | `src/app/o/[org]/imports/[id]/page.tsx:99-115`, `:44-51`; `src/app/optbook.css:27`; `contacts/[id]/page.tsx:281-286` | A held row shows its number, the planned event and Approve/Decline, not the contact or the standing opt-out. One `button` rule, no variant |
| 11 | `check/page.tsx` is the only page using `REASON_LABEL`; raw codes at `contacts/[id]/page.tsx:147-148`, `contacts/[id]/actions.ts:78-79`, `reports/page.tsx:39-74`, `imports/[id]/page.tsx:32-104` | `NEXT.md` already lists "sentences and event links still show event ids" as not done |
| 12 | `contacts/[id]/page.tsx:107-113`, `:164-252`; `signups/page.tsx:29`; `imports/page.tsx:29`; `optbook.css:26`, `:44`, `:65-66` | **Reconstruction only:** measured by the review on hand-made HTML with the real stylesheet at 390px, not on the built pages |

## Change

1. Link a held row to its contact and show the opt-out it would overturn; add secondary and danger button styles from the existing tokens.
2. Show the plain label with the code small beneath it wherever a reason appears.
3. First measure the three built pages at 390px. Then, only where they overflow: `min-width: 0` on the field wrapper, the `.scroll` wrapper on the remaining tables, a larger target on the preference rows.

## Acceptance criteria

- An e2e test approves a held row and asserts the standing opt-out is on the page before the button.
- No raw reason code appears without its label on the four pages (a test reads the rendered text).
- The widths of the built pages at 390px are printed by a test, before and after.
- No hex colour or inline style is added; statuses stay in words; the axe pass prints 0 violations on the changed pages.
- New wording is first-draft copy for Shane (D-099, D-190).

Size M (estimate).
