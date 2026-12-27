import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Page } from '@playwright/test';
import { encodeBase64 } from '../../src/shared/bytes';
import { installTinyMock, openApp, type TinyMockOptions } from './tiny-mock';

/** A file in tests/fixtures, as a full path on this computer. */
export const fixture = (name: string): string => resolve('tests/fixtures', name);

/** Where the routed file URLs point: the dev server's origin, which Playwright can serve from disk. */
const DISK = '/__disk/';

/**
 * The page comes from the Vite dev server, an http origin that may not read file:
 * URLs as tinyjs's own page may. So the mock's `tiny.fileURL` result is moved onto
 * this origin, unchanged after `file:///`, and served from `onDisk` of that file's
 * path. Every file URL the page asks for lands in the returned list. Install it
 * before the mock: it wraps the bridge as the mock puts it on the window.
 */
async function serveFileUrls(page: Page, onDisk: (path: string) => string): Promise<string[]> {
  const asked: string[] = [];
  await page.addInitScript((disk: string) => {
    let bridge: { fileURL: (path: string) => string } | undefined;
    // Another wrapper, such as serveFileBytes's, may be waiting for the bridge too.
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called below with `window` as `this`
    const earlier = Object.getOwnPropertyDescriptor(window, 'tiny')?.set;
    Object.defineProperty(window, 'tiny', {
      configurable: true,
      get: () => bridge,
      set: (value: { fileURL: (path: string) => string }) => {
        const fileURL = value.fileURL;
        value.fileURL = (path) => fileURL(path).replace('file:///', disk);
        bridge = value;
        earlier?.call(window, value);
      },
    });
  }, DISK);
  await page.route(`**${DISK}**`, async (route) => {
    const fileUrl = `file:///${new URL(route.request().url()).pathname.slice(DISK.length)}`;
    asked.push(fileUrl);
    await route.fulfill({ path: onDisk(fileURLToPath(fileUrl)) });
  });
  return asked;
}

/** Where the page fetches a file's bytes, in place of the backend reading them. */
const BYTES = '/__bytes';

interface FileArgs { path: string; offset?: number; length?: number }
interface Bridge { api: { call: (name: string, args?: FileArgs) => Promise<unknown> } }

/**
 * Makes the mocked bridge read the real file at `onDisk(path)`: readFileBytes returns
 * its bytes and readFileRange the range asked for, each as base64, and fileSize its
 * size, where the mock was given none for it (the mock says 0 for those). A file that
 * isn't there rejects with 'not-found', a plain string as tinyjs's bridge rejects.
 * Install it before the mock: it wraps the bridge as the mock puts it on the window.
 */
export async function serveFileBytes(page: Page, onDisk: (path: string) => string = (path) => path): Promise<void> {
  await page.route((url) => url.pathname === BYTES, async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const bytes = await readFile(onDisk(query.get('path') ?? '')).catch(() => null);
    if (!bytes) {
      await route.fulfill({ status: 404 });
    } else if (query.has('size')) {
      await route.fulfill({ body: String(bytes.length) });
    } else {
      // As the backend's readFileRange: fewer bytes near the end, none past it.
      const offset = Number(query.get('offset') ?? 0);
      const end = query.has('length') ? offset + Number(query.get('length')) : bytes.length;
      await route.fulfill({ body: encodeBase64(bytes.subarray(offset, end)) });
    }
  });
  await page.addInitScript((url: string) => {
    let bridge: Bridge | undefined;
    // Another wrapper, such as clipboard.ts's recordClipboard, may be waiting for the bridge too.
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called below with `window` as `this`
    const earlier = Object.getOwnPropertyDescriptor(window, 'tiny')?.set;
    const read = (query: string): Promise<string> =>
      fetch(`${url}?${query}`).then((r) => (r.ok ? r.text() : Promise.reject('not-found'))); // eslint-disable-line @typescript-eslint/prefer-promise-reject-errors
    Object.defineProperty(window, 'tiny', {
      configurable: true,
      get: () => bridge,
      set: (value: Bridge) => {
        const call = value.api.call;
        value.api.call = (name, args) => {
          // Still made, so the mock records it.
          const result = call(name, args);
          if (!args) return result;
          const path = `path=${encodeURIComponent(args.path)}`;
          if (name === 'readFileBytes' || name === 'readSiblingBytes') return read(path);
          if (name === 'readFileRange') return read(`${path}&offset=${String(args.offset)}&length=${String(args.length)}`);
          // A size the test gave the mock stands.
          if (name === 'fileSize' || name === 'siblingSize') return result.then((size) => (size === 0 ? read(`${path}&size`).then(Number) : size));
          return result;
        };
        bridge = value;
        earlier?.call(window, value);
      },
    });
  }, BYTES);
}

/**
 * Opens `paths[0]` as a launch file, with `paths` as its folder. Returns the file URLs the page loads,
 * each served from `onDisk` of its path (the file itself, unless given). Repeat is on unless `atEnd` says
 * otherwise: the fixtures last 2 seconds, so a test that finds one playing would else race its end.
 */
export async function openMedia(
  page: Page, paths: string[], onDisk: (path: string) => string = (path) => path, atEnd: TinyMockOptions['atEnd'] = 'repeat',
): Promise<string[]> {
  const asked = await serveFileUrls(page, onDisk);
  await installTinyMock(page, { launchFiles: [paths[0] ?? ''], siblings: paths, atEnd });
  await openApp(page);
  return asked;
}

/**
 * Records every request the page makes that isn't to the app's own dev server. data: URLs stay in the
 * page, and a blob: URL counts as the origin that made it. Prysmix never fetches from the web, so the
 * returned list must stay empty. Call it before the page loads.
 */
export function watchOffOrigin(page: Page): string[] {
  const offsite: string[] = [];
  page.on('request', (req) => {
    const raw = new URL(req.url());
    const url = raw.protocol === 'blob:' ? new URL(raw.pathname) : raw;
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && url.protocol !== 'data:') offsite.push(req.url());
  });
  return offsite;
}

/** Counts the workers the page starts, and how many are still running, read back with `workers`. Call it before the page loads. */
export async function countWorkers(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const workers = { started: 0, alive: 0 };
    Object.assign(window, { __workers: workers });
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(...args: ConstructorParameters<typeof Worker>) {
        super(...args);
        workers.started += 1;
        workers.alive += 1;
      }
      override terminate(): void {
        workers.alive -= 1;
        super.terminate();
      }
    };
  });
}

export const workers = (page: Page): Promise<{ started: number; alive: number }> =>
  page.evaluate(() => (window as unknown as { __workers: { started: number; alive: number } }).__workers);

/**
 * Waits until the opened file has finished loading: the loading pill gone, and the viewer or the error card
 * shown in its place, within `timeout` ms.
 */
export async function loaded(page: Page, timeout: number): Promise<void> {
  await expect(page.locator('#viewport')).toHaveAttribute('data-state', /^(viewer|error)$/, { timeout });
}

/**
 * How long a file decoded by ImageMagick may take to show, or to fail with its card. Each test's page fetches
 * and compiles ImageMagick's WASM afresh for its first such file, which takes far longer when a full run has
 * many browsers at once.
 */
export const MAGICK_LOAD_TIMEOUT_MS = 30_000;

/**
 * A whole ImageMagick test's budget: opening the page can take 8 s under a full run, before ImageMagick starts
 * and decodes, so Playwright's default 30 s is not enough.
 */
export const MAGICK_TEST_TIMEOUT_MS = 60_000;

/**
 * How long a film may take to start converted. FFmpeg's WASM is fetched and compiled afresh for each test's
 * page, which takes far longer when a full run has many browsers at once.
 */
export const CONVERT_LOAD_TIMEOUT_MS = 20_000;

/**
 * How long a 2D drawing may take to show, or to fail with its card. LibreDWG's WASM engine is fetched and
 * started afresh for the first drawing of each test's page, which takes far longer when a full run has many
 * browsers at once.
 */
export const CAD2D_LOAD_TIMEOUT_MS = 30_000;

/**
 * A whole 2D CAD test's budget: opening the page can take 8 s under a full run, before LibreDWG starts and
 * reads the drawing, so Playwright's default 30 s is not enough.
 */
export const CAD2D_TEST_TIMEOUT_MS = 60_000;
/**
 * How long a 3D file may take to load, draw and come to rest, or to fail with its card. SwiftShader draws in
 * software and OpenCascade parses on a worker: both slow down a lot when a full run has many browsers at once.
 */
export const THREE_D_LOAD_TIMEOUT_MS = 30_000;

/**
 * A whole 3D test's budget. Under a full run, opening the page alone can take 8 s and a CAD part 20 s, before
 * the test turns, zooms or redraws the view on SwiftShader, so Playwright's default 30 s is not enough.
 */
export const THREE_D_TEST_TIMEOUT_MS = 90_000;

/**
 * How long a view must stay unchanged, once the mouse is up, to count as stopped. It is a window to watch for
 * drift in, not a wait for loading: readings are taken after the next frame, so a late redraw still shows.
 */
export const STILL_FOR_MS = 400;

/**
 * Resolves after the page's next animation frame. The 3D view draws in a frame callback it asks for when
 * something changes, which runs before this one: a reading taken after it sees that change drawn, however
 * slowly the frames come.
 */
export function nextFrame(page: Page): Promise<void> {
  return page.evaluate(() => new Promise<void>((done) => { requestAnimationFrame(() => { done(); }); }));
}

/**
 * Reads the view `every` ms until two readings in a row have the same digest, so the view has stopped moving,
 * and returns the last one. `read` should take its reading after nextFrame.
 */
export async function steady<T extends { digest: number }>(read: () => Promise<T>, every: number): Promise<T> {
  let last = await read();
  await expect.poll(async () => {
    const next = await read();
    const same = next.digest === last.digest;
    last = next;
    return same;
  }, { intervals: [every], timeout: THREE_D_LOAD_TIMEOUT_MS }).toBe(true);
  return last;
}

export const player =(page: Page) => page.locator('#stage :is(video, audio)');

export function currentTime(page: Page): Promise<number> {
  return player(page).evaluate((el: HTMLMediaElement) => el.currentTime);
}

export function isPaused(page: Page): Promise<boolean> {
  return player(page).evaluate((el: HTMLMediaElement) => el.paused);
}

/** Waits until the player is past its start and still going, with sound on and its controls shown. */
export async function expectPlaying(page: Page): Promise<void> {
  await expect.poll(() => currentTime(page)).toBeGreaterThan(0.1);
  expect(await player(page).evaluate((el: HTMLMediaElement) => ({ paused: el.paused, muted: el.muted, controls: el.controls })))
    .toEqual({ paused: false, muted: false, controls: true });
}
