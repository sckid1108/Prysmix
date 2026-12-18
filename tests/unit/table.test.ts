import { describe, expect, it } from 'vitest';
import { MAX_TABLE_COLUMNS, parseTable, TableTooLarge } from '../../src/frontend/documents/table';
import { decodeText } from '../../src/shared/text';

describe('parseTable', () => {
  it('takes the first row as the header and the rest as rows', () => {
    expect(parseTable('Part ID,Qty\nBC-104,4\nBR-050,8\n', 'csv')).toEqual({
      header: ['Part ID', 'Qty'],
      rows: [['BC-104', '4'], ['BR-050', '8']],
      columns: 2,
    });
  });

  it('splits a TSV on tabs only, so commas stay in the cell', () => {
    const table = parseTable('Part\tNote\nBC-104\tSpacer, inner\n', 'tsv');
    expect(table.header).toEqual(['Part', 'Note']);
    expect(table.rows).toEqual([['BC-104', 'Spacer, inner']]);
  });

  it('splits a CSV on commas only, so tabs stay in the cell', () => {
    expect(parseTable('a,b\tc\n', 'csv').header).toEqual(['a', 'b\tc']);
  });

  it('reads a quoted field with a separator, a doubled quote and a line break in it as one cell', () => {
    const table = parseTable('Part,Note\nBC-104,"Cover, ""bearing"",\nseated"\nBR-050,ok\n', 'csv');
    expect(table.rows).toEqual([['BC-104', 'Cover, "bearing",\nseated'], ['BR-050', 'ok']]);
    // The same in a TSV: the tab inside the quotes is not a separator.
    expect(parseTable('a\tb\n"x\ty\nz"\t2\n', 'tsv').rows).toEqual([['x\ty\nz', '2']]);
  });

  it('keeps empty cells, in the middle and at the ends of a row', () => {
    expect(parseTable('a,b,c\n,x,\n', 'csv').rows).toEqual([['', 'x', '']]);
  });

  it('reads CRLF, LF and CR line ends alike, with no stray CR in a cell', () => {
    for (const end of ['\r\n', '\n', '\r']) {
      const table = parseTable(['a,b', '1,2', '3,4'].join(end) + end, 'csv');
      expect(table.header, JSON.stringify(end)).toEqual(['a', 'b']);
      expect(table.rows, JSON.stringify(end)).toEqual([['1', '2'], ['3', '4']]);
    }
  });

  it('reads a file that mixes line ends', () => {
    expect(parseTable('a,b\r\n1,2\n3,4\r5,6', 'csv').rows).toEqual([['1', '2'], ['3', '4'], ['5', '6']]);
  });

  it('skips blank lines, and a last line with no line end still counts', () => {
    expect(parseTable('a,b\n\n1,2\n\n\n3,4', 'csv').rows).toEqual([['1', '2'], ['3', '4']]);
  });

  it('counts the widest row, header included, as the columns, and leaves ragged rows as they are', () => {
    const table = parseTable('a,b\n1\n1,2,3,4\n', 'csv');
    expect(table.columns).toBe(4);
    expect(table.rows).toEqual([['1'], ['1', '2', '3', '4']]);
    expect(parseTable('a,b,c\n1\n', 'csv').columns).toBe(3);
  });

  it('shows a file with a header and no rows, and an empty file as an empty table', () => {
    expect(parseTable('a,b\n', 'csv')).toEqual({ header: ['a', 'b'], rows: [], columns: 2 });
    expect(parseTable('', 'csv')).toEqual({ header: [], rows: [], columns: 0 });
    expect(parseTable('\n\n', 'csv')).toEqual({ header: [], rows: [], columns: 0 });
  });

  it('keeps a record of one quoted empty field, in order, where a blank line is skipped', () => {
    expect(parseTable('Name\n""\n""\nMary\n', 'csv').rows).toEqual([[''], [''], ['Mary']]);
    expect(parseTable('Name\n\n""\n\nMary\n\n', 'csv').rows).toEqual([[''], ['Mary']]);
    // A quoted line break is still one cell, not a blank line.
    expect(parseTable('Name\n"a\n\nb"\nMary', 'csv').rows).toEqual([['a\n\nb'], ['Mary']]);
  });

  it(`throws TableTooLarge past ${String(MAX_TABLE_COLUMNS)} columns, even in one row far down the file`, () => {
    const narrow = Array.from({ length: 1000 }, (_, i) => String(i)).join('\n');
    const wide = Array.from({ length: MAX_TABLE_COLUMNS + 1 }, () => 'x').join(',');
    expect(() => parseTable(`a\n${narrow}\n${wide}\n`, 'csv')).toThrow(TableTooLarge);
    expect(parseTable(`a\n${narrow}\n${wide.slice(2)}\n`, 'csv').columns).toBe(MAX_TABLE_COLUMNS);
  });

  it('does not take a row of empty fields for a blank line', () => {
    expect(parseTable('a,b\n,\n', 'csv').rows).toEqual([['', '']]);
  });

  it('keeps leading and trailing spaces, and a quote in the middle of an unquoted field', () => {
    expect(parseTable('a,b\n a ,5" pipe\n', 'csv').rows).toEqual([[' a ', '5" pipe']]);
  });

  it('reads the byte-order mark away (decodeText drops it), so the first header is clean', () => {
    const bytes = Uint8Array.of(0xef, 0xbb, 0xbf, ...new TextEncoder().encode('Part,Qty\nBC-104,4\n'));
    const text = decodeText(bytes) ?? '';
    expect(parseTable(text, 'csv').header).toEqual(['Part', 'Qty']);
  });

  it('shows a quote left open as one last cell, rather than failing', () => {
    const table = parseTable('a,b\n1,"never closed\n2,3\n', 'csv');
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0]?.[0]).toBe('1');
    expect(table.rows[0]?.[1]).toContain('never closed');
  });

  it('parses 100,000 rows', () => {
    const lines = Array.from({ length: 100_000 }, (_, i) => `${String(i + 1)},row ${String(i + 1)}`);
    const table = parseTable(['n,label', ...lines].join('\n'), 'csv');
    expect(table.rows).toHaveLength(100_000);
    expect(table.rows[99_999]).toEqual(['100000', 'row 100000']);
  });
});
