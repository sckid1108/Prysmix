import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createImageViewer } from '../../src/frontend/viewers/image';
import { ViewerError } from '../../src/frontend/viewers/types';

/** ImageMagick's picture: a real blob URL, whose release revokes it, as magick.ts makes it. */
const magick = vi.hoisted(() => ({ magickPicture: vi.fn() }));
vi.mock('../../src/frontend/viewers/magick', () => magick);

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
    // The WebView can't decode the file itself, so ImageMagick's blob URL is shown.
    img.decodes = (url) => url.startsWith('blob:');
    await viewer.load(FILE, new AbortController().signal);
    const url = img.getAttribute('src');
    expect(url).toMatch(/^blob:/);
    expect(revoked).not.toHaveBeenCalled();

    viewer.dispose();
    expect(revoked).toHaveBeenCalledExactlyOnceWith(url);
    expect(host.children).not.toContain(img);
    expect(img.getAttribute('src')).toBeNull();
  });

  it('frees the object URL of a picture ImageMagick made but nothing could decode', async () => {
    const revoked = vi.spyOn(URL, 'revokeObjectURL');
    const created = vi.spyOn(URL, 'createObjectURL');
    const { viewer, img } = setUp();
    img.decodes = () => false;
    const error: unknown = await viewer.load(FILE, new AbortController().signal).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ViewerError);
    expect(error).toMatchObject({ reason: 'damaged' });
    expect(revoked).toHaveBeenCalledExactlyOnceWith(created.mock.results[0]?.value);
    viewer.dispose();
    expect(revoked).toHaveBeenCalledOnce();
  });
});
