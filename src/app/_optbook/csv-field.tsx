'use client';
import { useState } from 'react';

/**
 * The import file as a text field (D-107): a file chosen here is read in the browser into the textarea, or the CSV is
 * pasted. The server action receives text, never a File, and caps it by bytes and rows before previewing (D-098).
 */
export function CsvField({ maxBytes }: { maxBytes: number }) {
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  return (
    <>
      <p>
        <label htmlFor="csv-file">Choose a CSV file</label>{' '}
        <input
          id="csv-file"
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const f = e.currentTarget.files?.[0];
            if (!f) return;
            if (f.size > maxBytes) {
              setNote(`That file is over ${maxBytes} bytes. Split it and import each part.`);
              return;
            }
            setNote(null);
            setText(await f.text());
          }}
        />
      </p>
      {note && <p role="alert">{note}</p>}
      <p>
        <label htmlFor="csv-text">Or paste the CSV</label>
        <br />
        <textarea id="csv-text" name="csv" rows={8} cols={80} value={text} onChange={(e) => setText(e.currentTarget.value)} required />
      </p>
    </>
  );
}
