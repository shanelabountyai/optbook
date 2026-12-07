# optbook design brief (D-188)

Status: **approved 2026-12-07 (D-189, D-190) and built.** The app's own sentences and markup win where the mockups differ. Mockups: [mockups/index.html](mockups/index.html). Their names, times and counts are illustrative. Private artifact copy: https://claude.ai/artifact/GDZNJVJvZv6iPCU1w3aYCJ

## Who and what
- **The person with a link** (phone, no login): change or stop messages in one pass.
- **Marketing ops, campaign builder, privacy reviewer** (desktop): "may we send, and why?"
- **A non-engineer watching the demo:** can read an answer without knowing the schema.

## Direction
A record book: cool white paper, ink, thin rules, one ink-blue for actions. The answer (Allowed, Denied) is the largest thing on a page; codes and ids are small and secondary, never removed.

**The one distinctive element:** the ledger timeline shows both times for each event, and a labelled line separates what was known at the asked time from what was recorded after it.

| Token | Light | Dark | Use |
|---|---|---|---|
| paper | `#fbfcfd` | `#121820` | background |
| ink | `#1b2430` | `#e4e9f0` | text |
| quiet | `#556272` | `#9daaba` | secondary text |
| rule | `#cfd7e1` | `#2e3946` | borders |
| action | `#1f4e8c` | `#8ab4ee` | links, buttons, focus |
| yes / no / wait | `#1c6b43` `#9b2c2c` `#855600` | `#6fcf97` `#f09595` `#e5b45a` | always beside a word |

Type: system fonts only (no download, no dependency). Charter/Cambria serif for headings and answer sentences; system sans for controls and tables; tabular numerals.

## Build rules
- One hand-written stylesheet imported by `src/app/layout.tsx`. No CSS framework, no new dependency.
- Template-owned paths untouched (`foundation:drift`). Template pages (sign-in, settings) get the element styles only.
- Statuses in words, never colour alone. Scope block verbatim on public pages. Visible focus; 400px wide without sideways page scroll.
- Headings, labels and button text that e2e asserts stay as they are. Wording in `words.ts` is not changed; new plain labels are in `plain-words.ts` (D-190).
- The route handlers' small HTML pages (`htmlPage`) get the same styles inline.
- Rerun e2e and a11y; re-walk `docs/DEMO.md`.

## Screens
| Screen | Change |
|---|---|
| Preference page | one block per channel, large touch targets, global unsubscribe set apart |
| Eligibility check | form in a row; three outcome counts; reason in words first, code under it |
| Contact | answer first; timeline with the known-at line; admin forms folded into `<details>` |
| Erasure queue | one block per request; OVERDUE / AT RISK as worded tags |
| Import preview | summary counts double as the filter; held rows marked and resolved in place |
| All other pages | base styles only |

## Questions for the owner
1. **Names instead of ids** in the checker, erasure queue and timeline links. The mockups show names. It needs the view services to return `displayName`: a small non-visual change plus tests. Recommended: yes.
2. **Dark theme** (follows the system setting). Recommended: yes, tokens only; the axe pass checks light only, and that would be stated.
