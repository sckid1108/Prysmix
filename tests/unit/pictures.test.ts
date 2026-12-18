import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPictureLoader, MAX_PICTURE_BYTES, MAX_PICTURES_BYTES, MAX_STYLESHEET_BYTES } from '../../src/frontend/documents/pictures';
import { fileSize, openSibling, readFileBytes } from '../../src/shared/bridge';

/**
 * The bridge as the loader sees it: openSibling opens a file in the document's folder,
 * its size from `fileSize` and its bytes from `readFileBytes`, or null if it can't be
 * opened, as the real one does (it refuses, with null, a file a link leads out to).
 */
vi.mock('../../src/shared/bridge', async (importOriginal) => {
  const bridge = {
    ...(await importOriginal<typeof import('../../src/shared/bridge')>()),
    fileSize: vi.fn<(path: string) => Promise<number>>(),
    readFileBytes: vi.fn<(path: string) => Promise<Uint8Array>>(),
  };
  return {
    ...bridge,
    openSibling: vi.fn(async (_document: string, path: string) => {
      try {
        const size = await bridge.fileSize(path);
        return { size, read: () => bridge.readFileBytes(path) };
      } catch {
        return null;
      }
    }),
  };
});

const DOC = 'C:\\Docs\\notes\\notes.md';
const PNG = Uint8Array.of(0x89, 0x50, 0x4e, 0x47);
const signal = new AbortController().signal;

/** Every blob made for a URL, by the URL: what `URL.createObjectURL` was given. */
let blobs: Map<string, Blob>;
let revoked: string[];

beforeEach(() => {
  blobs = new Map();
  revoked = [];
  let count = 0;
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    const url = `blob:test/${String(++count)}`;
    blobs.set(url, blob as Blob);
    return url;
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => { revoked.push(url); });
  vi.mocked(fileSize).mockResolvedValue(PNG.length);
  vi.mocked(readFileBytes).mockResolvedValue(PNG);
});

describe('createPictureLoader: what it loads', () => {
  it('makes an in-memory copy, of the picture type, of a file in the document\'s folder', async () => {
    const url = await createPictureLoader(DOC, signal).load('bearing-cover.png');
    expect(url).toBe('blob:test/1');
    expect(readFileBytes).toHaveBeenCalledWith('C:\\Docs\\notes\\bearing-cover.png');
    const blob = blobs.get('blob:test/1');
    expect(blob?.type).toBe('image/png');
    expect(blob?.size).toBe(PNG.length);
  });

  it('reads a file below the folder, with either slash and escapes in the reference', async () => {
    const loader = createPictureLoader(DOC, signal);
    await loader.load('img/a b.JPG');
    await loader.load('img\\sub/c%20d.svg');
    await loader.load('./img/../e.webp');
    expect(vi.mocked(readFileBytes).mock.calls.map(([path]) => path)).toEqual([
      'C:\\Docs\\notes\\img\\a b.JPG',
      'C:\\Docs\\notes\\img\\sub\\c d.svg',
      'C:\\Docs\\notes\\e.webp',
    ]);
    expect([...blobs.values()].map((b) => b.type)).toEqual(['image/jpeg', 'image/svg+xml', 'image/webp']);
  });

  it('makes an in-memory copy of a font in the folder only when asked for fonts, and uses a data: font in place only then', async () => {
    const loader = createPictureLoader(DOC, signal);
    expect(await loader.load('fonts/Bench.WOFF2')).toBeNull();
    expect(await loader.load('data:font/woff2;base64,d09GMg==')).toBeNull();
    expect(readFileBytes).not.toHaveBeenCalled();
    expect(await loader.load('fonts/Bench.WOFF2', true)).toBe('blob:test/1');
    expect(blobs.get('blob:test/1')?.type).toBe('font/woff2');
    expect(readFileBytes).toHaveBeenCalledWith('C:\\Docs\\notes\\fonts\\Bench.WOFF2');
    expect(await loader.load('b.ttf', true)).toBe('blob:test/2');
    expect(blobs.get('blob:test/2')?.type).toBe('font/ttf');
    expect(await loader.load('data:font/woff2;base64,d09GMg==', true)).toBe('data:font/woff2;base64,d09GMg==');
    // A picture is still a picture, and what is neither stays out, fonts or not.
    expect(await loader.load('a.png', true)).toBe('blob:test/3');
    for (const ref of ['https://example.invalid/a.woff2', '../a.woff2', 'a.exe', 'data:text/html,x', 'data:application/octet-stream;base64,AA==']) {
      expect(await loader.load(ref, true), ref).toBeNull();
    }
  });

  it('reads a style sheet in the folder as text, once, and a picture is not one', async () => {
    vi.mocked(readFileBytes).mockResolvedValue(new TextEncoder().encode('h1 { color: red }'));
    const loader = createPictureLoader(DOC, signal);
    expect(await loader.loadStylesheet('style/site.CSS')).toBe('h1 { color: red }');
    expect(await loader.loadStylesheet('./style/site.CSS')).toBe('h1 { color: red }');
    expect(readFileBytes).toHaveBeenCalledTimes(1);
    expect(readFileBytes).toHaveBeenCalledWith('C:\\Docs\\notes\\style\\site.CSS');
    // A style sheet is text, not an in-memory copy, and isn't a picture; a picture isn't a style sheet.
    expect(blobs.size).toBe(0);
    expect(await loader.load('site.css')).toBeNull();
    expect(await loader.loadStylesheet('a.png')).toBeNull();
    expect(readFileBytes).toHaveBeenCalledTimes(1);
  });

  it('skips a style sheet on the web, outside the folder, inline, not text, or over its limit', async () => {
    const loader = createPictureLoader(DOC, signal);
    for (const ref of ['https://example.invalid/site.css', '//example.invalid/site.css', '../site.css', 'data:text/css,h1%7Bcolor%3Ared%7D', 'notes.txt', '']) {
      expect(await loader.loadStylesheet(ref), ref).toBeNull();
    }
    expect(fileSize).not.toHaveBeenCalled();
    vi.mocked(readFileBytes).mockResolvedValue(Uint8Array.of(0x68, 0x00, 0x69));
    expect(await loader.loadStylesheet('zero.css')).toBeNull();
    vi.mocked(fileSize).mockResolvedValue(MAX_STYLESHEET_BYTES + 1);
    expect(await loader.loadStylesheet('huge.css')).toBeNull();
    expect(readFileBytes).toHaveBeenCalledTimes(1);
  });

  it('counts a style sheet against the same total as the pictures', async () => {
    vi.mocked(fileSize).mockResolvedValue(MAX_STYLESHEET_BYTES);
    vi.mocked(readFileBytes).mockResolvedValue(new TextEncoder().encode('a {}'));
    const loader = createPictureLoader(DOC, signal);
    const results = await Promise.all(Array.from({ length: 41 }, (_, i) => loader.loadStylesheet(`s${String(i)}.css`)));
    expect(results.filter((css) => css !== null)).toHaveLength(MAX_PICTURES_BYTES / MAX_STYLESHEET_BYTES);
  });

  it('uses a data: picture in place, without reading anything', async () => {
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    expect(await createPictureLoader(DOC, signal).load(png)).toBe(png);
    expect(await createPictureLoader(DOC, signal).load('  DATA:image/svg+xml,%3Csvg%2F%3E')).toBe('DATA:image/svg+xml,%3Csvg%2F%3E');
    expect(fileSize).not.toHaveBeenCalled();
    expect(blobs.size).toBe(0);
  });

  it('reads a picture used twice once, and gives it back once', async () => {
    const loader = createPictureLoader(DOC, signal);
    const [a, b] = await Promise.all([loader.load('a.png'), loader.load('./a.png')]);
    expect(a).toBe(b);
    expect(readFileBytes).toHaveBeenCalledTimes(1);
    loader.release();
    expect(revoked).toEqual(['blob:test/1']);
  });
});

describe('createPictureLoader: what it skips', () => {
  it.each([
    ['a web picture', 'https://example.invalid/x.png'],
    ['a picture on any other scheme', 'ftp://example.invalid/x.png'],
    ['a protocol-relative one', '//example.invalid/x.png'],
    ['a file: URL', 'file:///C:/Secret/x.png'],
    ['a path out of the folder', '../outside.png'],
    ['a path that climbs out below it', 'img/../../outside.png'],
    ['an escaped path that climbs out', '%2e%2e/outside.png'],
    ['an absolute path', '/etc/x.png'],
    ['a drive path', 'C:\\Secret\\x.png'],
    ['a share', '\\\\server\\share\\x.png'],
    ['the folder itself', './'],
    ['nothing', ''],
    ['a file that is not a picture', 'notes.txt'],
    ['a file with no extension', 'picture'],
    ['a data: URI that is not a picture', 'data:text/html,<script>alert(1)</script>'],
    ['a javascript: URL', 'javascript:alert(1)'],
  ])('skips %s', async (_what, ref) => {
    expect(await createPictureLoader(DOC, signal).load(ref)).toBeNull();
    expect(readFileBytes).not.toHaveBeenCalled();
    expect(fileSize).not.toHaveBeenCalled();
  });

  it('skips a picture that is missing or unreadable', async () => {
    vi.mocked(fileSize).mockRejectedValue('not-found');
    const loader = createPictureLoader(DOC, signal);
    expect(await loader.load('gone.png')).toBeNull();
    vi.mocked(fileSize).mockResolvedValue(4);
    vi.mocked(readFileBytes).mockRejectedValue('no-permission');
    expect(await loader.load('locked.png')).toBeNull();
    expect(blobs.size).toBe(0);
  });

  it('skips a file the bridge refuses as not really in the folder (a link out of it), without reading it', async () => {
    vi.mocked(openSibling).mockResolvedValueOnce(null);
    expect(await createPictureLoader(DOC, signal).load('linked.png')).toBeNull();
    expect(openSibling).toHaveBeenCalledWith(DOC, 'C:\\Docs\\notes\\linked.png');
    expect(readFileBytes).not.toHaveBeenCalled();
  });

  it('skips a picture over the limit without reading it', async () => {
    vi.mocked(fileSize).mockResolvedValue(MAX_PICTURE_BYTES + 1);
    expect(await createPictureLoader(DOC, signal).load('huge.png')).toBeNull();
    expect(readFileBytes).not.toHaveBeenCalled();
  });

  it('skips the pictures that would take a document past the total limit', async () => {
    vi.mocked(fileSize).mockResolvedValue(MAX_PICTURE_BYTES);
    const loader = createPictureLoader(DOC, signal);
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => loader.load(`big${String(i)}.png`)));
    const loaded = results.filter((url) => url !== null).length;
    expect(loaded).toBe(Math.floor(MAX_PICTURES_BYTES / MAX_PICTURE_BYTES));
    expect(readFileBytes).toHaveBeenCalledTimes(loaded);
  });
});

describe('createPictureLoader: stopping', () => {
  it('rejects, and reads nothing more, when the document is overtaken', async () => {
    const controller = new AbortController();
    vi.mocked(fileSize).mockImplementation(() => {
      controller.abort();
      return Promise.resolve(4);
    });
    await expect(createPictureLoader(DOC, controller.signal).load('a.png')).rejects.toThrow();
    expect(readFileBytes).not.toHaveBeenCalled();
  });

  it('frees every copy it made on release', async () => {
    const loader = createPictureLoader(DOC, signal);
    await loader.load('a.png');
    await loader.load('b.png');
    loader.release();
    expect(revoked).toEqual(['blob:test/1', 'blob:test/2']);
    loader.release();
    expect(revoked).toHaveLength(2);
  });
});
