import Papa from 'papaparse';

/** A parsed table: the first row as the header, and every other row. Rows can be ragged. */
export interface Table {
  header: readonly string[];
  rows: readonly (readonly string[])[];
  /** The widest row's cell count, header included: how many columns to draw. */
  columns: number;
}

/** The most columns a table may have for Prysmix to show it: each drawn row has a cell for every column. */
export const MAX_TABLE_COLUMNS = 512;
/** The most cells a table may hold in all, parsed. */
export const MAX_TABLE_CELLS = 8_000_000;

/** Why a table can't be shown: past MAX_TABLE_COLUMNS or MAX_TABLE_CELLS. */
export class TableTooLarge extends Error {
  constructor() {
    super('The table is too large to show.');
    this.name = 'TableTooLarge';
  }
}

/**
 * Parses CSV (comma) or TSV (tab) text, as spec/requirements/documents ("Tables") says: quoted
 * fields, with separators, doubled quotes and line breaks inside them, are one cell. The first row
 * is the header. Blank lines are skipped, but a record that is one quoted empty field ("") is a
 * row like any other. Every kind of line end reads alike (CRLF, LF, CR), so a stray CR never ends
 * up in a cell. Papa Parse is told the delimiter rather than left to guess it, so a file's first
 * lines can't change what a comma means. Throws TableTooLarge past MAX_TABLE_COLUMNS columns or
 * MAX_TABLE_CELLS cells, stopping the parse there.
 */
export function parseTable(text: string, extension: 'csv' | 'tsv'): Table {
  const source = text.replace(/\r\n?/g, '\n');
  const data: string[][] = [];
  let columns = 0;
  let cells = 0;
  /** Set by the step callback, which TypeScript can't see run. */
  const limit = { reached: false };
  let from = 0; // Where the record being parsed began in `source`.
  Papa.parse<string[]>(source, {
    delimiter: extension === 'tsv' ? '\t' : ',',
    newline: '\n',
    quoteChar: '"',
    escapeChar: '"',
    // Papa's skipEmptyLines would drop a quoted empty record too: blank lines are told apart below.
    skipEmptyLines: false,
    step: (results, parser) => {
      const row = results.data;
      const to = results.meta.cursor;
      // A record of one empty field is a blank line only if its text holds nothing at all.
      const blank = row.length === 1 && row[0] === '' && source.slice(from, to).trim() === '';
      from = to;
      if (blank) return;
      columns = Math.max(columns, row.length);
      cells += row.length;
      if (columns > MAX_TABLE_COLUMNS || cells > MAX_TABLE_CELLS) {
        limit.reached = true;
        parser.abort();
        return;
      }
      data.push(row);
    },
  });
  if (limit.reached) throw new TableTooLarge();
  return { header: data[0] ?? [], rows: data.slice(1), columns };
}
