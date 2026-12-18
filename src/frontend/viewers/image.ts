import './image.css';
import { fileSize, mediaUrl, readFileBytes, readFileErrorOf } from '../../shared/bridge';
import { getExtension } from '../../shared/formats';
import { baseName } from '../../shared/paths';
import { PICTURE_TYPES } from '../documents/pictures';
import { type SnapRect, type Viewer, ViewerError, type ViewerFile } from './types';
import * as zoom from './zoom';

/** A picture for the viewer to load: its URL, and what frees what's behind that URL once the viewer is done. */
export interface Picture {
  url: string;
  release(): void;
}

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
type PictureSource = (file: ViewerFile, signal: AbortSignal, read: ReadOnce) => Promise<Picture>;

/**
 * The file itself, by URL, for the WebView to decode: through its folder's grant, which
 * tinyjs serves on any drive, else tinyjs's file URL (only inside the home folder).
 */
const fromFile: PictureSource = async (file) => ({ url: await mediaUrl(file.path), release: () => undefined });

/**
 * The file's bytes, read through the bridge, as a blob URL typed by its extension. tinyjs serves
 * `fileURL` only under readAccess (the home folder, for `readAccess: true`) and answers 403 for any
 * other file, which the WebView reports as undecodable; the bridge reads it wherever it is. The type
 * matters for SVG, which the WebView only reads from a blob typed `image/svg+xml`. Rejects with
 * `not-found` or `no-permission` when the file can't be read, else `damaged`.
 */
const fromBytes: PictureSource = async (file, signal, read) => {
  const bytes = await read();
  signal.throwIfAborted();
  const type = PICTURE_TYPES[getExtension(file.path)] ?? '';
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }));
  return { url, release: () => { URL.revokeObjectURL(url); } };
};

/** The file decoded by ImageMagick, whose engine is fetched the first time a file needs it. */
const fromMagick: PictureSource = async (file, signal, read) => (await import('./magick')).magickPicture(file.path, signal, read);

/**
 * Who decodes the picture: `webview` tries the WebView on the file's URL, then on the
 * file's bytes (for a file outside tinyjs's readAccess), and ImageMagick if the WebView
 * can't decode it either way; `magick` goes straight to ImageMagick. ImageMagick can't
 * stand in for an SVG: magick-wasm hands SVG to an Inkscape delegate it doesn't have.
 */
export type Decoder = 'webview' | 'magick';

const SOURCES: Readonly<Record<Decoder, readonly PictureSource[]>> = {
  webview: [fromFile, fromBytes, fromMagick],
  magick: [fromMagick],
};

/**
 * The image viewer. It opens fitted, zooms toward the pointer with the wheel or
 * a pinch, pans by dragging, fits again on a double-click or F, and shows actual
 * size on 1. The zoom readout is its one HUD control.
 */
export function createImageViewer(host: HTMLElement, decoder: Decoder = 'webview'): Viewer {
  const doc = host.ownerDocument;
  const img = doc.createElement('img');
  img.draggable = false;
  const readout = doc.createElement('output');
  readout.setAttribute('aria-label', 'Image zoom');

  /** The picture's size upright (EXIF orientation applied), once loaded. */
  let image: zoom.Size = { width: 0, height: 0 };
  let win: zoom.Size = { width: 0, height: 0 };
  let view: zoom.View = { x: 0, y: 0, scale: 1, fitted: true };
  let shown = false;
  /** The picture the img loads, freed when the viewer moves on. */
  let picture: Picture | null = null;
  /** The pointer dragging the picture, and where it was last. */
  let drag: { id: number; x: number; y: number } | null = null;

  const windowSize = (): zoom.Size => ({ width: host.clientWidth, height: host.clientHeight });

  /** True when the picture is larger than the window on some axis, so dragging moves it. */
  const isPannable = (): boolean =>
    image.width * view.scale > win.width || image.height * view.scale > win.height;

  function draw(next: zoom.View): void {
    view = next;
    img.style.width = `${image.width * view.scale}px`;
    img.style.height = `${image.height * view.scale}px`;
    img.style.transform = `translate(${view.x}px, ${view.y}px)`;
    host.classList.toggle('image-pannable', isPannable());
    readout.value = zoom.percent(view.scale);
  }

  const onWheel = (e: WheelEvent): void => {
    if (!shown) return;
    // Also stops a pinch (a wheel with Ctrl) zooming the whole page.
    e.preventDefault();
    const box = host.getBoundingClientRect();
    const scale = zoom.wheelScale(view.scale, e.deltaY, e.deltaMode);
    draw(zoom.zoomAt(view, image, win, scale, e.clientX - box.left, e.clientY - box.top));
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (!shown || e.button !== 0 || !isPannable()) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    host.setPointerCapture(e.pointerId);
    host.classList.add('image-dragging');
  };
  const onPointerMove = (e: PointerEvent): void => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    draw(zoom.pan(view, image, win, dx, dy));
  };
  const onPointerUp = (e: PointerEvent): void => {
    if (drag?.id !== e.pointerId) return;
    drag = null;
    host.classList.remove('image-dragging');
  };

  const onDoubleClick = (): void => { viewer.fit?.(); };

  /** Lets go of the picture: with no source, the WebView frees the file and its decoded pixels. */
  function releasePicture(): void {
    img.removeAttribute('src');
    picture?.release();
    picture = null;
  }

  /** Gets the file's picture from `source` and has the WebView decode it. */
  async function decode(source: PictureSource, file: ViewerFile, signal: AbortSignal, read: ReadOnce): Promise<void> {
    picture = await source(file, signal, read);
    const { url } = picture;
    await new Promise<void>((resolve, reject) => {
      const onAbort = (): void => { reject(signal.reason as Error); };
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
      img.src = url;
      // Rejects for a file the WebView can't decode at all. One it can partly draw, such as a
      // cut-off PNG, resolves and is shown as far as it goes, as browsers show it.
      img.decode().then(resolve, () => { reject(new ViewerError('damaged')); })
        .finally(() => { signal.removeEventListener('abort', onAbort); });
    });
  }

  const resizer = new ResizeObserver(() => {
    const next = windowSize();
    if (shown && (next.width !== win.width || next.height !== win.height)) {
      const before = win;
      win = next;
      draw(zoom.resize(view, image, before, next));
    }
  });

  const viewer: Viewer = {
    hudControls: [readout],

    async load(file, signal) {
      host.classList.add('image');
      img.alt = baseName(file.path);
      // Kept hidden until it's checked, sized and placed, so it never shows unsized behind the loading pill.
      img.hidden = true;
      host.append(img);

      const sources = SOURCES[decoder];
      // A native picture the WebView can't decode reaches ImageMagick with the bytes read once.
      const read = readOnce(file.path);
      for (const [i, source] of sources.entries()) {
        try {
          await decode(source, file, signal, read);
          break;
        } catch (err) {
          releasePicture();
          // Only a picture that couldn't be decoded goes on to the next decoder.
          const next = i < sources.length - 1 && !signal.aborted && err instanceof ViewerError && err.reason === 'damaged';
          if (!next) throw err;
        }
      }

      // Chromium and WebKit report the size upright, after EXIF orientation.
      image = { width: img.naturalWidth, height: img.naturalHeight };
      if (image.width <= 0 || image.height <= 0) throw new ViewerError('damaged');
      if (!zoom.withinLimits(image)) throw new ViewerError('too-large');
      win = windowSize();
      shown = true;
      draw(zoom.fit(image, win));
      img.hidden = false;
      host.addEventListener('wheel', onWheel, { passive: false });
      host.addEventListener('pointerdown', onPointerDown);
      host.addEventListener('pointermove', onPointerMove);
      host.addEventListener('pointerup', onPointerUp);
      host.addEventListener('pointercancel', onPointerUp);
      host.addEventListener('dblclick', onDoubleClick);
      resizer.observe(host);
    },

    dispose() {
      shown = false;
      drag = null;
      resizer.disconnect();
      host.removeEventListener('wheel', onWheel);
      host.removeEventListener('pointerdown', onPointerDown);
      host.removeEventListener('pointermove', onPointerMove);
      host.removeEventListener('pointerup', onPointerUp);
      host.removeEventListener('pointercancel', onPointerUp);
      host.removeEventListener('dblclick', onDoubleClick);
      host.classList.remove('image', 'image-pannable', 'image-dragging');
      releasePicture();
      img.remove();
      readout.remove();
    },

    fit() {
      if (shown) draw(zoom.fit(image, win));
    },

    actualSize() {
      if (shown) draw(zoom.actualSize(view, image, win));
    },

    snapshot(rect: SnapRect) {
      if (!shown) return Promise.resolve(null);
      // At screen resolution: device pixels, not CSS pixels.
      const ratio = doc.defaultView?.devicePixelRatio ?? 1;
      const canvas = doc.createElement('canvas');
      canvas.width = Math.max(1, Math.round(rect.width * ratio));
      canvas.height = Math.max(1, Math.round(rect.height * ratio));
      const ctx = canvas.getContext('2d');
      if (!ctx) return Promise.resolve(null);
      const box = host.getBoundingClientRect();
      ctx.drawImage(
        img,
        (box.left + view.x - rect.x) * ratio,
        (box.top + view.y - rect.y) * ratio,
        image.width * view.scale * ratio,
        image.height * view.scale * ratio,
      );
      try {
        return Promise.resolve(ctx.getImageData(0, 0, canvas.width, canvas.height));
      } catch {
        // A page that may not read the file's pixels back (a tainted canvas) can't snip it.
        return Promise.resolve(null);
      }
    },
  };
  return viewer;
}
