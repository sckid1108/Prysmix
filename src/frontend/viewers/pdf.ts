import './pdf.css';
import { type FileSource, openFileSource, readFileErrorOf } from '../../shared/bridge';
import { type Cancellable, openPdf, type PdfDocument, type PdfLoading, type PdfPage } from '../documents/pdfjs';
import { type SnapRect, type Viewer, ViewerError } from './types';
import { wheelFactor } from './zoom';

/** PDFs over 1 GB get the "too large" card (spec/requirements/documents). They're read in pieces, so needn't fit in memory whole. */
export const MAX_PDF_BYTES = 1024 * 1024 * 1024;

/** The zoom levels zoom in and out step through, as scales where 1 is 100%. */
export const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4] as const;
const MIN_SCALE = ZOOM_STEPS[0];
const MAX_SCALE = ZOOM_STEPS[ZOOM_STEPS.length - 1] ?? 4;

/** The pages' margin each side, in CSS pixels: --edge, as pdf.css pads the page column. */
const PAGE_MARGIN = 20;

/** The most device pixels a page's canvas has, so a page zoomed far in can't run the WebView out of memory. */
export const MAX_CANVAS_PIXELS = 4096 * 4096;

/** Where the viewer gets the file and opens it. Unit tests pass their own. */
export interface PdfDeps {
  /** The file, to be read in pieces: opening it reads none of it. */
  openSource(path: string): Promise<FileSource>;
  open(source: FileSource): PdfLoading;
}

const DEFAULT_DEPS: PdfDeps = { openSource: openFileSource, open: (source) => openPdf(source) };

/** The PDF viewer, with the zoom and pages its toolbar and keys drive. */
export interface PdfViewer extends Viewer {
  /** The current scale, where 1 is 100%. */
  readonly scale: number;
  readonly pageCount: number;
  /** Fits the widest page to the viewer's width (F). */
  fit(): void;
  zoomIn(): void;
  zoomOut(): void;
  /** Scrolls page `pageNumber` (from 1, kept inside the document) to the top of the view. */
  goToPage(pageNumber: number): void;
}

/** Where a page sits in the scrolling column, in CSS pixels from its top. */
export interface PagePlace {
  top: number;
  height: number;
}

/** The column's scroll position and size, in CSS pixels. */
export interface ColumnView {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
}

/**
 * The page in view, from 1, of `count` pages laid out top to bottom, each where `place(i)`
 * says (from 0): the first that fills half the view or shows half of itself. Scrolled to the
 * end, it's the last page. Only the pages near the view are looked at.
 */
export function pageInView(count: number, place: (index: number) => PagePlace, view: ColumnView): number {
  if (count === 0) return 0;
  const { scrollTop, clientHeight, scrollHeight } = view;
  if (scrollHeight > clientHeight && scrollTop + clientHeight >= scrollHeight - 1) return count;
  // The first page whose bottom is below the view's top, found by halving.
  let low = 0;
  let high = count - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    const { top, height } = place(mid);
    if (top + height > scrollTop) high = mid;
    else low = mid + 1;
  }
  for (let i = low; i < count; i++) {
    const { top, height } = place(i);
    if (top >= scrollTop + clientHeight) break;
    const shown = Math.min(top + height, scrollTop + clientHeight) - Math.max(top, scrollTop);
    if (shown >= Math.min(clientHeight, height) / 2) return i + 1;
  }
  return low + 1;
}

/** One page's place in the column, and what's drawn there. */
interface Slot {
  readonly element: HTMLDivElement;
  readonly pageNumber: number;
  page: PdfPage | null;
  canvas: HTMLCanvasElement | null;
  /** The scale the canvas and layers were drawn at, or 0 if nothing is drawn. */
  drawnAt: number;
  /** The scale a draw under way is for, or 0 if none is. */
  drawingAt: number;
  /** The page being drawn to its canvas, once the draw has the page. */
  drawing: Cancellable | null;
  /** The canvas a draw under way draws into, until it goes on screen. */
  drawingCanvas: HTMLCanvasElement | null;
  layers: Cancellable | null;
  /** Near enough the view to be drawn. */
  near: boolean;
  /** Counts draws, so a draw overtaken by a newer one, or by a free, lets go. */
  generation: number;
}

const asViewerError = (err: unknown): ViewerError => (err instanceof ViewerError ? err : new ViewerError(readFileErrorOf(err) ?? 'damaged'));

/** The next zoom step past `scale`, up (1) or down (-1). */
export function stepZoom(scale: number, direction: 1 | -1): number {
  const next = direction > 0 ? ZOOM_STEPS.find((s) => s > scale + 1e-6) : [...ZOOM_STEPS].reverse().find((s) => s < scale - 1e-6);
  return next ?? (direction > 0 ? MAX_SCALE : MIN_SCALE);
}

/** The scale that fits a page `pageWidth` CSS pixels wide (at 100%) across `areaWidth`, inside the zoom limits. */
export function fitWidthScale(pageWidth: number, areaWidth: number): number {
  if (pageWidth <= 0) return 1;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, (areaWidth - 2 * PAGE_MARGIN) / pageWidth));
}

/** Hands a canvas's memory back at once, rather than whenever it's collected. */
function emptyCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * The PDF viewer, to spec/requirements/documents: the pages in a column that scrolls top to
 * bottom, opened fitted to the page width. Only the pages near the view are drawn, each to
 * its own canvas, with a text layer for selection and the PDF's links and notes over it.
 * The toolbar counts the pages and zooms; Ctrl + wheel zooms too, and PageUp, PageDown,
 * Home and End go from page to page. Ctrl+C is the WebView's own copy of the selection.
 */
export function createPdfViewer(host: HTMLElement, deps: PdfDeps = DEFAULT_DEPS): PdfViewer {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  const area = doc.createElement('div');
  area.className = 'pdf-pages';
  area.tabIndex = 0;
  area.setAttribute('aria-label', 'PDF pages');

  // The toolbar, top right, as design/pdf.html has it: the page counter, zoom out and in, and Fit.
  const tools = doc.createElement('div');
  tools.className = 'cad-tools';
  const toolbar = doc.createElement('div');
  toolbar.className = 'glass hud cad-toolbar';
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', 'PDF tools');
  const counter = doc.createElement('output');
  counter.setAttribute('aria-label', 'Page');
  /** A toolbar button. One drawn as a sign is named by its title. */
  const button = (text: string, title: string, onClick: () => void, named = false): HTMLButtonElement => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.title = title;
    if (named) b.setAttribute('aria-label', title);
    b.addEventListener('click', onClick);
    return b;
  };
  toolbar.append(
    counter,
    button('−', 'Zoom out', () => { viewer.zoomOut(); }, true),
    button('+', 'Zoom in', () => { viewer.zoomIn(); }, true),
    button('Fit', 'Fit page width (F)', () => { viewer.fit(); }),
  );
  tools.append(toolbar);

  let loading: PdfLoading | null = null;
  let pdf: PdfDocument | null = null;
  let slots: Slot[] = [];
  let scale = 1;
  let fitted = true;
  /** The size a page's place takes before its own page is read: the first page's. */
  let firstSize = { width: 0, height: 0 };
  let disposed = false;
  let observer: IntersectionObserver | null = null;
  /** The page the counter shows. */
  let shownPage = 0;
  /**
   * A page gone to by a key or the toolbar, and where that left the column. The counter keeps
   * it until the column scrolls on, as near the end a short page can't reach the top.
   */
  let wanted: { page: number; scrollTop: number } | null = null;

  const pixelRatio = (): number => win?.devicePixelRatio ?? 1;

  /** Lets go of the document and ends its worker. Safe to call more than once. */
  function destroyDocument(): void {
    const task = loading;
    loading = null;
    pdf = null;
    void task?.destroy().catch(() => undefined);
  }

  /** Stops a draw under way and frees its canvas, leaving what's drawn on screen. */
  function stopDrawing(slot: Slot): void {
    slot.generation += 1;
    slot.drawing?.cancel();
    slot.drawing = null;
    slot.drawingAt = 0;
    if (slot.drawingCanvas) emptyCanvas(slot.drawingCanvas);
    slot.drawingCanvas = null;
  }

  /** Takes a page's canvas and layers off screen and frees them. */
  function free(slot: Slot): void {
    stopDrawing(slot);
    slot.layers?.cancel();
    slot.layers = null;
    if (slot.canvas) {
      emptyCanvas(slot.canvas);
      slot.canvas.remove();
      slot.canvas = null;
    }
    slot.page?.release();
    slot.drawnAt = 0;
  }

  /** Sizes a page's place in the column for the current scale. */
  function size(slot: Slot): void {
    const { width, height } = slot.page ?? firstSize;
    slot.element.style.width = `${width * scale}px`;
    slot.element.style.height = `${height * scale}px`;
  }

  async function draw(slot: Slot): Promise<void> {
    const generation = ++slot.generation;
    const drawAt = scale;
    slot.drawingAt = drawAt;
    const current = (): boolean => !disposed && slot.generation === generation;
    const canvas = doc.createElement('canvas');
    slot.drawingCanvas = canvas;
    try {
      if (!slot.page) {
        if (!pdf) return;
        const page = await pdf.page(slot.pageNumber);
        if (!current()) {
          page.release();
          return;
        }
        slot.page = page;
        size(slot);
      }
      const page = slot.page;
      // Past the canvas limit, the page is drawn at fewer pixels and stretched.
      const pixels = page.width * page.height * drawAt * drawAt;
      const ratio = Math.min(pixelRatio(), Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, pixels)));
      slot.drawing = page.render(canvas, drawAt, ratio);
      await slot.drawing.promise;
      if (!current()) {
        emptyCanvas(canvas);
        return;
      }
      slot.drawing = null;
      slot.drawingAt = 0;
      slot.drawingCanvas = null;
      // The old canvas stays up until the new one is ready, so zooming doesn't flash.
      if (slot.canvas) {
        emptyCanvas(slot.canvas);
        slot.canvas.replaceWith(canvas);
      } else {
        slot.element.prepend(canvas);
      }
      slot.canvas = canvas;
      slot.layers?.cancel();
      slot.layers = page.drawLayers(slot.element, drawAt);
      slot.drawnAt = drawAt;
      await slot.layers.promise;
    } catch {
      // A draw that was cancelled, or a page pdf.js can't draw, leaves the page blank.
      if (canvas !== slot.canvas) emptyCanvas(canvas);
      if (current()) {
        slot.drawing = null;
        slot.drawingAt = 0;
        slot.drawingCanvas = null;
      }
    }
  }

  /** Draws the pages near the view that aren't drawn at this scale, and frees those far from it. */
  /** Frees `slot`'s page once it's away from the view, or draws it near the view at the current scale. */
  function refresh(slot: Slot): void {
    if (!slot.near) {
      if (slot.canvas || slot.drawingAt) free(slot);
    } else if (slot.drawnAt !== scale && slot.drawingAt !== scale) {
      void draw(slot);
    }
  }

  function update(): void {
    for (const slot of slots) refresh(slot);
  }

  /**
   * Shows the pages at `next`, keeping the point at the middle of the view where it was,
   * or, with `keepMiddle` false, at the top of the first page, as a file opens.
   */
  function setScale(next: number, fit = false, keepMiddle = true): void {
    const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, next));
    fitted = fit;
    if (clamped === scale) return;
    const middle = area.scrollTop + area.clientHeight / 2;
    const ratio = clamped / scale;
    scale = clamped;
    for (const slot of slots) {
      size(slot);
      // A page mid-draw at the old scale starts again. Until then its old drawing stays, stretched.
      if (slot.drawingAt) stopDrawing(slot);
    }
    area.scrollTop = keepMiddle ? middle * ratio - area.clientHeight / 2 : 0;
    update();
  }

  /** Fits the widest page read so far to the view's width. */
  function fitWidth(keepMiddle: boolean): void {
    if (slots.length === 0) return;
    // A loop, not Math.max(...): a spread of thousands of pages can pass the engine's argument limit.
    let widest = 0;
    for (const s of slots) widest = Math.max(widest, (s.page ?? firstSize).width);
    setScale(fitWidthScale(widest, area.clientWidth), true, keepMiddle);
  }

  const fit = (): void => { fitWidth(true); };

  function showPage(page: number): void {
    shownPage = page;
    counter.textContent = `${String(page)} / ${String(slots.length)}`;
  }

  /** Sets the counter to the page in view, as the column scrolls. */
  function updateCounter(): void {
    if (slots.length === 0) return;
    if (wanted?.scrollTop === area.scrollTop) return;
    wanted = null;
    const place = (i: number): PagePlace => {
      const element = slots[i]?.element;
      return { top: element?.offsetTop ?? 0, height: element?.offsetHeight ?? 0 };
    };
    showPage(pageInView(slots.length, place, area));
  }

  function goToPage(pageNumber: number): void {
    const slot = slots[Math.min(slots.length, Math.max(1, Math.round(pageNumber))) - 1];
    if (!slot) return;
    area.scrollTop = slot.element.offsetTop;
    wanted = { page: slot.pageNumber, scrollTop: area.scrollTop };
    showPage(slot.pageNumber);
  }

  // PageUp, PageDown, Home and End are this viewer's (help/keys.ts); F is the shell's, which calls fit().
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || host.closest('[inert]')) return;
    if (e.key === 'PageDown') goToPage(shownPage + 1);
    else if (e.key === 'PageUp') goToPage(shownPage - 1);
    else if (e.key === 'Home') goToPage(1);
    else if (e.key === 'End') goToPage(slots.length);
    else return;
    // The column would scroll a screen as well.
    e.preventDefault();
  };

  // Ctrl + wheel (and a touchpad pinch, which comes as one) zooms the pages, never the whole app.
  // A plain wheel scrolls the column.
  const onWheel = (e: WheelEvent): void => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    setScale(scale * wheelFactor(e.deltaY, e.deltaMode));
  };

  const resizer = new ResizeObserver(() => { if (fitted) fit(); });

  const viewer: PdfViewer = {
    get scale() { return scale; },
    get pageCount() { return slots.length; },

    async load(file, signal) {
      const source = await deps.openSource(file.path).catch((err: unknown) => {
        signal.throwIfAborted();
        throw asViewerError(err);
      });
      signal.throwIfAborted();
      if (source.size > MAX_PDF_BYTES) throw new ViewerError('too-large');

      loading = deps.open(source);
      const stop = (): void => { destroyDocument(); };
      signal.addEventListener('abort', stop, { once: true });
      try {
        pdf = await loading.promise;
        signal.throwIfAborted();
        const first = await pdf.page(1);
        signal.throwIfAborted();
        firstSize = { width: first.width, height: first.height };
        slots = Array.from({ length: pdf.pageCount }, (_, i) => ({
          element: Object.assign(doc.createElement('div'), { className: 'pdf-page' }),
          pageNumber: i + 1,
          page: i === 0 ? first : null,
          canvas: null,
          drawnAt: 0,
          drawingAt: 0,
          drawing: null,
          drawingCanvas: null,
          layers: null,
          near: false,
          generation: 0,
        }));
      } catch (err) {
        signal.throwIfAborted();
        throw asViewerError(err);
      } finally {
        signal.removeEventListener('abort', stop);
      }

      for (const slot of slots) {
        slot.element.dataset.page = String(slot.pageNumber);
        size(slot);
        area.append(slot.element);
      }
      // Only now the column goes up, so the loading pill and any error card keep the app's canvas behind them.
      host.classList.add('pdf');
      host.append(area, tools);
      area.addEventListener('scroll', updateCounter, { passive: true });
      host.addEventListener('wheel', onWheel, { passive: false });
      win?.addEventListener('keydown', onKeyDown);
      // Each page's slot by its element, so an observer batch touches only the slots it names,
      // not every page for every entry.
      const slotOf = new Map(slots.map((s) => [s.element as Element, s]));
      observer = new IntersectionObserver((entries) => {
        const changed: Slot[] = [];
        for (const entry of entries) {
          const slot = slotOf.get(entry.target);
          if (!slot) continue;
          slot.near = entry.isIntersecting;
          changed.push(slot);
        }
        // Pages leaving the view are freed before those coming in are drawn.
        for (const slot of changed) if (!slot.near) refresh(slot);
        for (const slot of changed) if (slot.near) refresh(slot);
      }, { root: area, rootMargin: '100% 0px' });
      for (const slot of slots) observer.observe(slot.element);
      resizer.observe(area);
      // A file opens at the top of its first page, whatever the fitted scale.
      fitWidth(false);
      showPage(1);
    },

    dispose() {
      disposed = true;
      observer?.disconnect();
      observer = null;
      resizer.disconnect();
      area.removeEventListener('scroll', updateCounter);
      host.removeEventListener('wheel', onWheel);
      win?.removeEventListener('keydown', onKeyDown);
      tools.remove();
      for (const slot of slots) free(slot);
      slots = [];
      destroyDocument();
      area.replaceChildren();
      area.remove();
      host.classList.remove('pdf');
    },

    fit,
    zoomIn: () => { setScale(stepZoom(scale, 1)); },
    zoomOut: () => { setScale(stepZoom(scale, -1)); },
    goToPage,

    snapshot(rect: SnapRect) {
      if (slots.length === 0 || !win) return Promise.resolve(null);
      const ratio = pixelRatio();
      const out = doc.createElement('canvas');
      out.width = Math.max(1, Math.round(rect.width * ratio));
      out.height = Math.max(1, Math.round(rect.height * ratio));
      const ctx = out.getContext('2d');
      if (!ctx) return Promise.resolve(null);
      // The app's canvas backdrop first (the column itself is see-through), then each drawn page
      // where it sits. Only the canvases are copied, so the shell's overlays and the selection
      // never appear in a snip.
      ctx.fillStyle = win.getComputedStyle(doc.body).backgroundColor;
      ctx.fillRect(0, 0, out.width, out.height);
      // Pages scrolled out of the column's view stay hidden in the snip too.
      const view = area.getBoundingClientRect();
      ctx.save();
      ctx.beginPath();
      ctx.rect((view.left + area.clientLeft - rect.x) * ratio, (view.top + area.clientTop - rect.y) * ratio, area.clientWidth * ratio, area.clientHeight * ratio);
      ctx.clip();
      for (const slot of slots) {
        if (!slot.canvas) continue;
        const box = slot.canvas.getBoundingClientRect();
        if (box.right < rect.x || box.left > rect.x + rect.width || box.bottom < rect.y || box.top > rect.y + rect.height) continue;
        ctx.drawImage(slot.canvas, (box.left - rect.x) * ratio, (box.top - rect.y) * ratio, box.width * ratio, box.height * ratio);
      }
      ctx.restore();
      return Promise.resolve(ctx.getImageData(0, 0, out.width, out.height));
    },
  };
  return viewer;
}
