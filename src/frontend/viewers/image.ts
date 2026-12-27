import { fileSize, mediaUrl, readFileBytes, readFileErrorOf } from '../../shared/bridge';
import { getExtension } from '../../shared/formats';
import { PICTURE_TYPES } from '../documents/pictures';
import { createPictureSurface, type Picture } from './picture';
import { type Viewer, ViewerError, type ViewerFile } from './types';

/**
 * The most bytes a picture's file may have for Prysmix to read it whole (for the WebView
 * as a blob, or for ImageMagick). Checked before reading: the decoded-pixel limit can't
 * bound a highly compressed file's source.
 */
export const MAX_PICTURE_SOURCE_BYTES = 256 * 1024 * 1024;

/**
 * The file's bytes, read at most once per load however many sources need them, and
 * only if the file is within MAX_PICTURE_SOURCE_BYTES. Rejects with a ViewerError.
 */
export type ReadOnce = () => Promise<Uint8Array>;

function readOnce(path: string): ReadOnce {
  let bytes: Promise<Uint8Array> | null = null;
  return () => {
    bytes ??= (async () => {
      const size = await fileSize(path).catch((err: unknown) => { throw new ViewerError(readFileErrorOf(err) ?? 'damaged'); });
      if (size > MAX_PICTURE_SOURCE_BYTES) throw new ViewerError('too-large');
      return readFileBytes(path).catch((err: unknown) => { throw new ViewerError(readFileErrorOf(err) ?? 'damaged'); });
    })();
    return bytes;
  };
}

/** Where a file's picture comes from. Rejects with a ViewerError. */
type FileSource = (file: ViewerFile, signal: AbortSignal, read: ReadOnce) => Promise<Picture>;

/**
 * The file itself, by URL, for the WebView to decode: through its folder's grant, which
 * tinyjs serves on any drive, else tinyjs's file URL (only inside the home folder).
 */
const fromFile: FileSource = async (file) => ({ url: (await mediaUrl(file.path)).url, release: () => undefined });

/**
 * The file's bytes, read through the bridge, as a blob URL typed by its extension. tinyjs serves
 * `fileURL` only under readAccess (the home folder, for `readAccess: true`) and answers 403 for any
 * other file, which the WebView reports as undecodable; the bridge reads it wherever it is. The type
 * matters for SVG, which the WebView only reads from a blob typed `image/svg+xml`. Rejects with
 * `not-found` or `no-permission` when the file can't be read, else `damaged`.
 */
const fromBytes: FileSource = async (file, signal, read) => {
  const bytes = await read();
  signal.throwIfAborted();
  const type = PICTURE_TYPES[getExtension(file.path)] ?? '';
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }));
  return { url, release: () => { URL.revokeObjectURL(url); } };
};

/** The file decoded by ImageMagick, whose engine is fetched the first time a file needs it. */
const fromMagick: FileSource = async (file, signal, read) => (await import('./magick')).magickPicture(file.path, signal, read);

/**
 * Who decodes the picture: `webview` tries the WebView on the file's URL, then on the
 * file's bytes (for a file outside tinyjs's readAccess), and ImageMagick if the WebView
 * can't decode it either way; `magick` goes straight to ImageMagick. ImageMagick can't
 * stand in for an SVG: magick-wasm hands SVG to an Inkscape delegate it doesn't have.
 */
export type Decoder = 'webview' | 'magick';

/** The most characters of SVG a `.svgz` may unpack to. */
export const MAX_SVG_BYTES = 64 * 1024 * 1024;

/** A gzipped SVG's own bytes, or `too-large` once there are more than `limit` of them. One that isn't gzipped is taken as it is. */
export async function unzipSvg(bytes: Uint8Array, limit = MAX_SVG_BYTES): Promise<Blob> {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/svg+xml' });
  const reader = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read().catch(() => { throw new ViewerError('damaged'); });
    if (done) return new Blob(parts, { type: 'image/svg+xml' });
    size += value.length;
    if (size > limit) {
      void reader.cancel().catch(() => undefined);
      throw new ViewerError('too-large');
    }
    parts.push(value);
  }
}

/** A `.svgz`: an SVG the WebView would read, but for its being gzipped with nothing to say so. */
const fromSvgz: FileSource = async (_file, signal, read) => {
  const svg = await unzipSvg(await read());
  signal.throwIfAborted();
  const url = URL.createObjectURL(svg);
  return { url, release: () => { URL.revokeObjectURL(url); } };
};

const SOURCES: Readonly<Record<Decoder, readonly FileSource[]>> = {
  webview: [fromFile, fromBytes, fromMagick],
  magick: [fromMagick],
};

/**
 * The image viewer: the file on a picture surface (picture.ts), which fits, zooms and pans it. It
 * fits on F and shows actual size on 1. The zoom readout is its one HUD control.
 */
export function createImageViewer(host: HTMLElement, decoder: Decoder = 'webview'): Viewer {
  const surface = createPictureSurface(host);
  return {
    hudControls: [surface.readout],
    async load(file, signal) {
      const sources = getExtension(file.path) === 'svgz' ? [fromSvgz] : SOURCES[decoder];
      // A native picture the WebView can't decode reaches ImageMagick with the bytes read once.
      const read = readOnce(file.path);
      await surface.show(sources.map((source) => (s: AbortSignal) => source(file, s, read)), file.path, signal);
    },
    dispose: () => { surface.dispose(); },
    fit: () => { surface.fit(); },
    actualSize: () => { surface.actualSize(); },
    snapshot: (rect) => surface.snapshot(rect),
  };
}
