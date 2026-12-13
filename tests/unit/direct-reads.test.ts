import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeBase64 } from '../../src/shared/bytes';

type Bridge = typeof import('../../src/shared/bridge');

const PATH = '/home/ana/Books/big.pdf';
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

/**
 * The page's `tiny`: an api.call answering as the backend does from a one-file disk
 * (base64 bytes, and grantFileRead tokens), and, unless `files` is false, a
 * tiny.files reading that disk as tinyjs's lazy files do. `fromGrant` and `read`
 * stand in for how tinyjs fails.
 */
function fakeTiny(opts: { files?: boolean; fromGrant?: () => never; read?: () => never } = {}): Fakes {
  const fakes: Fakes = { calls: [], opened: [], bytesReadDirectly: 0 };
  const disk: Record<string, Uint8Array> = { [PATH]: BYTES };
  const fileAt = (path: string): Uint8Array => {
    const bytes = disk[path];
    // tinyjs sends a failed backend call to the page as its message, a plain string.
    if (!bytes) throw 'not-found'; // eslint-disable-line @typescript-eslint/only-throw-error
    return bytes;
  };

  const call = (name: string, params: { path: string; offset?: number; length?: number }): Promise<unknown> => {
    fakes.calls.push(name);
    return Promise.resolve().then(() => {
      const bytes = fileAt(params.path);
      if (name === 'grantFileRead') return `token:${params.path}`;
      if (name === 'readFileBytes') return encodeBase64(bytes);
      if (name === 'fileSize') return bytes.length;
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

  const files = {
    fromGrant: (token: string) => {
      fakes.opened.push(token);
      if (opts.fromGrant) opts.fromGrant();
      const bytes = fileAt(token.replace(/^token:/, ''));
      return Promise.resolve({ kind: 'file', getFile: () => Promise.resolve(lazyFile(bytes, 0, bytes.length)) });
    },
  };

  vi.stubGlobal('tiny', { api: { call }, ...(opts.files === false ? {} : { files }) });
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
    expect(fakes.calls).toEqual(['grantFileRead']);
    expect(fakes.opened).toEqual([`token:${PATH}`]);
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
    expect(fakes.calls).toEqual(['grantFileRead']);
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
    expect(fakes.calls).toEqual(['grantFileRead', 'readFileBytes', 'fileSize', 'readFileRange']);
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
    await expect(bridge.openFileSource('/home/ana/Books/gone.pdf')).rejects.toBe('not-found');
    // The grant said no, so nothing fell back to the backend.
    expect(fakes.calls).toEqual(['grantFileRead', 'grantFileRead']);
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
