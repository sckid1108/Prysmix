import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeBase64 } from '../../src/shared/bytes';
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
    initFails: false,
    nextId: 0,
  };

  class FakeImage {
    readonly id = `image${String((state.nextId += 1))}`;
    constructor(readonly width: number, readonly height: number) { state.log.push(`create ${this.id}`); }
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
      MagickFormat: { Png: 'PNG', Tga: 'TGA' },
      // Called with `new`, so it keeps the settings as the object it makes.
      MagickReadSettings: function MagickReadSettings(this: object, settings: Record<string, unknown>) {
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

type MagickModule = typeof import('../../src/frontend/viewers/magick');

/** A fresh copy of magick.ts, so each test starts with ImageMagick not yet started. */
async function freshMagick(): Promise<MagickModule> {
  vi.resetModules();
  return import('../../src/frontend/viewers/magick');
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

describe('magickPicture', () => {
  function stubBridge(read: () => Promise<string>): void {
    vi.stubGlobal('tiny', { api: { call: vi.fn(read) } });
  }

  it("is a blob URL of the PNG, which its release revokes", async () => {
    const { magickPicture } = await freshMagick();
    stubBridge(() => Promise.resolve(encodeBase64(BYTES)));
    const created = vi.spyOn(URL, 'createObjectURL');
    const revoked = vi.spyOn(URL, 'revokeObjectURL');
    const picture = await magickPicture('C:\\Pics\\a.TIF', new AbortController().signal);
    expect(picture.url).toMatch(/^blob:/);
    const blob = created.mock.calls[0]?.[0] as Blob;
    expect(blob.type).toBe('image/png');
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([137, 80, 78, 71]);
    expect(revoked).not.toHaveBeenCalled();
    picture.release();
    expect(revoked).toHaveBeenCalledWith(picture.url);
    expect(leaked()).toEqual([]);
  });

  // tinyjs rejects the page's api.call with the backend error's message as a plain
  // string (docs/tinyjs/runtime/bridge.js), not an Error.
  it.each(['not-found', 'no-permission'])('gives a file the bridge says is %s, as tinyjs\'s plain string, that card', async (cause) => {
    const { magickPicture } = await freshMagick();
    stubBridge(() => Promise.reject(cause)); // eslint-disable-line @typescript-eslint/prefer-promise-reject-errors
    expect((await rejection(magickPicture('/p/a.tif', new AbortController().signal))).reason).toBe(cause);
    expect(fake.state.log).toEqual([]);
  });

  it('gives any other bridge failure the damaged card', async () => {
    const { magickPicture } = await freshMagick();
    stubBridge(() => Promise.reject('EIO: i/o error')); // eslint-disable-line @typescript-eslint/prefer-promise-reject-errors
    expect((await rejection(magickPicture('/p/a.tif', new AbortController().signal))).reason).toBe('damaged');
  });

  it('decodes nothing once a newer file has been opened', async () => {
    const { magickPicture } = await freshMagick();
    const controller = new AbortController();
    stubBridge(() => {
      controller.abort(new Error('overtaken'));
      return Promise.resolve(encodeBase64(BYTES));
    });
    await expect(magickPicture('/p/a.tif', controller.signal)).rejects.toThrow('overtaken');
    expect(fake.state.log).toEqual([]);
  });
});
