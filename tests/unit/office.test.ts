import { readFileSync } from 'node:fs';
import { utils, write } from '@e965/xlsx';
import { describe, expect, it } from 'vitest';
import type { FileSource } from '../../src/shared/bridge';
import { topNames } from '../../src/frontend/office/compound';
import { MAX_OFFICE_BYTES, MAX_PART_BYTES, readOfficeFile } from '../../src/frontend/office/file';
import { hiddenNames, odsSheets } from '../../src/frontend/office/ods-sheets';
import { isProtectedError, MAX_SHEET_CELLS, MAX_SHEET_COLUMNS, openWorkbook, readSheet, shownSheets } from '../../src/frontend/office/workbook';
import { zip } from './zip-build';

const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(new URL(`../fixtures/office/${name}`, import.meta.url)));
const source = (bytes: Uint8Array, size = bytes.length): FileSource => ({ size, read: (offset, length) => Promise.resolve(bytes.slice(offset, offset + length)) });
const read = (bytes: Uint8Array, size?: number) => readOfficeFile('a', new AbortController().signal, () => Promise.resolve(source(bytes, size)));

describe('readOfficeFile', () => {
  it('says what holds the file, and what is in it', async () => {
    for (const [name, kind] of [['docx', 'word'], ['docm', 'word'], ['dotx', 'word'], ['dotm', 'word'], ['xlsx', 'excel'], ['pptx', 'powerpoint'], ['odt', 'odf-text'], ['ods', 'odf-spreadsheet']] as const) {
      expect(await read(fixture(`sample.${name}`)), name).toMatchObject({ container: 'zip', kind });
    }
    expect(await read(fixture('sample.xls'))).toMatchObject({ container: 'compound', kind: null });
    expect(await read(fixture('sample.rtf'))).toMatchObject({ container: 'other', kind: null });
  });

  it('takes an OpenDocument file for what its body is, and for nothing if its type says another', async () => {
    const odf = (body: string, type?: string) => zip([...(type ? [{ name: 'mimetype', data: type, stored: true }] : []), { name: 'content.xml', data: `<o:document-content xmlns:o="x"><o:body><o:${body}/></o:body></o:document-content>` }]);
    expect((await read(odf('text'))).kind).toBe('odf-text');
    expect((await read(odf('spreadsheet', 'application/vnd.oasis.opendocument.spreadsheet-template'))).kind).toBe('odf-spreadsheet');
    expect((await read(odf('spreadsheet', 'application/vnd.oasis.opendocument.text'))).kind).toBeNull();
    expect((await read(odf('drawing'))).kind).toBeNull();
    expect((await read(zip([{ name: 'a.txt', data: 'a' }]))).kind).toBeNull();
  });

  it('knows a workbook whose parts are named in small letters, with the slashes of Windows', async () => {
    const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml';
    expect((await read(zip([{ name: '[content_types].xml', data: `<Types><Override PartName="/xl/workbook.xml" ContentType="${type}"/></Types>` }, { name: 'xl\\workbook.xml', data: '<workbook/>' }]))).kind).toBe('excel');
  });

  it('refuses a file with a part that is not as it was packed, before anything in it is shown, but not for a picture', async () => {
    // One digit of a stored part: the same length, and still a number.
    const book = (cell: string): Uint8Array => {
      const bytes = new Uint8Array(write({ SheetNames: ['S'], Sheets: { S: utils.aoa_to_sheet([[91_573]]) } }, { type: 'array', bookType: 'xlsx', compression: false }) as ArrayBuffer);
      bytes.set(new TextEncoder().encode(cell), new TextDecoder('latin1').decode(bytes).indexOf('91573'));
      return bytes;
    };
    expect(readSheet(openWorkbook((await read(book('91573'))).bytes).Sheets.S).rows).toEqual([['1', '91573']]);
    expect(readSheet(openWorkbook(book('11573')).Sheets.S).rows).toEqual([['1', '11573']]);
    await expect(read(book('11573'))).rejects.toMatchObject({ reason: 'damaged' });
    await expect(read(zip([{ name: 'word/document.xml', data: 'text', claimedCrc: 1 }]))).rejects.toMatchObject({ reason: 'damaged' });
    expect((await read(zip([{ name: 'word/media/image1.png', data: 'x', claimedCrc: 1 }]))).container).toBe('zip');
  });

  it('takes the name of an encrypted file\'s stream for a password only where it is one', async () => {
    const book = { SheetNames: ['S'], Sheets: { S: utils.aoa_to_sheet([['EncryptedPackage 漢']]) } };
    const file = await read(new Uint8Array(write(book, { type: 'array', bookType: 'biff8' }) as ArrayBuffer));
    expect(file.container).toBe('compound');
    expect(readSheet(openWorkbook(file.bytes).Sheets.S).rows).toEqual([['1', 'EncryptedPackage 漢']]);
    expect(topNames(fixture('protected.docx')).has('EncryptedPackage')).toBe(true);
    expect(topNames(fixture('sample.xls')).has('Workbook')).toBe(true);
  });

  it('looks into a compound file that is cut short, or whose sectors go round in circles, without end', () => {
    const whole = fixture('protected.docx');
    for (const length of [8, 600, 5000]) expect(() => topNames(whole.slice(0, length))).not.toThrow();
    const circle = whole.slice();
    const view = new DataView(circle.buffer);
    const directory = view.getUint32(48, true);
    view.setUint32((view.getUint32(76, true) + 1) * 512 + directory * 4, directory, true);
    expect(() => topNames(circle)).not.toThrow();
  });

  it.each(['protected.docx', 'protected.xlsx', 'protected.pptx', 'protected.odt'])('knows that %s has a password', async (name) => {
    await expect(read(fixture(name))).rejects.toMatchObject({ reason: 'protected' });
  });

  it('refuses a file too large, or that would unpack to too much, before it is read', async () => {
    await expect(read(new Uint8Array(10), MAX_OFFICE_BYTES + 1)).rejects.toMatchObject({ reason: 'too-large' });
    await expect(read(zip([{ name: 'word/document.xml', data: 'x', claimedSize: MAX_PART_BYTES + 1 }]))).rejects.toMatchObject({ reason: 'too-large' });
    await expect(read(zip(Array.from({ length: 6 }, (_, i) => ({ name: `word/media/${String(i)}.png`, data: 'x', claimedSize: MAX_PART_BYTES })))))
      .rejects.toMatchObject({ reason: 'too-large' });
    expect((await read(zip([{ name: 'word/media/film.mp4', data: 'x', claimedSize: MAX_PART_BYTES + 1 }]))).container).toBe('zip');
  });

  it('refuses a ZIP with an encrypted part, and one that is cut short', async () => {
    await expect(read(zip([{ name: 'a', data: 'x', flags: 1 }]))).rejects.toMatchObject({ reason: 'protected' });
    await expect(read(fixture('sample.docx').slice(0, 5000))).rejects.toMatchObject({ reason: 'damaged' });
  });

  it('says that a file is gone, and stops when it is overtaken', async () => {
    const gone = Object.assign(new Error('not-found'), { code: 'not-found' });
    await expect(readOfficeFile('a', new AbortController().signal, () => Promise.reject(gone))).rejects.toMatchObject({ name: 'ViewerError' });
    const stop = new AbortController();
    stop.abort(new Error('overtaken'));
    await expect(readOfficeFile('a', stop.signal, () => Promise.resolve(source(fixture('sample.rtf'))))).rejects.toThrow('overtaken');
  });
});

describe('workbooks', () => {
  it('a password on an .xls is known by the reader', () => {
    expect(() => openWorkbook(fixture('protected.xls'))).toThrow();
    try { openWorkbook(fixture('protected.xls')); } catch (err) { expect(isProtectedError(err)).toBe(true); }
    expect(isProtectedError(new Error('Bad compressed size'))).toBe(false);
  });

  it.each(['sample.xlsx', 'sample.xls'])('%s hides the sheet it hides', (name) => {
    expect(shownSheets(openWorkbook(fixture(name))).names).toEqual(['Budget', 'Readings']);
  });

  const URN = 'urn:oasis:names:tc:opendocument:xmlns:';
  /** A content.xml with these styles and sheets. */
  const content = (styles: string, sheets: string): string => (
    `<?xml version="1.0"?><!-- <table:table> --><office:document-content xmlns:office="${URN}office:1.0" xmlns:style="${URN}style:1.0" xmlns:table="${URN}table:1.0">`
    + `<office:automatic-styles>${styles}</office:automatic-styles><office:body><office:spreadsheet>${sheets}</office:spreadsheet></office:body></office:document-content>`);
  const hiddenOf = (xml: string, common: string | null = null): string[] => odsSheets(xml, common).filter(({ hidden }) => hidden).map(({ name }) => name);

  it('finds the sheets an .ods hides, whatever is in their names', () => {
    expect(hiddenOf(content('<style:style style:name="ta1" style:family="table" style:master-page-name="x"><style:table-properties table:display="true"/></style:style>'
      + '<style:style style:name="ta2" style:family="table"><style:table-properties table:display="false" style:writing-mode="lr-tb"/></style:style>',
    '<table:table table:name="Shown" table:style-name="ta1"></table:table><table:table table:name="R&amp;D &lt;old&gt; &#x20AC;" table:style-name="ta2"></table:table>'))).toEqual(['R&D <old> €']);
  });

  it('finds them however the XML is written', () => {
    const style = (properties: string): string => `<style:style style:family='table'\n style:name = 'h'>${properties}</style:style>`;
    const sheets = '<table:table table:style-name="h" table:name="Secret"/><table:table table:name="Shown"/>';
    for (const properties of ["<style:table-properties table:display='false'/>", '<style:table-properties a=">" table:display = "false" ></style:table-properties>', '<!-- x --><style:other/><style:table-properties table:display="false"/>']) {
      expect(hiddenOf(content(style(properties), sheets)), properties).toEqual(['Secret']);
    }
    // Under other prefixes, one declared where it is used, and with a table in a cell, which is no sheet.
    expect(odsSheets(`<document-content xmlns="${URN}office:1.0" xmlns:s="${URN}style:1.0"><automatic-styles><s:style s:name="h" s:family="table"><s:table-properties xmlns:t="${URN}table:1.0" t:display="false"/></s:style></automatic-styles>`
      + `<body><spreadsheet><q:table xmlns:q="${URN}table:1.0" q:style-name="h" q:name="Secret"><q:table q:name="Inner"/></q:table></spreadsheet></body></document-content>`, null)).toEqual([{ name: 'Secret', hidden: true }]);
    // A style may leave it to the one it is based on, which is with the common ones.
    const based = content('<style:style style:name="a" style:family="table" style:parent-style-name="b"/>', '<table:table table:style-name="a" table:name="Secret"/>');
    const common = content('', '').replace('<office:automatic-styles>', '<office:styles><style:style style:name="b" style:family="table"><style:table-properties table:display="false"/></style:style></office:styles><office:automatic-styles>');
    expect(hiddenOf(based, common)).toEqual(['Secret']);
    expect(hiddenOf(based)).toEqual([]);
  });

  it('gives up where what an .ods hides cannot be read, or told', () => {
    for (const broken of ['', '<a>', '</a>', '<a b="></a>', content('', '').slice(0, -30)]) expect(() => odsSheets(broken, null), broken).toThrow();
    expect(() => odsSheets(content('', ''), '<a>')).toThrow();
    const sheets = [{ name: 'A', hidden: false }, { name: 'B', hidden: true }];
    expect([...hiddenNames(['A', 'B (2)'], sheets)]).toEqual(['B (2)']);
    expect([...hiddenNames(['A', 'B', 'C'], sheets)]).toEqual(['B']);
    expect(() => hiddenNames(['A', 'x', 'C'], sheets)).toThrow();
  });

  it('shows no sheet of a workbook that hides them all', () => {
    const book = openWorkbook(fixture('sample.xlsx'));
    expect(shownSheets(book, new Set(book.SheetNames))).toEqual({ names: [], active: 0 });
  });

  it('gives a sheet its letters, numbers and texts, up to its last cell with anything in it', () => {
    const sheet = utils.aoa_to_sheet([['a', 1.5, true], [], [null, '  ', 'z']], { dense: true });
    sheet['!ref'] = 'A1:XFD1048576';
    const table = readSheet(sheet);
    expect(table.header).toEqual(['', 'A', 'B', 'C']);
    expect(table.rows).toEqual([['1', 'a', '1.5', 'TRUE'], ['2'], ['3', '', '', 'z']]);
    expect([...table.numbers]).toEqual([0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(table.cut).toBe(false);
  });

  it('cuts a sheet with too many columns, and says so', () => {
    const wide = utils.aoa_to_sheet([Array.from({ length: MAX_SHEET_COLUMNS + 1 }, (_, i) => i)], { dense: true });
    const table = readSheet(wide);
    expect(table.columns).toBe(MAX_SHEET_COLUMNS + 1);
    expect(table.rows[0]).toHaveLength(MAX_SHEET_COLUMNS + 1);
    expect(table.cut).toBe(true);
  });

  it('keeps the spaces around a text, not those that line up a number', () => {
    const sheet = utils.aoa_to_sheet([['  xy  ', 1234.5, '   ']], { dense: true });
    const cell = (sheet as unknown as { '!data': { w?: string }[][] })['!data'][0]?.[1];
    if (cell) cell.w = ' 1,234.50 ';
    expect(readSheet(sheet).rows).toEqual([['1', '  xy  ', '1,234.50']]);
  });

  it('works out what only the rows it shows say, and makes no others', () => {
    let looks = 0;
    const height = Math.floor(MAX_SHEET_CELLS / MAX_SHEET_COLUMNS);
    const data = Array.from({ length: height + 1000 }, (_, r) => {
      const row: unknown[] = [];
      row[MAX_SHEET_COLUMNS - 1] = { t: 's', v: String(r), get w() { looks += 1; return String(r); } };
      return row;
    });
    const table = readSheet({ '!data': data } as never);
    expect(table.rows.length).toBe(height);
    expect(table.rows.at(-1)?.at(-1)).toBe(String(height - 1));
    expect(table.cut).toBe(true);
    // A look at each to see whether it is blank, and two more to show it: never those for one left out.
    expect(looks).toBeLessThanOrEqual(height * 3 + 1000);
  });

  it('an empty sheet is an empty table', () => {
    expect(readSheet(undefined)).toMatchObject({ header: [''], rows: [], columns: 1, cut: false });
  });
});
