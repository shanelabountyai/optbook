'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { orgAudit } from '@/lib/optbook/ledger';
import { orgAction } from '@/core/authz/action';
import { parseCsv, type ImportMapping } from '@/lib/consent/import';
import { SOURCE_SLUG } from '@/lib/consent/schema';
import { nowTs } from '@/lib/optbook/clock';
import { OPTBOOK } from '@/lib/optbook/config';
import { previewImport } from '@/lib/optbook/import';

// Upload and preview (work item 3.8, PRD §5e, D-098). The file arrives as a text field (read in the browser, or
// pasted), is capped by size and rows before anything is planned, and is previewed: nothing reaches the ledger here.
const text = (max: number) => z.string().trim().max(max);

export const uploadImport = orgAction(
  'org.update',
  z.object({
    csv: z.string().max(OPTBOOK.importPolicy.max_file_bytes * 4), // characters; the byte cap is checked below
    sourceLabel: text(80).min(1, 'Name the source of this file.').regex(SOURCE_SLUG, 'Name the source in lowercase letters, digits and underscores, starting with a letter, for example crm_import.'),
    identifierColumn: text(80).min(1, 'Name the column with the address or number.'),
    channelColumn: text(80).optional(),
    channelConstant: text(20).optional(),
    purposeColumn: text(80).optional(),
    purposeConstant: text(40).optional(),
    statusColumn: text(80).min(1, 'Name the status column.'),
    dateColumn: text(80).min(1, 'Name the date column.'),
    confirmationColumn: text(80).optional(),
    dateFormat: z.enum(['iso', 'mdy', 'dmy']),
  }),
  async (ctx, i) => {
    if (Buffer.byteLength(i.csv, 'utf8') > OPTBOOK.importPolicy.max_file_bytes) return { error: `FILE_TOO_LARGE: the file is over ${OPTBOOK.importPolicy.max_file_bytes} bytes. Split it and import each part.` };
    const parsed = parseCsv(i.csv);
    if (parsed.ok && parsed.rows.length > OPTBOOK.importPolicy.max_rows) return { error: `TOO_MANY_ROWS: the file has more than ${OPTBOOK.importPolicy.max_rows} rows. Split it and import each part.` };
    const source = (column?: string, constant?: string) => (constant ? { constant } : column ? { column } : null);
    const channel = source(i.channelColumn, i.channelConstant);
    const purpose = source(i.purposeColumn, i.purposeConstant);
    if (!channel || !purpose) return { error: 'Give the channel and the purpose, each as a column or as one value for every row.' };
    const mapping: ImportMapping = {
      identifier: i.identifierColumn,
      channel,
      purpose,
      status: i.statusColumn,
      date: i.dateColumn,
      ...(i.confirmationColumn ? { confirmation_date: i.confirmationColumn } : {}),
      date_format: i.dateFormat,
      source_label: i.sourceLabel,
    };
    const r = await previewImport(ctx, { csv: i.csv, mapping, userId: ctx.userId }, nowTs());
    if (!r.ok) return { error: `The file could not be planned: ${r.error}${r.row ? ` (row ${r.row})` : ''}.` };
    await orgAudit(ctx, 'optbook.import.previewed', { targetType: 'importBatch', targetId: r.batchId, data: { rows: r.rows } });
    redirect(`/o/${ctx.slug}/imports/${r.batchId}`);
  },
);
