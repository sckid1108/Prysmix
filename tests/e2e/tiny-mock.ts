import { expect, type Page } from '@playwright/test';
import type { BackendEvents, Menu } from '../../src/shared/bridge';

/**
 * The page area Prysmix opens at the first time (tinyjs.json "size").
 * playwright.config.ts sets it as every test's viewport.
 */
export const FIRST_RUN_VIEWPORT = { width: 1024, height: 768 } as const;

/**
 * What the mock's `tiny.fileURL` returns: the `file://` URL tinyjs gives a page served
 * from file://. Each path segment is encoded on its own, so `#`, `?` and `%` in names
 * stay part of the path. The page runs this very function, so it uses nothing outside it.
 */
export function fileUrl(path: string): string {
  const drive = /^[A-Za-z]:$/;
  const isWindows = /^[A-Za-z]:[\\/]/.test(path) || path.startsWith('\\\\');
  // On Linux a backslash is a valid file-name character, so only Windows paths get converted.
  const normalized = isWindows ? path.replace(/\\/g, '/') : path;
  const encode = (value: string): string =>
    value
      .split('/')
      .map((segment, i) => (i === 0 && drive.test(segment) ? segment : encodeURIComponent(segment)))
      .join('/');
  // Network path `\\server\share\a.png` becomes `file://server/share/a.png`.
  if (normalized.startsWith('//')) return `file://${encode(normalized.slice(2))}`;
  const encoded = encode(normalized);
  return normalized.startsWith('/') ? `file://${encoded}` : `file:///${encoded}`;
}

/** Where the mock keeps its store, so it lasts across a reload as tinyjs's store lasts across launches. */
const STORE_KEY = '__tinyStore';

/** What the mocked bridge recorded, read back with `readTinyCalls`. */
export interface TinyCalls {
  menus: Menu[][];
  titles: string[];
  opened: string[];
  /** Every `log(msg)`. */
  logs: string[];
  /** Every `win.setSize(width, height)`. */
  sizes: [number, number][];
  /** Every `win.setMinSize(width, height)`. */
  minSizes: [number, number][];
  /** Every `store.set(key, value)`. */
  storeWrites: [string, unknown][];
  centred: number;
  quits: number;
  /** Every backend call, as `name path` (or just `name`). */
  backend: string[];
  /** The file types each Open dialog offered. */
  dialogTypes: string[][];
}

export interface TinyMockOptions {
  recentFiles?: unknown;
  /** The stored choice of Repeat or Play next, where there is one. */
  atEnd?: 'stop' | 'repeat' | 'next';
  launchFiles?: string[];
  /**
   * What `listSiblingFiles` returns: one list for any path, or a list per folder
   * (the path up to its last `\` or `/`, as src/shared/paths.ts's dirname), when a
   * folder not listed rejects.
   */
  siblings?: string[] | Record<string, string[]>;
  /** What `listFolder` returns for each folder. Any other path rejects, as a file does. */
  folders?: Record<string, string[]>;
  /** Paths that are gone: `fileStatus` says 'not-found', and `readFileBytes` and `readFileRange` reject with it. */
  missing?: string[];
  /** Paths that are there but can't be read: 'no-permission', as for `missing`. */
  unreadable?: string[];
  /** What `fileSize` says for these paths, in bytes. Any other file is empty. */
  sizes?: Record<string, number>;
  /** What the Open dialog returns. */
  pickFile?: string | null;
  /** Backend calls that reject, as a broken or missing backend would. */
  failingCalls?: string[];
  /** Whether the window was centred on an earlier run. */
  windowCentred?: boolean;
  /** Holds back reading recentFiles from the store until `releaseRecentFiles`. */
  holdRecentFiles?: boolean;
  /** Backend calls held back until `releaseCall`, once each: `name`, or `name path` for that path alone. */
  heldCalls?: string[];
  /** Holds back each write of recentFiles until `settleWrite` says how it went. */
  holdRecentWrites?: boolean;
  /** What `restoreAfterReload` gives back: the file a page that WebView2's recovery reloaded showed. */
  restore?: string;
  /** `store.set` answers false for these keys, as tinyjs does when it can't write the store. */
  unwritableKeys?: string[];
  /** What `tiny.system.os()` says. Windows, where the project's baselines are taken, unless given. */
  os?: 'macos' | 'windows' | 'linux';
}

interface MockControls {
  __tinyCalls: TinyCalls;
  __tinyMenu: (id: string) => void;
  __tinyDrop: (paths: string[]) => void;
  __tinyOpenFiles: (paths: string[]) => void;
  __tinyReleaseRecent: () => void;
  __tinyReleaseCall: (name: string) => void;
  __tinyHoldAnswer: (name: string) => void;
  __tinySettleWrite: (stored: boolean) => void;
  __tinyFolderChanged: (change: BackendEvents['folder-changed']) => void;
  /** `fileUrl`, put on the page for the mock's `tiny.fileURL`. */
  __tinyFileUrl: typeof fileUrl;
}

/**
 * Installs a fake `window.tiny` before the page's scripts run, so the frontend
 * boots in a plain browser exactly as it would inside tinyjs. The store starts
 * from `options` and is kept across reloads of the page, like a second launch.
 */
export async function installTinyMock(page: Page, options: TinyMockOptions = {}): Promise<void> {
  await page.addInitScript({ content: `window.__tinyFileUrl = ${fileUrl.toString()};` });
  await page.addInitScript(({ opts, storeKey }: { opts: TinyMockOptions; storeKey: string }) => {
    const calls: TinyCalls = {
      menus: [], titles: [], opened: [], logs: [], sizes: [], minSizes: [], storeWrites: [], centred: 0, quits: 0, backend: [],
      dialogTypes: [],
    };
    const kept = sessionStorage.getItem(storeKey);
    const store = new Map<string, unknown>(kept === null ? [] : (JSON.parse(kept) as [string, unknown][]));
    if (kept === null && 'recentFiles' in opts) store.set('recentFiles', opts.recentFiles);
    if (kept === null && opts.atEnd) store.set('atEnd', opts.atEnd);
    if (kept === null && opts.windowCentred) store.set('windowCentred', true);

    const pathOf = (args: unknown): string => (args as { path: string }).path;
    // src/shared/paths.ts's dirname: either separator, and a drive root keeps its own.
    const dirname = (path: string): string => {
      const idx = path.replace(/\\/g, '/').lastIndexOf('/');
      if (idx <= 0) return '/';
      const dir = path.slice(0, idx);
      return /^[A-Za-z]:$/.test(dir) ? path.slice(0, idx + 1) : dir;
    };
    const statusOf = (path: string): 'ok' | 'not-found' | 'no-permission' => {
      if ((opts.missing ?? []).includes(path)) return 'not-found';
      return (opts.unreadable ?? []).includes(path) ? 'no-permission' : 'ok';
    };
    // tinyjs rejects a page's api.call with the backend error's message, a plain string.
    const fail = (reason: string): Promise<never> => Promise.reject(reason); // eslint-disable-line @typescript-eslint/prefer-promise-reject-errors
    const noBytes = (args: unknown): string | Promise<never> => {
      const status = statusOf(pathOf(args));
      return status === 'ok' ? '' : fail(status);
    };
    // The backend's launch queue: handed out once, as src/backend/main.ts does.
    let launchQueue = [...(opts.launchFiles ?? [])];
    let releaseRecent: () => void = () => undefined;
    const recentHeld = opts.holdRecentFiles
      ? new Promise<void>((resolve) => { releaseRecent = resolve; })
      : Promise.resolve();
    const backend: Record<string, (args?: unknown) => unknown> = {
      consumeLaunchFiles: () => {
        const files = launchQueue;
        launchQueue = [];
        return files;
      },
      listSiblingFiles: (args) => {
        const { siblings = [] } = opts;
        if (Array.isArray(siblings)) return siblings;
        const list = siblings[dirname(pathOf(args))];
        return list ? Promise.resolve(list) : fail('EACCES: permission denied');
      },
      listFolder: (args) => {
        const files = opts.folders?.[pathOf(args)];
        return files ? Promise.resolve(files) : fail('ENOTDIR: not a directory');
      },
      fileStatus: (args) => statusOf(pathOf(args)),
      // Every file is small here but those `sizes` names.
      fileSize: (args) => {
        const status = statusOf(pathOf(args));
        return status === 'ok' ? (opts.sizes?.[pathOf(args)] ?? 0) : fail(status);
      },
      // The bytes as base64, as the backend sends them: none here, so any range of them is none too.
      readFileBytes: noBytes,
      readFileRange: noBytes,
      // A file a document refers to, read only inside its folder (the real backend resolves links).
      siblingSize: (args) => {
        const status = statusOf(pathOf(args));
        return status === 'ok' ? (opts.sizes?.[pathOf(args)] ?? 0) : fail(status);
      },
      readSiblingBytes: noBytes,
      // A path is a folder here if the test gave it a list of files.
      pathKinds: (args) => (args as { paths: string[] }).paths.map((path) => (opts.folders?.[path] ? 'directory' : 'file')),
      // A fresh page, unless the test says WebView2's recovery reloaded it.
      restoreAfterReload: () => opts.restore ?? null,
      noteShown: () => undefined,
      // The browser's own screenshot, where a test gives the page one (snip.spec.ts).
      pagePicture: () => (window as unknown as { __screenshot?: () => Promise<string> }).__screenshot?.() ?? fail('no picture'),
      // Every folder can be watched here: a test sends its changes with pushFolderChange.
      watchFolder: () => true,
    };

    /** The calls held back, until each is released. */
    const gateOf = (answered: boolean): { open: () => void; opened: Promise<void>; answered: boolean } => {
      let open: () => void = () => undefined;
      const opened = new Promise<void>((resolve) => { open = resolve; });
      return { open, opened, answered };
    };
    const gates = new Map((opts.heldCalls ?? []).map((name) => [name, gateOf(false)]));
    const heldWrites: ((stored: boolean) => void)[] = [];

    let onMenu: (id: string) => void = () => undefined;
    let onDrop: (paths: string[]) => void = () => undefined;
    const eventHandlers = new Map<string, ((data: unknown) => void)[]>();

    const emit = (event: string, data: unknown): void => {
      (eventHandlers.get(event) ?? []).forEach((handler) => { handler(data); });
    };

    const controls: Omit<MockControls, '__tinyFileUrl'> = {
      __tinyCalls: calls,
      __tinyMenu: (id) => { onMenu(id); },
      __tinyDrop: (paths) => { onDrop(paths); },
      // As tinyjs and the backend do for files opened with the app: tinyjs pushes its own
      // 'open-files' with { paths }, and the backend's onOpenFiles queues them and signals.
      __tinyOpenFiles: (paths) => {
        emit('open-files', { paths });
        launchQueue.push(...paths);
        emit('files-opened', null);
      },
      __tinyReleaseRecent: () => { releaseRecent(); },
      __tinyReleaseCall: (name) => { gates.get(name)?.open(); },
      __tinyHoldAnswer: (name) => { gates.set(name, gateOf(true)); },
      __tinySettleWrite: (stored) => { heldWrites.shift()?.(stored); },
      __tinyFolderChanged: (change) => { emit('folder-changed', change); },
    };

    Object.assign(window, controls, {
      tiny: {
        api: {
          call: (name: string, args?: unknown) => {
            calls.backend.push(args === undefined ? name : `${name} ${pathOf(args)}`);
            const handler = backend[name];
            if (!handler || (opts.failingCalls ?? []).includes(name)) return fail(`No backend call ${name}`);
            const gate = gates.get(name) ?? gates.get(`${name} ${args === undefined ? '' : pathOf(args)}`);
            if (!gate) return Promise.resolve(handler(args));
            if (!gate.answered) return gate.opened.then(() => handler(args));
            const answer = handler(args);
            return gate.opened.then(() => answer);
          },
          on: (event: string, handler: (data: unknown) => void) => {
            eventHandlers.set(event, [...(eventHandlers.get(event) ?? []), handler]);
          },
        },
        store: {
          get: async (key: string) => {
            if (key === 'recentFiles') await recentHeld;
            return store.get(key);
          },
          set: (key: string, value: unknown) => {
            calls.storeWrites.push([key, value]);
            const write = (stored: boolean): boolean | undefined => {
              if (!stored) return false;
              store.set(key, value);
              sessionStorage.setItem(storeKey, JSON.stringify([...store]));
              return undefined;
            };
            if (opts.holdRecentWrites && key === 'recentFiles') return new Promise<boolean>((resolve) => { heldWrites.push(resolve); }).then(write);
            return Promise.resolve(write(!opts.unwritableKeys?.includes(key)));
          },
        },
        menu: {
          set: (menus: Menu[]) => { calls.menus.push(menus); },
          on: (handler: (id: string) => void) => { onMenu = handler; },
        },
        dialog: {
          openFile: ({ types }: { types: string[] }) => {
            calls.dialogTypes.push(types);
            return Promise.resolve(opts.pickFile ?? null);
          },
        },
        win: {
          setTitle: (title: string) => { calls.titles.push(title); },
          onDrop: (handler: (paths: string[]) => void) => { onDrop = handler; },
          setSize: (width: number, height: number) => { calls.sizes.push([width, height]); },
          setMinSize: (width: number, height: number) => { calls.minSizes.push([width, height]); },
          center: () => { calls.centred += 1; },
        },
        clipboard: { write: () => Promise.resolve() },
        app: { shell: { open: (target: string) => { calls.opened.push(target); } } },
        system: { os: () => opts.os ?? 'windows' },
        fileURL: (path: string) => (window as unknown as MockControls).__tinyFileUrl(path),
        quit: () => { calls.quits += 1; },
        log: (msg: string) => {
          calls.logs.push(msg);
          return Promise.resolve(true);
        },
      },
    });
  }, { opts: options, storeKey: STORE_KEY });
}

export function readTinyCalls(page: Page): Promise<TinyCalls> {
  return page.evaluate(() => (window as unknown as MockControls).__tinyCalls);
}

/** Loads the app and waits until it has booted far enough to build its menus. */
export async function openApp(page: Page): Promise<void> {
  await page.goto('/');
  await expect.poll(async () => (await readTinyCalls(page)).menus.length).toBeGreaterThan(0);
}

/** Chooses a native menu item, as tinyjs does when the user picks it. */
export function chooseMenu(page: Page, id: string): Promise<void> {
  return page.evaluate((menuId) => { (window as unknown as MockControls).__tinyMenu(menuId); }, id);
}

/** Drops files on the window, as tinyjs reports them. */
export function dropFiles(page: Page, paths: string[]): Promise<void> {
  return page.evaluate((dropped) => { (window as unknown as MockControls).__tinyDrop(dropped); }, paths);
}

/**
 * Opens files with the running app, as a second launch or Open with does: tinyjs's
 * own 'open-files' event with { paths }, then the backend's queue and 'files-opened'.
 */
export function openWithApp(page: Page, paths: string[]): Promise<void> {
  return page.evaluate((sent) => { (window as unknown as MockControls).__tinyOpenFiles(sent); }, paths);
}

/**
 * Sends `folder-changed` as the backend does once a watched folder's changes have
 * settled: the folder, as src/shared/paths.ts's dirname gives it, and its whole new list.
 */
export function pushFolderChange(page: Page, folder: string, files: string[]): Promise<void> {
  return page.evaluate((change) => { (window as unknown as MockControls).__tinyFolderChanged(change); }, { folder, files });
}

/** Lets a held backend call go through (see `heldCalls`). */
export function releaseCall(page: Page, name: string): Promise<void> {
  return page.evaluate((held) => { (window as unknown as MockControls).__tinyReleaseCall(held); }, name);
}

/** Holds the answers of a backend call from now on until `releaseCall`: what it does, such as emptying the launch queue, it does at once. */
export function holdAnswer(page: Page, name: string): Promise<void> {
  return page.evaluate((held) => { (window as unknown as MockControls).__tinyHoldAnswer(held); }, name);
}

/** Finishes the oldest held write of recentFiles, stored or not (see `holdRecentWrites`), once there is one. */
export async function settleWrite(page: Page, write: number, stored: boolean): Promise<void> {
  await expect.poll(async () => (await readTinyCalls(page)).storeWrites.length).toBeGreaterThanOrEqual(write);
  await page.evaluate((ok) => { (window as unknown as MockControls).__tinySettleWrite(ok); }, stored);
}

/** Lets a held read of recentFiles finish (see `holdRecentFiles`). */
export function releaseRecentFiles(page: Page): Promise<void> {
  return page.evaluate(() => { (window as unknown as MockControls).__tinyReleaseRecent(); });
}

/**
 * Serves a scriptable viewer in place of the image viewer (which ImageMagick formats use too),
 * keyed on the file name, so made-up paths such as `C:\Prints\a.png` open:
 * `damaged.png`, `codec.png`, `too-large.png`, `no-permission.png` and `not-found.png`
 * reject with that cause, `slow*` names wait for `finishLoad`, and `nofit*` names
 * get a viewer without the optional fit and actualSize. It logs every
 * load, abort, dispose, fit and actualSize, read back with `readViewerLog`.
 */
export async function installFakeViewers(page: Page): Promise<void> {
  const fake = (factory: string) => ({
    contentType: 'application/javascript',
    body: `
      import { ViewerError } from '/viewers/types.ts';
      const log = (window.__viewerLog ??= []);
      const gates = (window.__viewerGates ??= {});
      export function ${factory}() {
        let name = '';
        const viewer = {
          load(file, signal) {
            name = file.path.split(/[\\\\/]/).pop();
            log.push('load ' + name);
            signal.addEventListener('abort', () => log.push('abort ' + name));
            // A viewer without the optional fit and actualSize.
            if (name.startsWith('nofit')) {
              delete viewer.fit;
              delete viewer.actualSize;
            }
            const cause = /^(not-found|no-permission|damaged|codec|too-large)\\./.exec(name);
            if (cause) return Promise.reject(new ViewerError(cause[1]));
            if (name.startsWith('slow')) return new Promise((resolve) => { gates[name] = resolve; });
            return Promise.resolve();
          },
          dispose() { log.push('dispose ' + name); },
          fit() { log.push('fit ' + name); },
          actualSize() { log.push('actualSize ' + name); },
          snapshot: () => Promise.resolve(null),
        };
        return viewer;
      }`,
  });
  await page.route('**/viewers/image.ts*', (route) => route.fulfill(fake('createImageViewer')));
}

export function readViewerLog(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __viewerLog?: string[] }).__viewerLog ?? []);
}

/** Lets a fake viewer's held `slow*` load finish (see `installFakeViewers`). */
export function finishLoad(page: Page, name: string): Promise<void> {
  return page.evaluate((n) => { (window as unknown as { __viewerGates: Record<string, () => void> }).__viewerGates[n]?.(); }, name);
}
