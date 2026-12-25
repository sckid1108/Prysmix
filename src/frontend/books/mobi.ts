/** Reads Kindle books without copy protection: MOBI 6 (.mobi, .azw) and KF8 (.azw3, and most later .mobi). foliate-js does the unpacking. */
import { createResourceLoader, MAX_PICTURE_BYTES, MAX_PICTURES_BYTES, MAX_STYLESHEET_BYTES, type ResourceSource } from '../documents/pictures';
import { ViewerError } from '../viewers/types';
import { type Book, type BookPage, type BookTarget, MAX_CHAPTER_BYTES, MAX_TOC_DEPTH, MAX_TOC_ENTRIES, type TocEntry } from './book';
import { anchorOf, imageHref, makePage, parseMarkup, parseXml } from './markup';
import { type FoliateBook, type FoliateTarget, type FoliateTocItem, MOBI } from './vendor/foliate-mobi';

/** The most bytes a Kindle book may have: it is read whole. */
export const MAX_MOBI_BYTES = 512 * 1024 * 1024;

/** Whether a file's first bytes are a Kindle book's. */
export const looksLikeMobi = (bytes: Uint8Array): boolean => new TextDecoder('windows-1252').decode(bytes.subarray(60, 68)) === 'BOOKMOBI';

/** The PalmDOC header's encryption field, in the file's first record: 0 is none, 1 and 2 are Mobipocket's and Kindle's DRM. */
function isEncrypted(bytes: Uint8Array): boolean {
  const view = viewOf(bytes);
  const record = view.getUint32(RECORD_LIST);
  return record + 14 <= bytes.length && view.getUint16(record + 12) !== 0;
}

const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
/** Where a Palm database's list of records starts, eight bytes for each, and their count just before it. */
const RECORD_LIST = 78;

/** Whether the file has all the records it lists: one cut off opens, and then shows a book with its end missing. */
function isWhole(bytes: Uint8Array): boolean {
  if (bytes.length < RECORD_LIST + 8) return false;
  const last = RECORD_LIST + (viewOf(bytes).getUint16(RECORD_LIST - 2) - 1) * 8;
  return last >= RECORD_LIST && last + 8 <= bytes.length && viewOf(bytes).getUint32(last) < bytes.length;
}

/** Inflates a book's embedded font, to at most the size a picture may have. */
async function unzlib(data: Uint8Array): Promise<Uint8Array> {
  const stream = new DecompressionStream('deflate');
  const writer = stream.writable.getWriter();
  writer.write(data as Uint8Array<ArrayBuffer>).catch(() => undefined);
  writer.close().catch(() => undefined);
  const reader = stream.readable.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_PICTURE_BYTES) throw new Error('The font is too large.');
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** What a picture or font is, from its first bytes: a Kindle book doesn't always say. */
function typeOfBytes(bytes: Uint8Array): string {
  const head = new TextDecoder('windows-1252').decode(bytes.subarray(0, 12));
  if (head.startsWith('\u00ff\u00d8\u00ff')) return 'image/jpeg';
  if (head.startsWith('\u2030PNG')) return 'image/png';
  if (head.startsWith('GIF8')) return 'image/gif';
  if (head.startsWith('BM')) return 'image/bmp';
  if (head.startsWith('RIFF') && head.endsWith('WEBP')) return 'image/webp';
  if (head.startsWith('OTTO')) return 'font/otf';
  if (head.startsWith('\u0000\u0001\u0000\u0000')) return 'font/ttf';
  if (head.startsWith('wOF2')) return 'font/woff2';
  if (head.startsWith('wOFF')) return 'font/woff';
  return '';
}

/** A KF8 reference to a part of the book: a file of its own (`embed`), or one of its text's (`flow`), by a number in base 32. */
const KINDLE_REFERENCE = /^\s*kindle:(flow|embed):([0-9a-v]+)(?:\?mime=([\w/+.-]+))?/i;
/** A MOBI 6 picture, as `mobiPictures` writes its number. */
const RECORD_REFERENCE = /^record:(\d+)$/;
/** A link inside either kind of book. */
const KINDLE_LINK = /^\s*(?:filepos:\d+|kindle:pos:fid:[0-9a-v]+:off:[0-9a-v]+)/i;

/** Opens a Kindle book from its whole file. Rejects with a ViewerError. */
export async function openMobi(bytes: Uint8Array): Promise<Book> {
  const damaged = (): ViewerError => new ViewerError('damaged');
  if (!isWhole(bytes)) throw damaged();
  if (isEncrypted(bytes)) throw new ViewerError('protected');
  let book: FoliateBook;
  try {
    const file = { slice: (start: number, end?: number) => ({ arrayBuffer: () => Promise.resolve(bytes.slice(start, end).buffer) }) };
    book = await new MOBI({ unzlib }).open(file);
  } catch {
    throw damaged();
  }
  // KF8 is XHTML, which isn't always well formed.
  book.parser = { parseFromString: (markup, type) => (type === 'application/xhtml+xml' ? parseMarkup(markup) : new DOMParser().parseFromString(markup, type)) };
  // A section with no text can't be shown or linked to.
  const shown = book.sections.flatMap(({ createDocument, size = 0 }, index) => (createDocument ? [{ index, createDocument, size }] : []));
  if (shown.length === 0) throw damaged();

  const layout = book.rendition?.layout === 'pre-paginated' ? book.rendition.viewport : undefined;
  const laidOut: BookPage['size'] = layout && Number(layout.width) > 0 && Number(layout.height) > 0 ? { width: Number(layout.width), height: Number(layout.height) } : null;

  const readDocument = async (section: number): Promise<Document> => {
    const entry = shown[section];
    if (!entry) throw damaged();
    if (entry.size > MAX_CHAPTER_BYTES) throw new ViewerError('too-large');
    return entry.createDocument().catch(() => { throw damaged(); });
  };

  /** What a reference names, whichever way it is written: `embed` or `flow`, with its number. Null for any other. */
  const partOf = (ref: string): { kind: 'embed' | 'flow'; index: number } | null => {
    const [, record] = RECORD_REFERENCE.exec(ref) ?? [];
    if (record !== undefined) return { kind: 'embed', index: Number(record) };
    const [, kind, id = ''] = KINDLE_REFERENCE.exec(ref) ?? [];
    return kind ? { kind: kind.toLowerCase() === 'flow' ? 'flow' : 'embed', index: parseInt(id, 32) } : null;
  };

  /** The bytes of a part, read when it is first asked for: its size isn't known before. */
  const read = async ({ kind, index }: { kind: 'embed' | 'flow'; index: number }): Promise<Uint8Array> => {
    const data = kind === 'flow' ? await book.loadFlow?.(index) : await book.mobi.loadResource(index - 1);
    if (!data) throw damaged();
    return new Uint8Array(data);
  };

  /** MOBI 6 names its pictures by record, and its links by place in the text, in attributes of its own. */
  const standardAttributes = (doc: Document): void => {
    for (const img of doc.querySelectorAll('img[recindex]')) img.setAttribute('src', `record:${String(Number(img.getAttribute('recindex')))}`);
    for (const link of doc.querySelectorAll('a[filepos]')) link.setAttribute('href', `filepos:${link.getAttribute('filepos') ?? ''}`);
  };

  /**
   * A loader for the pictures, fonts and style sheets `doc` refers to, each read ahead, as only its bytes say its
   * type. The page's own references become plain names, as the cleaning drops any address with a scheme of its own.
   */
  const loaderFor = async (doc: Document, signal: AbortSignal): Promise<ReturnType<typeof createResourceLoader>> => {
    /** Each part by its kind and number, however often and however it is named: null if it can't be used. */
    const opened = new Map<string, { bytes: Uint8Array; type: string } | null>();
    let left = MAX_PICTURES_BYTES;
    const keyOf = (ref: string): string => {
      const part = partOf(ref);
      return part ? `${part.kind}:${String(part.index)}` : '';
    };
    const prepare = async (ref: string): Promise<{ bytes: Uint8Array; type: string } | null> => {
      const part = partOf(ref);
      const key = keyOf(ref);
      const known = opened.get(key);
      if (!part || known !== undefined || left <= 0) return known ?? null;
      const bytes = await read(part).catch(() => null);
      signal.throwIfAborted();
      const mime = KINDLE_REFERENCE.exec(ref)?.[3]?.toLowerCase();
      // Of the text's own parts, which are its style sheets and drawings, only the reference says which it is.
      const type = part.kind === 'flow' && (mime === 'text/css' || mime === 'image/svg+xml') ? mime : bytes ? typeOfBytes(bytes) : '';
      // The loader has the same limits, but by then all of them would be held.
      const kept = bytes && bytes.length <= Math.min(left, type === 'text/css' ? MAX_STYLESHEET_BYTES : MAX_PICTURE_BYTES) ? { bytes, type } : null;
      left -= kept?.bytes.length ?? 0;
      opened.set(key, kept);
      return kept;
    };
    const names = new Map<string, string>();
    const nameOf = async (ref: string): Promise<string> => {
      if (!await prepare(ref)) return ref;
      const name = `part-${String(names.size)}`;
      names.set(name, ref);
      return name;
    };
    for (const img of doc.querySelectorAll('img[src]')) {
      const ref = img.getAttribute('src') ?? '';
      const part = await prepare(ref);
      const svg = part?.type === 'image/svg+xml' ? parseXml(new TextDecoder().decode(part.bytes))?.documentElement : null;
      if (svg?.localName !== 'svg') {
        img.setAttribute('src', await nameOf(ref));
        continue;
      }
      // A drawing goes into the page itself, where makePage finds the pictures in it.
      const drawing = doc.importNode(svg, true);
      const alt = img.getAttribute('alt');
      if (alt !== null) drawing.setAttribute('aria-label', alt);
      for (const name of ['id', 'class', 'style']) {
        const value = img.getAttribute(name);
        if (value !== null) drawing.setAttribute(name, value);
      }
      img.replaceWith(drawing);
    }
    for (const image of doc.querySelectorAll('svg image')) {
      const ref = imageHref(image);
      if (ref !== null) image.setAttribute('href', await nameOf(ref));
    }
    const css = [...doc.querySelectorAll('style')].map((style) => style.textContent);
    for (const link of doc.querySelectorAll('link[href]')) {
      const ref = link.getAttribute('href') ?? '';
      const sheet = await prepare(ref);
      if (sheet) css.push(new TextDecoder().decode(sheet.bytes));
      link.setAttribute('href', await nameOf(ref));
    }
    for (const sheet of css) for (const [ref] of sheet.matchAll(/kindle:(?:flow|embed):[0-9a-v]+(?:\?mime=[\w/+.-]+)?/gi)) await prepare(ref);
    const source: ResourceSource = {
      resolve(ref) {
        if (/^\s*data:/i.test(ref)) return { kind: 'inline' };
        // A page's own name for it, or the book's, as its style sheets have.
        const path = keyOf(names.get(ref) ?? ref);
        const type = opened.get(path)?.type;
        return type ? { kind: 'file', path, type } : null;
      },
      open: (path) => {
        const found = opened.get(path);
        return Promise.resolve(found ? { size: found.bytes.length, read: () => Promise.resolve(found.bytes) } : null);
      },
    };
    return createResourceLoader(source, signal);
  };

  /** The section a link leads to, and how to find its place in that section. */
  const resolve = async (href: string): Promise<{ section: number; target: FoliateTarget } | null> => {
    if (!KINDLE_LINK.test(href)) return null;
    try {
      const target = await book.resolveHref(href);
      const section = shown.findIndex(({ index }) => index === target?.index);
      return target && section >= 0 ? { section, target } : null;
    } catch {
      return null;
    }
  };

  /** The section places were last looked for in, as the lines of a book's contents often lead to one. */
  let looked: { section: number; doc: Promise<Document> } | null = null;

  const follow = async (href: string): Promise<BookTarget | null> => {
    const found = await resolve(href);
    if (!found) return null;
    const { section, target } = found;
    if (looked?.section !== section) looked = { section, doc: readDocument(section) };
    const element = await looked.doc.then((doc) => target.anchor(doc)).catch(() => null);
    return { section, anchor: element && anchorOf(element) };
  };

  const toc: TocEntry[] = [];
  const addToc = (entries: readonly FoliateTocItem[], depth: number): void => {
    for (const { label, href, subitems } of entries) {
      if (toc.length >= MAX_TOC_ENTRIES) return;
      if (label.trim()) toc.push({ label: label.trim(), depth, section: async () => (await resolve(href))?.section ?? null, open: () => follow(href) });
      if (subitems && depth < MAX_TOC_DEPTH) addToc(subitems, depth + 1);
    }
  };
  addToc(book.toc ?? [], 0);

  return {
    title: book.metadata?.title ?? '',
    sectionCount: shown.length,
    toc,
    async page(section, signal) {
      const doc = await readDocument(section);
      signal.throwIfAborted();
      standardAttributes(doc);
      return makePage(doc, await loaderFor(doc, signal), laidOut);
    },
    follow: (_section, href) => follow(href),
  };
}
