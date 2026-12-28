import { READ_ERROR_CODES, tjs, type BackendApi, type PathKind, type ReadFileError, type TinyBackendApp, type TjsFileHandle, type TjsFileWatcher } from '../shared/bridge';
import { encodeBase64 } from '../shared/bytes';
import { isSupportedFile, isViewableFile } from '../shared/formats';
import { dirname, joinPath } from '../shared/paths';
import { sortNatural } from '../shared/sort';

let launchQueue: string[] = [];
/** The file the page last showed, kept here so a page that WebView2's recovery reloads can show it again. */
let lastShown: string | null = null;
/** When `restoreAfterReload` last gave a file back, in ms; 0 if never. */
let restoredAt = 0;
/** A page reloaded again within this long of a restore gets nothing back: it may be the file that crashes it. */
export const RESTORE_COOLDOWN_MS = 60_000;

/** The `ReadFileError` a failed read means, or null if it's neither. */
function readFileError(err: unknown): ReadFileError | null {
  const code = (err as { code?: unknown } | null)?.code;
  if (typeof code === 'string' && Object.hasOwn(READ_ERROR_CODES, code)) return READ_ERROR_CODES[code] ?? null;
  // Without a code, the code may still lead the message, as in "ENOENT: no such file or directory".
  const lead = err instanceof Error ? /^[A-Z]+/.exec(err.message)?.[0] : undefined;
  return lead && Object.hasOwn(READ_ERROR_CODES, lead) ? (READ_ERROR_CODES[lead] ?? null) : null;
}

/** A path as compared for containment: `/` separators, and no case on a Windows drive path. */
function comparable(path: string): string {
  const slashed = path.replace(/\\/g, '/').replace(/\/+$/, '');
  return /^[A-Za-z]:/.test(slashed) || slashed.startsWith('//') ? slashed.toLowerCase() : slashed;
}

/** `err` as the page is told of it: an Error naming the `ReadFileError` it means, if it means one. */
function readFailure(err: unknown): unknown {
  const reason = readFileError(err);
  return reason ? new Error(reason) : err;
}

/** Up to `length` of an open file's bytes from `offset`: fewer only where the file ends. */
async function readUpTo(handle: TjsFileHandle, offset: number, length: number): Promise<Uint8Array> {
  const bytes = new Uint8Array(length);
  let filled = 0;
  // A read may give fewer bytes than asked for: read on until the range is full, or the file ends.
  // Each further read goes to a buffer of its own, not a view part-way into `bytes`.
  while (filled < length) {
    const part = filled === 0 ? bytes : new Uint8Array(length - filled);
    const read = await handle.read(part, offset + filled);
    if (!read) break;
    if (part !== bytes) bytes.set(part.subarray(0, read), filled);
    filled += read;
  }
  return bytes.subarray(0, filled);
}

/** Throws unless `length` is one a file can have. */
function checkRange(offset: number, length: number): void {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 0) {
    throw new RangeError(`No range of ${String(length)} bytes at ${String(offset)}`);
  }
}

/**
 * Opens `path` and gives it to `use`, with its size, if it is really in the folder of the
 * document at `document` or below it; else an Error 'not-found', so a link that leads out
 * of the folder reads as nothing there. A path can lead somewhere else from one moment to
 * the next, so what is checked is the open file: the path is resolved, and must name, inside
 * the folder and with no link left in it, the very file that is open. Where the disk doesn't
 * tell files apart, that can't be known, and the file is refused.
 */
async function withSibling<T>(document: string, path: string, use: (handle: TjsFileHandle, size: number) => T | Promise<T>): Promise<T> {
  const outside = (): Error => new Error('not-found');
  const handle = await tjs().open(path, 'r').catch((err: unknown) => { throw readFailure(err); });
  try {
    const opened = await handle.stat();
    const [folder, target] = await Promise.all([tjs().realPath(dirname(document)), tjs().realPath(path)]);
    if (!comparable(target).startsWith(`${comparable(folder)}/`)) throw outside();
    const inside = await tjs().stat(target);
    if (!opened.isFile || !opened.ino || opened.ino !== inside.ino || opened.dev !== inside.dev) throw outside();
    // Still what it resolves to: no folder on the way became a link meanwhile.
    if (comparable(await tjs().realPath(target)) !== comparable(target)) throw outside();
    return await use(handle, opened.size);
  } catch (err) {
    throw readFailure(err);
  } finally {
    await handle.close();
  }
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

/** How many times a listing that fails for a reason other than the folder being gone is tried again. */
export const LISTING_RETRIES = 3;
/** Wait before the first retry, in ms; each later one waits this much longer. */
export const LISTING_RETRY_MS = 250;

/** Whether a failed listing means the folder is gone, rather than a passing failure. */
function folderGone(err: unknown): boolean {
  return readFileError(err) === 'not-found';
}

/**
 * Lists the folder once for the batch, and pushes the list unless the watch has moved on.
 * A folder that is gone pushes `[]`. Any other failure (a busy network drive, EIO) is
 * tried again a few times, and if it still fails nothing is pushed: the page keeps the
 * last good list rather than reading the failure as every file deleted.
 */
function sendFolder(watch: FolderWatch, attempt = 0): void {
  clearTimeout(watch.quietTimer);
  clearTimeout(watch.deadlineTimer);
  watch.quietTimer = watch.deadlineTimer = undefined;
  const listing = ++watch.listings;
  const current = (): boolean => folderWatch === watch && listing === watch.listings;
  void listFolder(watch.folder).then(
    (files) => {
      if (current()) watch.app.push('folder-changed', { folder: watch.folder, files });
    },
    (err: unknown) => {
      if (!current()) return;
      if (folderGone(err)) {
        watch.app.push('folder-changed', { folder: watch.folder, files: [] });
      } else if (attempt < LISTING_RETRIES) {
        watch.quietTimer = setTimeout(() => { sendFolder(watch, attempt + 1); }, LISTING_RETRY_MS * (attempt + 1));
      } else {
        console.log(`Prysmix can't list ${watch.folder}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  );
}

export const api: BackendApi = {
  async readFileBytes({ path }) {
    let bytes: Uint8Array;
    try {
      bytes = await tjs().readFile(path);
    } catch (err) {
      throw readFailure(err);
    }
    return encodeBase64(bytes);
  },

  async readFileRange({ path, offset, length }) {
    checkRange(offset, length);
    try {
      const handle = await tjs().open(path, 'r');
      try {
        return encodeBase64(await readUpTo(handle, offset, length));
      } finally {
        await handle.close();
      }
    } catch (err) {
      throw readFailure(err);
    }
  },

  async grantFolderRead({ path }, app, meta) {
    try {
      return await app.files.grant(meta.window, path, { kind: 'directory', mode: 'read' });
    } catch (err) {
      // tinyjs rejects with the system's code at the end: "files: can't grant <path>: ENOENT".
      const code = err instanceof Error ? /: ([A-Z]+)$/.exec(err.message)?.[1] : undefined;
      const reason = readFileError({ code });
      throw reason ? new Error(reason) : err;
    }
  },

  async revokeFolderRead({ token }, app, meta) {
    try {
      return await app.files.revoke?.(meta.window, token) ?? false;
    } catch {
      return false;
    }
  },

  siblingSize({ document, path }) {
    return withSibling(document, path, (_handle, size) => size);
  },

  async readSiblingBytes({ document, path, size }) {
    checkRange(0, size);
    return withSibling(document, path, async (handle, now) => {
      if (now > size) throw new Error('The file has changed.');
      // One byte more than there should be tells a file that is growing as it is read.
      const bytes = await readUpTo(handle, 0, size + 1);
      if (bytes.length > size) throw new Error('The file has changed.');
      return encodeBase64(bytes);
    });
  },

  async pagePicture(_args, app) {
    if (!app.win.snapshotData) throw new Error("this tinyjs can't take a picture of the page");
    return (await app.win.snapshotData()).data;
  },

  async pathKinds({ paths }) {
    return Promise.all(paths.map(async (path): Promise<PathKind> => {
      try {
        const st = await tjs().stat(path);
        return st.isDirectory ? 'directory' : st.isFile ? 'file' : 'missing';
      } catch {
        return 'missing';
      }
    }));
  },

  restoreAfterReload() {
    const now = Date.now();
    if (lastShown === null || (restoredAt && now - restoredAt < RESTORE_COOLDOWN_MS)) return null;
    restoredAt = now;
    return lastShown;
  },

  noteShown({ path }) {
    lastShown = path;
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
      throw readFailure(err);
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
      // The page listed the folder before this watch began: a change in between has no
      // event of its own, so the watch sends the folder's list once now to catch it.
      sendFolder(folderWatch);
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
