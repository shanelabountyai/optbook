import type { NextConfig } from 'next';

// INV-15: on every response. HSTS is inert over http (localhost) and enforced in production.
const securityHeaders = [
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

// The share-page header set, for /s/ and for optbook's public consent pages (D-091): the token in the URL must never
// leave in a Referer header, be indexed or be cached.
const tokenPageHeaders = [
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
  { key: 'Cache-Control', value: 'private, no-store, max-age=0' },
];

const config: NextConfig = {
  // The generated Prisma client and the pg driver stay on the server.
  serverExternalPackages: ['@prisma/client', 'pg'],
  poweredByHeader: false,
  // Set explicitly (D-107, D-098): optbook's import upload is a server action carrying the file as text, and
  // config/optbook/import-policy.json's max_file_bytes sits below this limit with room for the form's overhead.
  experimental: { serverActions: { bodySizeLimit: '1mb' } },
  headers: async () => [
    { source: '/:path*', headers: securityHeaders },
    // Share pages (spec §7c). Listed last, so its Referrer-Policy overrides the global one:
    // the token in the URL must never leave in a Referer header.
    { source: '/s/:path*', headers: tokenPageHeaders },
    // optbook's public routes (work item 3.6): preferences, one-click unsubscribe, confirm, sign-up. Listed after the global block.
    { source: '/p/:path*', headers: tokenPageHeaders },
    { source: '/u/:path*', headers: tokenPageHeaders },
    { source: '/c/:path*', headers: tokenPageHeaders },
    { source: '/j/:path*', headers: tokenPageHeaders }, // public sign-up (Phase 3b)
  ],
};

export default config;
