// Names of laws, regulators and carrier rules that optbook copy must never cite as the source of a behaviour
// (CLAUDE.md honesty rule 6). A guard against copy drift in the words table and the new pages (work items 3.2, 3.9),
// not a complete list. Plain module, shared by tests.
export const BANNED_WORDS: readonly RegExp[] = [
  /\bGDPR\b/i,
  /\bCCPA\b/i,
  /\bCPRA\b/i,
  /CAN-?SPAM/i,
  /\bCASL\b/i,
  /\bTCPA\b/i,
  /\bPECR\b/i,
  /\bePrivacy\b/i,
  /\bHIPAA\b/i,
  /\bFTC\b/,
  /\bFCC\b/,
  /\bICO\b/,
  /\bCTIA\b/,
  /\b10DLC\b/i,
  /\bstatute\b/i,
  /\bregulator\b/i,
  /\bregulation\b/i,
  /\bcompliant\b/i,
  /\blawful under\b/i,
];
