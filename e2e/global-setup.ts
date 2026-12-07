import { execSync } from 'node:child_process';

// Phase 4 (work item 4.2, D-175): seed the demo once before any spec, so e2e/users.spec.ts finds the optbook demo data
// and the specs that run `seed:demo:test` themselves find it already written (the seed's second run writes nothing).
// The seed prints its own counts; they appear in the Playwright log. Run as a child process, as the specs do (F-08).
export default function globalSetup() {
  execSync('npm run seed:demo:test', { stdio: 'inherit' });
}
