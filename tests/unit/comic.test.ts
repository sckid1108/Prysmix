import { readFileSync } from 'node:fs';
import { libarchiveWasm } from 'libarchive-wasm';
import { describe, expect, it, vi } from 'vitest';
import { type ComicDeps, isPage, openComic, SILENCE_LIMIT_MS } from '../../src/frontend/archives/comic';
import { archiveKind, MAX_PAGE_BYTES, unpackPages, type UnpackMessage } from '../../src/frontend/archives/unpack';
import type { ViewerError } from '../../src/frontend/viewers/types';
import { sourceOf, zip } from './zip-build';

const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(`tests/fixtures/books/${name}`));
const never = new AbortController().signal;
const JPEG = Uint8Array.of(0xff, 0xd8, 0xff, 1);

async function reason(promise: Promise<unknown>): Promise<string> {
  const err = await promise.then(() => null, (e: unknown) => e);
  expect(err).toMatchObject({ name: 'ViewerError' });
  return (err as ViewerError).reason;
}

describe('isPage', () => {
  it('takes pictures of every type the image viewer shows, and nothing else', () => {
    for (const name of ['001.jpg', 'Vol 1/p02.PNG', 'a/b/c.webp', 'x.avif', 'x.tif', 'x.jp2', 'x.jxl']) expect(isPage(name), name).toBe(true);
    for (const name of ['ComicInfo.xml', 'readme.txt', 'x.svg', 'x.exe', 'x.dng', 'noext']) expect(isPage(name), name).toBe(false);
  });

  it("leaves out macOS's copies and hidden files", () => {
    for (const name of ['__MACOSX/Vol 1/._p1.jpg', 'Vol 1/._p1.jpg', '.thumbs/p1.jpg']) expect(isPage(name), name).toBe(false);
  });
});

describe('archiveKind', () => {
  it('goes by the bytes, not the name', () => {
    expect(archiveKind(zip([{ name: 'a', data: 'a' }]))).toBe('zip');
    for (const [name, kind] of [['sample.cbz', 'zip'], ['sample.cbr', 'packed'], ['sample.cb7', 'packed'], ['sample.cbt', 'packed']] as const) {
      expect(archiveKind(fixture(name)), name).toBe(kind);
    }
    expect(archiveKind(JPEG)).toBeNull();
    expect(archiveKind(new Uint8Array(600))).toBeNull();
  });
});

describe('unpackPages', () => {
  async function unpack(bytes: Uint8Array): Promise<UnpackMessage[]> {
    const messages: UnpackMessage[] = [];
    unpackPages(await libarchiveWasm(), bytes, isPage, (message) => { messages.push(message); });
    return messages;
  }
  const names = (messages: UnpackMessage[]): string[] => messages.flatMap((m) => (m.kind === 'page' ? [m.name] : []));

  it.each(['sample.cbr', 'sample.cb7', 'sample.cbt'])('gives each picture in %s, then the end', async (name) => {
    const messages = await unpack(fixture(name));
    expect(names(messages).sort()).toEqual(['Pages/page1.png', 'Pages/page10.png', 'Pages/page2.png']);
    for (const m of messages) if (m.kind === 'page') expect([...m.bytes?.slice(0, 4) ?? []]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    expect(messages.at(-1)).toEqual({ kind: 'end', reason: null });
  });

  it.each(['protected.cbr', 'protected-names.cbr', 'protected.cb7'])('says %s is protected', async (name) => {
    const messages = await unpack(fixture(name));
    expect(names(messages)).toEqual([]);
    expect(messages.at(-1)).toEqual({ kind: 'end', reason: 'protected' });
  });

  it('gives the pictures before the cut in a cut-off archive, and says it is damaged', async () => {
    const whole = fixture('sample.cbt');
    const messages = await unpack(whole.slice(0, Math.floor(whole.length / 2)));
    expect(names(messages).length).toBeGreaterThan(0);
    expect(messages.at(-1)).toEqual({ kind: 'end', reason: 'damaged' });
  });

  /** A libarchive of these entries, for what no fixture can be. */
  function archiveOf(entries: { name: string; size: number; encrypted?: boolean; gives?: number }[], error = '') {
    let at = -1;
    const read = vi.fn(() => entries[at]?.gives ?? entries[at]?.size ?? 0);
    const libarchive = {
      module: { _malloc: () => 8, _free: vi.fn(), HEAP8: { set: vi.fn(), slice: () => new Int8Array(4) } },
      read_new_memory: () => 1, read_has_encrypted_entries: () => 0, read_data_skip: vi.fn(), read_data: read,
      read_next_entry: () => (++at < entries.length ? 1 : 0), entry_filetype: () => 32768, error_string: () => error,
      entry_pathname: () => entries[at]?.name ?? '', entry_size: () => entries[at]?.size ?? 0, entry_is_encrypted: () => (entries[at]?.encrypted ? 1 : 0),
    };
    const messages: UnpackMessage[] = [];
    unpackPages(libarchive as never, new Uint8Array(1), isPage, (message) => { messages.push(message); });
    return { read, told: messages.map((m) => (m.kind === 'page' ? [m.name, m.bytes !== null] : m.reason)) };
  }

  it('never unpacks a picture over the limit, but gives its place, and the ones after it', () => {
    const { read, told } = archiveOf([{ name: '1.jpg', size: 4 }, { name: '2.jpg', size: MAX_PAGE_BYTES + 1 }, { name: '3.jpg', size: 4 }]);
    expect(read).toHaveBeenCalledTimes(2);
    expect(told).toEqual([['1.jpg', true], ['2.jpg', false], ['3.jpg', true], null]);
  });

  it('stops at the most a comic may unpack to, and says so', () => {
    const { told } = archiveOf(Array.from({ length: 11 }, (_, i) => ({ name: `${String(i)}.jpg`, size: MAX_PAGE_BYTES })));
    expect(told).toHaveLength(11);
    expect(told.at(-1)).toBe('too-large');
  });

  it('never gives part of a picture', () => {
    expect(archiveOf([{ name: '1.jpg', size: 4 }, { name: '2.jpg', size: 4, gives: 2 }]).told).toEqual([['1.jpg', true], 'damaged']);
  });
});

/** A worker that does nothing but what the test tells it. */
class FakeWorker extends EventTarget {
  readonly terminate = vi.fn();
  readonly postMessage = vi.fn();
  say(data: UnpackMessage): void { this.dispatchEvent(new MessageEvent('message', { data })); }
}

describe('openComic', () => {
  const pagesOf = (bytes: Uint8Array): { deps: ComicDeps; worker: FakeWorker; make: ReturnType<typeof vi.fn> } => {
    const worker = new FakeWorker();
    const make = vi.fn(() => worker as unknown as Worker);
    return { deps: { openSource: () => Promise.resolve(sourceOf(bytes)), makeWorker: make }, worker, make };
  };
  const page = (name: string): UnpackMessage => ({ kind: 'page', name, bytes: JPEG.slice() });
  const started = (worker: FakeWorker) => vi.waitFor(() => { expect(worker.postMessage).toHaveBeenCalled(); });

  it("lists a .cbz's pictures in reading order, and reads each when it is asked for", async () => {
    const { deps, make } = pagesOf(zip([
      { name: 'Vol/p10.jpg', data: 'ten' }, { name: 'Vol/P2.jpg', data: 'two' }, { name: 'ComicInfo.xml', data: '<x/>' }, { name: 'Vol/p1.jpg', data: 'one' },
    ]));
    const comic = await openComic('/c/a.cbr', never, undefined, deps);
    expect(comic.pages).toEqual(['Vol/p1.jpg', 'Vol/P2.jpg', 'Vol/p10.jpg']);
    expect(new TextDecoder().decode(await comic.read(2))).toBe('ten');
    // A ZIP needs no worker, whatever the file is called.
    expect(make).not.toHaveBeenCalled();
  });

  it('collects what the worker unpacks, puts it in order, reports progress and lets the worker go', async () => {
    const { deps, worker } = pagesOf(fixture('sample.cbr'));
    const progress = vi.fn();
    const opening = openComic('/c/a.cbr', never, progress, deps);
    await started(worker);
    worker.say({ kind: 'page', name: 'p10.jpg', bytes: new Uint8Array(fixture('sample.cbr').length) });
    worker.say(page('p2.jpg'));
    worker.say({ kind: 'end', reason: null });
    const comic = await opening;
    expect(comic).toMatchObject({ pages: ['p2.jpg', 'p10.jpg'], incomplete: false });
    expect([...await comic.read(0)]).toEqual([...JPEG]);
    expect(progress).toHaveBeenCalledWith(99);
    expect(worker.terminate).toHaveBeenCalled();
  });

  it('shows the pages a damaged archive did give, and its card when it gave none', async () => {
    const some = pagesOf(fixture('sample.cb7'));
    const opening = openComic('/c/a.cb7', never, undefined, some.deps);
    await started(some.worker);
    some.worker.say(page('p1.jpg'));
    some.worker.say({ kind: 'end', reason: 'damaged' });
    expect(await opening).toMatchObject({ pages: ['p1.jpg'], incomplete: true });

    const none = pagesOf(fixture('sample.cb7'));
    const failing = reason(openComic('/c/a.cb7', never, undefined, none.deps));
    await started(none.worker);
    none.worker.say({ kind: 'end', reason: 'protected' });
    expect(await failing).toBe('protected');
  });

  it.each(['protected', 'too-large'] as const)('never passes the first pages of a comic that is %s for all of it', async (why) => {
    const { deps, worker } = pagesOf(fixture('sample.cbr'));
    const opening = reason(openComic('/c/a.cbr', never, undefined, deps));
    await started(worker);
    worker.say(page('p1.jpg'));
    worker.say({ kind: 'end', reason: why });
    expect(await opening).toBe(why);
  });

  it('gives a .cbz with any encrypted page the protected card', async () => {
    const some = [{ name: '1.jpg', data: 'one' }, { name: '2.jpg', data: 'two', flags: 1 }];
    expect(await reason(openComic('/c/a.cbz', never, undefined, pagesOf(zip(some)).deps))).toBe('protected');
  });

  it('keeps the place of a page that is too large, between the ones around it', async () => {
    const { deps, worker } = pagesOf(fixture('sample.cbr'));
    const opening = openComic('/c/a.cbr', never, undefined, deps);
    await started(worker);
    worker.say(page('1.jpg'));
    worker.say({ kind: 'page', name: '2.jpg', bytes: null });
    worker.say(page('3.jpg'));
    worker.say({ kind: 'end', reason: null });
    const comic = await opening;
    expect(comic.pages).toEqual(['1.jpg', '2.jpg', '3.jpg']);
    expect(await reason(comic.read(1))).toBe('too-large');
    expect([...await comic.read(2)]).toEqual([...JPEG]);
  });

  it('shows both of two pages with one name, in the order they were packed', async () => {
    const text = async (comic: Awaited<ReturnType<typeof openComic>>, i: number): Promise<string> => new TextDecoder().decode(await comic.read(i));
    const zipped = await openComic('/c/a.cbz', never, undefined, pagesOf(zip([{ name: 'v/1.png', data: 'A' }, { name: '0.png', data: '0' }, { name: 'v\\1.png', data: 'B' }])).deps);
    expect(zipped.pages).toEqual(['0.png', 'v/1.png', 'v/1.png']);
    expect([await text(zipped, 1), await text(zipped, 2)]).toEqual(['A', 'B']);
    const { deps, worker } = pagesOf(fixture('sample.cbr'));
    const opening = openComic('/c/a.cbr', never, undefined, deps);
    await started(worker);
    for (const data of ['A', 'B']) worker.say({ kind: 'page', name: '1.png', bytes: new TextEncoder().encode(data) });
    worker.say({ kind: 'end', reason: null });
    const packed = await opening;
    expect([await text(packed, 0), await text(packed, 1)]).toEqual(['A', 'B']);
  });

  it('shows the whole pages of a .cbz cut short, and says it is incomplete', async () => {
    const whole = fixture('sample.cbz');
    const open = (bytes: Uint8Array) => openComic('/c/a.cbz', never, undefined, pagesOf(bytes).deps);
    expect(await open(whole)).toMatchObject({ incomplete: false });
    const footless = await open(whole.slice(0, -22));
    expect(footless).toMatchObject({ pages: ['Pages/page1.png', 'Pages/page2.png', 'Pages/page10.png'], incomplete: true });
    expect((await footless.read(2)).length).toBe(5184);
    // Cut inside the second picture packed.
    expect((await open(whole.slice(0, whole.indexOf(0x50, 200) + 6000))).incomplete).toBe(true);
    expect(await reason(open(whole.slice(0, 100)))).toBe('damaged');
  });

  it('gives a file that is no archive, or holds no pictures, the damaged card', async () => {
    const { deps, make } = pagesOf(JPEG);
    expect(await reason(openComic('/c/a.cbr', never, undefined, deps))).toBe('damaged');
    expect(make).not.toHaveBeenCalled();
    expect(await reason(openComic('/c/a.cbz', never, undefined, pagesOf(zip([{ name: 'a.txt', data: 'a' }])).deps))).toBe('damaged');
  });

  it('stops the worker when it crashes, or when a newer file is opened', async () => {
    const crash = pagesOf(fixture('sample.cbr'));
    const failing = reason(openComic('/c/a.cbr', never, undefined, crash.deps));
    await started(crash.worker);
    crash.worker.dispatchEvent(new Event('error'));
    expect(await failing).toBe('damaged');
    expect(crash.worker.terminate).toHaveBeenCalled();

    const overtaken = pagesOf(fixture('sample.cbr'));
    const controller = new AbortController();
    const opening = openComic('/c/a.cbr', controller.signal, undefined, overtaken.deps);
    await started(overtaken.worker);
    controller.abort(new Error('overtaken'));
    await expect(opening).rejects.toThrow('overtaken');
    expect(overtaken.worker.terminate).toHaveBeenCalled();
  });

  it('gives up on a worker that falls silent: a malformed archive can loop for ever', async () => {
    vi.useFakeTimers();
    try {
      const { deps, worker } = pagesOf(fixture('sample.cbr'));
      const opening = openComic('/c/a.cbr', never, undefined, deps);
      await vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS - 1);
      worker.say(page('p1.jpg'));
      await vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS - 1);
      expect(worker.terminate).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(worker.terminate).toHaveBeenCalled();
      // What it gave before that is still shown.
      expect((await opening).pages).toEqual(['p1.jpg']);
    } finally {
      vi.useRealTimers();
    }
  });
});
