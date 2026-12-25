import './image.css';
import { baseName } from '../../shared/paths';
import { type SnapRect, ViewerError } from './types';
import * as zoom from './zoom';

/** A picture to show: its URL, and what frees what's behind that URL once it's no longer needed. */
export interface Picture {
  url: string;
  release(): void;
}

/** Makes a picture. Rejects with a ViewerError. */
export type PictureSource = (signal: AbortSignal) => Promise<Picture>;

/**
 * Where one picture at a time is shown: fitted when it opens, zoomed toward the pointer with the
 * wheel or a pinch, panned by dragging, and fitted again on a double-click. The image viewer shows
 * its file here, and the comic viewer each page.
 */
export interface PictureSurface {
  /** The zoom readout, for the HUD. */
  readonly readout: HTMLOutputElement;
  /**
   * Shows the picture from the first source the WebView can decode it from: a picture that can't be
   * decoded goes on to the next. The one shown before stays until this one is ready. Rejects with a
   * ViewerError, or with `signal`'s reason, leaving what was shown.
   */
  show(sources: readonly PictureSource[], name: string, signal: AbortSignal): Promise<void>;
  /** Takes the picture down and frees it. */
  clear(): void;
  fit(): void;
  actualSize(): void;
  snapshot(rect: SnapRect): Promise<ImageData | null>;
  dispose(): void;
}

export function createPictureSurface(host: HTMLElement): PictureSurface {
  const doc = host.ownerDocument;
  const readout = doc.createElement('output');
  readout.setAttribute('aria-label', 'Image zoom');

  /** The picture on show: its element, its source, and its size upright (EXIF orientation applied). */
  let shown: { img: HTMLImageElement; picture: Picture; size: zoom.Size } | null = null;
  /** The element the next picture goes in: made ahead, and kept when a picture couldn't be shown. */
  let spare: HTMLImageElement | null = newImage();
  let win: zoom.Size = { width: 0, height: 0 };
  let view: zoom.View = { x: 0, y: 0, scale: 1, fitted: true };
  /** The pointer dragging the picture, and where it was last. */
  let drag: { id: number; x: number; y: number } | null = null;

  function newImage(): HTMLImageElement {
    const img = doc.createElement('img');
    img.draggable = false;
    return img;
  }

  const windowSize = (): zoom.Size => ({ width: host.clientWidth, height: host.clientHeight });

  /** True when the picture is larger than the window on some axis, so dragging moves it. */
  const isPannable = (size: zoom.Size): boolean =>
    size.width * view.scale > win.width || size.height * view.scale > win.height;

  function draw(next: zoom.View): void {
    if (!shown) return;
    const { img, size } = shown;
    view = next;
    img.style.width = `${size.width * view.scale}px`;
    img.style.height = `${size.height * view.scale}px`;
    img.style.transform = `translate(${view.x}px, ${view.y}px)`;
    host.classList.toggle('image-pannable', isPannable(size));
    readout.value = zoom.percent(view.scale);
  }

  const onWheel = (e: WheelEvent): void => {
    if (!shown) return;
    // Also stops a pinch (a wheel with Ctrl) zooming the whole page.
    e.preventDefault();
    const box = host.getBoundingClientRect();
    const scale = zoom.wheelScale(view.scale, e.deltaY, e.deltaMode);
    draw(zoom.zoomAt(view, shown.size, win, scale, e.clientX - box.left, e.clientY - box.top));
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (!shown || e.button !== 0 || !isPannable(shown.size)) return;
    // A press on a control over the picture is the control's.
    if ((e.target as Element).closest('.hud')) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    host.setPointerCapture(e.pointerId);
    host.classList.add('image-dragging');
  };
  const onPointerMove = (e: PointerEvent): void => {
    if (!shown || drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    draw(zoom.pan(view, shown.size, win, dx, dy));
  };
  const onPointerUp = (e: PointerEvent): void => {
    if (drag?.id !== e.pointerId) return;
    endDrag();
  };
  function endDrag(): void {
    drag = null;
    host.classList.remove('image-dragging');
  }

  const fit = (): void => { if (shown) draw(zoom.fit(shown.size, win)); };
  const onDoubleClick = (e: MouseEvent): void => { if (!(e.target as Element).closest('.hud')) fit(); };

  /** Lets go of a picture: with no source, the WebView frees the file and its decoded pixels. */
  function release(img: HTMLImageElement, picture: Picture | null): void {
    img.removeAttribute('src');
    img.remove();
    picture?.release();
  }

  function clear(): void {
    endDrag();
    if (shown) release(shown.img, shown.picture);
    shown = null;
    host.classList.remove('image-pannable');
    readout.value = '';
  }

  /** Has the WebView decode `url` into `img`. */
  function decode(img: HTMLImageElement, url: string, signal: AbortSignal): Promise<void> {
    return new Promise<void>((resolve, reject) => {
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
      draw(zoom.resize(view, shown.size, before, next));
    }
  });

  host.classList.add('image');
  host.addEventListener('wheel', onWheel, { passive: false });
  host.addEventListener('pointerdown', onPointerDown);
  host.addEventListener('pointermove', onPointerMove);
  host.addEventListener('pointerup', onPointerUp);
  host.addEventListener('pointercancel', onPointerUp);
  host.addEventListener('dblclick', onDoubleClick);
  resizer.observe(host);

  return {
    readout,

    async show(sources, name, signal) {
      const img = spare ?? newImage();
      spare = null;
      img.alt = baseName(name);
      // Kept hidden until it's checked, sized and placed, so it never shows unsized behind the loading pill.
      img.hidden = true;
      for (const [i, source] of sources.entries()) {
        let picture: Picture | null = null;
        try {
          picture = await source(signal);
          signal.throwIfAborted();
          host.prepend(img);
          await decode(img, picture.url, signal);
          // Chromium and WebKit report the size upright, after EXIF orientation.
          const size = { width: img.naturalWidth, height: img.naturalHeight };
          if (size.width <= 0 || size.height <= 0) throw new ViewerError('damaged');
          if (!zoom.withinLimits(size)) throw new ViewerError('too-large');
          clear();
          shown = { img, picture, size };
          win = windowSize();
          fit();
          img.hidden = false;
          return;
        } catch (err) {
          release(img, picture);
          // Only a picture that couldn't be decoded goes on to the next source.
          const next = i < sources.length - 1 && !signal.aborted && err instanceof ViewerError && err.reason === 'damaged';
          if (next) continue;
          spare = img;
          throw err;
        }
      }
    },

    clear,
    fit,
    actualSize: () => { if (shown) draw(zoom.actualSize(view, shown.size, win)); },

    snapshot(rect) {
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
        shown.img,
        (box.left + view.x - rect.x) * ratio,
        (box.top + view.y - rect.y) * ratio,
        shown.size.width * view.scale * ratio,
        shown.size.height * view.scale * ratio,
      );
      try {
        return Promise.resolve(ctx.getImageData(0, 0, canvas.width, canvas.height));
      } catch {
        // A page that may not read the file's pixels back (a tainted canvas) can't snip it.
        return Promise.resolve(null);
      }
    },

    dispose() {
      resizer.disconnect();
      host.removeEventListener('wheel', onWheel);
      host.removeEventListener('pointerdown', onPointerDown);
      host.removeEventListener('pointermove', onPointerMove);
      host.removeEventListener('pointerup', onPointerUp);
      host.removeEventListener('pointercancel', onPointerUp);
      host.removeEventListener('dblclick', onDoubleClick);
      clear();
      host.classList.remove('image');
      readout.remove();
    },
  };
}
