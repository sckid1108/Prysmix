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
import { type ErrorCause, ViewerError } from '../viewers/types';
import { withinLimits } from '../viewers/zoom';
import type { JobRequest } from '../worker-jobs';
import { embeddedPreview } from './raw-preview';

/** A picture the WebView can show: PNG from ImageMagick, or the JPEG a camera RAW holds. */
export interface DecodedPicture {
  bytes: Uint8Array<ArrayBuffer>;
  type: 'image/png' | 'image/jpeg';
}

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
const NO_SIGNATURE: Readonly<Record<string, MagickFormat>> = {
  tga: MagickFormat.Tga, cur: MagickFormat.Cur, pct: MagickFormat.Pct, pict: MagickFormat.Pict, wbmp: MagickFormat.Wbmp,
};

/**
 * Camera RAWs. ImageMagick must be told what these are too: most are TIFF files underneath, and
 * left to guess it reads them as one, which gives a tiny thumbnail or fails.
 */
const RAW_FORMATS: Readonly<Record<string, MagickFormat>> = {
  '3fr': MagickFormat.ThreeFr, arw: MagickFormat.Arw, cr2: MagickFormat.Cr2, cr3: MagickFormat.Cr3, crw: MagickFormat.Crw,
  dng: MagickFormat.Dng, erf: MagickFormat.Erf, fff: MagickFormat.Fff, iiq: MagickFormat.Iiq, kdc: MagickFormat.Kdc,
  mef: MagickFormat.Mef, mos: MagickFormat.Mos, mrw: MagickFormat.Mrw, nef: MagickFormat.Nef, nrw: MagickFormat.Nrw,
  orf: MagickFormat.Orf, pef: MagickFormat.Pef, raf: MagickFormat.Raf, rw2: MagickFormat.Rw2, rwl: MagickFormat.Rwl,
  srf: MagickFormat.Srf, srw: MagickFormat.Srw, x3f: MagickFormat.X3f,
};

/** A RAW's own preview with at least this long a side is shown in place of developing the sensor data. */
export const MIN_PREVIEW_SIDE = 1200;

/**
 * The PNG "quality" (zlib level 1, no filters) that writes many times faster than ImageMagick's
 * default, for slightly larger bytes that only live in memory. The picture is the same: PNG is lossless.
 */
const FAST_PNG = 10;

/** What ImageMagick reads of a file: every layer of a layered one, otherwise the first page (or a PSD's composite). */
function readSettings(ext: string): MagickReadSettings {
  const format = RAW_FORMATS[ext] ?? NO_SIGNATURE[ext];
  const settings = new MagickReadSettings({
    ...(format ? { format } : {}),
    ...(LAYERED.has(ext) ? {} : { frameIndex: 0, frameCount: 1 }),
  });
  // A TIFF's camera details aren't shown, and a program that resized one may have left them pointing into the picture
  // itself, which ImageMagick would give the whole file up for. Which way up it is, is a field of the TIFF's own.
  settings.setDefine('tiff:exif-properties', 'false');
  settings.setDefine('tiff:gps-properties', 'false');
  return settings;
}

/** The picture upright, as PNG bytes the WebView can show. */
function toPng(image: IMagickImage): Uint8Array<ArrayBuffer> {
  image.autoOrient();
  image.quality = FAST_PNG;
  // `data` points into the WASM heap and is only valid inside the callback, so copy it out.
  return image.write(MagickFormat.Png, (data) => new Uint8Array(data));
}

/**
 * Decodes an image ImageMagick reads into PNG bytes: auto-oriented, its first
 * page, or its layers flattened. `ext` is the file's extension, without the dot.
 * Rejects with a ViewerError: `too-large` past the size limit, else `damaged`. ImageMagick itself
 * crashing (a WebAssembly.RuntimeError) is passed on as it is: the engine can't be used after it.
 * Every ImageMagick object it makes is disposed before it returns.
 */
export async function decodeToPng(bytes: Uint8Array, ext: string): Promise<Uint8Array<ArrayBuffer>> {
  await ensureMagick();
  const settings = readSettings(ext);
  let frames: IMagickImageCollection | null = null;
  let crashed = false;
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
    crashed = err instanceof WebAssembly.RuntimeError;
    throw err instanceof ViewerError || crashed ? err : new ViewerError('damaged');
  } finally {
    if (!crashed) frames?.dispose();
  }
}

/**
 * The picture in a file ImageMagick reads. A camera RAW gives its own preview where that is large
 * enough; otherwise its sensor data is developed, and a smaller preview stands in only if that fails.
 */
export async function decodePicture(bytes: Uint8Array, ext: string): Promise<DecodedPicture> {
  const preview = Object.hasOwn(RAW_FORMATS, ext) ? embeddedPreview(bytes) : null;
  if (preview && preview.longSide >= MIN_PREVIEW_SIDE) return { bytes: preview.bytes, type: 'image/jpeg' };
  try {
    return { bytes: await decodeToPng(bytes, ext), type: 'image/png' };
  } catch (err) {
    if (preview && err instanceof ViewerError && err.reason === 'damaged') return { bytes: preview.bytes, type: 'image/jpeg' };
    throw err;
  }
}

/** What the page asks the worker: the file's bytes, and its extension. */
export interface MagickRequest extends JobRequest {
  ext: string;
}

/** What the worker answers: the picture, or the card the file gets, and whether ImageMagick broke and needs a fresh worker. */
export type MagickReply = { id: number; picture: DecodedPicture } | { id: number; reason: ErrorCause; restart: boolean };

/** The worker's side of a request: decodes the file and posts the answer. It never throws. */
export async function answerMagick(
  { id, bytes, ext }: MagickRequest,
  post: (reply: MagickReply, transfer: ArrayBuffer[]) => void,
): Promise<void> {
  try {
    const picture = await decodePicture(bytes, ext);
    post({ id, picture }, [picture.bytes.buffer]);
  } catch (err) {
    post(err instanceof ViewerError ? { id, reason: err.reason, restart: false } : { id, reason: 'damaged', restart: true }, []);
  }
}
