import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createImageViewer, MAX_PICTURE_SOURCE_BYTES } from '../../src/frontend/viewers/image';
import { ViewerError } from '../../src/frontend/viewers/types';

/** ImageMagick's picture: a real blob URL, whose release revokes it, as magick.ts makes it. */
const magick = vi.hoisted(() => ({ magickPicture: vi.fn() }));
vi.mock('../../src/frontend/viewers/magick', () => magick);

/** The bridge's read of a file's bytes and size; everything else in the bridge is real. */
const bridge = vi.hoisted(() => ({
  readFileBytes: vi.fn<(path: string) => Promise<Uint8Array>>(),
  fileSize: vi.fn<(path: string) => Promise<number>>(),
}));
vi.mock('../../src/shared/bridge', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/shared/bridge')>()),
  readFileBytes: bridge.readFileBytes,
  fileSize: bridge.fileSize,
}));

/** The type of each blob URL made, as the WebView would see it. */
const blobTypes = new Map<string, string>();

class FakeNode {
  parent: FakeHost | null = null;
  readonly attrs = new Map<string, string>();
  setAttribute(name: string, value: string): void { this.attrs.set(name, value); }
  getAttribute(name: string): string | null { return this.attrs.get(name) ?? null; }
  removeAttribute(name: string): void { this.attrs.delete(name); }
  remove(): void {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
}

class FakeImage extends FakeNode {
  draggable = true;
  alt = '';
  hidden = false;
  style: Record<string, string> = {};
  naturalWidth = 320;
  naturalHeight = 240;
  /** Whether the WebView can decode each URL it's given. */
  decodes: (url: string) => boolean = () => true;
  set src(url: string) { this.setAttribute('src', url); }
  get src(): string { return this.getAttribute('src') ?? ''; }
  decode(): Promise<void> {
    return this.decodes(this.src) ? Promise.resolve() : Promise.reject(new Error('EncodingError'));
  }
}

class FakeOutput extends FakeNode {
  value = '';
}

class FakeHost extends FakeNode {
  children: FakeNode[] = [];
  readonly classes = new Set<string>();
  readonly classList = {
    add: (...names: string[]) => { for (const n of names) this.classes.add(n); },
    remove: (...names: string[]) => { for (const n of names) this.classes.delete(n); },
    toggle: (name: string, on: boolean) => { if (on) this.classes.add(name); else this.classes.delete(name); },
  };
  readonly listeners = new Set<string>();
  clientWidth = 1024;
  clientHeight = 768;
  readonly images: FakeImage[] = [];
  readonly ownerDocument = {
    defaultView: { devicePixelRatio: 1 },
    createElement: (tag: string): FakeNode => {
      if (tag !== 'img') return new FakeOutput();
      const img = new FakeImage();
      this.images.push(img);
      return img;
    },
  };
  append(...kids: FakeNode[]): void {
    for (const kid of kids) {
      kid.remove();
      kid.parent = this;
      this.children.push(kid);
    }
  }
  prepend(...kids: FakeNode[]): void {
    const after = this.children.filter((child) => !kids.includes(child));
    this.append(...kids);
    this.children = [...kids, ...after];
  }
  addEventListener(type: string): void { this.listeners.add(type); }
  removeEventListener(type: string): void { this.listeners.delete(type); }
}

function setUp() {
  const host = new FakeHost();
  const viewer = createImageViewer(host as unknown as HTMLElement);
  const img = host.images[0];
  const [readout] = viewer.hudControls ?? [];
  if (!img || !readout) throw new Error('The viewer made no picture or readout');
  // The shell puts the readout in the HUD.
  new FakeHost().append(readout as unknown as FakeNode);
  return { host, viewer, img, readout: readout as unknown as FakeOutput };
}

const FILE = { path: 'C:\\Pics\\photo.png', kind: 'native-image' } as const;
/** What tinyjs's fileURL gives for FILE in a page served from app://localhost. */
const FILE_URL = 'app://localhost/__tiny/file/C%3A%5CPics%5Cphoto.png';

/** tinyjs's fileURL, as a page served from app://localhost has it. */
const fileURL = vi.fn((path: string) => `app://localhost/__tiny/file/${encodeURIComponent(path)}`);

beforeEach(() => {
  vi.stubGlobal('tiny', { fileURL });
  vi.stubGlobal('ResizeObserver', class { observe(): void { /* no layout here */ } disconnect(): void { /* nor here */ } });
  blobTypes.clear();
  const create = URL.createObjectURL.bind(URL);
  vi.spyOn(URL, 'createObjectURL').mockImplementation((obj: Blob | MediaSource) => {
    const url = create(obj);
    if (obj instanceof Blob) blobTypes.set(url, obj.type);
    return url;
  });
  bridge.readFileBytes.mockResolvedValue(new Uint8Array([60, 115, 118, 103, 47, 62]));
  bridge.fileSize.mockResolvedValue(6);
  magick.magickPicture.mockImplementation(() => {
    const url = URL.createObjectURL(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }));
    return Promise.resolve({ url, release: () => { URL.revokeObjectURL(url); } });
  });
});

describe('the image viewer loading a picture', () => {
  it('has the WebView decode the file from the URL tinyjs gives for its path', async () => {
    const { viewer, img } = setUp();
    const decoded: string[] = [];
    img.decodes = (url) => { decoded.push(url); return true; };
    await viewer.load(FILE, new AbortController().signal);
    expect(fileURL).toHaveBeenCalledExactlyOnceWith(FILE.path);
    expect(decoded).toEqual([FILE_URL]);
    expect(magick.magickPicture).not.toHaveBeenCalled();
  });
});

describe('the image viewer letting go of its picture', () => {
  it('takes the picture and its readout off the page and lets go of the file', async () => {
    const { host, viewer, img, readout } = setUp();
    await viewer.load(FILE, new AbortController().signal);
    expect(host.children).toContain(img);
    expect(img.getAttribute('src')).toBe(FILE_URL);
    expect(host.listeners.size).toBeGreaterThan(0);

    viewer.dispose();
    expect(host.children).not.toContain(img);
    expect(img.parent).toBeNull();
    expect(img.getAttribute('src')).toBeNull();
    expect(readout.parent).toBeNull();
    expect(host.listeners).toEqual(new Set());
    expect(host.classes).toEqual(new Set());
    expect(magick.magickPicture).not.toHaveBeenCalled();
  });

  it('frees ImageMagick\'s object URL, only once the viewer is done with it', async () => {
    const revoked = vi.spyOn(URL, 'revokeObjectURL');
    const { host, viewer, img } = setUp();
    // The WebView can't decode the file by its URL or its bytes, so ImageMagick's PNG is shown.
    img.decodes = (url) => url.startsWith('blob:') && blobTypes.get(url) === 'image/png' && magick.magickPicture.mock.calls.length > 0;
    await viewer.load(FILE, new AbortController().signal);
    const url = img.getAttribute('src');
    expect(url).toMatch(/^blob:/);
    expect(blobTypes.get(url ?? '')).toBe('image/png');
    expect(magick.magickPicture).toHaveBeenCalledOnce();
    // Only the bytes' blob, which nothing could decode, is freed so far.
    expect(revoked.mock.calls.map(([u]) => u)).not.toContain(url);

    viewer.dispose();
    expect(revoked.mock.calls.filter(([u]) => u === url)).toHaveLength(1);
    expect(host.children).not.toContain(img);
    expect(img.getAttribute('src')).toBeNull();
  });

  it('frees every object URL it made when nothing could decode the picture', async () => {
    const revoked = vi.spyOn(URL, 'revokeObjectURL');
    const { viewer, img } = setUp();
    img.decodes = () => false;
    const error: unknown = await viewer.load(FILE, new AbortController().signal).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ViewerError);
    expect(error).toMatchObject({ reason: 'damaged' });
    // The bytes' blob and ImageMagick's PNG, each freed once.
    const made = [...blobTypes.keys()];
    expect(made).toHaveLength(2);
    expect(revoked.mock.calls.map(([u]) => u).sort()).toEqual([...made].sort());
    viewer.dispose();
    expect(revoked).toHaveBeenCalledTimes(2);
  });
});

describe('the image viewer with a file tinyjs won\'t serve by URL', () => {
  /** An SVG outside readAccess: tinyjs answers its fileURL with 403, which the WebView reports as undecodable. */
  const SVG = { path: 'B:\\Maps\\system-map.svg', kind: 'native-image' } as const;
  const SVG_URL = `app://localhost/__tiny/file/${encodeURIComponent(SVG.path)}`;

  it('shows the file\'s bytes, typed as an SVG, without ImageMagick', async () => {
    const { viewer, img } = setUp();
    img.decodes = (url) => url !== SVG_URL;
    await viewer.load(SVG, new AbortController().signal);
    expect(bridge.readFileBytes).toHaveBeenCalledExactlyOnceWith(SVG.path);
    const url = img.getAttribute('src') ?? '';
    expect(url).toMatch(/^blob:/);
    expect(blobTypes.get(url)).toBe('image/svg+xml');
    expect(magick.magickPicture).not.toHaveBeenCalled();
    expect(img.hidden).toBe(false);
  });

  it('frees the bytes\' object URL only once the viewer is done with it', async () => {
    const revoked = vi.spyOn(URL, 'revokeObjectURL');
    const { viewer, img } = setUp();
    img.decodes = (url) => url !== SVG_URL;
    await viewer.load(SVG, new AbortController().signal);
    const url = img.getAttribute('src');
    expect(blobTypes.get(url ?? '')).toBe('image/svg+xml');
    expect(revoked).not.toHaveBeenCalled();
    viewer.dispose();
    expect(revoked).toHaveBeenCalledExactlyOnceWith(url);
  });

  it('shows why the file can\'t be read rather than calling it damaged', async () => {
    const { viewer, img } = setUp();
    img.decodes = (url) => url !== SVG_URL;
    bridge.readFileBytes.mockRejectedValue(new Error('not-found'));
    const error: unknown = await viewer.load(SVG, new AbortController().signal).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ViewerError);
    expect(error).toMatchObject({ reason: 'not-found' });
    expect(magick.magickPicture).not.toHaveBeenCalled();
  });

  it('stops without decoding if the load is aborted while the bytes are read', async () => {
    const { viewer, img } = setUp();
    const decoded: string[] = [];
    img.decodes = (url) => { decoded.push(url); return url !== SVG_URL; };
    const abort = new AbortController();
    bridge.readFileBytes.mockImplementation(() => { abort.abort(new DOMException('gone', 'AbortError')); return Promise.resolve(new Uint8Array([1])); });
    const error: unknown = await viewer.load(SVG, abort.signal).catch((err: unknown) => err);
    expect(error).toMatchObject({ name: 'AbortError' });
    expect(decoded).toEqual([SVG_URL]);
    expect(blobTypes.size).toBe(0);
    expect(magick.magickPicture).not.toHaveBeenCalled();
  });
});

describe('the image viewer reading a file whole', () => {
  it('reads a file once, however many decoders need its bytes', async () => {
    const { viewer, img } = setUp();
    // Neither the URL nor the bytes decode in the WebView: ImageMagick reads the same bytes.
    const fromMagick = new Set<string>();
    img.decodes = (url) => fromMagick.has(url);
    magick.magickPicture.mockImplementation(async (_path: string, _signal: AbortSignal, read: () => Promise<Uint8Array>) => {
      await read();
      const url = URL.createObjectURL(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }));
      fromMagick.add(url);
      return { url, release: () => { URL.revokeObjectURL(url); } };
    });
    await viewer.load(FILE, new AbortController().signal);
    expect(magick.magickPicture).toHaveBeenCalledOnce();
    expect(bridge.readFileBytes).toHaveBeenCalledOnce();
  });

  it(`refuses a file over ${String(MAX_PICTURE_SOURCE_BYTES)} bytes as too large without reading it`, async () => {
    const { viewer, img } = setUp();
    img.decodes = () => false;
    bridge.fileSize.mockResolvedValue(MAX_PICTURE_SOURCE_BYTES + 1);
    const error: unknown = await viewer.load(FILE, new AbortController().signal).catch((err: unknown) => err);
    expect(error).toMatchObject({ reason: 'too-large' });
    expect(bridge.readFileBytes).not.toHaveBeenCalled();
    expect(magick.magickPicture).not.toHaveBeenCalled();
  });
});
