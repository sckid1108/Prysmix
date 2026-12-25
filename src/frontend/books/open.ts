/** Opens an e-book of any kind Prysmix reads, going by what is in the file rather than its name. */
import { type FileSource, openFileSource, readFileErrorOf } from '../../shared/bridge';
import { archiveKind } from '../archives/unpack';
import { openZip } from '../archives/zip';
import { ViewerError } from '../viewers/types';
import type { Book } from './book';
import { isEpub, openEpub } from './epub';
import { looksLikeFb2, MAX_FB2_BYTES, openFb2 } from './fb2';
import { looksLikeMobi, MAX_MOBI_BYTES, openMobi } from './mobi';

/** The bytes at the file's start that say what it is. A FictionBook's own element can follow some way in. */
const HEAD_BYTES = 4096;

/** Opens the book at `path`. Rejects with a ViewerError, or `signal`'s reason. Nothing is written, and nothing fetched but the file. */
export async function openBook(path: string, signal: AbortSignal, openSource: (path: string) => Promise<FileSource> = openFileSource): Promise<Book> {
  try {
    const source = await openSource(path);
    signal.throwIfAborted();
    const readWhole = async (limit: number): Promise<Uint8Array> => {
      if (source.size > limit) throw new ViewerError('too-large');
      const bytes = await source.read(0, source.size);
      signal.throwIfAborted();
      if (bytes.length !== source.size) throw new ViewerError('damaged');
      return bytes;
    };
    const head = await source.read(0, HEAD_BYTES);
    signal.throwIfAborted();
    if (archiveKind(head) === 'zip') {
      const zip = await openZip(source);
      signal.throwIfAborted();
      if (isEpub(zip)) return await openEpub(zip);
      const fb2 = zip.entries.find(({ name }) => /\.fb2$/i.test(name));
      if (!fb2) throw new ViewerError('damaged');
      return openFb2(await zip.read(fb2, MAX_FB2_BYTES));
    }
    if (looksLikeMobi(head)) return await openMobi(await readWhole(MAX_MOBI_BYTES));
    if (looksLikeFb2(head)) return openFb2(await readWhole(MAX_FB2_BYTES));
    throw new ViewerError('damaged');
  } catch (err) {
    signal.throwIfAborted();
    throw err instanceof ViewerError ? err : new ViewerError(readFileErrorOf(err) ?? 'damaged');
  }
}
