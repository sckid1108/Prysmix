import { READ_ERROR_CODES, tjs, type BackendApi, type ReadFileError, type TinyBackendApp, type TjsFileWatcher } from '../shared/bridge';
import { encodeBase64 } from '../shared/bytes';
import { isSupportedFile, isViewableFile } from '../shared/formats';
import { dirname, joinPath } from '../shared/paths';
import { sortNatural } from '../shared/sort';

let launchQueue: string[] = [];

/** The `ReadFileError` a failed read means, or null if it's neither. */
function readFileError(err: unknown): ReadFileError | null {
  const code = (err as { code?: unknown } | null)?.code;
  if (typeof code === 'string' && Object.hasOwn(READ_ERROR_CODES, code)) return READ_ERROR_CODES[code] ?? null;
  // Without a code, the code may still lead the message, as in "ENOENT: no such file or directory".
  const lead = err instanceof Error ? /^[A-Z]+/.exec(err.message)?.[0] : undefined;
  return lead && Object.hasOwn(READ_ERROR_CODES, lead) ? (READ_ERROR_CODES[lead] ?? null) : null;
}

async function listFolder(dir: string): Promise<string[]> {
  const entries: string[] = [];
  for await (const item of await tjs().readDir(dir)) {
    if (item.isFile && !item.name.startsWith('.') && isViewableFile(item.name)) {
      entries.push(joinPath(dir, item.name));
    }
  }
  return sortNatural(entries);
}

/** How long the watched folder must be quiet after a change before its new list is sent, in ms. */
export const FOLDER_QUIET_MS = 500;
/** The longest a change waits for its list while changes keep coming, in ms. */
export const FOLDER_MAX_WAIT_MS = 2000;

/** The one folder being watched, and its batch of changes not yet sent. */
interface FolderWatch {
  folder: string;
  app: TinyBackendApp;
  watcher: TjsFileWatcher;
  /** Sends the batch once the folder has been quiet for FOLDER_QUIET_MS. */
  quietTimer?: ReturnType<typeof setTimeout>;
  /** Sends the batch FOLDER_MAX_WAIT_MS after its first change, however busy the folder is. */
  deadlineTimer?: ReturnType<typeof setTimeout>;
  /** Counts listings, so one that finishes after a newer one has started is dropped. */
  listings: number;
}

let folderWatch: FolderWatch | null = null;

function stopWatching(): void {
  if (!folderWatch) return;
  clearTimeout(folderWatch.quietTimer);
  clearTimeout(folderWatch.deadlineTimer);
  folderWatch.watcher.close();
  folderWatch = null;
}

function onFolderEvent(watch: FolderWatch, filename: string): void {
  // A name with / or \ is inside a sub-folder (Windows watches the whole tree).
  if (/[\\/]/.test(filename)) return;
  clearTimeout(watch.quietTimer);
  watch.quietTimer = setTimeout(() => { sendFolder(watch); }, FOLDER_QUIET_MS);
  watch.deadlineTimer ??= setTimeout(() => { sendFolder(watch); }, FOLDER_MAX_WAIT_MS);
}

/** Lists the folder once for the batch, and pushes the list unless the watch has moved on. */
function sendFolder(watch: FolderWatch): void {
  clearTimeout(watch.quietTimer);
  clearTimeout(watch.deadlineTimer);
  watch.quietTimer = watch.deadlineTimer = undefined;
  const listing = ++watch.listings;
  void listFolder(watch.folder)
    .catch(() => [])
    .then((files) => {
      if (folderWatch === watch && listing === watch.listings) {
        watch.app.push('folder-changed', { folder: watch.folder, files });
      }
    });
}

export const api: BackendApi = {
  async readFileBytes({ path }) {
    let bytes: Uint8Array;
    try {
      bytes = await tjs().readFile(path);
    } catch (err) {
      const reason = readFileError(err);
      throw reason ? new Error(reason) : err;
    }
    return encodeBase64(bytes);
  },

  async readFileRange({ path, offset, length }) {
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 0) {
      throw new RangeError(`No range of ${String(length)} bytes at ${String(offset)}`);
    }
    const bytes = new Uint8Array(length);
    let filled = 0;
    try {
      const handle = await tjs().open(path, 'r');
      try {
        // A read may give fewer bytes than asked for: read on until the range is full, or the file ends.
        // Each further read goes to a buffer of its own, not a view part-way into `bytes`.
        while (filled < length) {
          const part = filled === 0 ? bytes : new Uint8Array(length - filled);
          const read = await handle.read(part, offset + filled);
          if (!read) break;
          if (part !== bytes) bytes.set(part.subarray(0, read), filled);
          filled += read;
        }
      } finally {
        await handle.close();
      }
    } catch (err) {
      const reason = readFileError(err);
      throw reason ? new Error(reason) : err;
    }
    return encodeBase64(bytes.subarray(0, filled));
  },

  async grantFileRead({ path }, app, meta) {
    try {
      return await app.files.grant(meta.window, path, { kind: 'file', mode: 'read' });
    } catch (err) {
      // tinyjs rejects with the system's code at the end: "files: can't grant <path>: ENOENT".
      const code = err instanceof Error ? /: ([A-Z]+)$/.exec(err.message)?.[1] : undefined;
      const reason = readFileError({ code });
      throw reason ? new Error(reason) : err;
    }
  },

  listSiblingFiles({ path }) {
    return listFolder(dirname(path));
  },

  listFolder({ path }) {
    return listFolder(path);
  },

  async fileStatus({ path }) {
    try {
      if (!(await tjs().stat(path)).isFile) return 'not-found';
    } catch (err) {
      return readFileError(err) ?? 'not-found';
    }
    try {
      const handle = await tjs().open(path, 'r');
      await handle.close();
      return 'ok';
    } catch (err) {
      // It's there, so a failure to open it that isn't a known code is still no permission.
      return readFileError(err) ?? 'no-permission';
    }
  },

  async fileSize({ path }) {
    try {
      return (await tjs().stat(path)).size;
    } catch (err) {
      const reason = readFileError(err);
      throw reason ? new Error(reason) : err;
    }
  },

  consumeLaunchFiles() {
    const files = [...launchQueue];
    launchQueue = [];
    return files;
  },

  watchFolder({ path }, app) {
    stopWatching();
    const folder = dirname(path);
    try {
      const watcher = tjs().watch(folder, (filename) => {
        if (folderWatch?.watcher === watcher) onFolderEvent(folderWatch, filename);
      });
      folderWatch = { folder, app, watcher, listings: 0 };
    } catch (err) {
      console.log(`Prysmix can't watch ${folder} for changes: ${err instanceof Error ? err.message : String(err)}`);
      return Promise.resolve(false);
    }
    return Promise.resolve(true);
  },
};

/**
 * The paths to hand the frontend: those this release can show, else those a
 * later release will (the "coming soon" card), else just the first path, so the
 * frontend shows the "not supported" card as it does for a drop.
 */
function pathsToOpen(paths: readonly string[]): string[] {
  const viewable = paths.filter(isViewableFile);
  if (viewable.length) return viewable;
  const known = paths.filter(isSupportedFile);
  if (known.length) return known;
  return paths.slice(0, 1);
}

/**
 * Called by tinyjs, with its app handle, for files from a double-click, the
 * command line or a second launch. They're always queued, as the page may not be
 * listening yet (tinyjs's cold-start files come before it has loaded), and the
 * page is told to fetch them with consumeLaunchFiles. tinyjs's own 'open-files'
 * event, with { paths }, goes to the page as well: Prysmix doesn't listen to it.
 */
export function onOpenFiles(paths: readonly string[], app?: TinyBackendApp): void {
  const toOpen = pathsToOpen(paths);
  if (!toOpen.length) return;
  launchQueue.push(...toOpen);
  app?.push('files-opened', null);
}
