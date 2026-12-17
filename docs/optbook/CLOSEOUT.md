# optbook closeout (Phase 4)

Written 2026-12-07 by the unattended Phase 4 run, on branch `phase-4` (draft pull request #10). optbook is a learning and portfolio project by Lab Intelligence: **not deployed, no users, synthetic data only, every send adapter a mock, not legal advice.**

> **Note added 2026-12-07 (D-197).** This closeout was written on the Phase 4 branch before pull requests #9 to #13 merged. Three lines that `main` contradicted are corrected below and marked with this date: the design line, the Phase 4 row, and the confirm-link line under "Still the owner's". The counts are in the README's "What was checked" table.

## At a glance

- **Who it is for:** the four roles in PRD §2: a marketing ops admin, a campaign builder, the contact, and a privacy or legal reviewer. In this repository they are demo accounts and synthetic contacts.
- **What was decided:** one question ("may we send this message, of this purpose, on this channel, to this contact, at this time?") answered from an append-only ledger with every reason in a fixed order; nothing stored is read as a status. The calls are rows in `DECISIONS.md` (D-001 onward; this run D-164 to D-183).
- **What was left out:** real providers (permanently), deployment, a rule-set editor, a full accessibility audit. (Sign-up, PR #9, and row-level security enforcement in CI, D-142, were added after this was first written.)
- **The complete journey, in the demo:** an admin previews and commits an import and approves the held row; a member checks an audience at the demo time and reads why each contact is out; a person opens a preference link, saves, and unsubscribes from an old link; a reviewer explains a past moment as known and in hindsight and finds the overdue erasure. Each is one test in `e2e/users.spec.ts`.
- **Why someone comes back in week three:** a campaign builder checks every send before it goes; a reviewer answers "why did you message me?" for any past moment; the erasure queue shows what is overdue. In a demo, none of this has happened with real people.
- **Design:** optbook's own stylesheet, light and dark (`src/app/optbook.css`; D-189, D-190, pull request #12; corrected 2026-12-07, this line used to say "the template's plain pages"); statuses in words, never colour alone; one `h1` and one `main` per page (checked by `e2e/a11y.spec.ts`, not a full audit).

## What was built, by phase

| Phase | What | Where |
|---|---|---|
| 0 | Tree copy of saas-foundation v1.7.0, port 8400, billing removed | `main` |
| 1 | Pure engines under `src/lib/consent/`: ledger replay, decision, tokens, preferences, identity, erasure plan, import plan, audit; golden cases and an oracle | `main` |
| 2 | Eleven tables, migrations, services under `src/lib/optbook/`, mock adapters, erasure worker, import preview and commit | `main` (PR #6) |
| 3 | Public routes `/p`, `/u`, `/c`; admin pages; the "why" explainer; the eligibility checker; reports | `main` (PR #8) |
| 3b | Sign-up and confirmation exemption | `main` (PR #9) |
| 4 | Demo seed (`scripts/seed-optbook-demo.ts`), one browser path per PRD §2 role (`e2e/users.spec.ts`), the README and this closeout | `main` (PR #10; corrected 2026-12-07) |
| Design | Stylesheet and plain-language wording built to `DESIGN-BRIEF.md` (D-189, D-190) | `main` (PR #12; row added 2026-12-07) |

## What was checked and what was not

The README's "What was checked" table lists every count a command printed, with the command and where it ran, and its "What was not checked" list says what those counts do not show (PRD §10, D-131). In short: the tests show the code does what the specification says on synthetic data; they do not show the specification is right, complete or lawful.

## Exec brief

`optbook in Brief`: https://claude.ai/artifact/W3YjgW2uebM5Uqd3KfukfG (private until shared). Source `docs/optbook/brief/optbook-in-brief.html`; screenshots retaken by `BRIEF_SHOTS=1 npm run test:e2e -- e2e/brief-shots.spec.ts`. Numbers rerun 2026-12-07, and again 2026-12-14 after PRDs B to H (D-217).

## LinkedIn posts

Posts 195 (MarTech, confirm links), 196 (AI, placeholders found by walking the demo) and 205 (Scale, a send that ignored an opt-out saved while it waited; D-217) in the Lab Intelligence Ledger, https://claude.ai/artifact/Ai5xKScgT2sWtqXRQ1ZA8i (D-194). Not posted; posting is Shane's.

## Cost review

Nothing bills (D-195): no Vercel project, no Neon project, local Postgres only, no scheduled workflow, public repo, no LLM or provider key. The `vercel.json` cron is inert because nothing is deployed. Baseline: 0 billable resources.

## Still the owner's

- The Phase 3 defaults D-109 to D-121 and the review notes in D-131, in particular the confirm-link rule **[legal review]**: the owner decided a confirm link may not confirm an opt-in made after it was issued (D-147), a session judgment call extended that to one recorded after it (D-151), and `main` does both since PR #9; whether that is the right rule is still a question for a qualified person (corrected 2026-12-07).
- The two Phase 4 defaults (D-164 demo size, D-165 demo time) and the reading in D-167 (`NO_RULE_SET_IN_FORCE` shown at a second fixed time, because no shipped rule set can give it at the demo time).
- Row-level security: the `ci (enforce)` leg passes since PR #9 merged (D-156; `984 passed | 1 skipped` on #12). It shows the suite works under the policies, not that the policies are complete.
- Every sentence in `src/lib/optbook/words.ts` is first-draft copy (D-099).
- Anything marked **[legal review]** needs a qualified person before any real use.
