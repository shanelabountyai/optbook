import Link from 'next/link';
import { requireOrg } from '@/core/authz/guards';
import { can } from '@/core/authz/permissions';
import { ActionForm } from '@/core/ui/action-form';
import { CsvField } from '@/app/_optbook/csv-field';
import { OPTBOOK } from '@/lib/optbook/config';
import { importBatches } from '@/lib/optbook/views';
import { uploadImport } from './actions';

export const metadata = { title: 'Imports' };

const summaryText = (s: Record<string, number>) =>
  Object.entries(s)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${k} ${n}`)
    .join(', ') || 'no rows';

export default async function ImportsPage({ params }: { params: Promise<{ org: string }> }) {
  const ctx = await requireOrg((await params).org);
  const batches = await importBatches(ctx);
  const base = `/o/${ctx.slug}/imports`;
  const { max_file_bytes, max_rows } = OPTBOOK.importPolicy;
  return (
    <main>
      <h1>Imports</h1>
      <section aria-labelledby="batches-h">
        <h2 id="batches-h">Batches</h2>
        {batches.length ? (
          <div className="scroll" tabIndex={0} role="region" aria-label="Import batches"><table>
            <thead>
              <tr>
                <th scope="col">Batch</th>
                <th scope="col">Source</th>
                <th scope="col">Status</th>
                <th scope="col">Import time</th>
                <th scope="col">Rows by outcome</th>
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => (
                <tr key={b.id}>
                  <td>
                    <Link href={`${base}/${b.id}`}>{b.id}</Link>
                  </td>
                  <td>{b.sourceLabel}</td>
                  <td>{b.status}</td>
                  <td>{b.importTime}</td>
                  <td>{summaryText(b.summary)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : (
          <p>No imports yet.</p>
        )}
      </section>
      {can(ctx.role, 'org.update') && (
        <section aria-labelledby="upload-h">
          <h2 id="upload-h">Upload and preview</h2>
          <p>
            Synthetic data only. Previewing writes nothing to the ledger; you commit or discard the preview next. An import never turns a no into a yes: such rows are held for a person. Up to {max_file_bytes} bytes and {max_rows} rows (illustrative caps).
          </p>
          <ActionForm action={uploadImport.bind(null, ctx.slug)}>
            <CsvField maxBytes={max_file_bytes} />
            <p>
              <label htmlFor="u-source">Source label</label> <input id="u-source" name="sourceLabel" required />
            </p>
            <p>
              <label htmlFor="u-identifier">Address or number column</label> <input id="u-identifier" name="identifierColumn" required />
            </p>
            <p>
              <label htmlFor="u-ch-col">Channel column</label> <input id="u-ch-col" name="channelColumn" /> <label htmlFor="u-ch-const">or one channel for every row</label>{' '}
              <select id="u-ch-const" name="channelConstant" defaultValue="">
                <option value="">(use the column)</option>
                {OPTBOOK.config.catalog.channels.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </p>
            <p>
              <label htmlFor="u-pur-col">Purpose column</label> <input id="u-pur-col" name="purposeColumn" /> <label htmlFor="u-pur-const">or one purpose for every row</label>{' '}
              <select id="u-pur-const" name="purposeConstant" defaultValue="">
                <option value="">(use the column)</option>
                {Object.keys(OPTBOOK.config.catalog.purposes).map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </p>
            <p>
              <label htmlFor="u-status">Status column</label> <input id="u-status" name="statusColumn" required />
            </p>
            <p>
              <label htmlFor="u-date">Date column</label> <input id="u-date" name="dateColumn" required /> <label htmlFor="u-format">Date format</label>{' '}
              <select id="u-format" name="dateFormat">
                <option value="iso">ISO (YYYY-MM-DD or a full timestamp)</option>
                <option value="mdy">Month/day/year</option>
                <option value="dmy">Day/month/year</option>
              </select>
            </p>
            <p>
              <label htmlFor="u-confirm">Confirmation date column (optional)</label> <input id="u-confirm" name="confirmationColumn" />
            </p>
            <button type="submit">Preview</button>
          </ActionForm>
        </section>
      )}
    </main>
  );
}
