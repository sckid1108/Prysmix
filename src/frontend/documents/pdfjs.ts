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
  type PDFDocumentProxy,
  type PDFPageProxy,
  PixelsPerInch,
  TextLayer,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { tiny } from '../../shared/bridge';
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

/**
 * Opens a PDF from its bytes, which pdf.js takes over. Rejects with a ViewerError:
 * `password` for a protected file, `damaged` for one pdf.js can't read.
 */
export function openPdf(bytes: Uint8Array, openLink: (url: string) => void = (url) => { tiny().app.shell.open(url); }): PdfLoading {
  const task = getDocument({
    data: bytes,
    // pdf.js asks the page for its fonts, character maps and decoders, which BundledData reads from the bundle.
    useWorkerFetch: false,
    BinaryDataFactory: BundledData,
    // Fonts a PDF doesn't embed come from the bundled standard fonts, never the system's or the web's.
    useSystemFonts: false,
    // Pages draw on this thread, into canvases Snip can read.
    disableWorkerRendering: true,
    enableXfa: false,
  });
  const links = linkService(openLink);
  return {
    promise: task.promise.then((doc) => wrapDocument(doc, links), (err: unknown) => { throw openError(err); }),
    destroy: () => task.destroy(),
  };
}
