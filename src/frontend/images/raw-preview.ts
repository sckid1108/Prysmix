/**
 * The picture a camera stores inside its RAW file: a finished JPEG, often at full size, which is
 * what the camera's own screen shows. It shows at once, where developing the sensor data takes
 * ImageMagick many seconds (and ImageMagick takes some RAWs for the TIFF of their small thumbnail).
 *
 * Makers keep it in many places (TIFF directories, maker notes, CR3 boxes, a fixed header), so
 * the file is searched for whole JPEGs instead: each candidate's segments must hold together from
 * its start to its end, which sensor data that looks like a JPEG's first bytes doesn't.
 */

/** A JPEG found in a file: where it is, its size as stored, and its own EXIF orientation if it has one. */
export interface FoundJpeg {
  start: number;
  end: number;
  width: number;
  height: number;
  orientation: number | null;
}

const uint16 = (bytes: Uint8Array, at: number, little = false): number => {
  const a = bytes[at] ?? 0;
  const b = bytes[at + 1] ?? 0;
  return little ? a | (b << 8) : (a << 8) | b;
};
const uint32 = (bytes: Uint8Array, at: number, little: boolean): number =>
  little ? uint16(bytes, at, true) + uint16(bytes, at + 2, true) * 65_536 : uint16(bytes, at) * 65_536 + uint16(bytes, at + 2);

/** The most entries a TIFF directory is looked through for. */
const MAX_TIFF_ENTRIES = 512;
const ORIENTATION_TAG = 0x0112;

/** The orientation (1 to 8) in the first directory of the TIFF data at `at`, or null. Cameras vary the "42" after the byte order, so it isn't checked. */
function tiffOrientation(bytes: Uint8Array, at: number): number | null {
  const order = uint16(bytes, at);
  if (order !== 0x4949 && order !== 0x4d4d) return null;
  const little = order === 0x4949;
  const directory = at + uint32(bytes, at + 4, little);
  if (directory + 2 > bytes.length) return null;
  const count = Math.min(uint16(bytes, directory, little), MAX_TIFF_ENTRIES);
  for (let i = 0; i < count; i++) {
    const entry = directory + 2 + i * 12;
    if (entry + 12 > bytes.length) return null;
    if (uint16(bytes, entry, little) !== ORIENTATION_TAG) continue;
    const value = uint16(bytes, entry + 8, little);
    return value >= 1 && value <= 8 ? value : null;
  }
  return null;
}

const hasText = (bytes: Uint8Array, at: number, text: string): boolean =>
  Array.from(text, (char) => char.charCodeAt(0)).every((code, i) => bytes[at + i] === code);

/** The JPEG that starts at `start`, if one does and it is whole and of a kind a browser shows (baseline or progressive). */
function jpegAt(bytes: Uint8Array, start: number): FoundJpeg | null {
  let at = start + 2;
  let width = 0;
  let height = 0;
  let orientation: number | null = null;
  let scanned = false;
  while (at + 4 <= bytes.length || (scanned && at + 2 <= bytes.length)) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1] ?? 0;
    if (marker === 0xff) { // Fill bytes before a marker.
      at += 1;
      continue;
    }
    if (marker === 0xd9) return scanned && width > 0 && height > 0 ? { start, end: at + 2, width, height, orientation } : null;
    // Only the markers that carry a length may stand here; SOF3 and up are the lossless and arithmetic kinds.
    const isFrame = marker === 0xc0 || marker === 0xc1 || marker === 0xc2;
    if (!isFrame && marker !== 0xc4 && marker !== 0xda && marker !== 0xdb && marker !== 0xdc && marker !== 0xdd && marker !== 0xfe && !(marker >= 0xe0 && marker <= 0xef)) return null;
    const length = uint16(bytes, at + 2);
    if (length < 2 || at + 2 + length > bytes.length) return null;
    if (isFrame) {
      height = uint16(bytes, at + 5);
      width = uint16(bytes, at + 7);
      // A preview has three colours. A CRW keeps its sensor data in a JPEG of its own, with fewer.
      if (bytes[at + 9] !== 3) return null;
    } else if (marker === 0xe1 && hasText(bytes, at + 4, 'Exif\0\0')) {
      orientation = tiffOrientation(bytes.subarray(0, at + 2 + length), at + 10);
    }
    at += 2 + length;
    if (marker !== 0xda) continue;
    if (width === 0) return null;
    scanned = true;
    // The scan runs to the next marker that isn't a stuffed zero or a restart.
    for (;;) {
      at = bytes.indexOf(0xff, at);
      if (at < 0 || at + 1 >= bytes.length) return null;
      const next = bytes[at + 1] ?? 0;
      if (next !== 0 && !(next >= 0xd0 && next <= 0xd7)) break;
      at += 2;
    }
  }
  return null;
}

/** Every whole JPEG in the file that isn't inside another one, in the order they come. */
export function findJpegs(bytes: Uint8Array): FoundJpeg[] {
  const found: FoundJpeg[] = [];
  let at = 0;
  while ((at = bytes.indexOf(0xd8, at)) >= 0) {
    const jpeg = at > 0 && bytes[at - 1] === 0xff && bytes[at + 1] === 0xff ? jpegAt(bytes, at - 1) : null;
    if (jpeg) found.push(jpeg);
    at = jpeg ? jpeg.end : at + 1;
  }
  return found;
}

/** The RAW file's own orientation: TIFF data at its start, or in a CR3's CMT1 box near it. */
function rawOrientation(bytes: Uint8Array): number | null {
  if (hasText(bytes, 4, 'ftypcrx')) {
    const end = Math.min(bytes.length, 65_536);
    for (let at = 0; (at = bytes.indexOf(0x43, at)) >= 0 && at < end; at++) { // 'C'
      if (hasText(bytes, at, 'CMT1')) return tiffOrientation(bytes, at + 4);
    }
    return null;
  }
  return tiffOrientation(bytes, 0);
}

/** An APP1 segment that says only which way up the picture is. */
function orientationSegment(orientation: number): number[] {
  return [
    0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0,
    0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0, 0, 0, 0, 0,
  ];
}

export interface RawPreview {
  /** A JPEG that a browser shows the right way up. */
  bytes: Uint8Array<ArrayBuffer>;
  /** Its longer side, in pixels. */
  longSide: number;
}

/**
 * The largest JPEG in a camera RAW, or null if it holds none. One that doesn't say which way up it
 * is gets the RAW's own orientation.
 */
export function embeddedPreview(bytes: Uint8Array): RawPreview | null {
  let best: FoundJpeg | null = null;
  for (const jpeg of findJpegs(bytes)) {
    if (!best || jpeg.width * jpeg.height > best.width * best.height) best = jpeg;
  }
  if (!best) return null;
  const longSide = Math.max(best.width, best.height);
  const turn = best.orientation === null ? rawOrientation(bytes) ?? 1 : 1;
  const extra = turn === 1 ? [] : orientationSegment(turn);
  const out = new Uint8Array(best.end - best.start + extra.length);
  out.set([0xff, 0xd8]);
  out.set(extra, 2);
  out.set(bytes.subarray(best.start + 2, best.end), 2 + extra.length);
  return { bytes: out, longSide };
}
