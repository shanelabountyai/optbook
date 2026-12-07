// The closed list of optbook's public files and routes (work items 3.6 and 3.10, D-091). A plain module with no test
// in it, so the unit test and the Playwright spec import the same list: a new public file or route is either listed
// here (and so covered by e2e/consent-public.spec.ts) or tests/optbook/public-routes.test.ts fails.
import type { TokenScope } from '@/lib/consent/schema';

export const PUBLIC_FILES = [
  'src/app/(consent)/layout.tsx',
  'src/app/(consent)/not-found.tsx',
  'src/app/(consent)/p/[token]/page.tsx',
  'src/app/(consent)/p/[token]/save/route.ts',
  'src/app/(consent)/u/[token]/page.tsx',
  'src/app/(consent)/u/[token]/unsubscribe/route.ts',
  'src/app/(consent)/c/[token]/page.tsx',
  'src/app/(consent)/c/[token]/confirm/route.ts',
  'src/app/(consent)/j/[org]/page.tsx',
  'src/app/(consent)/j/[org]/submit/route.ts',
] as const;

export type PublicRoute = {
  file: (typeof PUBLIC_FILES)[number];
  method: 'GET' | 'POST';
  path: (token: string) => string;
  /** Token scopes this route acts on (valid tokens; an expired preferences or unsubscribe token also unsubscribes). */
  scopes: readonly TokenScope[];
  /** Whether a plain cross-site POST is refused (403) before the service runs. */
  sameOrigin: boolean;
};

export const PUBLIC_ROUTES: readonly PublicRoute[] = [
  { file: 'src/app/(consent)/p/[token]/page.tsx', method: 'GET', path: (t) => `/p/${t}`, scopes: ['preferences', 'unsubscribe'], sameOrigin: false },
  { file: 'src/app/(consent)/p/[token]/save/route.ts', method: 'POST', path: (t) => `/p/${t}/save`, scopes: ['preferences'], sameOrigin: true },
  { file: 'src/app/(consent)/u/[token]/page.tsx', method: 'GET', path: (t) => `/u/${t}`, scopes: ['preferences', 'unsubscribe'], sameOrigin: false },
  { file: 'src/app/(consent)/u/[token]/unsubscribe/route.ts', method: 'POST', path: (t) => `/u/${t}/unsubscribe`, scopes: ['preferences', 'unsubscribe'], sameOrigin: false },
  { file: 'src/app/(consent)/u/[token]/unsubscribe/route.ts', method: 'GET', path: (t) => `/u/${t}/unsubscribe`, scopes: ['preferences', 'unsubscribe'], sameOrigin: false },
  { file: 'src/app/(consent)/c/[token]/page.tsx', method: 'GET', path: (t) => `/c/${t}`, scopes: ['confirm'], sameOrigin: false },
  { file: 'src/app/(consent)/c/[token]/confirm/route.ts', method: 'POST', path: (t) => `/c/${t}/confirm`, scopes: ['confirm'], sameOrigin: true },
];

/** The sign-up routes (Phase 3b): keyed by org slug, not a token, so they are covered by their own e2e tests. */
export const SIGNUP_ROUTES = [
  { file: 'src/app/(consent)/j/[org]/page.tsx', method: 'GET', path: (slug: string) => `/j/${slug}` },
  { file: 'src/app/(consent)/j/[org]/submit/route.ts', method: 'POST', path: (slug: string) => `/j/${slug}/submit` },
] as const;
