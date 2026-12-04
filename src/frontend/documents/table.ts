import Papa from 'papaparse';

/** A parsed table: the first row as the header, and every other row. Rows can be ragged. */
export interface Table {
  header: readonly string[];
  rows: readonly (readonly string[])[];
  /** The widest row's cell count, header included: how many columns to draw. */
  columns: number;
}

/**
 * Parses CSV (comma) or TSV (tab) text, as spec/requirements/documents ("Tables") says: quoted
 * fields, with separators, doubled quotes and line breaks inside them, are one cell. The first row
 * is the header. Blank lines are skipped, and every kind of line end reads alike (CRLF, LF, CR),
 * so a stray CR never ends up in a cell. Papa Parse is told the delimiter rather than left to guess
 * it, so a file's first lines can't change what a comma means.
 */
export function parseTable(text: string, extension: 'csv' | 'tsv'): Table {
  const { data } = Papa.parse<string[]>(text.replace(/\r\n?/g, '\n'), {
    delimiter: extension === 'tsv' ? '\t' : ',',
    newline: '\n',
    quoteChar: '"',
    escapeChar: '"',
    skipEmptyLines: true,
  });
  let columns = 0;
  for (const row of data) columns = Math.max(columns, row.length);
  return { header: data[0] ?? [], rows: data.slice(1), columns };
}
