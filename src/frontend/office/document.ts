/**
 * Reads word-processor files into a page for the locked-down frame (documents/frame.ts): Word's (.docx and its siblings)
 * with docx-preview, Rich Text with Prysmix's own reader, and OpenDocument with odf-kit. Nothing in one runs: the page is
 * made in a document of its own that loads nothing, and what could run or fetch is taken out before it is shown.
 */
import type { FileSource } from '../../shared/bridge';
import { ANCHOR, INTERNAL_LINK } from '../books/markup';
import { bindLinks, bindPictures } from '../documents/bind';
import { cleanPage } from '../documents/clean';
import { type ErrorCause, ViewerError } from '../viewers/types';
import { readOfficeFile } from './file';
import { looksLikeRtf, type RtfDocument } from './rtf';
import type { FromRtf } from './rtf.worker';

export interface OfficeDocument {
  /** The page, as an `<html>` element, and its style. */
  root: Element;
  styles: string[];
  /** How wide its page is, in CSS pixels, with the space around it. */
  width: number;
  /** Lets go of its pictures and fonts. */
  release(): void;
}

/** The space around a page, in CSS pixels. */
const AROUND = 16;
/** What the pages lie on, and how one looks. */
const SHEET = `
html { background: #e5ebed; overflow-y: scroll; }
body { margin: 0; padding: ${String(AROUND)}px; box-sizing: border-box; }
table { border-collapse: collapse; }
img { max-width: none; }
a { color: #00685f; }`;
/** A page of our own making, for a format whose reader gives the text alone. */
const paper = (page: { width: number; top: number; right: number; bottom: number; left: number }): string => `
.paper { box-sizing: border-box; width: ${String(page.width)}px; margin: 0 auto; padding: ${String(page.top)}px ${String(page.right)}px ${String(page.bottom)}px ${String(page.left)}px; background: #fff; color: #000; box-shadow: 0 1px 4px #0004; font: 12pt/1.2 "Times New Roman", serif; }
.paper p { white-space: pre-wrap; tab-size: 48px; }
.paper td { vertical-align: top; padding: 1px 7px; }
.paper hr { margin: 24px 0; border: 0; border-top: 1px dashed #4d5e63; }
.paper .note { font-size: 10pt; display: flex; gap: 4px; }`;

/** The pictures every WebView shows. */
const SHOWN_PICTURE = /^image\/(?:png|apng|jpe?g|gif|bmp|webp|svg\+xml|avif|x-icon|vnd\.microsoft\.icon)$/i;
/** The kind of a picture that is written into its own address (`data:`), or null for any other address. */
const dataKind = (ref: string): string | null => /^data:([^;,]+)/i.exec(ref)?.[1] ?? null;
/** What could run, load or take input, were it ever to be shown. None of the readers makes any but `iframe`. */
const FORBIDDEN = 'script, iframe, frame, object, embed, link, meta, base, form, input, button, select, textarea, audio, video, source, track, portal';

/** An empty page in a document that loads nothing and runs nothing. */
function emptyPage(): { doc: Document; root: Element; body: HTMLElement } {
  const doc = document.implementation.createHTMLDocument('');
  return { doc, root: doc.documentElement, body: doc.body };
}

/** Points links within the document at their places in it, and leaves web links alone to open in the browser. Any other goes. */
function settleLinks(root: Element): void {
  for (const place of root.querySelectorAll('[id], a[name]')) {
    place.setAttribute(ANCHOR, place.getAttribute('id') ?? place.getAttribute('name') ?? '');
  }
  for (const link of root.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href') ?? '';
    if (href.length > 1 && href.startsWith('#')) link.setAttribute(INTERNAL_LINK, href.slice(1));
  }
  bindLinks(root);
}

/** What docx-preview builds a page of: an element, or text. */
type Part = { ns?: string; tagName: string; className?: string; style?: Record<string, string> | string; children?: (Part | Node | string)[] } | Node | string;

/** docx-preview's own way of making elements, in `doc` instead of the app's page: there, a picture would load before it is looked at. */
function maker(doc: Document): (part: Part) => Node {
  const make = (part: Part): Node => {
    if (typeof part === 'string') return doc.createTextNode(part);
    if ('nodeType' in part) return part;
    const { ns, tagName, className, style, children, ...properties } = part;
    const into = tagName === '#fragment' ? doc.createDocumentFragment() : tagName === '#comment' ? doc.createComment('') : ns ? doc.createElementNS(ns, tagName) : doc.createElement(tagName);
    if ('setAttribute' in into) {
      if (className) into.setAttribute('class', className);
      if (typeof style === 'string') into.setAttribute('style', style);
      else if (style) Object.assign((into as HTMLElement).style, style);
      for (const [key, value] of Object.entries(properties)) {
        if (value !== undefined && !/^on/i.test(key)) (into as unknown as Record<string, unknown>)[key] = value;
      }
    }
    if (tagName !== '#comment') for (const child of children ?? []) into.appendChild(make(child));
    return into;
  };
  return make;
}

/** Word's own bullets are signs of the Symbol and Wingdings fonts, which only Windows has. */
const plainBullets = (css: string): string => css.replace(/[\uf0b7\uf06c]/g, '•').replace(/\uf0a7/g, '▪').replace(/\uf0d8/g, '➢').replace(/\uf0fc/g, '✓').replace(/[\uf000-\uf0ff]/g, '•');

/** What of docx-preview's own model of a file is used here: how it makes its pictures' URLs, and their kinds. */
interface WordParts {
  blobToURL: (blob: Blob | null, path?: string) => string | null;
  contentTypes?: { partName?: string; extension?: string; contentType: string }[];
}

async function openWord(bytes: Uint8Array): Promise<OfficeDocument> {
  const [{ parseAsync, renderDocument }, { plainWord }] = await Promise.all([import('docx-preview'), import('./word-parts')]);
  const plain = await plainWord(bytes);
  const { doc, root, body } = emptyPage();
  const urls: string[] = [];
  /** The kinds of the document's own pictures, by the URL each got. */
  const kinds = new Map<string, string>();
  const release = (): void => { for (const url of urls) URL.revokeObjectURL(url); };
  const options = {
    h: maker(doc) as never,
    // Where Word last broke a page is as near as this comes to where it would.
    ignoreLastRenderedPageBreak: false,
  };
  const parsed = await parseAsync(plain instanceof Uint8Array ? plain : await plain.generateAsync({ type: 'uint8array', compression: 'STORE' }), options) as WordParts;
  // Its own way keeps no list of the URLs it makes, so they could never be let go of.
  parsed.blobToURL = (blob, path = '') => {
    if (!blob) return null;
    const type = parsed.contentTypes?.find(({ partName, extension }) => partName === path || (extension !== undefined && path.toLowerCase().endsWith(`.${extension.toLowerCase()}`)))?.contentType ?? '';
    const url = URL.createObjectURL(new Blob([blob], { type }));
    urls.push(url);
    kinds.set(url, type);
    return url;
  };
  try {
    const nodes = await renderDocument(parsed, options);
    const styles: string[] = [];
    for (const node of nodes) {
      if (node.nodeName === 'STYLE') styles.push(plainBullets(node.textContent ?? ''));
      else body.append(node);
    }
    if (!body.querySelector('section')) throw new ViewerError('damaged');
    // HTML put into the document as it was, by a program that made it from a web page.
    for (const frame of body.querySelectorAll('iframe')) {
      const inner = cleanPage(frame.srcdoc).querySelector('body');
      const holder = doc.createElement('div');
      for (const child of [...inner?.childNodes ?? []]) holder.append(doc.importNode(child, true));
      frame.replaceWith(holder);
    }
    for (const element of body.querySelectorAll(FORBIDDEN)) element.remove();
    // A web page put in may have pictures of its own written into it. A kind left out is for the WebView to tell.
    await bindPictures(body, (ref) => {
      const kind = kinds.get(ref) ?? dataKind(ref);
      return Promise.resolve(kind !== null && (kind === '' || SHOWN_PICTURE.test(kind)) ? ref : null);
    });
    settleLinks(root);
    const widths = [...body.querySelectorAll<HTMLElement>('section')].map((page) => parseFloat(page.style.width) * (page.style.width.endsWith('pt') ? 96 / 72 : 1)).filter((width) => width > 0);
    styles.push(SHEET, `.docx-wrapper { background: none; padding: 0; } .docx-wrapper > section.docx { box-shadow: 0 1px 4px #0004; margin-bottom: ${String(AROUND)}px; } section.docx foreignObject > * { position: relative; left: 7px; top: 4px; max-width: calc(100% - 14px); } section.docx ellipse + foreignObject > * { left: 15%; top: 15%; max-width: 70%; }`);
    return { root, styles, width: Math.max(0, ...widths.slice(0, 5000)) + 2 * AROUND, release };
  } catch (err) {
    release();
    throw err;
  }
}

/** A page of HTML one of the other two readers made: cleaned as a web page is, with only the pictures `load` gives. */
async function pageOf(html: string, page: Parameters<typeof paper>[0], load: (ref: string) => string | null): Promise<Pick<OfficeDocument, 'root' | 'styles' | 'width'>> {
  const root = cleanPage(`<!doctype html><html><body><div class="paper">${html}</div></body></html>`);
  for (const style of root.querySelectorAll('style, link')) style.remove();
  await bindPictures(root, (ref) => Promise.resolve(load(ref)));
  settleLinks(root);
  return { root, styles: [SHEET, paper(page)], width: page.width + 2 * AROUND };
}

/** Reads Rich Text in a worker of its own, which ends with it, or with `signal`. */
function readRtfAway(bytes: Uint8Array, signal: AbortSignal): Promise<RtfDocument> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./rtf.worker.ts', import.meta.url), { type: 'module' });
    const settle = (): void => {
      signal.removeEventListener('abort', onAbort);
      worker.terminate();
    };
    const onAbort = (): void => { settle(); reject(signal.reason as Error); };
    signal.addEventListener('abort', onAbort, { once: true });
    worker.addEventListener('error', () => { settle(); reject(new ViewerError('damaged')); });
    worker.addEventListener('message', ({ data }: MessageEvent<FromRtf>) => {
      settle();
      if ('document' in data) resolve(data.document);
      else reject(new ViewerError('damaged'));
    });
    worker.postMessage(bytes, [bytes.buffer as ArrayBuffer]);
  });
}

async function openRtf(bytes: Uint8Array, signal: AbortSignal): Promise<OfficeDocument> {
  const { html, pictures, page } = await readRtfAway(bytes, signal);
  const urls = pictures.map(({ type, bytes: picture }) => URL.createObjectURL(new Blob([picture], { type })));
  const release = (): void => { for (const url of urls) URL.revokeObjectURL(url); };
  try {
    return { ...await pageOf(html, page, (ref) => urls[Number(ref)] ?? null), release };
  } catch (err) {
    release();
    throw err;
  }
}

/** A CSS length as OpenDocument writes one, in pixels; `otherwise` for none, or one no page has. */
function pixelsOf(length: string | undefined, otherwise: number): number {
  const [, number = '', unit = ''] = /^([\d.]+)(in|cm|mm|pt|pc|px)$/.exec(length ?? '') ?? [];
  const pixels = parseFloat(number) * ({ in: 96, cm: 96 / 2.54, mm: 96 / 25.4, pt: 96 / 72, pc: 16, px: 1 }[unit] ?? NaN);
  return pixels >= 0 && pixels < 5000 ? Math.round(pixels) : otherwise;
}

async function openOdt(bytes: Uint8Array): Promise<OfficeDocument> {
  const [{ readOdt }, { renderOdtHtml }] = await Promise.all([import('odf-kit/odt/read'), import('odf-kit/odt/to-html')]);
  const { body, pageLayout } = readOdt(bytes);
  const html = renderOdtHtml(body, { fragment: true });
  const page = {
    width: pixelsOf(pageLayout?.width, 794), top: pixelsOf(pageLayout?.marginTop, 76), right: pixelsOf(pageLayout?.marginRight, 76),
    bottom: pixelsOf(pageLayout?.marginBottom, 76), left: pixelsOf(pageLayout?.marginLeft, 76),
  };
  const shown = await pageOf(html, page, (ref) => (SHOWN_PICTURE.test(dataKind(ref) ?? '') ? ref : null));
  return { ...shown, release: () => undefined };
}

/** Opens the document at `path`, by what is in it rather than its name. Rejects with a ViewerError, or `signal`'s reason. */
export async function openOfficeDocument(path: string, signal: AbortSignal, openSource?: (path: string) => Promise<FileSource>): Promise<OfficeDocument> {
  const { bytes, kind } = await readOfficeFile(path, signal, openSource);
  let opened: OfficeDocument;
  try {
    if (kind === 'odf-text') opened = await openOdt(bytes);
    else if (kind === 'word') opened = await openWord(bytes);
    else if (kind === null && looksLikeRtf(bytes)) opened = await openRtf(bytes, signal);
    else throw new ViewerError('damaged');
  } catch (err) {
    signal.throwIfAborted();
    const reason: ErrorCause = err instanceof ViewerError ? err.reason : 'damaged';
    throw new ViewerError(reason);
  }
  if (signal.aborted) opened.release();
  signal.throwIfAborted();
  return opened;
}
