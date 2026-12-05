// The 3.8 admin actions for tests/optbook/admin-roles.test.ts (filled in by work item 3.8).
type Act = (slug: string, input: unknown) => Promise<unknown>;
export const MEMBER_REFUSED_EXTRA = (refs: Record<string, string>): [string, Act, unknown][] => (refs ? [] : []);
