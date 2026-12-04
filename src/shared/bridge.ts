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
  /** Closes every window and ends the app. */
  quit(): void;
  /** Writes one line to the app's log. tinyjs sends only `msg` (docs/tinyjs/runtime/tiny.js): other arguments are lost. */
  log(msg: string): Promise<unknown>;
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

/** A file's bytes, read by the backend and carried across the bridge as base64. */
export async function readFileBytes(path: string): Promise<Uint8Array> {
  return decodeBase64(await tiny().api.call('readFileBytes', { path }));
}

/** A file's size in bytes, without reading it. Rejects as `readFileBytes` does. */
export function fileSize(path: string): Promise<number> {
  return tiny().api.call('fileSize', { path });
}

/** The backend runtime. Throws if Prysmix isn't running inside txiki.js (or a mock). */
export function tjs(): TjsRuntime {
  const runtime = globals.tjs;
  if (!runtime) throw new Error('The txiki.js runtime (tjs) is not available.');
  return runtime;
}
