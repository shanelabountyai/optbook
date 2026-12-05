// Work item 2.12, PRD AC-d5 (exit criterion 5): the mocks lint passes on the tree and each rule can fail, reported
// with its file and line.
import { describe, expect, it } from 'vitest';
import { run, scanPackage, scanSource } from '../../scripts/optbook-lint';

describe('2.12 mocks:lint', () => {
  it('the tree is clean', () => {
    const r = run();
    expect(r.findings).toEqual([]);
    expect(r.files).toBeGreaterThan(15);
  });

  it('(a) a provider dependency in package.json is reported', () => {
    expect(scanPackage({ dependencies: { zod: '1', twilio: '5' }, devDependencies: { '@sendgrid/mail': '8' } })).toEqual([
      { file: 'package.json', line: 0, rule: 'a', text: 'provider dependency twilio' },
      { file: 'package.json', line: 0, rule: 'a', text: 'provider dependency @sendgrid/mail' },
    ]);
  });

  it('(b) a provider import, a fetch( call and a notifications import are each reported with file and line', () => {
    const src = ["import { z } from 'zod';", "import twilio from 'twilio';", 'const r = await fetch(url);', "import { drainOutbox } from '@/modules/notifications/outbox';", "import { sendEmail } from '@/core/email/transport';"].join('\n');
    expect(scanSource('src/lib/optbook/x.ts', src, false).map((f) => [f.file, f.line, f.rule])).toEqual([
      ['src/lib/optbook/x.ts', 2, 'b'],
      ['src/lib/optbook/x.ts', 4, 'b'],
      ['src/lib/optbook/x.ts', 5, 'b'],
      ['src/lib/optbook/x.ts', 3, 'b'],
    ]);
  });

  it('(c) an adapter importing anything but relative paths, @/core/db/rls and types is reported', () => {
    const src = ["import type { Tx } from '@/core/db/rls';", "import { withOrg } from '@/core/db/rls';", "import { x } from './y';", "import { db } from '@/core/db';", "import type { Q } from '@/lib/z';"].join('\n');
    expect(scanSource('src/lib/optbook/adapters/a.ts', src, true).map((f) => [f.line, f.rule, f.text])).toEqual([[4, 'c', 'adapter imports @/core/db']]);
  });
});

describe('2.12 the template module marker in clone-owned src/app files (D-084)', () => {
  it('a // notifications line is the template module wiring and is skipped only when asked; an unmarked one is reported', () => {
    const src = "import { drainOutbox } from '@/modules/notifications/outbox'; // notifications\nimport { x } from '@/modules/notifications/outbox';";
    expect(scanSource('src/app/cron-jobs.ts', src, false, { moduleMarkers: true }).map((f) => f.line)).toEqual([2]);
    expect(scanSource('src/lib/optbook/x.ts', src, false).map((f) => f.line)).toEqual([1, 2]);
  });
});

describe('2.12 relative imports are judged by where they land (D-084)', () => {
  it('an adapter reaching ../../../core/db or a notifications module by a relative path is reported', () => {
    const src = ["import { db } from '../../../core/db';", "import { drainOutbox } from '../../../modules/notifications/outbox';", "import { toEpoch } from '../../consent/time';", "import { x } from './mock-email';"].join('\n');
    expect(scanSource('src/lib/optbook/adapters/a.ts', src, true).map((f) => [f.line, f.rule])).toEqual([
      [1, 'c'],
      [2, 'b'],
      [2, 'c'],
    ]);
  });
});
