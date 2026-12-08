# Build log draft: optbook, a consent ledger that can explain itself

*Lab Intelligence build log. Draft for Shane to edit; written by the unattended Phase 4 run on 2026-12-07. Not published.*

> **Note added 2026-12-07 (D-197), for Shane's edit.** Two statements below were true when this draft was written and are not true of `main` now. "What was left out" lists row-level security enforcement and a sign-up form "not merged yet": sign-up merged in pull request #9, and CI runs the suite with row-level security enforced (D-142, D-156). "What I would do next" says to turn that enforcement on once its leg is green: it is on and the leg passed on pull request #12. The draft's own sentences are left as written because the wording is Shane's.

## At a glance

- **What it is:** optbook, a consent and preference center built as a learning and portfolio project. Not deployed, no users, synthetic data only, every send a mock, not legal advice.
- **Who it is for:** the people in a marketing team who ask "can we send this?": the ops admin who owns the data, the campaign builder about to send, the person receiving the message, and the reviewer asked "why did you message me?".
- **What was decided:** the answer comes from an append-only ledger of consent events, replayed each time; no stored status is ever read. Every reason that applies is reported, in a fixed order, in words a campaign builder can act on.
- **What was left out:** real email and SMS providers (on purpose, permanently), hosting, a rule-set editor, row-level security enforcement, and a sign-up form (built on a separate branch, not merged yet).
- **The journey:** import old consent history without switching anyone back on; check an audience before a send; let a person change their preferences or unsubscribe from an old message with no login; explain any past moment, as it was known then and in hindsight; track an erasure across four mock systems until it is done or overdue.
- **Why come back in week three:** every send gets checked; every complaint gets an answer built from the ledger; the erasure queue says what is late.
- **Design:** plain server-rendered pages; statuses written as words; one heading and one main region per page.

## The problem

A marketing team's record of who may be contacted can live in several systems at once, each with part of the story and none able to say why it believes what it believes. Someone unsubscribes in one place and is emailed from another; an import quietly switches people back on; an erasure is done in one system and forgotten in another.

## What I built

One place that answers a single question the same way every time, with its reasons: may we send this message, of this purpose, on this channel, to this contact, at this time? Under it:

- **A ledger, not a status column.** Opt-ins, confirmations, opt-outs, suppressions, facts and erasures are events. State is a replay. Because the ledger keeps when something happened and when it was recorded, any past decision can be re-derived, both as it was known and in hindsight.
- **Reasons as a closed, ordered set.** Fourteen codes, all that apply reported, so "denied" always comes with every reason, not just the first.
- **Imports that never turn a no into a yes.** Each row's outcome is previewed before anything is written; a row that would re-subscribe someone who opted out is held for a person.
- **Erasure with a clock.** A request fans out to four mock systems with retries and timeouts, and leaves keyed-hash tombstones: in the tests, an import row for an erased address is skipped or rejected, and creating a contact with it is refused.

## How it was built

Four phases, each with a written plan and a gate, run mostly by unattended overnight sessions and reviewed in the morning: pure engines first (checked against hand-written golden cases and against a second, naive implementation), then the database and services, then the pages, then a demo seed and one browser test per role. Judgment calls are rows in a decisions log rather than silent choices.

## What the tests show, and what they do not

The counts are in the README, each with the command that printed it. They show the code agrees with the specification on synthetic data. They do not show the specification is right, complete or lawful: the golden cases were written by one session and implemented by another, so agreement shows the two read the specification the same way, nothing more. Every cap, window and delay in optbook is illustrative. Nothing has been sent through a real provider, and nothing will be.

## What I would do next

Decide the open [legal review] questions with someone qualified; turn on row-level security enforcement once its leg is green; and keep the demo honest as the rule sets change.

*optbook is a Lab Intelligence build-log project.*
