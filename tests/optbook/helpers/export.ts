// Builds a real org export through the template's own path (owner, fresh sign-in, requestExport, buildExport), as
// INV-34 does, and unpacks it with the system `unzip`.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { dbSystem as db } from '@/core/db/system';
import { buildExport, requestExport } from '@/core/tenancy/export';
import { exportTables } from '@/app/export-hooks';
import { actAs, addMember } from '../../helpers/org';

export function unpack(archive: Uint8Array): Record<string, string> {
  const file = join(mkdtempSync(join(tmpdir(), 'optbook-export-')), 'export.zip');
  writeFileSync(file, archive);
  execFileSync('unzip', ['-tq', file]);
  const names = execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' }).trim().split('\n');
  return Object.fromEntries(names.map((n) => [n, execFileSync('unzip', ['-p', file, n], { encoding: 'utf8' })]));
}

/** Requests and builds an export of `org` as a fresh owner; returns the stored archive and its files. */
export async function buildOrgExport(org: { id: string; slug: string }) {
  const owner = await addMember(org.id, 'owner', `owner-${randomUUID().slice(0, 8)}@acme.test`);
  const ctx = await actAs(owner.id, org.slug);
  const id = await requestExport(ctx);
  const status = await buildExport(ctx, id, exportTables);
  if (status !== 'ready') throw new Error(`export ${status}`);
  const row = await db.orgExport.findUniqueOrThrow({ where: { id } });
  return { id, archive: row.archive!, files: unpack(row.archive!) };
}
