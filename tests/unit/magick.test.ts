import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MagickReply, MagickRequest } from '../../src/frontend/images/magick-decode';
import { MagickDecoder, magickPicture } from '../../src/frontend/viewers/magick';
import type { ViewerError } from '../../src/frontend/viewers/types';

/**
 * A stand-in for magick-wasm that logs every object it makes and every one
 * disposed, so a test can check nothing ImageMagick made outlives a decode.
 */
const fake = vi.hoisted(() => {
  const state = {
    log: [] as string[],
    /** What each read puts in the collection: one image per size. */
    frames: [{ width: 320, height: 240 }] as { width: number; height: number }[],
    /** What the header says, and whether reading it or the pixels fails. */
    header: { width: 320, height: 240 },
    headerFails: false,
    readFails: false,
    /** ImageMagick itself breaks, as a WASM trap does. */
    crashes: false,
    initFails: false,
    nextId: 0,
  };

  class FakeImage {
    readonly id = `image${String((state.nextId += 1))}`;
    constructor(readonly width: number, readonly height: number) { state.log.push(`create ${this.id}`); }
    set quality(value: number) { state.log.push(`quality ${this.id} ${String(value)}`); }
    autoOrient(): void { state.log.push(`autoOrient ${this.id}`); }
    write<T>(format: string, fn: (data: Uint8Array) => T): T {
      state.log.push(`write ${this.id} ${format}`);
      return fn(new Uint8Array([137, 80, 78, 71]));
    }
    dispose(): void { state.log.push(`dispose ${this.id}`); }
  }

  class FakeCollection extends Array<FakeImage> {
    readonly id = `collection${String((state.nextId += 1))}`;
    static create(): FakeCollection {
      const collection = new FakeCollection();
      state.log.push(`create ${collection.id}`);
      return collection;
    }
    read(_bytes: Uint8Array, settings: Record<string, unknown>): void {
      state.log.push(`read ${JSON.stringify(settings)}`);
      if (state.crashes) throw new WebAssembly.RuntimeError('memory access out of bounds');
      if (state.readFails) throw new Error('NoDecodeDelegateForThisImageFormat');
      this.push(...state.frames.map((f) => new FakeImage(f.width, f.height)));
    }
    /** As magick-wasm does: the flattened image lives only for the callback. */
    flatten<T>(fn: (image: FakeImage) => T): T {
      const image = new FakeImage(320, 240);
      try {
        return fn(image);
      } finally {
        image.dispose();
      }
    }
    dispose(): void {
      state.log.push(`dispose ${this.id}`);
      this.forEach((image) => { image.dispose(); });
    }
  }

  return {
    state,
    module: {
      MagickFormat: { Png: 'PNG', Tga: 'TGA', Cur: 'CUR', Pct: 'PCT', Pict: 'PICT', Wbmp: 'WBMP', Erf: 'ERF' },
      // Called with `new`, so it keeps the settings as the object it makes.
      MagickReadSettings: function MagickReadSettings(this: object, settings: Record<string, unknown>) {
        // Defines are for the real engine (magick-tiff.test.ts): the log here is of the settings themselves.
        Object.defineProperty(this, 'setDefine', { value: () => undefined });
        Object.assign(this, settings);
      },
      MagickImageCollection: FakeCollection,
      MagickImageInfo: {
        create: () => {
          if (state.headerFails) throw new Error('ImproperImageHeader');
          return { ...state.header };
        },
      },
      initializeImageMagick: vi.fn(() => (state.initFails ? Promise.reject(new Error('no wasm')) : Promise.resolve())),
    },
  };
});

vi.mock('@imagemagick/magick-wasm', () => fake.module);
vi.mock('@imagemagick/magick-wasm/magick.wasm?url', () => ({ default: '/assets/magick.wasm' }));

type DecodeModule = typeof import('../../src/frontend/images/magick-decode');

/** A fresh copy of magick-decode.ts, so each test starts with ImageMagick not yet started. */
async function freshMagick(): Promise<DecodeModule> {
  vi.resetModules();
  return import('../../src/frontend/images/magick-decode');
}

/** Every object made, less every one disposed: what a decode left behind. */
function leaked(): string[] {
  const made = fake.state.log.filter((l) => l.startsWith('create ')).map((l) => l.slice(7));
  const freed = new Set(fake.state.log.filter((l) => l.startsWith('dispose ')).map((l) => l.slice(8)));
  return made.filter((id) => !freed.has(id));
}

/** What `promise` rejects with: a ViewerError, from the fresh copy of types.ts each freshMagick brings. */
async function rejection(promise: Promise<unknown>): Promise<ViewerError> {
  const err = await promise.then(() => null, (e: unknown) => e);
  expect(err).toMatchObject({ name: 'ViewerError' });
  return err as ViewerError;
}

const BYTES = new Uint8Array([1, 2, 3]);

beforeEach(() => {
  Object.assign(fake.state, {
    log: [],
    frames: [{ width: 320, height: 240 }],
    header: { width: 320, height: 240 },
    headerFails: false,
    readFails: false,
    crashes: false,
    initFails: false,
  });
  fake.module.initializeImageMagick.mockClear();
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(new Uint8Array([0, 97, 115, 109])))));
});

describe('starting ImageMagick', () => {
  it('waits for the first image, then starts once', async () => {
    const { decodeToPng } = await freshMagick();
    expect(fake.module.initializeImageMagick).not.toHaveBeenCalled();
    await decodeToPng(BYTES, 'tif');
    await decodeToPng(BYTES, 'tif');
    expect(fake.module.initializeImageMagick).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('/assets/magick.wasm');
  });

  it('tries again after a failed start', async () => {
    const { decodeToPng } = await freshMagick();
    fake.state.initFails = true;
    await expect(decodeToPng(BYTES, 'tif')).rejects.toThrow('no wasm');
    fake.state.initFails = false;
    await expect(decodeToPng(BYTES, 'tif')).resolves.toBeInstanceOf(Uint8Array);
    expect(fake.module.initializeImageMagick).toHaveBeenCalledTimes(2);
  });
});

describe('decodeToPng', () => {
  it('writes the first page upright as PNG, and disposes every object', async () => {
    const { decodeToPng } = await freshMagick();
    fake.state.frames = [{ width: 320, height: 240 }];
    expect([...await decodeToPng(BYTES, 'tif')]).toEqual([137, 80, 78, 71]);
    expect(fake.state.log).toContain('read {"frameIndex":0,"frameCount":1}');
    const image = fake.state.log.find((l) => l.startsWith('autoOrient '))?.slice(11);
    expect(fake.state.log).toContain(`write ${String(image)} PNG`);
    expect(fake.state.log.indexOf(`autoOrient ${String(image)}`)).toBeLessThan(fake.state.log.indexOf(`write ${String(image)} PNG`));
    expect(leaked()).toEqual([]);
  });

  it('tells ImageMagick a Targa file is one, as it has no signature', async () => {
    const { decodeToPng } = await freshMagick();
    await decodeToPng(BYTES, 'tga');
    expect(fake.state.log).toContain('read {"format":"TGA","frameIndex":0,"frameCount":1}');
  });

  it('writes the PNG with its fastest compression: the bytes only live in memory', async () => {
    const { decodeToPng } = await freshMagick();
    await decodeToPng(BYTES, 'tif');
    expect(fake.state.log.some((l) => /^quality image\d+ 10$/.test(l))).toBe(true);
  });

  it.each([['cur', 'CUR'], ['pct', 'PCT'], ['pict', 'PICT'], ['wbmp', 'WBMP']])('tells ImageMagick what a .%s file is, too', async (ext, format) => {
    const { decodeToPng } = await freshMagick();
    await decodeToPng(BYTES, ext);
    expect(fake.state.log).toContain(`read {"format":"${format}","frameIndex":0,"frameCount":1}`);
  });

  it('flattens every layer of a GIMP image, and disposes them all', async () => {
    const { decodeToPng } = await freshMagick();
    fake.state.frames = [{ width: 320, height: 240 }, { width: 100, height: 80 }];
    await decodeToPng(BYTES, 'xcf');
    expect(fake.state.log).toContain('read {}');
    // The flattened image (made after the collection's two layers) is the one written.
    const written = fake.state.log.filter((l) => l.startsWith('write '));
    expect(written).toHaveLength(1);
    expect(fake.state.log.filter((l) => l.startsWith('create image'))).toHaveLength(3);
    expect(written[0]).toBe(`write ${String(fake.state.log.filter((l) => l.startsWith('create image')).pop()?.slice(7))} PNG`);
    expect(leaked()).toEqual([]);
  });

  it('gives a file ImageMagick cannot read the damaged card, and disposes what it made', async () => {
    const { decodeToPng } = await freshMagick();
    fake.state.readFails = true;
    expect((await rejection(decodeToPng(BYTES, 'cr2'))).reason).toBe('damaged');
    expect(fake.state.log.some((l) => l.startsWith('create collection'))).toBe(true);
    expect(leaked()).toEqual([]);
  });

  it('gives a file with an unreadable header the damaged card', async () => {
    const { decodeToPng } = await freshMagick();
    fake.state.headerFails = true;
    expect((await rejection(decodeToPng(BYTES, 'tif'))).reason).toBe('damaged');
    expect(leaked()).toEqual([]);
  });

  it('gives a file with no pictures in it the damaged card', async () => {
    const { decodeToPng } = await freshMagick();
    fake.state.frames = [];
    expect((await rejection(decodeToPng(BYTES, 'tif'))).reason).toBe('damaged');
    expect(leaked()).toEqual([]);
  });

  it('gives a picture over the size limit the too-large card from its header alone', async () => {
    const { decodeToPng } = await freshMagick();
    fake.state.header = { width: 16_385, height: 10 };
    expect((await rejection(decodeToPng(BYTES, 'tif'))).reason).toBe('too-large');
    expect(fake.state.log.some((l) => l.startsWith('read '))).toBe(false);
    expect(leaked()).toEqual([]);
  });
});

/** A JPEG's structure, `width` pixels wide, as a camera RAW holds one. */
function jpeg(width: number): number[] {
  return [0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 100, width >> 8, width & 255, 3, 1, 17, 0, 2, 17, 0, 3, 17, 0, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 9, 0xff, 0xd9];
}

describe('decodePicture', () => {
  it("shows a camera RAW's own preview when it is large enough, without starting ImageMagick", async () => {
    const { decodePicture, MIN_PREVIEW_SIDE } = await freshMagick();
    const picture = await decodePicture(Uint8Array.from([1, 2, ...jpeg(MIN_PREVIEW_SIDE)]), 'erf');
    expect(picture.type).toBe('image/jpeg');
    expect([...picture.bytes]).toEqual(jpeg(MIN_PREVIEW_SIDE));
    expect(fake.module.initializeImageMagick).not.toHaveBeenCalled();
  });

  it('develops a RAW whose preview is small, telling ImageMagick which RAW it is', async () => {
    const { decodePicture, MIN_PREVIEW_SIDE } = await freshMagick();
    const picture = await decodePicture(Uint8Array.from([1, 2, ...jpeg(MIN_PREVIEW_SIDE - 1)]), 'erf');
    expect(picture.type).toBe('image/png');
    expect(fake.state.log).toContain('read {"format":"ERF","frameIndex":0,"frameCount":1}');
  });

  it('shows the small preview when the sensor data cannot be developed, and the damaged card when there is none', async () => {
    const { decodePicture } = await freshMagick();
    fake.state.readFails = true;
    expect([...(await decodePicture(Uint8Array.from([1, 2, ...jpeg(640)]), 'erf')).bytes]).toEqual(jpeg(640));
    expect((await rejection(decodePicture(BYTES, 'erf'))).reason).toBe('damaged');
  });

  it('never takes a JPEG inside a file of another type for its picture', async () => {
    const { decodePicture } = await freshMagick();
    expect((await decodePicture(Uint8Array.from([1, 2, ...jpeg(3000)]), 'psd')).type).toBe('image/png');
  });
});

describe('answerMagick', () => {
  it('answers with the picture and moves its bytes', async () => {
    const { answerMagick } = await freshMagick();
    const post = vi.fn();
    await answerMagick({ id: 5, ext: 'tif', bytes: BYTES }, post);
    const [reply, transfer] = post.mock.calls[0] as [{ picture: { bytes: Uint8Array } }, ArrayBuffer[]];
    expect(reply).toMatchObject({ id: 5, picture: { type: 'image/png' } });
    expect(transfer).toEqual([reply.picture.bytes.buffer]);
  });

  it('answers a file it cannot show with its card, and keeps the engine', async () => {
    const { answerMagick } = await freshMagick();
    const post = vi.fn();
    fake.state.header = { width: 16_385, height: 10 };
    await answerMagick({ id: 1, ext: 'tif', bytes: BYTES }, post);
    expect(post).toHaveBeenCalledWith({ id: 1, reason: 'too-large', restart: false }, []);
  });

  it('asks for a fresh engine when ImageMagick crashes or does not start', async () => {
    const { answerMagick } = await freshMagick();
    const post = vi.fn();
    fake.state.crashes = true;
    await answerMagick({ id: 1, ext: 'tif', bytes: BYTES }, post);
    fake.state.crashes = false;
    vi.resetModules();
    fake.state.initFails = true;
    await (await freshMagick()).answerMagick({ id: 2, ext: 'tif', bytes: BYTES }, post);
    expect(post.mock.calls.map(([reply]) => reply as unknown)).toEqual([
      { id: 1, reason: 'damaged', restart: true },
      { id: 2, reason: 'damaged', restart: true },
    ]);
  });
});

/** A worker that answers each file from `answer`, or never if it gives nothing. */
class FakeWorker extends EventTarget {
  readonly terminate = vi.fn();
  constructor(private readonly answer: (request: MagickRequest) => MagickReply | null) { super(); }
  postMessage(request: MagickRequest): void {
    const data = this.answer(request);
    if (data) queueMicrotask(() => { this.dispatchEvent(new MessageEvent('message', { data })); });
  }
}

describe('magickPicture', () => {
  const PNG = new Uint8Array([137, 80, 78, 71]);
  const decoderOf = (worker: FakeWorker): MagickDecoder => new MagickDecoder(() => worker as unknown as Worker);
  const shows = (): FakeWorker => new FakeWorker(({ id }) => ({ id, picture: { bytes: PNG, type: 'image/png' } }));
  const read = () => Promise.resolve(BYTES);

  function stubBridge(call: () => Promise<string>): void {
    vi.stubGlobal('tiny', { api: { call: vi.fn(call) } });
  }

  it('is a blob URL of the picture, which its release revokes', async () => {
    const created = vi.spyOn(URL, 'createObjectURL');
    const revoked = vi.spyOn(URL, 'revokeObjectURL');
    const picture = await magickPicture('C:\\Pics\\a.TIF', new AbortController().signal, read, decoderOf(shows()));
    expect(picture.url).toMatch(/^blob:/);
    const blob = created.mock.calls[0]?.[0] as Blob;
    expect(blob.type).toBe('image/png');
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([...PNG]);
    expect(revoked).not.toHaveBeenCalled();
    picture.release();
    expect(revoked).toHaveBeenCalledWith(picture.url);
  });

  it('gives the file the card the worker names', async () => {
    const worker = new FakeWorker(({ id }) => ({ id, reason: 'too-large', restart: false }));
    expect((await rejection(magickPicture('/p/a.tif', new AbortController().signal, read, decoderOf(worker)))).reason).toBe('too-large');
  });

  it('stops a decode under way when a newer file is opened', async () => {
    const worker = new FakeWorker(() => null);
    const controller = new AbortController();
    const picture = magickPicture('/p/a.tif', controller.signal, read, decoderOf(worker));
    await Promise.resolve();
    controller.abort(new Error('overtaken'));
    await expect(picture).rejects.toThrow('overtaken');
    await vi.waitFor(() => { expect(worker.terminate).toHaveBeenCalled(); });
  });

  // tinyjs rejects the page's api.call with the backend error's message as a plain
  // string (docs/tinyjs/runtime/bridge.js), not an Error.
  it.each(['not-found', 'no-permission'])('gives a file the bridge says is %s, as tinyjs\'s plain string, that card', async (cause) => {
    stubBridge(() => Promise.reject(cause)); // eslint-disable-line @typescript-eslint/prefer-promise-reject-errors
    expect((await rejection(magickPicture('/p/a.tif', new AbortController().signal))).reason).toBe(cause);
  });

  it('gives any other bridge failure the damaged card', async () => {
    stubBridge(() => Promise.reject('EIO: i/o error')); // eslint-disable-line @typescript-eslint/prefer-promise-reject-errors
    expect((await rejection(magickPicture('/p/a.tif', new AbortController().signal))).reason).toBe('damaged');
  });

  it('decodes nothing once a newer file has been opened', async () => {
    const controller = new AbortController();
    const make = vi.fn();
    const overtaken = () => {
      controller.abort(new Error('overtaken'));
      return Promise.resolve(BYTES);
    };
    await expect(magickPicture('/p/a.tif', controller.signal, overtaken, new MagickDecoder(make))).rejects.toThrow('overtaken');
    expect(make).not.toHaveBeenCalled();
  });
});
