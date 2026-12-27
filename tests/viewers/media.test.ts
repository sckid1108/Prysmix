import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeBase64 } from '../../src/shared/bytes';
import { createMediaViewer } from '../../src/frontend/viewers/media';
import { ViewerError, type ViewerFile } from '../../src/frontend/viewers/types';

type Listener = (e: unknown) => void;

/** Event listeners, as an element or window keeps them. */
class FakeTarget {
  listeners = new Map<string, Set<Listener>>();
  addEventListener(type: string, fn: Listener): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)?.add(fn);
  }
  removeEventListener(type: string, fn: Listener): void {
    this.listeners.get(type)?.delete(fn);
  }
  fire(type: string, event: unknown = {}): void {
    for (const fn of [...(this.listeners.get(type) ?? [])]) fn(event);
  }
  count(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }
}

/** Just enough of the DOM for the media viewer, logging what is done to the player. */
class FakeElement extends FakeTarget {
  children: FakeElement[] = [];
  parent: FakeElement | null = null;
  attrs = new Map<string, string>();
  classes = new Set<string>();
  readonly classList = { add: (c: string) => this.classes.add(c) };
  className = '';
  textContent = '';
  controls = false;
  loop = false;
  preload = '';
  /** A video's picture size, and where the element is in the viewport. */
  videoWidth = 0;
  videoHeight = 0;
  box = { left: 0, top: 0, width: 0, height: 0 };
  /** A canvas's size, and the drawImage calls made on its 2D context. */
  width = 0;
  height = 0;
  drawn: unknown[][] = [];
  muted = false;
  paused = true;
  /**
   * Each play() call's outcome, in turn: an Error rejects at once, a promise is
   * returned as it is (playing meanwhile, as a pending play() is). Past the end, play() resolves.
   */
  playResults: (Error | Promise<void>)[] = [];
  constructor(readonly tagName: string, readonly doc: FakeDocument, readonly log: string[]) {
    super();
  }
  get ownerDocument(): FakeDocument { return this.doc; }
  set src(url: string) { this.attrs.set('src', url); }
  get src(): string { return this.attrs.get('src') ?? ''; }
  setAttribute(name: string, value: string): void { this.attrs.set(name, value); }
  removeAttribute(name: string): void {
    this.log.push(`removeAttribute ${name}`);
    this.attrs.delete(name);
  }
  append(...kids: FakeElement[]): void {
    for (const kid of kids) {
      kid.parent = this;
      this.children.push(kid);
    }
  }
  remove(): void {
    this.log.push(`remove ${this.tagName}`);
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  /** Set on the host to stand for an inert viewport (the About box is open). */
  inert = false;
  /** Set on the host to stand for a viewport with Snip's overlay up. */
  snipping = false;
  closest(selector: string): FakeElement | null {
    if (selector === '[inert]') return this.inert ? this : null;
    return selector === '.snipping' && this.snipping ? this : null;
  }
  getBoundingClientRect(): FakeElement['box'] { return this.box; }
  getContext() {
    return {
      drawImage: (...args: unknown[]) => { this.drawn.push(args); },
      getImageData: (x: number, y: number, width: number, height: number) => {
        if (this.doc.tainted) throw new DOMException('The canvas has been tainted by cross-origin data.', 'SecurityError');
        return { x, y, width, height };
      },
    };
  }
  play(): Promise<void> {
    this.log.push('play');
    const result = this.playResults.shift();
    if (result instanceof Error) return Promise.reject(result);
    this.paused = false;
    return result ?? Promise.resolve();
  }
  pause(): void {
    this.log.push('pause');
    this.paused = true;
  }
  load(): void {
    this.log.push(`load() with${this.attrs.has('src') ? '' : 'out'} a source`);
  }
}

class FakeDocument {
  readonly defaultView = new FakeTarget();
  /** True once canvases refuse to be read back. */
  tainted = false;
  readonly created: FakeElement[] = [];
  readonly log: string[] = [];
  constructor(private readonly playResults: (Error | Promise<void>)[]) {}
  createElement(tag: string): FakeElement {
    const el = new FakeElement(tag.toUpperCase(), this, this.log);
    if (tag === 'video' || tag === 'audio') el.playResults = [...this.playResults];
    this.created.push(el);
    return el;
  }
  /** The audio or video element the viewer made. */
  get player(): FakeElement {
    const el = this.created.find((e) => e.tagName === 'VIDEO' || e.tagName === 'AUDIO');
    if (!el) throw new Error('no player made');
    return el;
  }
}

/** `playResults`: how the player's play() calls end, in turn (see FakeElement). */
function setUp(playResults: (Error | Promise<void>)[] = []) {
  const doc = new FakeDocument(playResults);
  const host = doc.createElement('div');
  const viewer = createMediaViewer(host as unknown as HTMLElement);
  return { doc, host, viewer };
}

const VIDEO: ViewerFile = { path: 'C:\\Clips\\take #1.mp4', kind: 'video' };
const AUDIO: ViewerFile = { path: '/home/ana/Room Tone.ogg', kind: 'audio' };

/** tinyjs's fileURL, as a page served from app://localhost has it. */
const fileURL = vi.fn((path: string) => `app://localhost/__tiny/file/${encodeURIComponent(path)}`);
beforeEach(() => { vi.stubGlobal('tiny', { fileURL }); });
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('media viewer', () => {
  it('loads a video from the URL tinyjs gives for its path, with controls, and starts playing', async () => {
    const { doc, host, viewer } = setUp();
    const loading = viewer.load(VIDEO, new AbortController().signal);
    // The URL comes from the file's folder grant where there is one, else tinyjs's file URL.
    await settle();
    const video = doc.player;
    expect(video.tagName).toBe('VIDEO');
    expect(fileURL).toHaveBeenCalledExactlyOnceWith(VIDEO.path);
    expect(video.src).toBe('app://localhost/__tiny/file/C%3A%5CClips%5Ctake%20%231.mp4');
    expect(video.controls).toBe(true);
    expect(video.loop).toBe(false);
    expect(host.children).toEqual([video]);
    expect(host.classes).toEqual(new Set(['media-video']));
    expect(doc.log).toContain('play');
    video.fire('loadeddata');
    await expect(loading).resolves.toBeUndefined();
    expect(video.muted).toBe(false);
  });

  it('repeats only while told to, and says when it has played to its end, until disposed', async () => {
    const { doc, viewer } = setUp();
    const loading = viewer.load(AUDIO, new AbortController().signal);
    const audio = doc.player;
    audio.fire('loadeddata');
    await loading;
    viewer.setRepeat?.(true);
    expect(audio.loop).toBe(true);
    viewer.setRepeat?.(false);
    expect(audio.loop).toBe(false);
    const ended = vi.fn();
    viewer.onEnded = ended;
    audio.fire('ended');
    expect(ended).toHaveBeenCalledOnce();
    viewer.dispose();
    audio.fire('ended');
    expect(ended).toHaveBeenCalledOnce();
  });

  it('shows audio in a card under its file name, and has nothing to snip', async () => {
    const { doc, host, viewer } = setUp();
    const loading = viewer.load(AUDIO, new AbortController().signal);
    // The URL comes from the file's folder grant where there is one, else tinyjs's file URL.
    await settle();
    const audio = doc.player;
    expect(audio.tagName).toBe('AUDIO');
    expect(audio.src).toBe('app://localhost/__tiny/file/%2Fhome%2Fana%2FRoom%20Tone.ogg');
    const [card] = host.children;
    expect(card?.tagName).toBe('SECTION');
    expect(card?.className).toBe('glass card');
    expect(card?.children.map((c) => [c.tagName, c.textContent])).toEqual([['H1', 'Room Tone.ogg'], ['AUDIO', '']]);
    audio.fire('loadeddata');
    await loading;
    await expect(viewer.snapshot({ x: 0, y: 0, width: 10, height: 10 })).resolves.toBeNull();
  });

  it('rejects with the codec error when the WebView reports a media error', async () => {
    const { doc, viewer } = setUp();
    const loading = viewer.load(VIDEO, new AbortController().signal);
    doc.player.fire('error');
    const err: unknown = await loading.catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ViewerError);
    expect((err as ViewerError).reason).toBe('codec');
  });

  describe('where the page has no grant of the folder', () => {
    const BYTES = Uint8Array.from({ length: 9_000_000 }, (_, i) => i % 251);
    /** A bridge whose file URL answers `served` (404 and the like if false), for a file of this size. */
    function noGrant({ served = false, size = BYTES.length, status = 'ok' } = {}) {
      const read = vi.fn(({ offset, length }: { offset: number; length: number }) => encodeBase64(BYTES.subarray(offset, offset + length)));
      const calls: Record<string, (args: never) => unknown> = { fileStatus: () => status, fileSize: () => size, readFileRange: read };
      vi.stubGlobal('tiny', { fileURL, api: { call: (name: string, args: never) => Promise.resolve(calls[name]?.(args)) } });
      vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('', { status: served ? 200 : 403 }))));
      const blobs: Blob[] = [];
      vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => `blob:${String(blobs.push(blob as Blob))}`);
      const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
      return { read, blobs, revoke };
    }
    const until = (check: () => void): Promise<void> => vi.waitFor(check);

    it('plays a copy of a file tinyjs would not serve, and frees it after', async () => {
      const { blobs, revoke } = noGrant();
      const { doc, viewer } = setUp();
      const loading = viewer.load(VIDEO, new AbortController().signal);
      await settle();
      doc.player.fire('error');
      await until(() => { expect(doc.player.src).toBe('blob:1'); });
      // Compared as buffers: byte by byte, vitest takes seconds over them.
      expect(Buffer.from(await (blobs[0] as Blob).arrayBuffer()).equals(BYTES)).toBe(true);
      doc.player.fire('loadeddata');
      await loading;
      expect(revoke).not.toHaveBeenCalled();
      viewer.dispose();
      expect(revoke).toHaveBeenCalledWith('blob:1');
    });

    it.each([
      ['its codec, for one that was served', { served: true }, 'codec', 0],
      ['its size, for one too large to copy', { size: 257 * 1024 * 1024 }, 'too-large', 0],
      ['its codec, for a large one that was served', { size: 257 * 1024 * 1024, served: true }, 'codec', 0],
      ['that it is gone', { status: 'not-found' }, 'not-found', 0],
    ] as const)('gives a file it cannot play %s', async (_what, options, why, copies) => {
      const { blobs } = noGrant(options);
      const { doc, viewer } = setUp();
      const loading = viewer.load(VIDEO, new AbortController().signal);
      await settle();
      doc.player.fire('error');
      await expect(loading).rejects.toMatchObject({ reason: why });
      expect(blobs).toHaveLength(copies);
    });

    it('blames the codec once the copy does not play either', async () => {
      const { blobs, revoke } = noGrant();
      const { doc, viewer } = setUp();
      const loading = viewer.load(VIDEO, new AbortController().signal);
      await settle();
      doc.player.fire('error');
      await until(() => { expect(blobs).toHaveLength(1); });
      doc.player.fire('error');
      await expect(loading).rejects.toMatchObject({ reason: 'codec' });
      viewer.dispose();
      expect(revoke).toHaveBeenCalledWith('blob:1');
    });

    it('stops copying when a newer file is opened', async () => {
      const { read, blobs } = noGrant();
      const { doc, viewer } = setUp();
      const controller = new AbortController();
      const loading = viewer.load(VIDEO, controller.signal);
      await settle();
      read.mockImplementation(() => { controller.abort(new Error('overtaken')); return ''; });
      doc.player.fire('error');
      await expect(loading).rejects.toThrow('overtaken');
      await settle();
      expect(read).toHaveBeenCalledTimes(1);
      expect(blobs).toEqual([]);
    });
  });

  it('rejects when the load is abandoned for a newer file', async () => {
    const { viewer } = setUp();
    const controller = new AbortController();
    const loading = viewer.load(VIDEO, controller.signal);
    controller.abort(new Error('overtaken'));
    await expect(loading).rejects.toThrow('overtaken');
  });

  it('dispose() pauses, removes the source, then calls load() to release the file, and removes the element', async () => {
    const { doc, host, viewer } = setUp();
    const loading = viewer.load(VIDEO, new AbortController().signal);
    const video = doc.player;
    video.fire('loadeddata');
    await loading;
    doc.log.length = 0;
    viewer.dispose();
    expect(doc.log).toEqual(['pause', 'removeAttribute src', 'load() without a source', 'remove VIDEO']);
    expect(video.attrs.has('src')).toBe(false);
    expect(host.children).toEqual([]);
    expect(doc.defaultView.count('keydown')).toBe(0);
  });

  it('dispose() removes the audio card with its player', async () => {
    const { doc, host, viewer } = setUp();
    const loading = viewer.load(AUDIO, new AbortController().signal);
    doc.player.fire('loadeddata');
    await loading;
    viewer.dispose();
    expect(doc.log.slice(-4)).toEqual(['pause', 'removeAttribute src', 'load() without a source', 'remove SECTION']);
    expect(host.children).toEqual([]);
  });

  it('Space plays and pauses, and stops once the viewer is disposed', async () => {
    const { doc, viewer } = setUp();
    const loading = viewer.load(VIDEO, new AbortController().signal);
    const video = doc.player;
    video.fire('loadeddata');
    await loading;
    await settle();
    expect(video.paused).toBe(false);
    let prevented = 0;
    const space = { key: ' ', target: {}, preventDefault: () => { prevented += 1; } };
    doc.defaultView.fire('keydown', space);
    expect(video.paused).toBe(true);
    doc.defaultView.fire('keydown', space);
    await settle();
    expect(video.paused).toBe(false);
    expect(prevented).toBe(2);
    // Space in another control, or with Ctrl, is left alone.
    doc.defaultView.fire('keydown', { ...space, target: { tagName: 'BUTTON' } });
    doc.defaultView.fire('keydown', { ...space, ctrlKey: true });
    expect(video.paused).toBe(false);
    viewer.dispose();
    doc.defaultView.fire('keydown', space);
    expect(prevented).toBe(2);
  });

  it('Space leaves playback alone while Snip is up, and works again after', async () => {
    const { doc, host, viewer } = setUp();
    const loading = viewer.load(VIDEO, new AbortController().signal);
    const video = doc.player;
    video.fire('loadeddata');
    await loading;
    await settle();
    let prevented = 0;
    const space = { key: ' ', target: {}, preventDefault: () => { prevented += 1; } };
    host.snipping = true;
    doc.defaultView.fire('keydown', space);
    expect(video.paused).toBe(false);
    expect(prevented).toBe(0);
    host.snipping = false;
    doc.defaultView.fire('keydown', space);
    expect(video.paused).toBe(true);
  });

  it('plays muted when the WebView refuses sound without a gesture, and unmutes on the first one', async () => {
    const blocked = Object.assign(new Error('needs a gesture'), { name: 'NotAllowedError' });
    const { doc, viewer } = setUp([blocked]);
    const loading = viewer.load(VIDEO, new AbortController().signal);
    await settle();
    const video = doc.player;
    expect(doc.log).toEqual(['play', 'play']);
    expect(video.muted).toBe(true);
    expect(video.paused).toBe(false);
    video.fire('loadeddata');
    await loading;
    doc.defaultView.fire('pointerdown');
    expect(video.muted).toBe(false);
    expect(doc.defaultView.count('pointerdown')).toBe(0);
    // It was already playing, muted: the gesture doesn't play it again.
    expect(doc.log).toEqual(['play', 'play']);
  });

  it('starts audio the WebView refused even muted on the first gesture, unless it lands on the player', async () => {
    const blocked = Object.assign(new Error('needs a gesture'), { name: 'NotAllowedError' });
    const { doc, viewer } = setUp([blocked, blocked]);
    const loading = viewer.load(AUDIO, new AbortController().signal);
    const audio = doc.player;
    audio.fire('loadeddata');
    await loading;
    await settle();
    expect(audio.paused).toBe(true);
    doc.defaultView.fire('keydown', { key: 'a', target: {} });
    expect(audio.muted).toBe(false);
    expect(audio.paused).toBe(false);

    const second = setUp([blocked, blocked]);
    const again = second.viewer.load(AUDIO, new AbortController().signal);
    const player = second.doc.player;
    player.fire('loadeddata');
    await again;
    await settle();
    // A click on the player's own play button: its controls start it, not the viewer.
    second.doc.defaultView.fire('pointerdown', { target: player });
    expect(player.muted).toBe(false);
    expect(player.paused).toBe(true);
    expect(second.doc.log).toEqual(['play', 'play']);
  });

  it('a gesture while the muted retry is still pending starts playback, even if that retry is then refused', async () => {
    const blocked = Object.assign(new Error('needs a gesture'), { name: 'NotAllowedError' });
    let refuseRetry: (err: Error) => void = () => undefined;
    const retry = new Promise<void>((_resolve, reject) => { refuseRetry = reject; });
    const { doc, viewer } = setUp([blocked, retry]);
    const loading = viewer.load(AUDIO, new AbortController().signal);
    const audio = doc.player;
    audio.fire('loadeddata');
    await loading;
    await settle();
    expect(doc.log).toEqual(['play', 'play']);
    // The gesture lands before the muted retry settles.
    doc.defaultView.fire('pointerdown', { target: {} });
    expect(doc.log).toEqual(['play', 'play', 'play']);
    expect(audio.muted).toBe(false);
    refuseRetry(blocked);
    await settle();
    expect(audio.paused).toBe(false);
    expect(doc.defaultView.count('pointerdown')).toBe(0);
  });

  it('a gesture in the About box (inert viewport) neither unmutes nor starts playback, nor uses up the wait', async () => {
    const blocked = Object.assign(new Error('needs a gesture'), { name: 'NotAllowedError' });
    const { doc, host, viewer } = setUp([blocked, blocked]);
    const loading = viewer.load(AUDIO, new AbortController().signal);
    const audio = doc.player;
    audio.fire('loadeddata');
    await loading;
    await settle();
    host.inert = true;
    doc.defaultView.fire('keydown', { key: 'Escape', target: {} });
    doc.defaultView.fire('pointerdown', { target: {} });
    expect(audio.muted).toBe(true);
    expect(audio.paused).toBe(true);
    expect(doc.defaultView.count('pointerdown')).toBe(1);
    // Back in the viewer, the next gesture starts it.
    host.inert = false;
    doc.defaultView.fire('pointerdown', { target: {} });
    expect(audio.muted).toBe(false);
    expect(audio.paused).toBe(false);
  });

  it('snapshot() draws the fitted video frame under the rect, in CSS pixels', async () => {
    const { doc, viewer } = setUp();
    const loading = viewer.load(VIDEO, new AbortController().signal);
    const video = doc.player;
    video.fire('loadeddata');
    await loading;
    // A square 200x200 video in a 1000x500 element at (0, 40): object-fit puts it at 250..750 x 40..540.
    Object.assign(video, { videoWidth: 200, videoHeight: 200, box: { left: 0, top: 40, width: 1000, height: 500 } });
    const shot = await viewer.snapshot({ x: 300, y: 100, width: 120.4, height: 60.6 });
    const canvas = doc.created.find((e) => e.tagName === 'CANVAS');
    expect(canvas && [canvas.width, canvas.height]).toEqual([120, 61]);
    expect(canvas?.drawn).toEqual([[video, -50, -60, 500, 500]]);
    expect(shot).toEqual({ x: 0, y: 0, width: 120, height: 61 });
  });

  it('snapshot() rejects with the read error when the canvas is tainted', async () => {
    const { doc, viewer } = setUp();
    const loading = viewer.load(VIDEO, new AbortController().signal);
    const video = doc.player;
    video.fire('loadeddata');
    await loading;
    Object.assign(video, { videoWidth: 200, videoHeight: 200, box: { left: 0, top: 0, width: 200, height: 200 } });
    doc.tainted = true;
    await expect(viewer.snapshot({ x: 0, y: 0, width: 10, height: 10 })).rejects.toThrow('tainted');
  });

  it('snapshot() is null before a video has a picture', async () => {
    const { viewer } = setUp();
    void viewer.load(VIDEO, new AbortController().signal);
    await expect(viewer.snapshot({ x: 0, y: 0, width: 10, height: 10 })).resolves.toBeNull();
  });
});
