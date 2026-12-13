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
   * Lets the calling window read the file at `path` itself, read-only: a token the
   * page opens with `tiny.files.fromGrant`. Rejects as `readFileBytes` does. tinyjs
   * passes its app handle and the call's meta after the page's params.
   */
  grantFileRead(args: { path: string }, app: { files: TinyAppFiles }, meta: TinyApiMeta): Promise<string>;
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
    set(key: string, value: unknown): Promise<void>;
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
  fromGrant(token: string): Promise<TinyFileHandle | { readonly kind: 'directory' }>;
}

export interface TinyFileHandle {
  readonly kind: 'file';
  /** A File-shaped view of the file that reads only the ranges asked for. */
  getFile(opts: { lazy: true }): Promise<TinyLazyFile>;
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
  /** A token the window opens the file with. Rejects with "files: can't grant <path>: <code>". */
  grant(win: string, path: string, opts: { kind: 'file'; mode: 'read' }): Promise<string>;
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

export interface TjsFileHandle {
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
  readDir(path: string): Promise<AsyncIterable<TjsDirEntry>>;
  stat(path: string): Promise<TjsStat>;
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

/** A failure of `tiny.files` as callers know it: a `ReadFileError` where its code means one. */
function asReadFailure(err: unknown): unknown {
  const code = (err as { errno?: unknown } | null)?.errno;
  const reason = typeof code === 'string' && Object.hasOwn(READ_ERROR_CODES, code) ? READ_ERROR_CODES[code] : undefined;
  return reason ? new Error(reason) : err;
}

/** The bytes of a lazy file, or of a slice of it, failing as `readFileBytes` does. */
async function readLazy(file: TinyLazyFile): Promise<Uint8Array> {
  try {
    return new Uint8Array(await file.arrayBuffer());
  } catch (err) {
    throw asReadFailure(err);
  }
}

/**
 * The file at `path`, opened for the page to read itself (read-only, through a grant
 * from the backend), reading none of it yet. Null where tinyjs can't give the page
 * its files, for the caller to ask the backend instead.
 */
async function openDirect(path: string): Promise<TinyLazyFile | null> {
  const files = tiny().files;
  if (!files || directReads === false) return null;
  try {
    const handle = await files.fromGrant(await tiny().api.call('grantFileRead', { path }));
    if (handle.kind !== 'file') throw new Error('not-found');
    const file = await handle.getFile({ lazy: true });
    directReads = true;
    return file;
  } catch (err) {
    if ((err as { name?: unknown } | null)?.name === 'NotSupportedError') {
      directReads = false;
      return null;
    }
    throw asReadFailure(err);
  }
}

/**
 * A file's bytes. The page reads them itself where tinyjs lets it, else the backend
 * reads them and carries them across the bridge as base64.
 */
export async function readFileBytes(path: string): Promise<Uint8Array> {
  const file = await openDirect(path);
  if (file) return readLazy(file);
  return decodeBase64(await tiny().api.call('readFileBytes', { path }));
}

/** A file's size in bytes, without reading it. Rejects as `readFileBytes` does. */
export function fileSize(path: string): Promise<number> {
  return tiny().api.call('fileSize', { path });
}

/** A file read a piece at a time, as large documents are, rather than whole. */
export interface FileSource {
  /** In bytes, when the file was opened. */
  readonly size: number;
  /** Up to `length` bytes from `offset`: fewer near the end, none past it. Rejects as `readFileBytes` does. */
  read(offset: number, length: number): Promise<Uint8Array>;
}

/**
 * Opens a file to be read in pieces, reading none of it yet: by the page itself where
 * tinyjs lets it, else by the backend. Rejects as `readFileBytes` does.
 */
export async function openFileSource(path: string): Promise<FileSource> {
  const file = await openDirect(path);
  if (file) return { size: file.size, read: (offset, length) => readLazy(file.slice(offset, offset + length)) };
  const size = await fileSize(path);
  return {
    size,
    read: async (offset, length) => decodeBase64(await tiny().api.call('readFileRange', { path, offset, length })),
  };
}

/** The backend runtime. Throws if Prysmix isn't running inside txiki.js (or a mock). */
export function tjs(): TjsRuntime {
  const runtime = globals.tjs;
  if (!runtime) throw new Error('The txiki.js runtime (tjs) is not available.');
  return runtime;
}
