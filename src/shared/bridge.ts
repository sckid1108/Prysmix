/**
 * The one typed module that reaches the tinyjs globals.
 *
 * - `tiny` is injected into the frontend's WebView by tinyjs.
 * - `tjs` is the txiki.js runtime global in the backend.
 *
 * Nothing else in `src/` names either global: the rest of the code imports
 * `tiny()` or `tjs()` from here, so tests can replace them with a mock by
 * setting `globalThis.tiny` / `globalThis.tjs` before the code under test runs.
 */

import { decodeBase64 } from './bytes';
import { baseName, dirname } from './paths';

/** Why `readFileBytes` rejects, as its error's message. Any other failure keeps the runtime's own error. */
export type ReadFileError = 'not-found' | 'no-permission';

/**
 * System error codes, as txiki.js puts them on `error.code` and tiny.files on
 * `error.errno`, and the `ReadFileError` each means.
 */
export const READ_ERROR_CODES: Readonly<Record<string, ReadFileError>> = {
  ENOENT: 'not-found',
  ENOTDIR: 'not-found',
  EISDIR: 'not-found',
  EACCES: 'no-permission',
  EPERM: 'no-permission',
};

/** Whether a file can be opened: 'ok', or why not. */
export type FileStatus = 'ok' | ReadFileError;

/** What is at a path. */
export type PathKind = 'file' | 'directory' | 'missing';

/**
 * Why a bridge call failed, as text. tinyjs rejects a page's `api.call` with the
 * backend error's message as a plain string, not an Error
 * (docs/tinyjs/runtime/bridge.js, `RET <id> 1`), so both are read.
 */
export function rejectionReason(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** The `ReadFileError` a failed `readFileBytes` call gave, or null for any other failure. */
export function readFileErrorOf(err: unknown): ReadFileError | null {
  const reason = rejectionReason(err);
  return reason === 'not-found' || reason === 'no-permission' ? reason : null;
}

/** What the backend's `api` object offers the frontend through `tiny.api.call`. */
export interface BackendApi {
  /**
   * The file's bytes, base64-encoded: tinyjs's bridge carries JSON only. Rejects
   * with an Error whose message is a `ReadFileError` when one applies. The
   * frontend calls `readFileBytes` below, which decodes them.
   */
  readFileBytes(args: { path: string }): Promise<string>;
  /**
   * Up to `length` of the file's bytes from `offset`, base64-encoded as `readFileBytes`
   * has them: fewer near the end of the file, none past it. Only that range is read.
   * Rejects as `readFileBytes` does.
   */
  readFileRange(args: { path: string; offset: number; length: number }): Promise<string>;
  /**
   * Lets the calling window read the folder at `path` itself, read-only: a token the
   * page opens with `tiny.files.fromGrant`. Files are then opened inside it by name,
   * and tinyjs refuses a symlink, junction or mount point on the way (ELOOP), so a
   * folder grant keeps a document's reads inside its folder. One native handle per
   * folder, however many of its files are read (tinyjs gives the same token again).
   * Rejects as `readFileBytes` does. tinyjs passes its app handle and the call's meta
   * after the page's params.
   */
  grantFolderRead(args: { path: string }, app: { files: TinyAppFiles }, meta: TinyApiMeta): Promise<string>;
  /**
   * Gives a folder's grant back: its native handle and URLs go, and its token no longer
   * opens. False, never a rejection, where tinyjs can't do that (Prysmix's patch adds it on Windows).
   */
  revokeFolderRead(args: { token: string }, app: { files: TinyAppFiles }, meta: TinyApiMeta): Promise<boolean>;
  /**
   * The size of `path`, a file a document at `document` refers to, if it really is
   * in that document's folder or below it once every link is resolved; rejects with
   * 'not-found' if it isn't, else as `readFileBytes` does. What is checked is the file
   * it opened, not only its name. For when the page can't read through a folder grant.
   */
  siblingSize(args: { document: string; path: string }): Promise<number>;
  /**
   * `path`'s bytes, base64, on the same terms as `siblingSize`, which are those of the very
   * file it checked. `size` is what `siblingSize` said: a file that has more by now rejects.
   */
  readSiblingBytes(args: { document: string; path: string; size: number }): Promise<string>;
  /**
   * The page as it looks now, frames and all, as a base64 PNG in screen pixels, for Snip on a document.
   * Made in memory and written nowhere. Rejects where tinyjs can't (Prysmix's patch adds it on Windows).
   */
  pagePicture(args: Record<string, never>, app: { win: TinyAppWindow }): Promise<string>;
  /** What each path is: 'file', 'directory', or 'missing' (nothing there, or not readable). */
  pathKinds(args: { paths: string[] }): Promise<PathKind[]>;
  /**
   * The file the page last showed, once, for a page reloaded by a WebView2 recovery:
   * null on a fresh start, after a restore in the last minute (a crash loop), or if
   * nothing was shown.
   */
  restoreAfterReload(): string | null;
  /** The page tells the backend which file it shows, for `restoreAfterReload`. */
  noteShown(args: { path: string | null }): void;
  /** The files the running release can show in the file's folder, as full paths, in natural order. */
  listSiblingFiles(args: { path: string }): Promise<string[]>;
  /**
   * The files the running release can show in a folder (a dropped one, say), as
   * full paths in natural order. Hidden files and sub-folders are skipped.
   */
  listFolder(args: { path: string }): Promise<string[]>;
  /**
   * 'ok' if a file is at the path and Prysmix can open it, 'no-permission' if it's
   * there but can't be opened, else 'not-found' (nothing there, or a folder).
   */
  fileStatus(args: { path: string }): Promise<FileStatus>;
  /** The file's size in bytes. Rejects as `readFileBytes` does. */
  fileSize(args: { path: string }): Promise<number>;
  consumeLaunchFiles(): string[];
  /**
   * Starts watching the folder the file at `path` is in (that folder only), closing
   * any earlier watch, and pushes `folder-changed` when its list changes. Resolves
   * false, never rejects, if the folder can't be watched. tinyjs passes its app
   * handle after the page's params; the page passes the params only.
   */
  watchFolder(args: { path: string }, app: TinyBackendApp): Promise<boolean>;
}

/** What a page passes to a backend call: the params, without the app handle tinyjs adds. */
export type PageArgs<F extends (...args: never) => unknown> = Parameters<F> extends [infer P, ...unknown[]] ? [P] : [];

/**
 * Events the backend pushes to the frontend, with their payloads. None may share
 * a name with an event tinyjs pushes itself, such as its own 'open-files'.
 */
export interface BackendEvents {
  /** Files were queued for opening: the frontend fetches them with `consumeLaunchFiles`. */
  'files-opened': null;
  /**
   * The watched folder changed: `files` is its new list, as `listSiblingFiles` gives
   * it, or `[]` if the folder is gone or can't be listed. `folder` is the folder of
   * the path given to `watchFolder`, as src/shared/paths.ts's `dirname` gives it.
   */
  'folder-changed': { folder: string; files: string[] };
}

export interface MenuItem {
  id?: string;
  label?: string;
  /** Accelerator letter, used with Ctrl. */
  key?: string;
  enabled?: boolean;
  /** An image beside the label: a png path, or 'emoji:<glyph>'. Left out where a desktop hides menu icons. */
  icon?: string;
  separator?: true;
  submenu?: MenuItem[];
}

export interface Menu {
  title?: string;
  role?: 'edit' | 'help';
  items?: MenuItem[];
}

/** The `tiny` object tinyjs injects into the frontend. */
export interface TinyFrontend {
  api: {
    call<K extends keyof BackendApi>(
      name: K,
      ...args: PageArgs<BackendApi[K]>
    ): Promise<Awaited<ReturnType<BackendApi[K]>>>;
    on<E extends keyof BackendEvents>(event: E, handler: (data: BackendEvents[E]) => void): void;
  };
  store: {
    get(key: string): Promise<unknown>;
    /** Resolves false when tinyjs couldn't write the store to disk. */
    set(key: string, value: unknown): Promise<boolean | undefined>;
  };
  menu: {
    set(menus: Menu[]): void;
    on(handler: (id: string) => void): void;
  };
  dialog: {
    openFile(options: { types: string[] }): Promise<string | null>;
  };
  win: {
    setTitle(title: string): void;
    onDrop(handler: (paths: string[]) => void): void;
    /** Sets the page area's size, in CSS pixels. Not bound by `setMinSize`. */
    setSize(width: number, height: number): void;
    /** Stops the user resizing the page area below this size. */
    setMinSize(width: number, height: number): void;
    /** Centres the window on its screen. */
    center(): void;
  };
  clipboard: {
    /** `image` is base64-encoded PNG data. */
    write(data: { image: string }): Promise<void>;
  };
  app: {
    shell: {
      /** Opens a file in its default app, or a URL in the default browser. */
      open(target: string): void;
    };
  };
  system: {
    /** The OS the app runs on. Synchronous. */
    os(): 'macos' | 'windows' | 'linux';
  };
  /**
   * A URL the page can load the file at `path` from, escaped for every OS. With
   * "pageOrigin": "app", it's `app://localhost/__tiny/file/…`, served by tinyjs with byte ranges.
   */
  fileURL(path: string): string;
  /**
   * The browser's File System API on real files, read straight through tinyjs's
   * launcher. Missing where tinyjs doesn't give it (the browser tests' mock), and
   * throws NotSupportedError on a page not served from app://localhost/ (tinyjs dev).
   */
  files?: TinyFiles;
  /** Closes every window and ends the app. */
  quit(): void;
  /** Writes one line to the app's log. tinyjs sends only `msg` (docs/tinyjs/runtime/tiny.js): other arguments are lost. */
  log(msg: string): Promise<unknown>;
}

/**
 * The part of `tiny.files` Prysmix uses. Its failures are DOMExceptions with the
 * system's code on `.errno`, such as a NotFoundError with errno 'ENOENT'.
 */
export interface TinyFiles {
  /** A token from the backend's `app.files.grant`, opened as a handle. */
  fromGrant(token: string): Promise<TinyFileHandle | TinyDirectoryHandle>;
}

export interface TinyFileHandle {
  readonly kind: 'file';
  /** A File-shaped view of the file that reads only the ranges asked for. */
  getFile(opts: { lazy: true }): Promise<TinyLazyFile>;
  /** An app:// URL for the file: read-only, with byte ranges, valid while the grant lives. */
  url(): Promise<string>;
}

export interface TinyDirectoryHandle {
  readonly kind: 'directory';
  /** The file named `name` in this folder. A link there is refused (errno 'ELOOP'). */
  getFileHandle(name: string): Promise<TinyFileHandle>;
  /** The folder named `name` in this folder. A link there is refused (errno 'ELOOP'). */
  getDirectoryHandle(name: string): Promise<TinyDirectoryHandle>;
}

export interface TinyLazyFile {
  /** In bytes, when the file was opened. */
  readonly size: number;
  /** Bytes [start, end), clamped to the file: past the end is empty. Reads nothing yet. */
  slice(start: number, end: number): TinyLazyFile;
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** The part of tinyjs's backend `app.files` Prysmix uses. */
export interface TinyAppFiles {
  /** A token the window opens the folder with. Rejects with "files: can't grant <path>: <code>". */
  grant(win: string, path: string, opts: { kind: 'directory'; mode: 'read' }): Promise<string>;
  /** Prysmix's patch (patches/tinyjs, Windows only): takes the window's grant back. False if it had none. */
  revoke?(win: string, token: string): Promise<boolean>;
}

/** The part of tinyjs's backend `app.win` Prysmix uses. */
export interface TinyAppWindow {
  /** Prysmix's patch (patches/tinyjs, Windows only): the main window's page as a PNG, base64. */
  snapshotData?(): Promise<{ data: string; width: number; height: number }>;
}

/** What tinyjs passes a backend call after its app handle. */
export interface TinyApiMeta {
  /** The window the call came from. */
  window: string;
}

export interface TjsDirEntry {
  name: string;
  isFile: boolean;
  isDirectory: boolean;
}

export interface TjsStat {
  isFile: boolean;
  isDirectory: boolean;
  /** In bytes. */
  size: number;
}

/** Which file something is, whatever its name: the same two numbers mean the same file. */
export interface TjsFileIdentity {
  readonly dev: number;
  /** 0 on a file system that doesn't number its files. */
  readonly ino: number;
}

export interface TjsFileHandle {
  /** Of the open file itself, whatever is at its path by now. */
  stat(): Promise<TjsStat & TjsFileIdentity>;
  /** Reads into `buffer` from `position` in the file: the bytes read, or null at the end of the file. */
  read(buffer: Uint8Array, position: number): Promise<number | null>;
  close(): Promise<void>;
}

/** What txiki.js's `tjs.watch` returns. */
export interface TjsFileWatcher {
  close(): void;
}

/** The part of the txiki.js `tjs` global the backend uses. */
export interface TjsRuntime {
  readFile(path: string): Promise<Uint8Array>;
  /** The path with every link and `.`/`..` resolved. Rejects if nothing is there. */
  realPath(path: string): Promise<string>;
  readDir(path: string): Promise<AsyncIterable<TjsDirEntry>>;
  stat(path: string): Promise<TjsStat & TjsFileIdentity>;
  open(path: string, flags: 'r'): Promise<TjsFileHandle>;
  /**
   * Watches a folder, calling `handler` with the changed entry's name inside it
   * (on Windows, sub-folder entries too, as `sub\name`). Throws if it can't watch.
   */
  watch(path: string, handler: (filename: string, event: 'change' | 'rename') => void): TjsFileWatcher;
}

/** The app handle tinyjs passes to the backend's `init` and its event exports, such as `onOpenFiles`. */
export interface TinyBackendApp {
  push<E extends keyof BackendEvents>(event: E, data: BackendEvents[E]): void;
}

interface TinyGlobals {
  tiny?: TinyFrontend;
  tjs?: TjsRuntime;
}

const globals = globalThis as TinyGlobals;

/** The frontend bridge. Throws if Prysmix isn't running inside tinyjs (or a mock). */
export function tiny(): TinyFrontend {
  const bridge = globals.tiny;
  if (!bridge) throw new Error('The tinyjs frontend bridge (tiny) is not available.');
  return bridge;
}

/** The URL a picture or media element loads the file at `path` from, as tinyjs gives it. */
export function fileUrl(path: string): string {
  return tiny().fileURL(path);
}

/**
 * Whether this page reads files itself through `tiny.files`: unknown until the first
 * try, then false for the rest of the page once tinyjs says it can't (under tinyjs
 * dev), so later reads go straight to the backend.
 */
let directReads: boolean | undefined;

/**
 * The most folders this page has granted at once. Each grant holds one native directory
 * handle. Past this many, the one used longest ago is given back; where tinyjs can't take
 * it (only Prysmix's patched one does), files in new folders are read by the backend
 * instead, which opens and closes them per read, and the folders already granted stay so.
 */
export const MAX_FOLDER_GRANTS = 64;

/** A folder this page may read. */
interface FolderGrant {
  token: string;
  handle: TinyDirectoryHandle;
  /** The URL of each file in it that was asked for, by name: tinyjs keeps a record of every one it makes. */
  urls: Map<string, Promise<string>>;
}

/** Folder grants by path, opened or being opened, the one used longest ago first. One that fails is taken out. */
const folderGrants = new Map<string, Promise<FolderGrant | null>>();
/** Whether tinyjs takes a grant back: unknown until the first time one is given back. */
let canRevoke: boolean | undefined;

/** Forgets every folder grant: for tests, as a new page would. */
export function resetFolderGrants(): void {
  folderGrants.clear();
  directReads = undefined;
  canRevoke = undefined;
}

/** A failure of `tiny.files` as callers know it: a `ReadFileError` where its code means one. */
function asReadFailure(err: unknown): unknown {
  const code = (err as { errno?: unknown } | null)?.errno;
  const reason = typeof code === 'string' && Object.hasOwn(READ_ERROR_CODES, code) ? READ_ERROR_CODES[code] : undefined;
  return reason ? new Error(reason) : err;
}

const isNotSupported = (err: unknown): boolean => (err as { name?: unknown } | null)?.name === 'NotSupportedError';
const isLink = (err: unknown): boolean => (err as { errno?: unknown } | null)?.errno === 'ELOOP';

/** The bytes of a lazy file, or of a slice of it, failing as `readFileBytes` does. */
async function readLazy(file: TinyLazyFile): Promise<Uint8Array> {
  try {
    return new Uint8Array(await file.arrayBuffer());
  } catch (err) {
    throw asReadFailure(err);
  }
}

/** Makes room for one more grant by giving back the one used longest ago. False if there is no room to be had. */
async function makeRoom(): Promise<boolean> {
  if (folderGrants.size < MAX_FOLDER_GRANTS) return true;
  const [oldest] = folderGrants;
  if (canRevoke === false || !oldest) return false;
  const [dir, granting] = oldest;
  // Out at once, so that two folders opened together don't both count on it.
  folderGrants.delete(dir);
  const grant = await granting;
  const revoked = !grant || await tiny().api.call('revokeFolderRead', { token: grant.token }).catch(() => false);
  if (!revoked) {
    canRevoke = false;
    folderGrants.set(dir, granting);
  }
  return revoked;
}

/**
 * The folder at `dir`, granted to this page for reading, or null where the page
 * can't read it itself: tinyjs doesn't give `tiny.files` (tinyjs dev, the browser
 * tests), the folder can't be granted just now, or there is no room for another
 * (MAX_FOLDER_GRANTS).
 */
async function folderGrant(dir: string): Promise<FolderGrant | null> {
  const files = tiny().files;
  if (!files || directReads === false) return null;
  const known = folderGrants.get(dir);
  if (known) {
    // The newest is last.
    folderGrants.delete(dir);
    folderGrants.set(dir, known);
    return known;
  }
  const room = makeRoom();
  if (folderGrants.size >= MAX_FOLDER_GRANTS) return null;
  const granting = (async (): Promise<FolderGrant | null> => {
    try {
      if (!await room) return null;
      const token = await tiny().api.call('grantFolderRead', { path: dir });
      const handle = await files.fromGrant(token);
      directReads = true;
      return handle.kind === 'directory' ? { token, handle, urls: new Map() } : null;
    } catch (err) {
      if (isNotSupported(err)) directReads = false;
      return null; // The backend reads this folder's files instead.
    }
  })();
  folderGrants.set(dir, granting);
  const grant = await granting;
  // It may do next time: a drive that was busy, or a folder that has come back.
  if (!grant && folderGrants.get(dir) === granting) folderGrants.delete(dir);
  return grant;
}

/**
 * The file `names` leads to under `root`, opened by name a folder at a time, so tinyjs
 * refuses any link on the way (ELOOP).
 */
async function openUnder(root: TinyDirectoryHandle, names: readonly string[]): Promise<TinyFileHandle> {
  let dir = root;
  for (const name of names.slice(0, -1)) dir = await dir.getDirectoryHandle(name);
  return dir.getFileHandle(names[names.length - 1] ?? '');
}

/**
 * The file at `path`, the user's own choice, opened for the page to read itself
 * (read-only, through its folder's grant), reading none of it yet. Null where the
 * page can't read it itself, or where the file is a link (the backend follows it,
 * as the user chose it), for the caller to ask the backend instead.
 */
async function openDirect(path: string): Promise<TinyFileHandle | null> {
  const folder = await folderGrant(dirname(path));
  if (!folder) return null;
  try {
    return await folder.handle.getFileHandle(baseName(path));
  } catch (err) {
    if (isLink(err)) return null;
    throw asReadFailure(err);
  }
}

async function lazyOf(handle: TinyFileHandle): Promise<TinyLazyFile> {
  try {
    return await handle.getFile({ lazy: true });
  } catch (err) {
    throw asReadFailure(err);
  }
}

/**
 * A file's bytes. The page reads them itself where tinyjs lets it, else the backend
 * reads them and carries them across the bridge as base64.
 */
export async function readFileBytes(path: string): Promise<Uint8Array> {
  const handle = await openDirect(path);
  if (handle) return readLazy(await lazyOf(handle));
  return decodeBase64(await tiny().api.call('readFileBytes', { path }));
}

/** Told apart from every one before it, so the WebView never shows what it kept from an earlier one of the same file. */
let opening = 0;

/**
 * A URL a `<video>`, `<audio>` or `<img>` can load the file at `path` from, with byte
 * ranges: through its folder's grant where the page has one, which works on any drive
 * (`granted`), else tinyjs's file URL, which tinyjs serves only inside the home folder.
 */
export async function mediaUrl(path: string): Promise<{ url: string; granted: boolean }> {
  try {
    const folder = await folderGrant(dirname(path));
    if (folder) {
      const name = baseName(path);
      // Opened each time all the same: it may have gone, or become a link.
      const handle = await folder.handle.getFileHandle(name);
      const url = folder.urls.get(name) ?? handle.url();
      folder.urls.set(name, url);
      url.catch(() => { folder.urls.delete(name); });
      opening += 1;
      return { url: `${await url}?${String(opening)}`, granted: true };
    }
  } catch {
    // The file URL below reports the failure as the WebView sees it.
  }
  return { url: fileUrl(path), granted: false };
}

/** A file's size in bytes, without reading it. Rejects as `readFileBytes` does. */
export function fileSize(path: string): Promise<number> {
  return tiny().api.call('fileSize', { path });
}

/** A file read a piece at a time, as large documents are, rather than whole. */
export interface FileSource {
  /** In bytes, when the file was opened. */
  readonly size: number;
  /**
   * Up to `length` bytes from `offset`: fewer near the end, none past it. Rejects as
   * `readFileBytes` does. A caller that needs exactly the bytes asked for checks.
   */
  read(offset: number, length: number): Promise<Uint8Array>;
}

/**
 * Opens a file to be read in pieces, reading none of it yet: by the page itself where
 * tinyjs lets it, else by the backend. Rejects as `readFileBytes` does.
 */
export async function openFileSource(path: string): Promise<FileSource> {
  const handle = await openDirect(path);
  if (handle) {
    const file = await lazyOf(handle);
    return { size: file.size, read: (offset, length) => readLazy(file.slice(offset, offset + length)) };
  }
  const size = await fileSize(path);
  return {
    size,
    read: async (offset, length) => decodeBase64(await tiny().api.call('readFileRange', { path, offset, length })),
  };
}

/** A file a document refers to, opened but not yet read. */
export interface SiblingFile {
  /** In bytes. */
  readonly size: number;
  read(): Promise<Uint8Array>;
}

/**
 * The names from `document`'s folder down to `path`, or null if `path` isn't below it.
 * `path` is as src/shared/siblings.ts's resolveSibling made it: the folder's own
 * spelling, then names joined with the folder's separator.
 */
function namesBelow(document: string, path: string): string[] | null {
  const folder = dirname(document).replace(/\\/g, '/').replace(/\/+$/, '');
  const target = path.replace(/\\/g, '/');
  if (!target.startsWith(`${folder}/`)) return null;
  const names = target.slice(folder.length + 1).split('/');
  return names.length && names.every((n) => n !== '' && n !== '.' && n !== '..') ? names : null;
}

/**
 * A file the document at `document` refers to (a picture, style sheet, font, buffer
 * or texture), only if it really is in the document's folder or below it: null if it
 * isn't (a link on the way leads out, or `path` was never inside), or it can't be read.
 * The page opens it through the folder's grant, a name at a time, where tinyjs refuses
 * every link; where it can't, the backend checks the file it opened before each read.
 */
export async function openSibling(document: string, path: string): Promise<SiblingFile | null> {
  const names = namesBelow(document, path);
  if (!names) return null;
  const folder = await folderGrant(dirname(document));
  if (folder) {
    try {
      const file = await lazyOf(await openUnder(folder.handle, names));
      return { size: file.size, read: () => readLazy(file) };
    } catch {
      return null; // A link (ELOOP), a missing file or one that can't be read: skipped.
    }
  }
  try {
    const size = await tiny().api.call('siblingSize', { document, path });
    return { size, read: async () => decodeBase64(await tiny().api.call('readSiblingBytes', { document, path, size })) };
  } catch {
    return null;
  }
}

/** What is at each of `paths`; 'file' for each if the backend can't tell. */
export async function pathKinds(paths: readonly string[]): Promise<PathKind[]> {
  try {
    return await tiny().api.call('pathKinds', { paths: [...paths] });
  } catch {
    return paths.map(() => 'file');
  }
}

/** The backend runtime. Throws if Prysmix isn't running inside txiki.js (or a mock). */
export function tjs(): TjsRuntime {
  const runtime = globals.tjs;
  if (!runtime) throw new Error('The txiki.js runtime (tjs) is not available.');
  return runtime;
}
