// The scope-honesty block, exactly as README.md carries it (CLAUDE.md; tests/optbook/public-routes.test.ts compares
// the two). `**` marks bold. Every public page shows it.
export const SCOPE_BLOCK =
  '**optbook is a learning and portfolio project. It is not deployed and has no users.** Every contact, address, phone number, consent record and send in it is synthetic. It never sends a real email or SMS: the send adapters are mocks that write to a table. **optbook is not legal advice.** Its rule sets have invented names and illustrative values and must not be relied on as describing any law, regulation or carrier policy. Passing its tests says nothing about compliance with anything. Anything marked **[legal review]** is a rule a real deployment would need a qualified person to decide. Built by Lab Intelligence as a build-log project.';

/** The block as plain text (what a reader sees). */
export const SCOPE_TEXT = SCOPE_BLOCK.replace(/\*\*/g, '');
