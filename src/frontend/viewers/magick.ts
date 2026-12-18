import {
  initializeImageMagick,
  type IMagickImage,
  type IMagickImageCollection,
  MagickFormat,
  MagickImageCollection,
  MagickImageInfo,
  MagickReadSettings,
} from '@imagemagick/magick-wasm';
import magickWasmUrl from '@imagemagick/magick-wasm/magick.wasm?url';
import { fileSize, readFileBytes, readFileErrorOf } from '../../shared/bridge';
import { getExtension } from '../../shared/formats';
import type { Picture } from './image';
import { ViewerError } from './types';
import { withinLimits } from './zoom';

let ready: Promise<void> | null = null;

/** Starts ImageMagick the first time a file needs it, and only once. A failed start is tried again next time. */
function ensureMagick(): Promise<void> {
  ready ??= (async () => {
    const resp = await fetch(magickWasmUrl);
    await initializeImageMagick(new Uint8Array(await resp.arrayBuffer()));
  })().catch((err: unknown) => {
    ready = null;
    throw err;
  });
  return ready;
}

/** Formats whose layers have no composite stored with them, so they're flattened to show. */
const LAYERED = new Set(['xcf']);

/** Formats with no signature at the start of the file, so ImageMagick must be told what they are. */
const NO_SIGNATURE: Readonly<Record<string, MagickFormat>> = { tga: MagickFormat.Tga };

/** What ImageMagick reads of a file: every layer of a layered one, otherwise the first page (or a PSD's composite). */
function readSettings(ext: string): MagickReadSettings {
  const format = NO_SIGNATURE[ext];
  return new MagickReadSettings({
    ...(format ? { format } : {}),
    ...(LAYERED.has(ext) ? {} : { frameIndex: 0, frameCount: 1 }),
  });
}

/** The picture upright, as PNG bytes the WebView can show. */
function toPng(image: IMagickImage): Uint8Array<ArrayBuffer> {
  image.autoOrient();
  // `data` points into the WASM heap and is only valid inside the callback, so copy it out.
  return image.write(MagickFormat.Png, (data) => new Uint8Array(data));
}

/**
 * Decodes an image ImageMagick reads into PNG bytes: auto-oriented, its first
 * page, or its layers flattened. `ext` is the file's extension, without the dot.
 * Rejects with a ViewerError: `too-large` past the size limit, else `damaged`.
 * Every ImageMagick object it makes is disposed before it returns.
 */
export async function decodeToPng(bytes: Uint8Array, ext: string): Promise<Uint8Array<ArrayBuffer>> {
  await ensureMagick();
  const settings = readSettings(ext);
  let frames: IMagickImageCollection | null = null;
  try {
    // Only the header, so a huge picture gets its card without its pixels ever being decoded.
    if (!withinLimits(MagickImageInfo.create(bytes, settings))) throw new ViewerError('too-large');
    frames = MagickImageCollection.create();
    frames.read(bytes, settings);
    const first = frames[0];
    if (!first) throw new ViewerError('damaged');
    // flatten's own image is disposed by ImageMagick once the callback returns.
    return LAYERED.has(ext) ? frames.flatten(toPng) : toPng(first);
  } catch (err) {
    throw err instanceof ViewerError ? err : new ViewerError('damaged');
  } finally {
    frames?.dispose();
  }
}

/** Why the bridge couldn't read the file, as the card for it, or `damaged` for anything else. */
function readError(err: unknown): ViewerError {
  return new ViewerError(readFileErrorOf(err) ?? 'damaged');
}

/** The most bytes a file may have for ImageMagick to read it whole: checked before any of it is read. */
export const MAX_MAGICK_SOURCE_BYTES = 256 * 1024 * 1024;

/** The whole file, if it's within MAX_MAGICK_SOURCE_BYTES. Rejects with a ViewerError. */
async function readWithin(path: string): Promise<Uint8Array> {
  const size = await fileSize(path).catch((err: unknown) => { throw readError(err); });
  if (size > MAX_MAGICK_SOURCE_BYTES) throw new ViewerError('too-large');
  return readFileBytes(path).catch((err: unknown) => { throw readError(err); });
}

/**
 * The file decoded by ImageMagick, as a blob URL for the image viewer to load.
 * Its release frees the blob.
 */
export async function magickPicture(path: string, signal: AbortSignal, read?: () => Promise<Uint8Array>): Promise<Picture> {
  const bytes = await (read ? read() : readWithin(path));
  signal.throwIfAborted();
  const png = await decodeToPng(bytes, getExtension(path));
  signal.throwIfAborted();
  const url = URL.createObjectURL(new Blob([png], { type: 'image/png' }));
  return { url, release: () => { URL.revokeObjectURL(url); } };
}
