import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeToPng } from '../../src/frontend/images/magick-decode';

/** An uncompressed 40 x 30 TIFF, its fields after its pixels, and with a pointer to camera details if `exif` gives one. */
function tiff(exif?: number, orientation = 1): Uint8Array {
  const [width, height] = [40, 30];
  const pixels = Uint8Array.from({ length: width * height * 3 }, (_, i) => (i * 37) % 251);
  const bits = 8 + pixels.length;
  const fields: [tag: number, type: number, count: number, value: number][] = [
    [256, 3, 1, width], [257, 3, 1, height], [258, 3, 3, bits], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, 8], [274, 3, 1, orientation], [277, 3, 1, 3], [278, 4, 1, height], [279, 4, 1, pixels.length],
    ...(exif === undefined ? [] : [[34_665, 4, 1, exif] as [number, number, number, number]]),
  ];
  const directory = bits + 6;
  const view = new DataView(new ArrayBuffer(directory + 2 + fields.length * 12 + 4));
  const bytes = new Uint8Array(view.buffer);
  bytes.set([0x49, 0x49, 42, 0]);
  view.setUint32(4, directory, true);
  bytes.set(pixels, 8);
  for (let i = 0; i < 3; i++) view.setUint16(bits + i * 2, 8, true);
  view.setUint16(directory, fields.length, true);
  fields.forEach(([tag, type, count, value], i) => {
    const at = directory + 2 + i * 12;
    view.setUint16(at, tag, true);
    view.setUint16(at + 2, type, true);
    view.setUint32(at + 4, count, true);
    view.setUint32(at + 8, value, true);
  });
  return bytes;
}
/** The size a PNG's header gives. */
const sizeOf = (png: Uint8Array): [number, number] => {
  const view = new DataView(png.buffer, png.byteOffset);
  return [view.getUint32(16), view.getUint32(20)];
};

describe('a TIFF, read by ImageMagick itself', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const engine = readFileSync(new URL('../../node_modules/@imagemagick/magick-wasm/dist/magick.wasm', import.meta.url));

  it('shows, though its pointer to its camera details leads into its own pixels', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(engine)));
    expect(sizeOf(await decodeToPng(tiff(), 'tif'))).toEqual([40, 30]);
    expect(sizeOf(await decodeToPng(tiff(386), 'tif'))).toEqual([40, 30]);
    // Its own field still says which way up it is.
    expect(sizeOf(await decodeToPng(tiff(386, 6), 'tif'))).toEqual([30, 40]);
  });
});
