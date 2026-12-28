import './styles.css';
import { type BackendEvents, type FileStatus, pathKinds, rejectionReason, tiny, type MenuItem } from '../shared/bridge';
import { classifyFile, isSupportedFile, isViewableFile, VIEWABLE_EXTENSIONS } from '../shared/formats';
import { baseName, dirname } from '../shared/paths';
import { sortNatural } from '../shared/sort';
import { folderChange } from './folder-change';
import { OPEN_MENU_KEY, shellAction } from './help/keys';
import { renderKeyGroups } from './help/keys-list';
import { Popup } from './help/popup';
import { snapPage } from './page-picture';
import { type AtEnd, nextMedia, normalizeAtEnd } from './playback';
import { Snip } from './snip';
import { ViewerHost } from './viewers/host';
import { viewerFor } from './viewers/registry';
import { CARD_SENTENCES, type ErrorCause, ViewerError } from './viewers/types';
import { attachSizingGrip, setUpWindow } from './window';

const DONATE_URL = 'https://buymeacoffee.com/tenuvahdesigns';
/** Windows Settings' Default apps page. Windows doesn't let an app make itself the default, so Prysmix only opens it. */
const DEFAULT_APPS_URL = 'ms-settings:defaultapps';
const MAX_RECENT = 10;
const APP_NAME = 'Prysmix';

interface ShellState {
  currentPath: string | null;
  /** The shown file's folder, in the backend's natural order, as listed when it was opened from outside and kept up to date while it's watched. */
  siblings: string[];
  recentFiles: string[];
  /** Counts folder listings, so a listing for a file opened since is dropped. */
  listing: number;
  /**
   * Counts the user's own open requests (a drop, Open, Open Recent, a launch file, a
   * step), from when each is made, so one overtaken while it waits for the backend opens
   * nothing. A file the folder watch or Play next opens by itself doesn't count: it must never
   * overtake the user's request.
   */
  request: number;
  /**
   * The request that is waiting for a folder list. While it is the newest, the old folder's
   * watch has no say; once another overtakes it, it is nobody's and the watch has.
   */
  awaiting: number | null;
  /** The shown file went from its folder and the viewer was cleared: if it comes back, it's opened again. */
  missing: boolean;
  /** What a video or song does when it ends, as the user last chose: the HUD's Repeat and Play next. */
  atEnd: AtEnd;
}

const state: ShellState = {
  currentPath: null,
  siblings: [],
  recentFiles: [],
  listing: 0,
  request: 0,
  awaiting: null,
  missing: false,
  atEnd: 'stop',
};

function byId<T extends HTMLElement>(id: string, type: new () => T): T {
  const el = document.getElementById(id);
  if (!(el instanceof type)) throw new Error(`Prysmix: #${id} is missing from index.html.`);
  return el;
}

const viewport = byId('viewport', HTMLElement);
const splash = byId('splash', HTMLElement);
const loadingPill = byId('loading', HTMLDivElement);
/** The pill's estimated percent, for a file that can tell. Hidden from screen readers, so the pill isn't read out at each change. */
const loadingPercent = byId('loading-percent', HTMLSpanElement);
const errorCard = byId('error-card', HTMLElement);
const errorFile = byId('error-file', HTMLElement);
const errorReason = byId('error-reason', HTMLParagraphElement);
const btnPrev = byId('btn-prev', HTMLButtonElement);
const btnNext = byId('btn-next', HTMLButtonElement);
const playback = byId('playback', HTMLDivElement);
const btnRepeat = byId('btn-repeat', HTMLButtonElement);
const btnPlayNext = byId('btn-play-next', HTMLButtonElement);
const btnSnip = byId('btn-snip', HTMLButtonElement);
const btnEdit = byId('btn-edit', HTMLButtonElement);
const btnSupport = byId('btn-support', HTMLButtonElement);
const btnAboutCoffee = byId('btn-about-coffee', HTMLButtonElement);
const btnDefaultApps = byId('btn-default-apps', HTMLButtonElement);
const keyGroups = byId('key-groups', HTMLDivElement);
const host = new ViewerHost(byId('stage', HTMLDivElement));
/** The tools under the image. A viewer's own controls go before them, and it removes them itself. */
const hud = document.querySelector<HTMLElement>('.hud');

/** Logs a failure with its reason, in the one string tinyjs's log carries. */
function log(what: string, err: unknown): void {
  void tiny().log(`Prysmix: ${what} failed: ${rejectionReason(err)}`).catch(() => undefined);
}

function openExternally(target: string): void {
  tiny().app.shell.open(target);
}

function setTitle(path: string | null): void {
  const title = path ? `${APP_NAME} — ${baseName(path)}` : APP_NAME;
  document.title = title;
  tiny().win.setTitle(title);
}

const os = tiny().system.os();
const onWindows = os === 'windows';

const snip = new Snip(viewport, {
  snapshot: async (rect) => {
    const { viewer } = host;
    if (viewer?.noSnip === undefined) return await viewer?.snapshot(rect) ?? null;
    const part = await snapPage(viewport, rect, () => tiny().api.call('pagePicture', {}));
    // Another file may have come up meanwhile.
    return host.viewer === viewer ? part : null;
  },
  copy: (png) => tiny().clipboard.write({ image: png }),
  fail: (err) => { log('Snipping', err); },
});

type ViewportState = 'splash' | 'loading' | 'error' | 'viewer';

/** Snip's tooltip: what it does where it's enabled, and why it isn't where it's disabled. */
const SNIP_TITLES = {
  viewer: 'Snip a region (S)',
  splash: 'Open a file to snip a region',
  loading: 'You can snip once the file has loaded',
  error: "Nothing to snip: the file couldn't be shown",
  audio: 'Nothing to snip: audio has no picture',
} as const;

/** Enables Snip on a shown file with a picture, and closes it in any other state. */
function updateSnip(name: ViewportState): void {
  const why = name === 'viewer' && state.currentPath && classifyFile(state.currentPath) === 'audio' ? 'audio' : name;
  // A document is snipped from a picture of the page, which only Prysmix's tinyjs on Windows takes. Its
  // text can be copied everywhere, so the tooltip says how.
  const noSnip = why === 'viewer' ? host.viewer?.noSnip : undefined;
  btnSnip.disabled = why !== 'viewer' || (noSnip !== undefined && !onWindows);
  btnSnip.title = [...(btnSnip.disabled && noSnip ? [] : [SNIP_TITLES[why]]), ...(noSnip ? [noSnip] : [])].join('. ');
  if (btnSnip.disabled) snip.cancel();
}

/** Shows one of the viewport's states: the splash, the loading pill, the error card, or the viewer alone. */
function showState(name: ViewportState): void {
  splash.hidden = name !== 'splash';
  loadingPill.hidden = name !== 'loading';
  // Each file's pill starts plain: a percent comes only from the file loading now.
  if (name === 'loading') loadingPercent.textContent = '';
  errorCard.hidden = name !== 'error';
  viewport.dataset.state = name;
  updateSnip(name);
}

function showError(path: string, cause: ErrorCause): void {
  errorFile.textContent = baseName(path);
  errorReason.textContent = CARD_SENTENCES[cause];
  playback.hidden = true;
  showState('error');
}

// --- Recent files ---
/** The stored list as Prysmix uses it: paths only, no repeats, at most 10. null or missing reads as []. */
function normalizeRecent(saved: unknown): string[] {
  if (!Array.isArray(saved)) return [];
  return [...new Set(saved.filter((p): p is string => typeof p === 'string'))].slice(0, MAX_RECENT);
}

/** The list as the store has it: as read, or as last written. */
let storedRecent: string[] = [];
/** The saves in flight, one after another, so the store always ends with the newest list. */
let saving: Promise<boolean> = Promise.resolve(true);

/** Shows `list` as the recent files. */
function showRecent(list: string[]): void {
  state.recentFiles = list;
  rebuildMenus();
}

/**
 * Shows `list` as the recent files and stores it. Resolves true once it is on disk, and
 * false if tinyjs couldn't write it (it says so with false) or the call failed; the
 * failure is logged. Saves run in order, so a later list is never overwritten by an
 * earlier one that finishes last.
 */
function saveRecent(list: string[]): Promise<boolean> {
  showRecent(list);
  saving = saving.then(async () => {
    try {
      const stored = await tiny().store.set('recentFiles', list);
      if (stored === false) {
        log('Saving recent files', new Error('tinyjs could not write the store'));
        return false;
      }
      storedRecent = list;
      return true;
    } catch (err) {
      log('Saving recent files', err);
      return false;
    }
  });
  return saving;
}

/** Counts Clear Recent, so that of several that fail only the last tells the user. */
let clears = 0;

/**
 * Clear Recent: the list goes from the menu at once. If it can't be stored, a list saved
 * since, made from the cleared one, does as well. If there is none, the user is told (the
 * paths would come back at the next start, a portable drive's next computer included), and
 * the menu shows the stored list again, after any file opened since, so Clear Recent can
 * be tried again.
 */
async function clearRecent(): Promise<void> {
  clears += 1;
  const clear = clears;
  let stored = await saveRecent([]);
  for (let last: Promise<boolean> | null = null; !stored && last !== saving;) {
    last = saving;
    stored = await last;
  }
  if (stored || clear !== clears) return;
  showRecent(normalizeRecent([...state.recentFiles, ...storedRecent]));
  window.alert("Prysmix couldn't save the cleared list, so your recent files would come back the next time it starts. Try File, Open Recent, Clear Recent again.");
}

function addRecent(path: string): Promise<boolean> {
  return saveRecent([path, ...state.recentFiles.filter((p) => p !== path)].slice(0, MAX_RECENT));
}

function removeRecent(path: string): Promise<boolean> {
  return state.recentFiles.includes(path) ? saveRecent(state.recentFiles.filter((p) => p !== path)) : Promise.resolve(true);
}

// --- Stepping ---
/**
 * The files the chevrons step through, the shown one included. A shown file the
 * listing left out (a type this release can't show) takes its natural place.
 */
function stepRing(): string[] {
  const current = state.currentPath;
  if (!current) return [];
  return state.siblings.includes(current) ? state.siblings : sortNatural([...state.siblings, current]);
}

function updateChevrons(): void {
  const open = state.currentPath !== null;
  const canStep = stepRing().length > 1;
  for (const chev of [btnPrev, btnNext]) {
    chev.hidden = !open;
    chev.disabled = !canStep;
  }
}

function step(delta: number): void {
  const ring = stepRing();
  if (ring.length <= 1 || !state.currentPath) return;
  const index = ring.indexOf(state.currentPath);
  const next = ring[(index + delta + ring.length) % ring.length];
  if (next !== undefined) void openFile(next, false);
}

// --- Repeat and Play next ---
/** Uses `atEnd` from now on, for the file playing too, and shows it on the two switches. */
function applyAtEnd(atEnd: AtEnd): void {
  state.atEnd = atEnd;
  btnRepeat.setAttribute('aria-checked', String(atEnd === 'repeat'));
  btnPlayNext.setAttribute('aria-checked', String(atEnd === 'next'));
  host.viewer?.setRepeat?.(atEnd === 'repeat');
}

/** The saves of the choice in flight, one after another, so the store ends with the newest. */
let savingAtEnd: Promise<void> = Promise.resolve();

/** Turns one of the switches on, which turns the other off, or off if it was on, and stores that. */
function toggleAtEnd(which: 'repeat' | 'next'): void {
  const atEnd = state.atEnd === which ? 'stop' : which;
  applyAtEnd(atEnd);
  savingAtEnd = savingAtEnd.then(async () => {
    if (await tiny().store.set('atEnd', atEnd) === false) throw new Error('tinyjs could not write the store');
  }).catch((err: unknown) => { log('Saving Repeat and Play next', err); });
}

/** The shown video or song has ended. Like the folder watch, what this opens never overtakes a request of the user's. */
function onEnded(): void {
  if (state.atEnd !== 'next' || !state.currentPath || state.awaiting === state.request) return;
  const next = nextMedia(stepRing(), state.currentPath);
  if (next !== null) void openFile(next, false, false, true);
}

async function listSiblings(path: string): Promise<void> {
  const listing = ++state.listing;
  let siblings: string[] = [];
  try {
    siblings = await tiny().api.call('listSiblingFiles', { path });
  } catch (err) {
    log('Listing the folder', err);
  }
  if (listing !== state.listing) return;
  state.siblings = siblings;
  updateChevrons();
  // Keeps the list up to date from now on. A folder that can't be watched keeps this list.
  tiny().api.call('watchFolder', { path }).catch((err: unknown) => { log('Watching the folder', err); });
}

/**
 * Applies the shown file's folder's new list: stepping uses it from now on, and a
 * shown file that went gives way to the one that took its place, or the "can't be
 * found" card. A shown file still there isn't reloaded.
 */
function onFolderChanged({ folder, files }: BackendEvents['folder-changed']): void {
  const shown = state.currentPath;
  // A user's request waiting for a folder list wins over the old folder's watch.
  if (shown === null || state.awaiting === state.request || folder !== dirname(shown)) return;
  state.listing += 1; // A listing still in flight is older than this list.
  if (state.missing) {
    state.siblings = files;
    updateChevrons();
    // The file that went is back (restored from the Recycle Bin, say): show it again, once.
    if (files.includes(shown)) void openFile(shown, false, false, true);
    return;
  }
  const change = folderChange(state.siblings, files, shown);
  state.siblings = files;
  if (change.action === 'keep') {
    updateChevrons();
    return;
  }
  void removeRecent(shown);
  if (change.action === 'open') {
    void openFile(change.path, false, false, true);
    return;
  }
  host.clear();
  state.missing = true;
  void tiny().api.call('noteShown', { path: null }).catch(() => undefined);
  updateChevrons();
  showError(shown, 'not-found');
}

// --- Opening ---
async function fileStatus(path: string): Promise<FileStatus> {
  try {
    return await tiny().api.call('fileStatus', { path });
  } catch (err) {
    // The viewer reports a missing file itself if the check can't be made.
    log('Checking the file', err);
    return 'ok';
  }
}

/**
 * Shows a file. `fromOutside` is true for every way in but stepping: then the
 * file's folder is listed afresh for the chevrons. `checkExists` (Open Recent)
 * checks the file is still there and readable first; otherwise the viewer
 * reports a missing or unreadable file itself. `byItself` is true for a file the user
 * didn't ask for: one the folder watch or Play next opens.
 */
async function openFile(path: string, fromOutside: boolean, checkExists = false, byItself = false): Promise<void> {
  if (!byItself) state.request += 1;
  state.currentPath = path;
  state.missing = false;
  setTitle(path);
  btnEdit.disabled = false;
  if (fromOutside) {
    state.siblings = [];
    void listSiblings(path);
  }
  updateChevrons();
  showState('loading');

  const kind = classifyFile(path);
  const outcome = await host.load({ path, kind }, viewerFor(kind), checkExists
    ? async () => {
      const status = await fileStatus(path);
      if (status !== 'ok') throw new ViewerError(status);
    }
    : undefined, (percent) => { loadingPercent.textContent = ` ${String(percent)}%`; });
  if (outcome.status === 'overtaken') return;
  if (outcome.status === 'shown') {
    hud?.prepend(...(outcome.viewer.hudControls ?? []));
    // Left as they are until now, so they don't flicker from one song to the next.
    playback.hidden = !outcome.viewer.setRepeat;
    outcome.viewer.setRepeat?.(state.atEnd === 'repeat');
    outcome.viewer.onEnded = onEnded;
    showState('viewer');
    void tiny().api.call('noteShown', { path }).catch(() => undefined);
    await addRecent(path);
    return;
  }
  const { error } = outcome;
  if (!(error instanceof ViewerError)) log(`Showing ${path}`, error);
  const cause = error instanceof ViewerError ? error.reason : 'damaged';
  showError(path, cause);
  await (cause === 'not-found' ? removeRecent(path) : addRecent(path));
}

async function listFolder(path: string): Promise<string[]> {
  try {
    return await tiny().api.call('listFolder', { path });
  } catch {
    return []; // Not a folder, or not readable.
  }
}

/**
 * Opens the first file among `paths` this release can show, else the first file
 * in the first folder among them, else the first a later release will show (its
 * "coming soon" card), else the first path (the "not supported" card).
 */
async function openFirstOf(paths: readonly string[]): Promise<void> {
  const request = ++state.request;
  state.awaiting = request;
  const settle = (): void => { if (state.awaiting === request) state.awaiting = null; };
  try {
    // A folder can be named like a file (docs.txt): ask what each path is, not its extension.
    const kinds = await pathKinds(paths);
    if (request !== state.request) return; // Something newer was opened meanwhile.
    const isFolder = (index: number): boolean => kinds[index] === 'directory';
    const viewable = paths.find((p, i) => !isFolder(i) && isViewableFile(p));
    if (viewable !== undefined) {
      settle();
      await openFile(viewable, true);
      return;
    }
    for (const [i, path] of paths.entries()) {
      if (!isFolder(i)) continue;
      const [first] = await listFolder(path);
      if (request !== state.request) return;
      if (first !== undefined) {
        settle();
        await openFile(first, true);
        return;
      }
    }
    const target = paths.find((p, i) => !isFolder(i) && isSupportedFile(p)) ?? paths.find((_, i) => !isFolder(i)) ?? paths[0];
    settle();
    if (target !== undefined) await openFile(target, true);
  } finally {
    settle();
  }
}

/** The newest request that was a launch's. */
let launch = 0;
/** Settles once the launch files asked for last have been read. */
let reading: Promise<unknown> = Promise.resolve();
/** What a launch read when another had come already, for that one to open. */
let overtaken: string[] = [];

/**
 * Opens what the backend queued: files from the command line, Open with, or a second
 * launch. At boot with nothing queued, a page that WebView2's recovery reloaded gets
 * back the file it showed (the backend gives it once, never on a fresh start or after
 * another restore within a minute). It counts as asked for now, not when the backend
 * answers: whatever the user opens meanwhile stays.
 */
async function openLaunchFiles(atBoot = false): Promise<void> {
  const own = ++state.request;
  launch = own;
  let files: string[] = [];
  try {
    // One launch reads the queue at a time, in turn, so that the last of them has the newest files.
    const read = reading.then(() => tiny().api.call('consumeLaunchFiles'));
    reading = read.catch(() => undefined);
    files = await read;
    if (own !== launch) {
      // Two launches at once share a queue, which the first may have emptied for both: the newest opens these if there is nothing newer.
      if (files.length) overtaken = files;
      return;
    }
    if (!files.length) files = overtaken;
    overtaken = [];
    if (!files.length && atBoot) {
      const restored = await tiny().api.call('restoreAfterReload');
      if (restored) files = [restored];
    }
  } catch (err) {
    log('Reading launch files', err);
  }
  // Something newer may have been opened meanwhile, or another launch may be on its way.
  if (files.length && own === state.request) await openFirstOf(files);
}

async function pickAndOpen(): Promise<void> {
  const picked = await tiny().dialog.openFile({ types: [...VIEWABLE_EXTENSIONS] });
  if (picked) await openFile(picked, true);
}

// --- Popups: About, Keys and Make Default ---
renderKeyGroups(keyGroups);
// Make Default: Windows has its Default apps page and a button to it. Linux has the file manager's
// "Open with" and macOS has Finder's Get Info, so their popups explain those steps and have no button.
const makeDefaultSteps = byId(`make-default-${os}`, HTMLDivElement);
for (const each of ['windows', 'linux', 'macos'] as const) {
  byId(`make-default-${each}`, HTMLDivElement).hidden = each !== os;
}
byId('make-default-actions', HTMLDivElement).hidden = !onWindows;
const popups = {
  about: new Popup(byId('about', HTMLDivElement), byId('about-dialog', HTMLDialogElement), viewport, btnAboutCoffee),
  keys: new Popup(byId('keys', HTMLDivElement), byId('keys-dialog', HTMLDialogElement), viewport, keyGroups),
  makeDefault: new Popup(byId('make-default', HTMLDivElement), byId('make-default-dialog', HTMLDialogElement), viewport, onWindows ? btnDefaultApps : makeDefaultSteps),
};
type PopupName = keyof typeof popups;

function openPopup(): Popup | undefined {
  return Object.values(popups).find((p) => p.isOpen);
}

/** Shows one popup, closing a snip and any other popup first. */
function showPopup(name: PopupName): void {
  const popup = popups[name];
  if (popup.isOpen) return;
  snip.cancel();
  openPopup()?.close();
  popup.open();
}

// --- Native menu bar ---
function rebuildMenus(): void {
  const recentSubmenu: MenuItem[] = state.recentFiles.length
    ? [
        ...state.recentFiles.map((p, idx) => ({ id: `recent:${idx}`, label: baseName(p) })),
        { separator: true },
        { id: 'recent-clear', label: 'Clear Recent' },
      ]
    : [{ id: 'recent-empty', label: 'No Recent Files', enabled: false }];

  tiny().menu.set([
    {
      title: 'File',
      items: [
        { id: 'file-open', label: 'Open…', key: OPEN_MENU_KEY },
        { id: 'file-recent', label: 'Open Recent', submenu: recentSubmenu },
        { separator: true },
        { id: 'file-exit', label: 'Exit' },
      ],
    },
    {
      role: 'help',
      items: [
        { id: 'coffee', label: 'Buy Me A Coffee', icon: 'emoji:☕' },
        { id: 'keys', label: 'Keys', icon: 'emoji:⌨️' },
        { id: 'make-default', label: 'Make Default', icon: 'emoji:✅' },
        { id: 'about', label: 'About Prysmix', icon: 'emoji:ℹ️' },
      ],
    },
  ]);
}

async function onMenu(id: string): Promise<void> {
  if (id === 'file-open') {
    await pickAndOpen();
  } else if (id.startsWith('recent:')) {
    const target = state.recentFiles[Number(id.slice('recent:'.length))];
    if (target) await openFile(target, true, true);
  } else if (id === 'recent-clear') {
    await clearRecent();
  } else if (id === 'file-exit') {
    tiny().quit();
  } else if (id === 'coffee') {
    openExternally(DONATE_URL);
  } else if (id === 'keys') {
    showPopup('keys');
  } else if (id === 'make-default') {
    showPopup('makeDefault');
  } else if (id === 'about') {
    showPopup('about');
  }
}

tiny().menu.on((id) => { void onMenu(id); });

// --- Controls ---
btnPrev.addEventListener('click', () => { step(-1); });
btnNext.addEventListener('click', () => { step(1); });
btnRepeat.addEventListener('click', () => { toggleAtEnd('repeat'); });
btnPlayNext.addEventListener('click', () => { toggleAtEnd('next'); });
btnSnip.addEventListener('click', () => { snip.start(); });
btnEdit.addEventListener('click', () => {
  if (state.currentPath) openExternally(state.currentPath);
});
btnSupport.addEventListener('click', () => { openExternally(DONATE_URL); });
btnAboutCoffee.addEventListener('click', () => { openExternally(DONATE_URL); });
btnDefaultApps.addEventListener('click', () => { openExternally(DEFAULT_APPS_URL); });
attachSizingGrip(byId('grip', HTMLSpanElement));

// The shell's keys, dispatched through the one key table in help/keys.ts.
window.addEventListener('keydown', (e) => {
  const action = shellAction(e);
  const popup = openPopup();
  if (popup) {
    if (action === 'close') {
      e.preventDefault();
      popup.close();
    }
    return;
  }
  const viewer = host.viewer;
  if (action === 'snip') {
    if (!btnSnip.disabled) snip.start();
  } else if (action === 'fit') viewer?.fit?.();
  else if (action === 'actual-size') viewer?.actualSize?.();
  else if (action === 'keys') {
    e.preventDefault();
    showPopup('keys');
  }
});

// The arrows step through the folder, caught on the way down so a focused video
// or audio player never seeks with them instead. On the document, below Snip's
// window-level catch, so they do nothing while a snip is being drawn.
document.addEventListener('keydown', (e) => {
  if (shellAction(e) !== 'step' || openPopup() || e.shiftKey) return;
  e.preventDefault();
  step(e.key === 'ArrowLeft' ? -1 : 1);
}, true);

// Files dropped on the window, or sent by the OS. Until recentFiles has loaded, the
// last of them waits, so opening it can't write an empty list over the stored one.
let booted = false;
let earlyDrop: readonly string[] | null = null;
tiny().win.onDrop((paths) => {
  if (booted) void openFirstOf(paths);
  else earlyDrop = paths;
});
tiny().api.on('files-opened', () => {
  if (booted) void openLaunchFiles();
  // Boot fetches the queue itself. A drop before this is the older of the two.
  else earlyDrop = null;
});
tiny().api.on('folder-changed', onFolderChanged);

// --- Boot ---
// Each step stands alone: a failing bridge call is logged and never stops the menus or a launch file.
async function boot(): Promise<void> {
  showState('splash');
  setTitle(null);
  try {
    await setUpWindow();
  } catch (err) {
    log('Setting up the window', err);
  }
  try {
    const saved = await tiny().store.get('recentFiles');
    storedRecent = normalizeRecent(saved);
    state.recentFiles = storedRecent;
    // spec/interfaces: a stored null is rewritten as [].
    if (saved === null) await tiny().store.set('recentFiles', []);
  } catch (err) {
    log('Reading recent files', err);
  }
  try {
    applyAtEnd(normalizeAtEnd(await tiny().store.get('atEnd')));
  } catch (err) {
    log('Reading Repeat and Play next', err);
  }
  rebuildMenus();
  booted = true;
  // A drop came after the app was started, with a file or without: it is the newer request.
  const launching = openLaunchFiles(true);
  if (earlyDrop) void openFirstOf(earlyDrop);
  await launching;
}

void boot();
