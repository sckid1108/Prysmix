/** Reads spreadsheets (.xlsx, .xls and .ods) with SheetJS: each sheet's cells, as the text the file's own formats show. */
import { type CellObject, read, utils, type WorkBook, type WorkSheet } from '@e965/xlsx';

/** The most rows, columns and cells of a sheet that are shown: the rest is left out, and the sheet says so. */
export const MAX_SHEET_COLUMNS = 512;
export const MAX_SHEET_CELLS = 8_000_000;

/** A sheet to show: its rows from the first, each with its number, then its cells. */
export interface SheetTable {
  /** The columns' letters, after an empty heading over the rows' numbers. */
  header: string[];
  rows: string[][];
  columns: number;
  /** For each cell of the first `columns` of each row, 1 where it holds a number or a date. */
  numbers: Uint8Array;
  /** Whether part of the sheet was left out. */
  cut: boolean;
}

/** What the worker is asked: to open a workbook, then for one sheet at a time. */
export type ToWorkbook = { id: number } & ({ kind: 'open'; bytes: Uint8Array } | { kind: 'sheet'; index: number });
/** Its answer, with the number of what it was asked. */
export type FromWorkbook = { id: number } & (
  | { kind: 'opened'; names: string[]; active: number }
  | { kind: 'sheet'; table: SheetTable }
  | { kind: 'failed'; reason: 'damaged' | 'protected' }
);

/** Opens a workbook. Its formulas aren't worked out: a cell shows what the program that saved it last worked out. */
export function openWorkbook(bytes: Uint8Array): WorkBook {
  return read(bytes, { type: 'array', dense: true, cellFormula: false, cellHTML: false, cellText: true, cellDates: false, sheetStubs: false, bookVBA: false });
}

/** Whether a failure to open means the workbook has a password. */
export const isProtectedError = (err: unknown): boolean => err instanceof Error && /password|encrypt/i.test(err.message);

/** The sheets shown: those the workbook doesn't hide, in its order. None, if it hides every one. */
export function shownSheets(book: WorkBook, hidden: ReadonlySet<string> = new Set()): { names: string[]; active: number } {
  const names = book.SheetNames.filter((name, i) => !book.Workbook?.Sheets?.[i]?.Hidden && !hidden.has(name));
  const view = (book.Workbook as { WBView?: { activeTab?: number }[] } | undefined)?.WBView?.[0]?.activeTab ?? 0;
  return { names, active: Math.max(0, names.indexOf(book.SheetNames[view] ?? '')) };
}

/** The text a cell shows. The spaces around words are kept, as someone put them there; a number's only line up its digits. */
function textOf(cell: CellObject): string {
  if (cell.t === 's') return cell.w ?? String(cell.v ?? '');
  if (cell.w !== undefined) return cell.w.trim();
  if (cell.v === undefined) return '';
  if (typeof cell.v === 'boolean') return cell.v ? 'TRUE' : 'FALSE';
  return (cell.v instanceof Date ? cell.v.toISOString().slice(0, 10) : String(cell.v)).trim();
}

/** Whether a cell shows nothing, without working out what it shows. */
function isBlank(cell: CellObject | undefined): boolean {
  const shown = cell?.w ?? cell?.v;
  return shown === undefined || (typeof shown === 'string' && !/\S/.test(shown));
}

/**
 * A sheet's rows, up to the last cell with anything in it: a sheet may say that it is far larger. How much of it is
 * shown is settled before any of its rows is made, as a million rows as wide as their last cell would fill the memory.
 */
export function readSheet(sheet: WorkSheet | undefined): SheetTable {
  const data = (sheet as { '!data'?: (CellObject | undefined)[][] } | undefined)?.['!data'] ?? [];
  let lastRow = -1;
  let lastColumn = -1;
  data.forEach((row, r) => {
    let last = row.length - 1;
    // Only cells past the widest row so far can make the sheet wider: those before them only matter if there are none.
    while (last > lastColumn && isBlank(row[last])) last -= 1;
    if (last > lastColumn) lastColumn = last;
    else if (!row.some((cell) => !isBlank(cell))) return;
    lastRow = r;
  });
  const width = Math.min(lastColumn + 1, MAX_SHEET_COLUMNS);
  const height = Math.min(lastRow + 1, Math.floor(MAX_SHEET_CELLS / Math.max(1, width)));
  const columns = width + 1;
  const numbers = new Uint8Array(height * columns);
  const rows = Array.from({ length: height }, (_, r) => {
    const out = [String(r + 1)];
    data[r]?.slice(0, width).forEach((cell, c) => {
      if (!cell || isBlank(cell)) return;
      while (out.length < c + 1) out.push('');
      out.push(textOf(cell));
      if (cell.t === 'n' || cell.t === 'd') numbers[r * columns + c + 1] = 1;
    });
    return out;
  });
  return { header: ['', ...Array.from({ length: width }, (_, c) => utils.encode_col(c))], rows, columns, numbers, cut: width < lastColumn + 1 || height < lastRow + 1 };
}
