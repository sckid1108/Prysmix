/** Opens comics (.cbz, .cbr, .cb7, .cbt): an archive of pictures, read as pages in natural order (spec/requirements/books). */
import { type FileSource, openFileSource, readFileErrorOf } from '../../shared/bridge';
import { sortNaturalBy } from '../../shared/sort';
import { type ErrorCause, type LoadProgress, ViewerError } from '../viewers/types';
import { isPage } from './comic-pages';
import { archiveKind, MAX_PAGE_BYTES, SIGNATURE_BYTES, type UnpackMessage } from './unpack';
import { openZip, recoverZip, type ZipArchive } from './zip';

export { isPage } from './comic-pages';

/** An opened comic: its pages' names, in reading order, and their bytes. */
export interface Comic {
  readonly pages: readonly string[];
  /** Whether the file is damaged or cut off, so that there may have been more pages than these. */
  readonly incomplete: boolean;
  /** Page `index`'s picture, from 0. Rejects with a ViewerError. */
  read(index: number): Promise<Uint8Array<ArrayBuffer>>;
}

/** The largest RAR, 7-Zip or TAR comic: it is read whole, as those can't be read a page at a time. A ZIP has no such limit. */
export const MAX_PACKED_BYTES = 512 * 1024 * 1024;
/** An unpacking worker that says nothing for this long is taken to be stuck. */
export const SILENCE_LIMIT_MS = 60_000;

/** Where a comic is read and unpacked. Unit tests pass their own. */
export interface ComicDeps {
  openSource(path: string): Promise<FileSource>;
  makeWorker(): Worker;
}

const DEFAULT_DEPS: ComicDeps = {
  openSource: openFileSource,
  makeWorker: () => new Worker(new URL('./unpack.worker.ts', import.meta.url), { type: 'module' }),
};

/** A page out of an archive. Two may have the same name. One that is too large has no picture. */
interface UnpackedPage {
  name: string;
  picture: Blob | null;
}

/**
 * Unpacks a comic's pages in a worker of its own, which is stopped once it ends, crashes, falls
 * silent, or a newer file is opened. The pages unpacked before the archive turned out damaged are
 * kept. One that is protected, or too large in all, is so as a whole, whatever came out before.
 */
function unpackInWorker(bytes: Uint8Array, signal: AbortSignal, progress: LoadProgress | undefined, makeWorker: () => Worker): Promise<{ pages: UnpackedPage[]; incomplete: boolean }> {
  return new Promise((resolve, reject) => {
    const pages: UnpackedPage[] = [];
    const { length } = bytes;
    let unpacked = 0;
    const worker = makeWorker();
    const stop = (): void => {
      clearTimeout(silence);
      signal.removeEventListener('abort', onAbort);
      worker.terminate();
    };
    const end = (reason: ErrorCause | null): void => {
      stop();
      const pagesStand = reason === null || reason === 'damaged';
      if (pagesStand && pages.some(({ picture }) => picture)) resolve({ pages, incomplete: reason !== null });
      else if (pages.length > 0 && pagesStand) reject(new ViewerError('too-large'));
      else reject(new ViewerError(reason ?? 'damaged'));
    };
    const onAbort = (): void => {
      stop();
      reject(signal.reason as Error);
    };
    const wait = (): ReturnType<typeof setTimeout> => setTimeout(() => { end('damaged'); }, SILENCE_LIMIT_MS);
    let silence = wait();
    worker.addEventListener('message', (event: MessageEvent<UnpackMessage>) => {
      const message = event.data;
      if (message.kind === 'end') {
        end(message.reason);
        return;
      }
      clearTimeout(silence);
      silence = wait();
      // A Blob, not the bytes: the WebView may keep it out of the page's own memory.
      pages.push({ name: message.name, picture: message.bytes && new Blob([message.bytes]) });
      // Pictures hardly pack, so what has come out is near enough how much of the file has been read.
      unpacked += message.bytes?.length ?? 0;
      progress?.(Math.min(99, Math.floor((unpacked / length) * 100)));
    });
    worker.addEventListener('error', () => { end('damaged'); });
    signal.addEventListener('abort', onAbort, { once: true });
    worker.postMessage(bytes, [bytes.buffer]);
  });
}

/**
 * Opens a comic, whatever kind of archive its bytes say it is. Rejects with a ViewerError: `protected`
 * for one with any page encrypted, `too-large`, or `damaged` for one with no pages it can read.
 */
export async function openComic(path: string, signal: AbortSignal, progress?: LoadProgress, deps: ComicDeps = DEFAULT_DEPS): Promise<Comic> {
  const readable = <T>(promise: Promise<T>): Promise<T> => promise.catch((err: unknown) => {
    signal.throwIfAborted();
    throw err instanceof ViewerError ? err : new ViewerError(readFileErrorOf(err) ?? 'damaged');
  });
  const source = await readable(deps.openSource(path));
  signal.throwIfAborted();
  const kind = archiveKind(await readable(source.read(0, SIGNATURE_BYTES)));
  signal.throwIfAborted();
  if (kind === null) throw new ViewerError('damaged');
  if (kind === 'zip') {
    let incomplete = false;
    let zip: ZipArchive;
    try {
      zip = await readable(openZip(source));
    } catch (err) {
      signal.throwIfAborted();
      if (!(err instanceof ViewerError) || err.reason !== 'damaged') throw err;
      // Its directory is at its end, which is what a file cut short has lost.
      zip = await readable(recoverZip(source));
      incomplete = true;
    }
    signal.throwIfAborted();
    const pages = sortNaturalBy(zip.entries.filter(({ name }) => isPage(name)), ({ name }) => name);
    if (pages.length === 0) throw new ViewerError('damaged');
    if (pages.some(({ encrypted }) => encrypted)) throw new ViewerError('protected');
    return {
      pages: pages.map(({ name }) => name),
      incomplete,
      read(index) {
        const page = pages[index];
        return page ? readable(zip.read(page, MAX_PAGE_BYTES)) : Promise.reject(new ViewerError('damaged'));
      },
    };
  }
  if (source.size > MAX_PACKED_BYTES) throw new ViewerError('too-large');
  const bytes = await readable(source.read(0, source.size));
  signal.throwIfAborted();
  const unpacked = await unpackInWorker(bytes, signal, progress, () => deps.makeWorker());
  const pages = sortNaturalBy(unpacked.pages, ({ name }) => name);
  return {
    pages: pages.map(({ name }) => name),
    incomplete: unpacked.incomplete,
    async read(index) {
      const page = pages[index];
      if (!page?.picture) throw new ViewerError(page ? 'too-large' : 'damaged');
      return new Uint8Array(await page.picture.arrayBuffer());
    },
  };
}
