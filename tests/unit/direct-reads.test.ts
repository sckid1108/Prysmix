import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeBase64 } from '../../src/shared/bytes';

type Bridge = typeof import('../../src/shared/bridge');

const DIR = '/home/ana/Books';
const PATH = `${DIR}/big.pdf`;
/** 1000 bytes, no two neighbours alike, so bytes from the wrong place show. */
const BYTES = Uint8Array.from({ length: 1000 }, (_, i) => (i * 7) % 251);

/** A failure as tiny.files gives one: a DOMException with the system's code on `.errno`. */
function filesError(name: string, errno?: string): DOMException {
  const err = new DOMException(`read: ${name}`, name);
  if (errno) Object.defineProperty(err, 'errno', { value: errno });
  return err;
}

interface Fakes {
  /** Every backend call the page made, by name. */
  calls: string[];
  /** Tokens the page opened with tiny.files.fromGrant. */
  opened: string[];
  /** Bytes the page read itself through tiny.files. */
  bytesReadDirectly: number;
  /** Folders whose native handle is held now. */
  held: Set<string>;
  /** How many URL records tinyjs keeps. */
  urls: number;
}

interface FakeOptions {
  /** False: no tiny.files at all. */
  files?: boolean;
  fromGrant?: () => never;
  read?: () => never;
  /** More files on the disk, by full path. */
  disk?: Record<string, Uint8Array>;
  /** Whether the backend can take a folder grant back, as the patched tinyjs can (Windows). */
  revokes?: boolean;
  /** Folders whose grant fails this many times before it works. */
  failingGrants?: Record<string, number>;
  /** Full paths that are links (symlinks, junctions): tinyjs refuses to open them by name (ELOOP). */
  links?: string[];
}

/**
 * The page's `tiny`: an api.call answering as the backend does from a small disk
 * (base64 bytes, and grantFolderRead tokens), and, unless `files` is false, a
 * tiny.files whose folder grants open names a folder at a time as tinyjs's rooted
 * handles do, refusing links, with lazy files as tinyjs's. `fromGrant` and `read`
 * stand in for how tinyjs fails.
 */
function fakeTiny(opts: FakeOptions = {}): Fakes {
  const fakes: Fakes = { calls: [], opened: [], bytesReadDirectly: 0, held: new Set(), urls: 0 };
  const disk: Record<string, Uint8Array> = { [PATH]: BYTES, ...opts.disk };
  const links = new Set(opts.links ?? []);
  const fileAt = (path: string): Uint8Array => {
    const bytes = disk[path];
    // tinyjs sends a failed backend call to the page as its message, a plain string.
    if (!bytes) throw 'not-found'; // eslint-disable-line @typescript-eslint/only-throw-error
    return bytes;
  };
  const isFolder = (path: string): boolean => Object.keys(disk).some((p) => p.startsWith(`${path}/`));

  const call = (name: string, params: { path: string; document?: string; offset?: number; length?: number }): Promise<unknown> => {
    fakes.calls.push(name);
    return Promise.resolve().then(() => {
      if (name === 'grantFolderRead') {
        if (!isFolder(params.path)) throw 'not-found'; // eslint-disable-line @typescript-eslint/only-throw-error
        const failures = opts.failingGrants?.[params.path] ?? 0;
        if (failures > 0) {
          opts.failingGrants = { ...opts.failingGrants, [params.path]: failures - 1 };
          throw 'EIO: busy'; // eslint-disable-line @typescript-eslint/only-throw-error
        }
        fakes.held.add(params.path);
        return `token:${params.path}`;
      }
      if (name === 'revokeFolderRead') return opts.revokes ? fakes.held.delete((params as unknown as { token: string }).token.replace(/^token:/, '')) : false;
      const bytes = fileAt(params.path);
      if (name === 'readFileBytes' || name === 'readSiblingBytes') return encodeBase64(bytes);
      if (name === 'fileSize' || name === 'siblingSize') return bytes.length;
      if (name === 'readFileRange') {
        const offset = params.offset ?? 0;
        return encodeBase64(bytes.subarray(offset, offset + (params.length ?? 0)));
      }
      throw new Error(`The fake backend has no ${name}.`);
    });
  };

  /** As tinyjs's LazyFile: a view of [start, end) that reads only when asked. */
  const lazyFile = (bytes: Uint8Array, start: number, end: number) => ({
    size: end - start,
    slice(a: number, b: number) {
      const clamp = (x: number): number => Math.min(Math.max(x, 0), end - start);
      const s = clamp(a);
      return lazyFile(bytes, start + s, start + Math.max(clamp(b), s));
    },
    arrayBuffer: () => {
      if (opts.read) opts.read();
      fakes.bytesReadDirectly += end - start;
      return Promise.resolve(bytes.slice(start, end).buffer);
    },
  });

  /** As tinyjs's rooted directory handle: names only, links refused. */
  const folderHandle = (dir: string) => ({
    kind: 'directory',
    getFileHandle: (name: string) => {
      const path = `${dir}/${name}`;
      if (links.has(path)) return Promise.reject(filesError('NotAllowedError', 'ELOOP'));
      const bytes = disk[path];
      if (!bytes) return Promise.reject(filesError('NotFoundError', 'ENOENT'));
      return Promise.resolve({
        kind: 'file',
        getFile: () => Promise.resolve(lazyFile(bytes, 0, bytes.length)),
        url: () => Promise.resolve(`app://files/${path}/${String(++fakes.urls)}`),
      });
    },
    getDirectoryHandle: (name: string) => {
      const path = `${dir}/${name}`;
      if (links.has(path)) return Promise.reject(filesError('NotAllowedError', 'ELOOP'));
      if (!isFolder(path)) return Promise.reject(filesError('NotFoundError', 'ENOENT'));
      return Promise.resolve(folderHandle(path));
    },
  });

  const files = {
    fromGrant: (token: string) => {
      fakes.opened.push(token);
      if (opts.fromGrant) opts.fromGrant();
      return Promise.resolve(folderHandle(token.replace(/^token:/, '')));
    },
  };

  vi.stubGlobal('tiny', {
    api: { call },
    fileURL: (path: string) => `file-url:${path}`,
    ...(opts.files === false ? {} : { files }),
  });
  return fakes;
}

// The bridge decides once per page whether it can read files itself, so each test loads a fresh copy.
let bridge: Bridge;
beforeEach(async () => {
  vi.resetModules();
  bridge = await import('../../src/shared/bridge');
});

describe('reading files through tiny.files', () => {
  it('reads a whole file from the granted handle, not through the backend', async () => {
    const fakes = fakeTiny();
    expect(await bridge.readFileBytes(PATH)).toEqual(BYTES);
    expect(fakes.calls).toEqual(['grantFolderRead']);
    expect(fakes.opened).toEqual([`token:${DIR}`]);
    expect(fakes.bytesReadDirectly).toBe(BYTES.length);
  });

  it('gives a file source its size from the lazy file, and reads exactly each slice asked for', async () => {
    const fakes = fakeTiny();
    const source = await bridge.openFileSource(PATH);
    expect(source.size).toBe(BYTES.length);
    expect(await source.read(300, 64)).toEqual(BYTES.slice(300, 364));
    expect(await source.read(990, 64)).toEqual(BYTES.slice(990));
    expect(await source.read(5000, 64)).toEqual(new Uint8Array(0));
    expect(fakes.bytesReadDirectly).toBe(64 + 10);
    // One grant and one handle for the source, however many pieces it reads.
    expect(fakes.calls).toEqual(['grantFolderRead']);
    expect(fakes.opened).toHaveLength(1);
  });
});

describe('falling back to the backend', () => {
  it('reads through the backend where tinyjs says the page cannot (NotSupportedError), and stops trying', async () => {
    const fakes = fakeTiny({ fromGrant: () => { throw filesError('NotSupportedError'); } });
    expect(await bridge.readFileBytes(PATH)).toEqual(BYTES);
    const source = await bridge.openFileSource(PATH);
    expect(source.size).toBe(BYTES.length);
    expect(await source.read(300, 64)).toEqual(BYTES.slice(300, 364));
    // Only the first read paid for the failed try.
    expect(fakes.calls).toEqual(['grantFolderRead', 'readFileBytes', 'fileSize', 'readFileRange']);
    expect(fakes.bytesReadDirectly).toBe(0);
  });

  it('reads through the backend where there is no tiny.files at all', async () => {
    const fakes = fakeTiny({ files: false });
    expect(await bridge.readFileBytes(PATH)).toEqual(BYTES);
    expect(await (await bridge.openFileSource(PATH)).read(990, 64)).toEqual(BYTES.slice(990));
    expect(fakes.calls).toEqual(['readFileBytes', 'fileSize', 'readFileRange']);
  });
});

describe('a file the page can not read', () => {
  it('rejects as not-found for a missing file, as the backend read did', async () => {
    const fakes = fakeTiny();
    const err: unknown = await bridge.readFileBytes('/home/ana/Books/gone.pdf').catch((e: unknown) => e);
    expect(bridge.readFileErrorOf(err)).toBe('not-found');
    expect(bridge.readFileErrorOf(await bridge.openFileSource('/home/ana/Books/gone.pdf').catch((e: unknown) => e))).toBe('not-found');
    // The folder was granted once, and its handle said the file isn't there: nothing fell back to the backend.
    expect(fakes.calls).toEqual(['grantFolderRead']);
  });

  it.each([
    ['NotFoundError', 'ENOENT', 'not-found'],
    ['NotAllowedError', 'EACCES', 'no-permission'],
  ] as const)('rejects as %s (%s) when tiny.files fails reading it: %s', async (name, errno, reason) => {
    fakeTiny({ read: () => { throw filesError(name, errno); } });
    expect(bridge.readFileErrorOf(await bridge.readFileBytes(PATH).catch((e: unknown) => e))).toBe(reason);
    const source = await bridge.openFileSource(PATH);
    expect(bridge.readFileErrorOf(await source.read(0, 10).catch((e: unknown) => e))).toBe(reason);
  });

  it('passes on any other tiny.files failure as it is', async () => {
    const failure = filesError('InvalidStateError', 'EBADF');
    fakeTiny({ read: () => { throw failure; } });
    await expect(bridge.readFileBytes(PATH)).rejects.toBe(failure);
  });
});

describe('folder grants', () => {
  it('grants each folder once, however many of its files are read', async () => {
    const fakes = fakeTiny({ disk: { [`${DIR}/small.pdf`]: BYTES.slice(0, 10) } });
    await bridge.readFileBytes(PATH);
    await bridge.readFileBytes(`${DIR}/small.pdf`);
    await bridge.openFileSource(PATH);
    expect(fakes.calls).toEqual(['grantFolderRead']);
    expect(fakes.opened).toEqual([`token:${DIR}`]);
  });

  /** This many folders, each with a file in it. */
  const folders = (count: number): Record<string, Uint8Array> => Object.fromEntries(Array.from({ length: count }, (_, i) => [`/d${String(i)}/f.bin`, BYTES.slice(0, 4)]));

  it('gives the folder used longest ago back for each past the limit, and grants it anew when it is needed', async () => {
    const count = bridge.MAX_FOLDER_GRANTS;
    const fakes = fakeTiny({ revokes: true, disk: folders(count + 2) });
    for (let i = 0; i < count; i += 1) await bridge.readFileBytes(`/d${String(i)}/f.bin`);
    await bridge.readFileBytes('/d0/f.bin'); // now the newest
    for (const i of [count, count + 1]) expect(await bridge.mediaUrl(`/d${String(i)}/f.bin`)).toMatchObject({ granted: true });
    expect(fakes.held.size).toBe(count);
    expect([fakes.held.has('/d0'), fakes.held.has('/d1'), fakes.held.has('/d2'), fakes.held.has('/d3')]).toEqual([true, false, false, true]);
    expect(await bridge.mediaUrl('/d1/f.bin')).toMatchObject({ granted: true });
    expect(fakes.held.size).toBe(count);
    expect(fakes.calls).not.toContain('readFileBytes');
  });

  it('never holds more than the limit where a grant cannot be given back: the backend reads the rest', async () => {
    const count = bridge.MAX_FOLDER_GRANTS;
    const fakes = fakeTiny({ disk: folders(count + 2) });
    for (let i = 0; i < count + 2; i += 1) expect(await bridge.readFileBytes(`/d${String(i)}/f.bin`)).toEqual(BYTES.slice(0, 4));
    expect(fakes.held.size).toBe(count);
    expect(fakes.calls.filter((c) => c === 'readFileBytes')).toHaveLength(2);
    // It is asked once, not for every folder after.
    expect(fakes.calls.filter((c) => c === 'revokeFolderRead')).toHaveLength(1);
    expect(await bridge.mediaUrl(`/d${String(count)}/f.bin`)).toEqual({ url: `file-url:/d${String(count)}/f.bin`, granted: false });
    // The ones granted before still are.
    expect(await bridge.mediaUrl('/d0/f.bin')).toMatchObject({ granted: true });
  });

  it('asks again for a folder that could not be granted, and it takes no place among those that are', async () => {
    const count = bridge.MAX_FOLDER_GRANTS;
    const failingGrants = Object.fromEntries(Array.from({ length: count }, (_, i) => [`/d${String(i)}`, 1]));
    const fakes = fakeTiny({ disk: folders(count), failingGrants });
    for (let i = 0; i < count; i += 1) expect(await bridge.mediaUrl(`/d${String(i)}/f.bin`)).toMatchObject({ granted: false });
    for (let i = 0; i < count; i += 1) expect(await bridge.mediaUrl(`/d${String(i)}/f.bin`)).toMatchObject({ granted: true });
    expect(fakes.held.size).toBe(count);
  });

  it('reads a file that is a link through the backend, as the user chose it', async () => {
    const fakes = fakeTiny({ links: [PATH] });
    expect(await bridge.readFileBytes(PATH)).toEqual(BYTES);
    expect(fakes.calls).toEqual(['grantFolderRead', 'readFileBytes']);
  });
});

describe('mediaUrl', () => {
  it("gives the folder grant's URL, which tinyjs serves on any drive", async () => {
    fakeTiny();
    const { url, granted } = await bridge.mediaUrl(PATH);
    expect(url).toContain(`app://files/${PATH}`);
    expect(granted).toBe(true);
  });

  it('has tinyjs keep one record of a file however often it is opened, with an address of its own each time', async () => {
    const fakes = fakeTiny({ disk: { [`${DIR}/b.png`]: BYTES } });
    const urls = new Set<string>();
    for (let i = 0; i < 20; i += 1) for (const path of [PATH, `${DIR}/b.png`]) urls.add((await bridge.mediaUrl(path)).url);
    expect(fakes.urls).toBe(2);
    // The WebView never shows a picture it kept from before the file was changed.
    expect(urls.size).toBe(40);
  });

  it("falls back to tinyjs's file URL where the page has no grant", async () => {
    fakeTiny({ files: false });
    expect(await bridge.mediaUrl(PATH)).toEqual({ url: `file-url:${PATH}`, granted: false });
  });
});

describe('openSibling', () => {
  const MODEL = `${DIR}/ship.obj`;
  const TEXTURE = `${DIR}/tex/hull.png`;
  const PNG = BYTES.slice(0, 32);

  it('reads a file below the document, a folder at a time, through the grant', async () => {
    const fakes = fakeTiny({ disk: { [MODEL]: BYTES, [TEXTURE]: PNG } });
    const sibling = await bridge.openSibling(MODEL, TEXTURE);
    expect(sibling?.size).toBe(PNG.length);
    expect(await sibling?.read()).toEqual(PNG);
    expect(fakes.calls).toEqual(['grantFolderRead']);
  });

  it.each([
    ['a linked folder on the way', `${DIR}/tex`],
    ['a link as the file itself', TEXTURE],
  ])('refuses %s, and never asks the backend', async (_, link) => {
    const fakes = fakeTiny({ disk: { [MODEL]: BYTES, [TEXTURE]: PNG }, links: [link] });
    expect(await bridge.openSibling(MODEL, TEXTURE)).toBeNull();
    expect(fakes.calls).toEqual(['grantFolderRead']);
  });

  it.each([
    ['outside the folder', '/home/ana/secret.png'],
    ['a sibling folder with the same prefix', '/home/ana/Books2/a.png'],
    ['a .. on the way', `${DIR}/tex/../../secret.png`],
  ])('refuses a path %s without reading anything', async (_, path) => {
    const fakes = fakeTiny({ disk: { [MODEL]: BYTES } });
    expect(await bridge.openSibling(MODEL, path)).toBeNull();
    expect(fakes.calls).toEqual([]);
  });

  it('asks the backend, which checks the real path, where the page has no grant', async () => {
    const fakes = fakeTiny({ files: false, disk: { [MODEL]: BYTES, [TEXTURE]: PNG } });
    const sibling = await bridge.openSibling(MODEL, TEXTURE);
    expect(await sibling?.read()).toEqual(PNG);
    expect(fakes.calls).toEqual(['siblingSize', 'readSiblingBytes']);
  });

  it('gives null for a missing file', async () => {
    fakeTiny({ disk: { [MODEL]: BYTES } });
    expect(await bridge.openSibling(MODEL, TEXTURE)).toBeNull();
  });
});
