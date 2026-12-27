// The background worker that reads one spreadsheet, so that a large one never freezes the window. The page starts one for
// each file and stops it when the file is closed (viewers/sheet.ts), which frees all its memory.
import type { WorkBook } from '@e965/xlsx';
import { openZip } from '../archives/zip';
import { MAX_PART_BYTES, xmlText } from './file';
import { hiddenNames, odsSheets } from './ods-sheets';
import { type FromWorkbook, isProtectedError, openWorkbook, readSheet, shownSheets, type ToWorkbook } from './workbook';

let book: WorkBook | null = null;
let names: string[] = [];
const send = (message: FromWorkbook, transfer: Transferable[] = []): void => { self.postMessage(message, { transfer }); };

/** The sheets an .ods hides. None if it isn't one. Rejects if that can't be read: a hidden sheet must not show. */
async function hiddenIn(bytes: Uint8Array, sheetNames: readonly string[]): Promise<ReadonlySet<string>> {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return new Set();
  const zip = await openZip({ size: bytes.length, read: (offset, length) => Promise.resolve(bytes.subarray(offset, offset + length)) });
  const textOf = async (part: string): Promise<string | null> => {
    const entry = zip.entries.find(({ name }) => name === part);
    return entry ? xmlText(await zip.read(entry, MAX_PART_BYTES)) : null;
  };
  const content = await textOf('content.xml');
  return content === null ? new Set() : hiddenNames(sheetNames, odsSheets(content, await textOf('styles.xml')));
}

async function answer({ data }: MessageEvent<ToWorkbook>): Promise<void> {
  const { id } = data;
  try {
    if (data.kind === 'open') {
      book = openWorkbook(data.bytes);
      if (book.SheetNames.length === 0) throw new Error('There are no sheets.');
      const shown = shownSheets(book, await hiddenIn(data.bytes, book.SheetNames));
      ({ names } = shown);
      send({ id, kind: 'opened', ...shown });
    } else {
      const name = names[data.index];
      if (name === undefined) throw new Error('There is no such sheet.');
      const table = readSheet(book?.Sheets[name]);
      send({ id, kind: 'sheet', table }, [table.numbers.buffer]);
    }
  } catch (err) {
    send({ id, kind: 'failed', reason: isProtectedError(err) ? 'protected' : 'damaged' });
  }
}

self.addEventListener('message', (event: MessageEvent<ToWorkbook>) => { void answer(event); });
