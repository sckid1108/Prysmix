/**
 * pdf.js, set up as spec/requirements/documents asks: its worker, standard fonts, character
 * maps and image decoders are bundled by Vite and read from the app itself, never from the
 * web. The legacy build carries polyfills for the newer JavaScript the modern build expects,
 * which the Linux WebView may not have yet.
 */
import {
  AnnotationLayer,
  AnnotationMode,
  getDocument,
  GlobalWorkerOptions,
  PasswordException,
  PDFDataRangeTransport,
  type PDFDocumentLoadingTask,
  type PDFDocumentProxy,
  type PDFPageProxy,
  PixelsPerInch,
  TextLayer,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { type FileSource, tiny } from '../../shared/bridge';
import { ViewerError } from '../viewers/types';
import { webLink } from './bind';

GlobalWorkerOptions.workerSrc = workerUrl;

/** Each bundled file's URL in the build, by its file name. */
function byName(urls: Record<string, string>): Readonly<Record<string, string>> {
  return Object.fromEntries(Object.entries(urls).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1), url]));
}

/**
 * The files pdf.js asks for, by the option it would otherwise fetch them from. The WASM
 * decoders are JPEG 2000 (OpenJPEG), JBIG2 and colour profiles (qcms); QuickJS, for a
 * PDF's own scripts, is left out, as scripts never run.
 */
const BUNDLED: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  cMapUrl: byName(import.meta.glob<string>('../../../node_modules/pdfjs-dist/cmaps/*.bcmap', { query: '?url', import: 'default', eager: true })),
  standardFontDataUrl: byName(import.meta.glob<string>('../../../node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}', { query: '?url', import: 'default', eager: true })),
  wasmUrl: byName(import.meta.glob<string>('../../../node_modules/pdfjs-dist/wasm/{openjpeg,jbig2,qcms_bg}.wasm', { query: '?url', import: 'default', eager: true })),
};

/**
 * Reads the files pdf.js asks the page for (as `useWorkerFetch: false` has it ask) from the
 * bundle, by name. pdf.js constructs it with the URL options, which Prysmix doesn't set: in
 * pdfjs-dist 6.5.438 its worker asks for a CMap, a standard font or a WASM decoder by kind
 * and file name alone, so none is needed. (It never asks for qcms that way: without worker
 * fetches it reads colour profiles in JavaScript.)
 */
export class BundledData {
  async fetch({ kind, filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const url = BUNDLED[kind]?.[filename];
    if (!url) throw new Error(`pdf.js asked for ${kind} ${filename}, which isn't bundled`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Reading the bundled ${filename} failed: ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  }
}

/** Something under way that the viewer may stop. */
export interface Cancellable {
  readonly promise: Promise<void>;
  cancel(): void;
}

/** One page, as the viewer draws it. Sizes are CSS pixels at 100% (a PDF point is 4/3 px). */
export interface PdfPage {
  readonly width: number;
  readonly height: number;
  /** Draws the page into `canvas` at `scale`, with `ratio` device pixels to the CSS pixel. */
  render(canvas: HTMLCanvasElement, scale: number, ratio: number): Cancellable;
  /** Adds the text layer, for selection, and the annotation layer (links, notes) to `element`. */
  drawLayers(element: HTMLElement, scale: number): Cancellable;
  /** Frees what the page holds, once nothing of it is on screen. */
  release(): void;
}

export interface PdfDocument {
  readonly pageCount: number;
  page(pageNumber: number): Promise<PdfPage>;
}

/** A document being opened. `destroy` stops it, or frees it once open, and ends its worker. */
export interface PdfLoading {
  readonly promise: Promise<PdfDocument>;
  destroy(): Promise<void>;
}

/** What opening a document rejects with: the password card, or the damaged one. */
export function openError(err: unknown): ViewerError {
  return new ViewerError(err instanceof PasswordException ? 'password' : 'damaged');
}

/**
 * The bits of pdf.js's link service the annotation layer calls. Web links open in the
 * default browser on a click; a PDF's links within itself, and every other kind, do nothing.
 */
function linkService(openLink: (url: string) => void): object {
  const nothing = (): void => undefined;
  return {
    eventBus: { dispatch: nothing, on: nothing, off: nothing },
    externalLinkEnabled: true,
    addLinkAttributes(link: HTMLAnchorElement, href: string) {
      const url = webLink(href);
      if (url === null) return;
      link.href = url;
      link.title = url;
      link.rel = 'noopener noreferrer nofollow';
      link.addEventListener('click', (e) => {
        e.preventDefault();
        openLink(url);
      });
    },
    getDestinationHash: () => '',
    getAnchorUrl: () => '',
    goToDestination: () => Promise.resolve(),
    executeNamedAction: nothing,
    executeSetOCGState: () => Promise.resolve(),
  };
}

/** A page's pdf.js viewport at `scale`, where 1 is 100%. */
const viewportOf = (page: PDFPageProxy, scale: number) => page.getViewport({ scale: scale * PixelsPerInch.PDF_TO_CSS_UNITS });

function wrapPage(page: PDFPageProxy, links: object): PdfPage {
  const { width, height } = viewportOf(page, 1);
  return {
    width,
    height,
    render(canvas, scale, ratio) {
      const viewport = viewportOf(page, scale);
      canvas.width = Math.max(1, Math.floor(viewport.width * ratio));
      canvas.height = Math.max(1, Math.floor(viewport.height * ratio));
      // Forms and annotations with their own look are drawn here, so none can be edited.
      const task = page.render({ canvas, viewport, annotationMode: AnnotationMode.ENABLE, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] });
      return { promise: task.promise, cancel: () => { task.cancel(); } };
    },
    drawLayers(element, scale) {
      const doc = element.ownerDocument;
      const viewport = viewportOf(page, scale);
      // The layers size and place themselves by these.
      element.style.setProperty('--scale-factor', String(viewport.scale));
      element.style.setProperty('--total-scale-factor', String(viewport.scale * page.userUnit));
      element.style.setProperty('--scale-round-x', '1px');
      element.style.setProperty('--scale-round-y', '1px');
      const textDiv = Object.assign(doc.createElement('div'), { className: 'textLayer' });
      const annotationDiv = Object.assign(doc.createElement('div'), { className: 'annotationLayer' });
      element.append(textDiv, annotationDiv);
      // A middle click opens no link, of any kind, in a window of its own: pdf.js gives a PDF's links within
      // itself an href, the app's own page.
      annotationDiv.addEventListener('auxclick', (e) => { e.preventDefault(); });
      const text = new TextLayer({ textContentSource: page.streamTextContent(), container: textDiv, viewport });
      const annotations = (async () => {
        const list = await page.getAnnotations();
        // Cancelled meanwhile: cancel takes the layer off the page.
        if (!annotationDiv.isConnected) return;
        const layer = new AnnotationLayer({
          div: annotationDiv, page, viewport, linkService: links, accessibilityManager: null, annotationCanvasMap: null,
          annotationEditorUIManager: null, structTreeLayer: null, commentManager: null, annotationStorage: null,
        });
        await layer.render({
          viewport: viewport.clone({ dontFlip: true }), div: annotationDiv, annotations: list, page, linkService: links as never,
          renderForms: false, enableAnnotationEditing: false, enableScripting: false, imageResourcesPath: '',
        });
      })();
      return {
        promise: Promise.all([text.render(), annotations]).then(() => undefined),
        cancel: () => {
          text.cancel();
          textDiv.remove();
          annotationDiv.remove();
        },
      };
    },
    release: () => { page.cleanup(); },
  };
}

function wrapDocument(doc: PDFDocumentProxy, links: object): PdfDocument {
  return {
    pageCount: doc.numPages,
    page: async (pageNumber) => wrapPage(await doc.getPage(pageNumber), links),
  };
}

/** How many bytes pdf.js reads of a PDF at a time, as it needs them: pdf.js's own default. */
const RANGE_CHUNK_SIZE = 64 * 1024;

/**
 * Exactly `length` bytes from `offset` of `source`, read in as many pieces as the reads
 * give. Rejects with ViewerError('damaged') if a read gives nothing before they're all
 * read: the file is shorter than when it was opened (cut short while it was shown).
 */
export async function readExactly(source: FileSource, offset: number, length: number): Promise<Uint8Array> {
  const first = await source.read(offset, length);
  if (first.length === length) return first;
  const out = new Uint8Array(length);
  out.set(first.subarray(0, length));
  let filled = first.length;
  while (filled < length) {
    const piece = await source.read(offset + filled, length - filled);
    if (piece.length === 0) throw new ViewerError('damaged');
    out.set(piece.subarray(0, length - filled), filled);
    filled += piece.length;
  }
  return out;
}

/**
 * Hands pdf.js the pieces of the file it asks for, read from `source`. Once aborted (as
 * destroying the document does), pieces still on their way are dropped: pdf.js has let
 * go of what asked for them. A read that fails goes to `onFailure`.
 */
class SourceTransport extends PDFDataRangeTransport {
  #aborted = false;
  readonly #source: FileSource;
  readonly #onFailure: (err: unknown) => void;

  constructor(source: FileSource, initialData: Uint8Array, onFailure: (err: unknown) => void) {
    super(source.size, initialData);
    this.#source = source;
    this.#onFailure = onFailure;
  }

  override requestDataRange(begin: number, end: number): void {
    // pdf.js takes what it's given as the whole range: a short piece would leave it waiting for good.
    readExactly(this.#source, begin, Math.min(end, this.#source.size) - begin).then(
      (chunk) => { if (!this.#aborted) this.onDataRange(begin, chunk); },
      (err: unknown) => { if (!this.#aborted) this.#onFailure(err); },
    );
  }

  override abort(): void {
    this.#aborted = true;
  }
}

/**
 * Opens a PDF read in pieces from `source`: the first `chunkSize` bytes, then only those
 * pdf.js asks for, `chunkSize` at a time, as it reads the pages shown. Rejects with a
 * ViewerError, `password` for a protected file or `damaged` for one pdf.js can't read, or,
 * where a read of the file fails, with that read's own error.
 */
export function openPdf(
  source: FileSource,
  openLink: (url: string) => void = (url) => { tiny().app.shell.open(url); },
  chunkSize = RANGE_CHUNK_SIZE,
): PdfLoading {
  let task: PDFDocumentLoadingTask | null = null;
  let transport: SourceTransport | null = null;
  const letGo = new Error('The PDF was let go before it opened.');
  /** Why the document ended before pdf.js was done with it, which opening it rejects with: let go, or the first failed read. */
  const state: { destroyed: boolean; ended: { reason: unknown } | null } = { destroyed: false, ended: null };
  // pdf.js leaves a document opening pending for good when it's destroyed or its data stops coming, so this ends the wait.
  let stop: (reason: unknown) => void = () => undefined;
  const stopped = new Promise<never>((_, reject) => { stop = reject; });
  stopped.catch(() => undefined);
  const end = (reason: unknown): void => {
    state.ended ??= { reason };
    stop(reason);
  };
  const links = linkService(openLink);

  const promise = (async () => {
    const initialData = await readExactly(source, 0, Math.min(chunkSize, source.size));
    // Destroyed while the first piece was read: nothing was started, so nothing is left to end.
    if (state.destroyed) throw letGo;
    transport = new SourceTransport(source, initialData, (err) => {
      end(err);
      // Ends the document, so a page waiting on the piece fails rather than waiting for good.
      void task?.destroy().catch(() => undefined);
    });
    task = getDocument({
      range: transport,
      rangeChunkSize: chunkSize,
      // Only the pieces the pages shown need are read, never the rest of the file behind them.
      disableAutoFetch: true,
      disableStream: true,
      // pdf.js asks the page for its fonts, character maps and decoders, which BundledData reads from the bundle.
      useWorkerFetch: false,
      BinaryDataFactory: BundledData,
      // Fonts a PDF doesn't embed come from the bundled standard fonts, never the system's or the web's.
      useSystemFonts: false,
      // Pages draw on this thread, into canvases Snip can read.
      disableWorkerRendering: true,
      enableXfa: false,
    });
    try {
      return wrapDocument(await Promise.race([task.promise, stopped]), links);
    } catch (err) {
      throw state.ended ? state.ended.reason : openError(err);
    }
  })();

  return {
    promise,
    destroy: async () => {
      state.destroyed = true;
      end(letGo);
      transport?.abort();
      await task?.destroy();
    },
  };
}
