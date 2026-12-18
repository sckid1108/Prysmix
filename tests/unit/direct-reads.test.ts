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
}

interface FakeOptions {
  /** False: no tiny.files at all. */
  files?: boolean;
  fromGrant?: () => never;
  read?: () => never;
  /** More files on the disk, by full path. */
  disk?: Record<string, Uint8Array>;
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
  const fakes: Fakes = { calls: [], opened: [], bytesReadDirectly: 0 };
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
        return `token:${params.path}`;
      }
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
        url: () => Promise.resolve(`app://files/${path}`),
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

  it(`reads files in folders past the first ${String(64)} through the backend, holding no more native handles`, async () => {
    const disk: Record<string, Uint8Array> = {};
    for (let i = 0; i <= bridge.MAX_FOLDER_GRANTS; i += 1) disk[`/d${String(i)}/f.bin`] = BYTES.slice(0, 4);
    const fakes = fakeTiny({ disk });
    for (let i = 0; i <= bridge.MAX_FOLDER_GRANTS; i += 1) expect(await bridge.readFileBytes(`/d${String(i)}/f.bin`)).toEqual(BYTES.slice(0, 4));
    expect(fakes.opened).toHaveLength(bridge.MAX_FOLDER_GRANTS);
    expect(fakes.calls.filter((c) => c === 'readFileBytes')).toEqual(['readFileBytes']);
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
    expect(await bridge.mediaUrl(PATH)).toBe(`app://files/${PATH}`);
  });

  it("falls back to tinyjs's file URL where the page has no grant", async () => {
    fakeTiny({ files: false });
    expect(await bridge.mediaUrl(PATH)).toBe(`file-url:${PATH}`);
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
