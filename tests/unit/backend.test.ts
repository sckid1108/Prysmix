import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TjsDirEntry, TjsRuntime } from '../../src/shared/bridge';
import { encodeBase64 } from '../../src/shared/bytes';

type Backend = typeof import('../../src/backend/main');

interface FakeDisk {
  files?: Record<string, Uint8Array>;
  dirs?: Record<string, TjsDirEntry[]>;
  /** Files that exist but can't be opened for reading. */
  unreadable?: string[];
  /** The most bytes one read of an open file gives, as a read may give fewer than asked for. */
  readLimit?: number;
  /** Links: a path, and the path it leads to, as realPath resolves them. */
  links?: Record<string, string>;
  /** Called as each file is opened, and as each call about it is made: a disk that changes under the reader. */
  onCall?: (what: 'open' | 'stat' | 'read' | 'close', path: string) => void;
}

function fakeTjs({ files = {}, dirs = {}, unreadable = [], readLimit = Infinity, links = {}, onCall = () => undefined }: FakeDisk): TjsRuntime {
  const missing = (path: string): Error => new Error(`ENOENT ${path}`);
  /** Where a path leads, links followed. */
  const real = (path: string): string => {
    for (const [link, target] of Object.entries(links)) {
      if (path === link || path.startsWith(`${link}/`)) return target + path.slice(link.length);
    }
    return path;
  };
  const loose = (path: string): string => path.replace(/\\/g, '/').toLowerCase();
  /** The file at a path: what a link leads to, and on a Windows drive in any case. */
  const fileAt = (path: string): Uint8Array | undefined =>
    files[real(path)] ?? (/^[a-z]:/i.test(path) ? Object.entries(files).find(([name]) => loose(name) === loose(path))?.[1] : undefined);
  /** Each file's own number, whatever names it. */
  const numbers = new Map<Uint8Array, number>();
  const ino = (bytes: Uint8Array): number => {
    if (!numbers.has(bytes)) numbers.set(bytes, numbers.size + 1);
    return numbers.get(bytes) ?? 0;
  };
  const statOf = (bytes: Uint8Array) => ({ isFile: true, isDirectory: false, size: bytes.length, dev: 7, ino: ino(bytes) });
  return {
    realPath: (path) => {
      if (real(path) !== path) return Promise.resolve(real(path));
      return fileAt(path) || path in dirs ? Promise.resolve(path) : Promise.reject(missing(path));
    },
    readFile: (path) => {
      const bytes = files[path];
      return bytes ? Promise.resolve(bytes) : Promise.reject(missing(path));
    },
    readDir: (path) => {
      const entries = dirs[path] ?? [];
      return Promise.resolve(
        (async function* () {
          await Promise.resolve();
          yield* entries;
        })()
      );
    },
    stat: (path) => {
      const bytes = fileAt(path);
      if (bytes) return Promise.resolve(statOf(bytes));
      if (path in dirs) return Promise.resolve({ isFile: false, isDirectory: true, size: 0, dev: 7, ino: 999 });
      return Promise.reject(missing(path));
    },
    open: (path) => {
      if (unreadable.includes(path)) return Promise.reject(new Error(`EACCES ${path}`));
      const bytes = fileAt(path);
      if (!bytes) return Promise.reject(missing(path));
      onCall('open', path);
      return Promise.resolve({
        stat: () => {
          onCall('stat', path);
          return Promise.resolve(statOf(bytes));
        },
        // As txiki.js's FileHandle.read: the bytes read at `position`, or null at the end of the file.
        read: (buffer, position) => {
          onCall('read', path);
          const piece = bytes.subarray(position, position + Math.min(buffer.length, readLimit));
          buffer.set(piece);
          return Promise.resolve(piece.length ? piece.length : null);
        },
        close: () => {
          onCall('close', path);
          return Promise.resolve();
        },
      });
    },
    watch: () => {
      throw new Error('This fake disk does not watch: the folder-watch tests give their own tjs.watch.');
    },
  };
}

const file = (name: string): TjsDirEntry => ({ name, isFile: true, isDirectory: false });
const folder = (name: string): TjsDirEntry => ({ name, isFile: false, isDirectory: true });

// The backend keeps its launch queue in module state, so each test loads a fresh copy.
let backend: Backend;
beforeEach(async () => {
  vi.resetModules();
  backend = await import('../../src/backend/main');
});

/**
 * Stands in for tinyjs's bridge: the frontend's `tiny.api.call` reaches the
 * backend's `api` with its params and result passed through JSON, as tinyjs does.
 * A failure reaches the page as the error's message, a plain string
 * (docs/tinyjs/runtime/bridge.js: `String((e && e.message) || e)`).
 */
function jsonBridge(): void {
  vi.stubGlobal('tiny', {
    api: {
      call: async (name: keyof typeof backend.api, params: unknown) => {
        const wireParams = JSON.parse(JSON.stringify(params)) as never;
        let result: unknown;
        try {
          result = await (backend.api[name] as (args: never) => unknown)(wireParams);
        } catch (e) {
          throw String((e instanceof Error && e.message) || e); // eslint-disable-line @typescript-eslint/only-throw-error
        }
        return JSON.parse(JSON.stringify(result)) as unknown;
      },
    },
  });
}

describe('api.readFileBytes', () => {
  it('returns the bytes as one base64 string, not a JSON array of numbers', async () => {
    vi.stubGlobal('tjs', fakeTjs({ files: { '/a/b.png': new Uint8Array([1, 2, 255]) } }));
    await expect(backend.api.readFileBytes({ path: '/a/b.png' })).resolves.toBe('AQL/');
  });

  it('gets every byte of a file to the frontend unchanged, across the JSON bridge', async () => {
    const bytes = new Uint8Array(1_000_003);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 2654435761) >>> 24;
    bytes.set(Uint8Array.from({ length: 256 }, (_, i) => i));
    vi.stubGlobal('tjs', fakeTjs({ files: { 'C:\\Pics\\big.exr': bytes } }));
    jsonBridge();
    const { readFileBytes } = await import('../../src/shared/bridge');

    const received = await readFileBytes('C:\\Pics\\big.exr');
    expect(received).toBeInstanceOf(Uint8Array);
    expect(received).toEqual(bytes);
  });

  it('gets an empty file across as no bytes', async () => {
    vi.stubGlobal('tjs', fakeTjs({ files: { '/a/empty.png': new Uint8Array(0) } }));
    jsonBridge();
    const { readFileBytes } = await import('../../src/shared/bridge');
    await expect(readFileBytes('/a/empty.png')).resolves.toEqual(new Uint8Array(0));
  });

  it.each([
    ['ENOENT', 'not-found'],
    ['ENOTDIR', 'not-found'],
    ['EISDIR', 'not-found'],
    ['EACCES', 'no-permission'],
    ['EPERM', 'no-permission'],
  ])('rejects with %s as %s', async (code, reason) => {
    const failure = Object.assign(new Error('the system said no'), { code });
    vi.stubGlobal('tjs', { ...fakeTjs({}), readFile: () => Promise.reject(failure) });
    await expect(backend.api.readFileBytes({ path: '/a/b.png' })).rejects.toThrow(new Error(reason));
  });

  it('reads the code from the message when the error has none', async () => {
    vi.stubGlobal('tjs', fakeTjs({}));
    await expect(backend.api.readFileBytes({ path: '/gone.png' })).rejects.toThrow(new Error('not-found'));
  });

  it('rejects the frontend call with the reason too, as the plain string tinyjs sends', async () => {
    vi.stubGlobal('tjs', fakeTjs({}));
    jsonBridge();
    const { readFileBytes, readFileErrorOf } = await import('../../src/shared/bridge');
    const err: unknown = await readFileBytes('/gone.png').catch((e: unknown) => e);
    expect(err).toBe('not-found');
    expect(readFileErrorOf(err)).toBe('not-found');
  });

  it('passes any other failure on as it is', async () => {
    const failure = Object.assign(new Error('EIO: i/o error'), { code: 'EIO' });
    vi.stubGlobal('tjs', { ...fakeTjs({}), readFile: () => Promise.reject(failure) });
    await expect(backend.api.readFileBytes({ path: '/a/b.png' })).rejects.toBe(failure);
  });
});

describe('api.readFileRange', () => {
  const PATH = 'C:\\Docs\\big.pdf';
  /** 1000 bytes, no two neighbours alike, so a range read from the wrong place shows. */
  const BYTES = Uint8Array.from({ length: 1000 }, (_, i) => (i * 7) % 251);

  /** The file on a fake disk where reading it whole fails, so only reading the range can pass. */
  function rangeOnlyDisk(disk: FakeDisk = {}): void {
    vi.stubGlobal('tjs', {
      ...fakeTjs({ files: { [PATH]: BYTES }, ...disk }),
      readFile: () => Promise.reject(new Error('read the whole file')),
    });
    jsonBridge();
  }

  async function readRange(offset: number, length: number): Promise<Uint8Array> {
    const { openFileSource } = await import('../../src/shared/bridge');
    return (await openFileSource(PATH)).read(offset, length);
  }

  it('reads a range from the middle of the file, and only that', async () => {
    rangeOnlyDisk();
    expect(await readRange(300, 64)).toEqual(BYTES.slice(300, 364));
  });

  it('gives the bytes there are, where the range runs past the end', async () => {
    rangeOnlyDisk();
    expect(await readRange(990, 64)).toEqual(BYTES.slice(990));
  });

  it('gives no bytes from past the end', async () => {
    rangeOnlyDisk();
    expect(await readRange(1000, 64)).toEqual(new Uint8Array(0));
    expect(await readRange(5000, 64)).toEqual(new Uint8Array(0));
  });

  it('reads on until the range is full, where each read gives only a few bytes', async () => {
    rangeOnlyDisk({ readLimit: 7 });
    expect(await readRange(100, 50)).toEqual(BYTES.slice(100, 150));
  });

  it('gives the size of the file it opens, from fileSize', async () => {
    rangeOnlyDisk();
    const { openFileSource } = await import('../../src/shared/bridge');
    expect((await openFileSource(PATH)).size).toBe(BYTES.length);
  });

  it.each([
    ['not-found', {}, '/gone.pdf'],
    ['no-permission', { unreadable: [PATH] }, PATH],
  ])('rejects with %s, as readFileBytes does', async (reason, disk, path) => {
    rangeOnlyDisk(disk);
    await expect(backend.api.readFileRange({ path, offset: 0, length: 10 })).rejects.toThrow(new Error(reason));
  });

  it('closes the file it opened, whether the read worked or not', async () => {
    const close = vi.fn(() => Promise.resolve());
    const failure = new Error('EIO: i/o error');
    let fails = false;
    vi.stubGlobal('tjs', {
      ...fakeTjs({}),
      open: () => Promise.resolve({ read: () => (fails ? Promise.reject(failure) : Promise.resolve(null)), close }),
    });
    await backend.api.readFileRange({ path: PATH, offset: 0, length: 10 });
    fails = true;
    await expect(backend.api.readFileRange({ path: PATH, offset: 0, length: 10 })).rejects.toBe(failure);
    expect(close).toHaveBeenCalledTimes(2);
  });
});

describe('api.grantFolderRead', () => {
  /** tinyjs's app handle, with an app.files.grant that answers as `grant` says. */
  function appWithGrant(grant: () => Promise<string>) {
    const spy = vi.fn(grant);
    return { spy, app: { files: { grant: spy } } };
  }

  it('grants the calling window read access to that one folder, and returns the token', async () => {
    const { spy, app } = appWithGrant(() => Promise.resolve('0123456789abcdef0123456789abcdef'));
    await expect(backend.api.grantFolderRead({ path: '/home/ana/Books' }, app, { window: 'w2' }))
      .resolves.toBe('0123456789abcdef0123456789abcdef');
    expect(spy.mock.calls).toEqual([['w2', '/home/ana/Books', { kind: 'directory', mode: 'read' }]]);
  });

  it.each([
    ['ENOENT', 'not-found'],
    ['ENOTDIR', 'not-found'],
    ['EACCES', 'no-permission'],
  ])('rejects with %s as %s, as readFileBytes does', async (code, reason) => {
    // As tinyjs's bridge.js fileGrant rejects: the launcher's code at the end of the message.
    expect(TINYJS_BRIDGE).toContain("throw new Error(`files: can't grant ${path}: ${r?.err");
    const { app } = appWithGrant(() => Promise.reject(new Error(`files: can't grant /a/b: ${code}`)));
    await expect(backend.api.grantFolderRead({ path: '/a/b' }, app, { window: 'main' })).rejects.toThrow(new Error(reason));
  });

  it('passes any other failure on as it is', async () => {
    const failure = new Error("files: can't grant a: EINVAL");
    const { app } = appWithGrant(() => Promise.reject(failure));
    await expect(backend.api.grantFolderRead({ path: 'a' }, app, { window: 'main' })).rejects.toBe(failure);
  });
});

describe('api.siblingSize and api.readSiblingBytes', () => {
  const MODEL = '/m/ship.obj';
  const TEX = '/m/tex/hull.png';
  const PNG = Uint8Array.of(1, 2, 3, 4);

  it('reads a file in the document\'s folder or below it', async () => {
    vi.stubGlobal('tjs', fakeTjs({ files: { [MODEL]: Uint8Array.of(0), [TEX]: PNG }, dirs: { '/m': [], '/m/tex': [] } }));
    await expect(backend.api.siblingSize({ document: MODEL, path: TEX })).resolves.toBe(4);
    await expect(backend.api.readSiblingBytes({ document: MODEL, path: TEX, size: 4 })).resolves.toBe(encodeBase64(PNG));
  });

  it('refuses a file whose real path, links resolved, is outside the folder', async () => {
    vi.stubGlobal('tjs', fakeTjs({
      files: { [MODEL]: Uint8Array.of(0), '/secret/key.png': PNG },
      dirs: { '/m': [], '/secret': [] },
      links: { '/m/tex': '/secret' },
    }));
    await expect(backend.api.siblingSize({ document: MODEL, path: '/m/tex/key.png' })).rejects.toThrow(new Error('not-found'));
    await expect(backend.api.readSiblingBytes({ document: MODEL, path: '/m/tex/key.png', size: 4 })).rejects.toThrow(new Error('not-found'));
  });

  it('refuses a folder that only shares the document folder\'s name as a prefix', async () => {
    vi.stubGlobal('tjs', fakeTjs({ files: { [MODEL]: Uint8Array.of(0), '/m2/a.png': PNG }, dirs: { '/m': [], '/m2': [] } }));
    await expect(backend.api.readSiblingBytes({ document: MODEL, path: '/m2/a.png', size: 4 })).rejects.toThrow(new Error('not-found'));
  });

  it('compares Windows drive paths without case', async () => {
    vi.stubGlobal('tjs', fakeTjs({
      files: { 'C:\\Pics\\ship.obj': Uint8Array.of(0), 'C:\\Pics\\hull.png': PNG },
      dirs: { 'C:\\Pics': [] },
      links: { 'C:\\Pics\\hull.png': 'c:/pics/hull.png' },
    }));
    await expect(backend.api.siblingSize({ document: 'C:\\Pics\\ship.obj', path: 'C:\\Pics\\hull.png' })).resolves.toBe(4);
  });

  describe('on a disk that changes while it is read', () => {
    const SECRET = Uint8Array.of(9, 9, 9, 9);
    const disk = () => ({ files: { [MODEL]: Uint8Array.of(0), [TEX]: PNG, '/secret/hull.png': SECRET } as Record<string, Uint8Array>, dirs: { '/m': [], '/m/tex': [], '/secret': [] }, links: {} as Record<string, string> });

    it('reads only what it checked, though a link takes its place at once', async () => {
      const d = disk();
      // As soon as the file is open, its folder becomes a link that leads out.
      vi.stubGlobal('tjs', fakeTjs({ ...d, onCall: (what) => { if (what === 'open') d.links['/m/tex'] = '/secret'; } }));
      await expect(backend.api.readSiblingBytes({ document: MODEL, path: TEX, size: 4 })).rejects.toThrow(new Error('not-found'));
    });

    it('refuses a file opened through a link that is gone by the time it is looked at', async () => {
      const d = disk();
      d.links['/m/tex'] = '/secret';
      const calls: string[] = [];
      vi.stubGlobal('tjs', fakeTjs({ ...d, onCall: (what) => { calls.push(what); if (what === 'open') delete d.links['/m/tex']; } }));
      await expect(backend.api.readSiblingBytes({ document: MODEL, path: TEX, size: 4 })).rejects.toThrow(new Error('not-found'));
      await expect(backend.api.siblingSize({ document: MODEL, path: TEX })).resolves.toBe(4);
      expect(calls).not.toContain('read');
      expect(calls.filter((c) => c === 'close')).toHaveLength(2);
    });

    it('never gives more than the size that was agreed on, of a file that grew', async () => {
      vi.stubGlobal('tjs', fakeTjs(disk()));
      await expect(backend.api.readSiblingBytes({ document: MODEL, path: TEX, size: 3 })).rejects.toThrow('changed');
      await expect(backend.api.readSiblingBytes({ document: MODEL, path: TEX, size: -1 })).rejects.toThrow(RangeError);
    });

    it('refuses a file on a disk that does not tell files apart', async () => {
      const tjs = fakeTjs(disk());
      vi.stubGlobal('tjs', { ...tjs, open: async (path: string) => {
        const handle = await tjs.open(path, 'r');
        return { ...handle, stat: async () => ({ ...await handle.stat(), ino: 0 }) };
      } });
      await expect(backend.api.siblingSize({ document: MODEL, path: TEX })).rejects.toThrow(new Error('not-found'));
    });
  });
});

describe('api.revokeFolderRead', () => {
  it("passes the window's token on, and says false where tinyjs can't take a grant back", async () => {
    const revoke = vi.fn(() => Promise.resolve(true));
    await expect(backend.api.revokeFolderRead({ token: 'ab' }, { files: { grant: vi.fn(), revoke } }, { window: 'w2' })).resolves.toBe(true);
    expect(revoke).toHaveBeenCalledWith('w2', 'ab');
    await expect(backend.api.revokeFolderRead({ token: 'ab' }, { files: { grant: vi.fn() } }, { window: 'w2' })).resolves.toBe(false);
    revoke.mockRejectedValueOnce(new Error('gone'));
    await expect(backend.api.revokeFolderRead({ token: 'ab' }, { files: { grant: vi.fn(), revoke } }, { window: 'w2' })).resolves.toBe(false);
  });
});

describe('api.pathKinds', () => {
  it('tells files, folders and missing paths apart, whatever their names look like', async () => {
    vi.stubGlobal('tjs', fakeTjs({ files: { '/a/b.png': Uint8Array.of(0) }, dirs: { '/a/docs.txt': [] } }));
    await expect(backend.api.pathKinds({ paths: ['/a/b.png', '/a/docs.txt', '/a/gone.png'] }))
      .resolves.toEqual(['file', 'directory', 'missing']);
  });
});

describe('api.restoreAfterReload', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000_000 });
    return () => { vi.useRealTimers(); };
  });

  it('gives nothing on a fresh start', () => {
    expect(backend.api.restoreAfterReload()).toBeNull();
  });

  it('gives back the file shown last, once a minute at most, so a file that crashes the page is not reopened in a loop', () => {
    backend.api.noteShown({ path: '/m/a.pdf' });
    expect(backend.api.restoreAfterReload()).toBe('/m/a.pdf');
    expect(backend.api.restoreAfterReload()).toBeNull();
    vi.advanceTimersByTime(backend.RESTORE_COOLDOWN_MS);
    expect(backend.api.restoreAfterReload()).toBe('/m/a.pdf');
  });

  it('gives nothing once the shown file was cleared', () => {
    backend.api.noteShown({ path: '/m/a.pdf' });
    backend.api.noteShown({ path: null });
    expect(backend.api.restoreAfterReload()).toBeNull();
  });
});

describe('api.listSiblingFiles', () => {
  it('lists the files the release can show in the same folder, as full paths', async () => {
    vi.stubGlobal(
      'tjs',
      fakeTjs({
        dirs: {
          'C:\\Pics': [file('b.PNG'), file('notes.docx'), file('part.step'), file('a.jpg'), file('C.mp4'), file('plan.dwg'), file('vase.glb'), file('scan.splat')],
        },
      })
    );
    await expect(backend.api.listSiblingFiles({ path: 'C:\\Pics\\a.jpg' })).resolves.toEqual([
      'C:\\Pics\\a.jpg',
      'C:\\Pics\\b.PNG',
      'C:\\Pics\\C.mp4',
      'C:\\Pics\\part.step',
      'C:\\Pics\\plan.dwg',
      'C:\\Pics\\scan.splat',
      'C:\\Pics\\vase.glb',
    ]);
  });

  it('sorts in natural, case-insensitive order', async () => {
    vi.stubGlobal(
      'tjs',
      fakeTjs({ dirs: { '/m': [file('img10.png'), file('IMG2.jpg'), file('img1.webm'), file('Img3.mp3')] } })
    );
    await expect(backend.api.listSiblingFiles({ path: '/m/img1.webm' })).resolves.toEqual([
      '/m/img1.webm',
      '/m/IMG2.jpg',
      '/m/Img3.mp3',
      '/m/img10.png',
    ]);
  });

  it('skips hidden files and sub-folders, even ones named like images', async () => {
    vi.stubGlobal(
      'tjs',
      fakeTjs({ dirs: { '/m': [file('.hidden.png'), file('.png'), folder('sub.png'), folder('.git'), file('a.png')] } })
    );
    await expect(backend.api.listSiblingFiles({ path: '/m/a.png' })).resolves.toEqual(['/m/a.png']);
  });

  it('lists a file at a drive root with the root as its folder', async () => {
    const disk = fakeTjs({ dirs: { 'C:\\': [file('pic.png'), file('b.png')] } });
    const readDir = vi.fn((path: string) => disk.readDir(path));
    vi.stubGlobal('tjs', { ...disk, readDir });
    await expect(backend.api.listSiblingFiles({ path: 'C:\\pic.png' })).resolves.toEqual(['C:\\b.png', 'C:\\pic.png']);
    expect(readDir).toHaveBeenCalledWith('C:\\');
  });
});

describe('api.listFolder', () => {
  it('lists a dropped folder in natural order, skipping hidden files, sub-folders and other types', async () => {
    vi.stubGlobal(
      'tjs',
      fakeTjs({
        dirs: {
          '/home/ana/Drop': [
            file('shot10.jpg'),
            folder('nested'),
            file('.DS_Store'),
            file('.thumb.png'),
            file('readme.docx'),
            file('Shot2.png'),
            file('clip.MKV'),
          ],
        },
      })
    );
    await expect(backend.api.listFolder({ path: '/home/ana/Drop' })).resolves.toEqual([
      '/home/ana/Drop/clip.MKV',
      '/home/ana/Drop/Shot2.png',
      '/home/ana/Drop/shot10.jpg',
    ]);
  });

  it('returns an empty list for a folder with nothing to show', async () => {
    vi.stubGlobal('tjs', fakeTjs({ dirs: { '/empty': [file('a.docx')] } }));
    await expect(backend.api.listFolder({ path: '/empty' })).resolves.toEqual([]);
  });
});

describe('api.fileStatus', () => {
  const disk: FakeDisk = {
    files: { '/a/here.png': new Uint8Array(), '/a/locked.png': new Uint8Array() },
    dirs: { '/a/folder.png': [] },
    unreadable: ['/a/locked.png'],
  };

  it('is ok for a readable file', async () => {
    vi.stubGlobal('tjs', fakeTjs(disk));
    await expect(backend.api.fileStatus({ path: '/a/here.png' })).resolves.toBe('ok');
  });

  it('is not-found for a missing path or a folder', async () => {
    vi.stubGlobal('tjs', fakeTjs(disk));
    await expect(backend.api.fileStatus({ path: '/a/gone.png' })).resolves.toBe('not-found');
    await expect(backend.api.fileStatus({ path: '/a/folder.png' })).resolves.toBe('not-found');
  });

  it('is no-permission, not missing, for a file it can not open (EACCES)', async () => {
    vi.stubGlobal('tjs', fakeTjs(disk));
    await expect(backend.api.fileStatus({ path: '/a/locked.png' })).resolves.toBe('no-permission');
  });

  it.each(['EACCES', 'EPERM'])('is no-permission when even looking at it fails with %s', async (code) => {
    const failure = Object.assign(new Error('the system said no'), { code });
    vi.stubGlobal('tjs', { ...fakeTjs(disk), stat: () => Promise.reject(failure) });
    await expect(backend.api.fileStatus({ path: '/private/a.png' })).resolves.toBe('no-permission');
  });

  it('is no-permission for a file that is there but fails to open for another reason', async () => {
    const failure = Object.assign(new Error('resource busy'), { code: 'EBUSY' });
    vi.stubGlobal('tjs', { ...fakeTjs(disk), open: () => Promise.reject(failure) });
    await expect(backend.api.fileStatus({ path: '/a/here.png' })).resolves.toBe('no-permission');
  });

  it('closes the file it opened', async () => {
    const close = vi.fn(() => Promise.resolve());
    vi.stubGlobal('tjs', { ...fakeTjs(disk), open: () => Promise.resolve({ close }) });
    await backend.api.fileStatus({ path: '/a/here.png' });
    expect(close).toHaveBeenCalledOnce();
  });
});

describe('api.fileSize', () => {
  it('gives the size from stat, without reading the file', async () => {
    const disk = fakeTjs({ files: { '/m/big.glb': new Uint8Array(1234) } });
    const readFile = vi.fn((path: string) => disk.readFile(path));
    vi.stubGlobal('tjs', { ...disk, readFile });
    await expect(backend.api.fileSize({ path: '/m/big.glb' })).resolves.toBe(1234);
    expect(readFile).not.toHaveBeenCalled();
  });

  it('rejects with not-found or no-permission, as readFileBytes does', async () => {
    vi.stubGlobal('tjs', fakeTjs({}));
    await expect(backend.api.fileSize({ path: '/m/gone.glb' })).rejects.toThrow('not-found');
    const failure = Object.assign(new Error('the system said no'), { code: 'EACCES' });
    vi.stubGlobal('tjs', { ...fakeTjs({}), stat: () => Promise.reject(failure) });
    await expect(backend.api.fileSize({ path: '/private/a.glb' })).rejects.toThrow('no-permission');
  });
});

describe('api.watchFolder', () => {
  interface StartedWatch {
    path: string;
    /** Reports a change to `name`, as txiki.js's watch does. */
    fire: (name: string) => void;
    close: ReturnType<typeof vi.fn>;
  }

  /** A disk whose tjs.watch records each watch it starts, so a test can fire its events. */
  function watchedDisk(disk: FakeDisk) {
    const watches: StartedWatch[] = [];
    const base = fakeTjs(disk);
    const readDir = vi.fn((path: string) => base.readDir(path));
    const runtime: TjsRuntime = {
      ...base,
      readDir,
      watch: (path, handler) => {
        const close = vi.fn();
        watches.push({ path, fire: (name) => { handler(name, 'rename'); }, close });
        return { close };
      },
    };
    vi.stubGlobal('tjs', runtime);
    return { watches, readDir };
  }

  /** The app handle tinyjs passes: records each push with the fake clock's time. */
  function fakeApp() {
    const pushes: { at: number; event: string; data: unknown }[] = [];
    return { pushes, app: { push: (event: string, data: unknown) => { pushes.push({ at: Date.now(), event, data }); } } };
  }

  beforeEach(() => {
    vi.useFakeTimers({ now: 0 });
    return () => { vi.useRealTimers(); };
  });

  /**
   * Starts the watch and lets its first listing, the one that catches a change made
   * before the watch began, finish; then forgets it, so a test sees only what follows.
   */
  async function startWatch(path: string, app: ReturnType<typeof fakeApp>['app'], pushes: unknown[], readDir?: ReturnType<typeof vi.fn>) {
    const watching = await backend.api.watchFolder({ path }, app);
    await vi.advanceTimersByTimeAsync(0);
    pushes.length = 0;
    readDir?.mockClear();
    return watching;
  }

  it('lists the folder once as the watch starts, to catch a change made since the page listed it', async () => {
    const { readDir } = watchedDisk({ dirs: { '/m': [file('a.png')] } });
    const { pushes, app } = fakeApp();
    await backend.api.watchFolder({ path: '/m/a.png' }, app);
    await vi.advanceTimersByTimeAsync(0);
    expect(readDir).toHaveBeenCalledOnce();
    expect(pushes).toEqual([{ at: 0, event: 'folder-changed', data: { folder: '/m', files: ['/m/a.png'] } }]);
  });

  it('tries a listing that fails for another reason again, and never sends it as an empty folder', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const { watches, readDir } = watchedDisk({ dirs: { '/m': [file('a.png')] } });
    const { pushes, app } = fakeApp();
    await startWatch('/m/a.png', app, pushes, readDir);
    readDir.mockImplementation(() => Promise.reject(Object.assign(new Error('EIO: i/o error'), { code: 'EIO' })));
    watches[0]?.fire('b.png');
    await vi.advanceTimersByTimeAsync(500 + 250 + 500 + 750);
    expect(readDir).toHaveBeenCalledTimes(1 + backend.LISTING_RETRIES);
    expect(pushes).toEqual([]);
    expect(log).toHaveBeenCalledOnce();
  });

  it('sends the list once a retry succeeds', async () => {
    const { watches, readDir } = watchedDisk({ dirs: { '/m': [file('a.png')] } });
    const { pushes, app } = fakeApp();
    await startWatch('/m/a.png', app, pushes, readDir);
    readDir.mockImplementationOnce(() => Promise.reject(Object.assign(new Error('EBUSY'), { code: 'EBUSY' })));
    watches[0]?.fire('b.png');
    await vi.advanceTimersByTimeAsync(750);
    expect(pushes).toEqual([{ at: 750, event: 'folder-changed', data: { folder: '/m', files: ['/m/a.png'] } }]);
  });

  it('watches the file\'s folder, and sends one listing for a burst once it has been quiet for 500 ms', async () => {
    const { watches, readDir } = watchedDisk({ dirs: { 'C:\\Pics': [file('a.png'), file('b.jpg')] } });
    const { pushes, app } = fakeApp();
    await expect(startWatch('C:\\Pics\\a.png', app, pushes, readDir)).resolves.toBe(true);
    expect(watches.map((w) => w.path)).toEqual(['C:\\Pics']);

    for (const name of ['b.jpg', 'b.jpg', 'c.tmp', 'b.jpg', 'notes.docx']) {
      watches[0]?.fire(name);
      await vi.advanceTimersByTimeAsync(100);
    }
    // The last event came at 400 ms: nothing is listed until 900 ms.
    await vi.advanceTimersByTimeAsync(399);
    expect(readDir).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await vi.advanceTimersByTimeAsync(0);
    expect(readDir).toHaveBeenCalledOnce();
    expect(pushes).toEqual([
      { at: 900, event: 'folder-changed', data: { folder: 'C:\\Pics', files: ['C:\\Pics\\a.png', 'C:\\Pics\\b.jpg'] } },
    ]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(pushes).toHaveLength(1);
  });

  it('still sends a list every 2 s while changes keep coming, then once more when they stop', async () => {
    const { watches } = watchedDisk({ dirs: { '/m': [file('a.png')] } });
    const { pushes, app } = fakeApp();
    await startWatch('/m/a.png', app, pushes);
    // A change every 100 ms from 0 to 4400 ms: never 500 ms of quiet.
    for (let t = 0; t < 4500; t += 100) {
      watches[0]?.fire('copying.png');
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(pushes.map((p) => p.at)).toEqual([2000, 4000]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(pushes.map((p) => p.at)).toEqual([2000, 4000, 4900]);
  });

  it('skips changes inside sub-folders', async () => {
    const { watches, readDir } = watchedDisk({ dirs: { 'C:\\Pics': [file('a.png')] } });
    const { pushes, app } = fakeApp();
    await startWatch('C:\\Pics\\a.png', app, pushes, readDir);
    watches[0]?.fire('Holiday\\new.png');
    watches[0]?.fire('Holiday/new.png');
    await vi.advanceTimersByTimeAsync(3000);
    expect(readDir).not.toHaveBeenCalled();
    expect(pushes).toEqual([]);
    watches[0]?.fire('new.png');
    await vi.advanceTimersByTimeAsync(500);
    expect(pushes).toHaveLength(1);
  });

  it('closes the old watch when another folder is watched, and drops its unsent changes', async () => {
    const { watches } = watchedDisk({ dirs: { '/a': [file('x.png')], '/b': [file('y.png')] } });
    const { pushes, app } = fakeApp();
    await startWatch('/a/x.png', app, pushes);
    watches[0]?.fire('new.png');
    await startWatch('/b/y.png', app, pushes);
    expect(watches.map((w) => w.path)).toEqual(['/a', '/b']);
    expect(watches[0]?.close).toHaveBeenCalledOnce();
    expect(watches[1]?.close).not.toHaveBeenCalled();

    watches[0]?.fire('late.png');
    await vi.advanceTimersByTimeAsync(3000);
    expect(pushes).toEqual([]);
    watches[1]?.fire('z.png');
    await vi.advanceTimersByTimeAsync(500);
    expect(pushes).toEqual([{ at: 3500, event: 'folder-changed', data: { folder: '/b', files: ['/b/y.png'] } }]);
  });

  it('never sends the old folder\'s list when it finishes after another folder is watched', async () => {
    const { watches, readDir } = watchedDisk({ dirs: { '/a': [file('x.png')], '/b': [file('y.png')] } });
    let finishSlow: () => void = () => undefined;
    const { pushes, app } = fakeApp();
    await startWatch('/a/x.png', app, pushes, readDir);
    readDir.mockImplementationOnce(() => Promise.resolve((async function* () {
      await new Promise<void>((resolve) => { finishSlow = resolve; });
      yield file('x.png');
    })()));
    watches[0]?.fire('new.png');
    await vi.advanceTimersByTimeAsync(500); // /a's listing starts, and waits
    await startWatch('/b/y.png', app, pushes);
    finishSlow();
    await vi.advanceTimersByTimeAsync(0);
    expect(readDir).toHaveBeenCalledWith('/a');
    expect(pushes).toEqual([]);
  });

  it('resolves false, and logs it once, for a folder that can not be watched', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.stubGlobal('tjs', {
      ...fakeTjs({}),
      watch: () => { throw Object.assign(new Error('ENOSYS: function not implemented'), { code: 'ENOSYS' }); },
    });
    await expect(backend.api.watchFolder({ path: '\\\\nas\\share\\a.png' }, fakeApp().app)).resolves.toBe(false);
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls[0]?.[0]).toContain('\\\\nas\\share');
  });

  it('sends an empty list when the folder is gone', async () => {
    const { watches, readDir } = watchedDisk({ dirs: { '/m': [file('a.png')] } });
    const { pushes, app } = fakeApp();
    await startWatch('/m/a.png', app, pushes, readDir);
    readDir.mockImplementation((path: string) => Promise.reject(new Error(`ENOENT ${path}`)));
    watches[0]?.fire('m');
    await vi.advanceTimersByTimeAsync(500);
    expect(pushes).toEqual([{ at: 500, event: 'folder-changed', data: { folder: '/m', files: [] } }]);
  });

  it('never sends a slow listing that a newer one has overtaken', async () => {
    const { watches, readDir } = watchedDisk({ dirs: { '/m': [file('a.png'), file('b.png')] } });
    let finishSlow: () => void = () => undefined;
    const slowList = (async function* () {
      await new Promise<void>((resolve) => { finishSlow = resolve; });
      yield file('a.png');
    })();
    const { pushes, app } = fakeApp();
    await startWatch('/m/a.png', app, pushes, readDir);
    readDir.mockImplementationOnce(() => Promise.resolve(slowList));
    watches[0]?.fire('b.png');
    await vi.advanceTimersByTimeAsync(500); // the slow listing starts
    watches[0]?.fire('b.png');
    await vi.advanceTimersByTimeAsync(500); // a second listing starts, and finishes
    finishSlow();
    await vi.advanceTimersByTimeAsync(0);
    expect(readDir).toHaveBeenCalledTimes(2);
    expect(pushes).toEqual([{ at: 1000, event: 'folder-changed', data: { folder: '/m', files: ['/m/a.png', '/m/b.png'] } }]);
  });
});

describe('rejectionReason', () => {
  it('matches tinyjs, which sends a failed call back as its message string', () => {
    expect(TINYJS_BRIDGE).toContain('result = String((e && e.message) || e);');
  });

  it('reads tinyjs\'s plain-string rejection, and an Error\'s message', async () => {
    const { rejectionReason, readFileErrorOf } = await import('../../src/shared/bridge');
    expect(rejectionReason('no-permission')).toBe('no-permission');
    expect(rejectionReason(new Error('not-found'))).toBe('not-found');
    expect(readFileErrorOf('no-permission')).toBe('no-permission');
    expect(readFileErrorOf('not-found')).toBe('not-found');
    expect(readFileErrorOf('EIO: i/o error')).toBeNull();
  });
});

/** tinyjs v0.83.3's backend runtime, as copied into docs/tinyjs (patched: patches/tinyjs). */
const TINYJS_BRIDGE = readFileSync(new URL('../../docs/tinyjs/runtime/bridge.js', import.meta.url), 'utf8');

describe('onOpenFiles', () => {
  // tinyjs calls the hook as onOpenFiles(paths, app), for cold-start files too,
  // before the page has loaded (docs/tinyjs/runtime/bridge.js, fire('onOpenFiles', ...)).
  it('queues files the release can show, signals the page, and hands them out once', () => {
    const push = vi.fn();
    backend.onOpenFiles(['/x/readme.docx', '/x/a.png', '/x/b.step', '/x/c.mp4', '/x/d.stl', '/x/e.spz'], { push });
    expect(push.mock.calls).toEqual([['files-opened', null]]);
    expect(backend.api.consumeLaunchFiles()).toEqual(['/x/a.png', '/x/b.step', '/x/c.mp4', '/x/d.stl', '/x/e.spz']);
    expect(backend.api.consumeLaunchFiles()).toEqual([]);
  });

  it('keeps cold-start files queued for a page that was not listening yet', () => {
    // The push is lost if the page hasn't subscribed: the queue still has them.
    backend.onOpenFiles(['/x/first.png'], { push: vi.fn() });
    backend.onOpenFiles(['/x/second.png'], { push: vi.fn() });
    expect(backend.api.consumeLaunchFiles()).toEqual(['/x/first.png', '/x/second.png']);
  });

  it('hands a second launch over before starting a launcher of its own, whose WebView2 would be left behind', () => {
    const handOver = TINYJS_BRIDGE.indexOf('await handOverWindows({');
    const launch = TINYJS_BRIDGE.indexOf('proc = tjs.spawn([launcherExe');
    expect(handOver).toBeGreaterThan(0);
    expect(launch).toBeGreaterThan(handOver);
  });

  it('never pushes an event tinyjs pushes itself, such as its own open-files with { paths }', () => {
    const reserved = new Set([...TINYJS_BRIDGE.matchAll(/\bpush\('([\w.-]+)'/g)].map((m) => m[1]));
    // Pins the reading of tinyjs's source: it does push 'open-files', as { paths }.
    expect(reserved).toContain('open-files');
    expect(TINYJS_BRIDGE).toContain("push('open-files', { paths");
    const push = vi.fn();
    backend.onOpenFiles(['/x/a.png'], { push });
    const pushed = push.mock.calls.map(([name]) => name as string);
    expect(pushed.length).toBeGreaterThan(0);
    for (const name of pushed) expect(reserved).not.toContain(name);
  });

  it('queues the first path when none is supported, so the frontend shows the unsupported card', () => {
    backend.onOpenFiles(['/x/readme.docx', '/x/notes.xlsx'], { push: vi.fn() });
    expect(backend.api.consumeLaunchFiles()).toEqual(['/x/readme.docx']);
  });

  it('does nothing for an empty launch', () => {
    const push = vi.fn();
    backend.onOpenFiles([], { push });
    expect(push).not.toHaveBeenCalled();
    expect(backend.api.consumeLaunchFiles()).toEqual([]);
  });
});
