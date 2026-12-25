import { describe, expect, it } from 'vitest';
import { embeddedPreview, findJpegs } from '../../src/frontend/images/raw-preview';

const segment = (marker: number, body: readonly number[]): number[] => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
const sof = (marker: number, width: number, height: number, colours: number): number[] =>
  segment(marker, [8, height >> 8, height & 255, width >> 8, width & 255, colours, ...Array.from({ length: colours }, (_, i) => [i + 1, 0x11, 0]).flat()]);

/** A JPEG's structure, with scan data that holds a stuffed FF 00 and a restart marker. */
function jpeg(width: number, height: number, { marker = 0xc0, app = [] as number[], colours = 3 } = {}): number[] {
  return [0xff, 0xd8, ...app, ...segment(0xdb, new Array<number>(65).fill(1)), ...sof(marker, width, height, colours),
    ...segment(0xda, [1, 1, 0, 0, 63, 0]), 0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0xff, 0xd9];
}

/** A little-endian TIFF header whose first directory holds only an orientation. */
function tiff(orientation: number): number[] {
  return [0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0, 0, 0, 0, 0];
}
const exif = (orientation: number, extra: readonly number[] = []): number[] =>
  segment(0xe1, [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff(orientation), ...extra]);

describe('findJpegs', () => {
  it('finds each whole JPEG in the file, with its size on screen', () => {
    const small = jpeg(160, 120);
    const big = jpeg(3000, 2000, { marker: 0xc2 });
    const file = Uint8Array.from([...tiff(1), ...small, 9, 9, 9, ...big, 7, 7]);
    const start = tiff(1).length;
    expect(findJpegs(file)).toEqual([
      { start, end: start + small.length, width: 160, height: 120, orientation: null },
      { start: start + small.length + 3, end: start + small.length + 3 + big.length, width: 3000, height: 2000, orientation: null },
    ]);
  });

  it('does not count the thumbnail inside another JPEG', () => {
    const outer = jpeg(3000, 2000, { app: exif(6, jpeg(160, 120)) });
    expect(findJpegs(Uint8Array.from(outer)).map((j) => [j.width, j.orientation])).toEqual([[3000, 6]]);
  });

  it('passes over lossless JPEG, which holds the sensor data and no browser shows', () => {
    expect(findJpegs(Uint8Array.from(jpeg(6000, 4000, { marker: 0xc3 })))).toEqual([]);
  });

  it('passes over one that is not in three colours: a CRW keeps its sensor data so', () => {
    expect(findJpegs(Uint8Array.from([...jpeg(2672, 1968, { colours: 1 }), ...jpeg(640, 480)])).map((j) => j.width)).toEqual([640]);
  });

  it('passes over bytes that only start like a JPEG, or end inside one', () => {
    expect(findJpegs(Uint8Array.of(0xff, 0xd8, 0xff, 0xd8, 0xff, 0x00, 0x10))).toEqual([]);
    expect(findJpegs(Uint8Array.from(jpeg(640, 480).slice(0, -2)))).toEqual([]);
    expect(findJpegs(Uint8Array.from([0xff, 0xd8, 0xff, ...jpeg(640, 480)])).map((j) => j.width)).toEqual([640]);
  });
});

describe('embeddedPreview', () => {
  it('is the largest JPEG, byte for byte, when it is upright', () => {
    const big = jpeg(3000, 2000);
    const preview = embeddedPreview(Uint8Array.from([...tiff(1), ...jpeg(160, 120), ...big, ...jpeg(800, 600)]));
    expect(preview?.longSide).toBe(3000);
    expect([...(preview?.bytes ?? [])]).toEqual(big);
  });

  it("is given the RAW file's own orientation when the JPEG has none", () => {
    const preview = embeddedPreview(Uint8Array.from([...tiff(8), ...jpeg(3000, 2000)]));
    const [found] = findJpegs(preview?.bytes ?? new Uint8Array());
    expect(found).toMatchObject({ start: 0, width: 3000, height: 2000, orientation: 8 });
  });

  it('keeps the orientation the JPEG has', () => {
    const own = jpeg(3000, 2000, { app: exif(6) });
    expect([...(embeddedPreview(Uint8Array.from([...tiff(8), ...own]))?.bytes ?? [])]).toEqual(own);
  });

  it("reads a CR3's orientation from its CMT1 box", () => {
    const file = [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x63, 0x72, 0x78, 0x20, 0, 0, 0, 0, 0x43, 0x4d, 0x54, 0x31, ...tiff(6), ...jpeg(3000, 2000)];
    const [found] = findJpegs(embeddedPreview(Uint8Array.from(file))?.bytes ?? new Uint8Array());
    expect(found?.orientation).toBe(6);
  });

  it('is null when the file holds no JPEG', () => {
    expect(embeddedPreview(Uint8Array.from(tiff(1)))).toBeNull();
    expect(embeddedPreview(new Uint8Array())).toBeNull();
  });
});
