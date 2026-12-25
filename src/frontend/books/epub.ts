/** Reads EPUB 2 and 3 books: a ZIP of XHTML chapters, with a package file that lists them (spec/requirements/books). */
import type { ZipArchive, ZipEntry } from '../archives/zip';
import { createResourceLoader, MAX_PICTURE_BYTES, type ResourceSource } from '../documents/pictures';
import { decodeText } from '../../shared/text';
import { ViewerError } from '../viewers/types';
import { type Book, type BookPage, type BookTarget, MAX_CHAPTER_BYTES, MAX_TOC_DEPTH, MAX_TOC_ENTRIES, type TocEntry } from './book';
import { byName, makePage, parseMarkup, parseXml } from './markup';

const CONTAINER = 'META-INF/container.xml';
const ENCRYPTION = 'META-INF/encryption.xml';
const SVG_TYPE = 'image/svg+xml';
/** Ways of scrambling an embedded font so it can't be copied out. The text can still be read; those fonts are just not used. */
const FONT_SCRAMBLING = new Set(['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC']);

interface Item {
  path: string;
  type: string;
  properties: string[];
}

/** Whether a file in a ZIP makes it an EPUB. */
export const isEpub = (zip: ZipArchive): boolean => zip.entries.some(({ name }) => name === CONTAINER || /\.opf$/i.test(name));

/**
 * Finds files by path. An archive can hold two at one path: they are one file if they are the same, and
 * otherwise nothing says which the book means, so neither is used. Some books name their files in another
 * case than the archive does, so that is looked past where it leaves no doubt.
 */
function filesByPath(entries: readonly ZipEntry[]): (path: string) => ZipEntry | null {
  const exact = new Map<string, ZipEntry | null>();
  const loose = new Map<string, ZipEntry | null>();
  const add = (files: Map<string, ZipEntry | null>, key: string, entry: ZipEntry): void => {
    const before = files.get(key);
    if (before === undefined) files.set(key, entry);
    else if (before?.crc !== entry.crc || before.size !== entry.size) files.set(key, null);
  };
  for (const entry of entries) {
    add(exact, entry.name, entry);
    add(loose, entry.name.toLowerCase(), entry);
  }
  return (path) => {
    const found = exact.get(path);
    return found === undefined ? loose.get(path.toLowerCase()) ?? null : found;
  };
}

const words = (text: string | null): string[] => text?.split(/\s+/).filter(Boolean) ?? [];

/**
 * The path in the archive that `ref` names from the file at `from`, and its fragment. Null for a reference with
 * a scheme, a bad escape, or one that climbs out of the archive. A bare fragment names `from` itself.
 */
export function resolveInArchive(from: string, ref: string): { path: string; fragment: string | null } | null {
  if (/^\s*[a-z][a-z0-9+.-]*:/i.test(ref)) return null;
  const [address = '', ...rest] = ref.trim().split('#');
  let path: string;
  let fragment: string | null;
  try {
    path = decodeURIComponent(address.split('?')[0] ?? '');
    fragment = rest.length ? decodeURIComponent(rest.join('#')) || null : null;
  } catch {
    return null;
  }
  if (path === '') return { path: from, fragment };
  const names = path.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const name of path.split('/')) {
    if (name === '' || name === '.') continue;
    if (name !== '..') names.push(name);
    else if (names.pop() === undefined) return null;
  }
  return { path: names.join('/'), fragment };
}

/** The size a page says it was laid out for: its viewport, or its SVG's. */
function laidOutSize(doc: Document): BookPage['size'] {
  const viewport = doc.querySelector('meta[name="viewport"]')?.getAttribute('content') ?? '';
  let width = Number(/\bwidth\s*=\s*([\d.]+)/i.exec(viewport)?.[1]);
  let height = Number(/\bheight\s*=\s*([\d.]+)/i.exec(viewport)?.[1]);
  if (!(width > 0 && height > 0)) [, , width = 0, height = 0] = (doc.querySelector('svg')?.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
  return width > 0 && height > 0 && width <= 20_000 && height <= 20_000 ? { width, height } : null;
}

/** Opens the EPUB in `zip`. Rejects with a ViewerError. */
export async function openEpub(zip: ZipArchive): Promise<Book> {
  const damaged = (): ViewerError => new ViewerError('damaged');
  const fileAt = filesByPath(zip.entries);
  /** A file's path as the archive spells it, or null if it isn't there. */
  const nameOf = (path: string): string | null => fileAt(path)?.name ?? null;
  const readText = async (path: string): Promise<string> => {
    const file = fileAt(path);
    if (!file) throw damaged();
    const text = decodeText(await zip.read(file, MAX_CHAPTER_BYTES));
    if (text === null) throw damaged();
    return text;
  };
  const readXml = async (path: string): Promise<Document> => {
    const doc = parseXml(await readText(path));
    if (!doc) throw damaged();
    return doc;
  };

  if (zip.entries.some(({ name }) => name === ENCRYPTION)) {
    const methods = byName(await readXml(ENCRYPTION), 'EncryptionMethod').map((method) => method.getAttribute('Algorithm') ?? '');
    if (methods.some((method) => !FONT_SCRAMBLING.has(method))) throw new ViewerError('protected');
  }

  const container = nameOf(CONTAINER) === null ? null : await readXml(CONTAINER);
  const packagePath = byName(container ?? document.implementation.createDocument(null, null), 'rootfile')[0]?.getAttribute('full-path')
    ?? zip.entries.find(({ name }) => /\.opf$/i.test(name))?.name;
  if (!packagePath) throw damaged();
  const opf = await readXml(packagePath);

  const items = new Map<string, Item>();
  for (const item of byName(opf, 'item')) {
    const target = resolveInArchive(packagePath, item.getAttribute('href') ?? '');
    const name = target && nameOf(target.path);
    if (name) items.set(item.getAttribute('id') ?? '', { path: name, type: item.getAttribute('media-type') ?? '', properties: words(item.getAttribute('properties')) });
  }
  const types = new Map([...items.values()].map(({ path, type }) => [path, type]));

  const allLaidOut = byName(opf, 'meta').some((meta) => (meta.getAttribute('property') === 'rendition:layout' && meta.textContent.trim() === 'pre-paginated')
    || (meta.getAttribute('name') === 'fixed-layout' && meta.getAttribute('content') === 'true'));
  const spine = byName(opf, 'itemref').flatMap((ref) => {
    const item = items.get(ref.getAttribute('idref') ?? '');
    const properties = words(ref.getAttribute('properties'));
    const laidOut = properties.includes('rendition:layout-pre-paginated') || (allLaidOut && !properties.includes('rendition:layout-reflowable'));
    return item ? [{ ...item, laidOut }] : [];
  });
  if (spine.length === 0) throw damaged();
  const sectionOf = new Map(spine.map(({ path }, i): [string, number] => [path, i]).reverse());

  const targetOf = (from: string, href: string): BookTarget | null => {
    const target = resolveInArchive(from, href);
    const section = target ? sectionOf.get(nameOf(target.path) ?? '') : undefined;
    return target && section !== undefined ? { section, anchor: target.fragment } : null;
  };

  const loaderFor = (path: string, signal: AbortSignal): ReturnType<typeof createResourceLoader> => {
    const source: ResourceSource = {
      resolve(ref) {
        if (/^\s*data:/i.test(ref)) return { kind: 'inline' };
        const target = resolveInArchive(path, ref);
        const name = target && nameOf(target.path);
        return name ? { kind: 'file', path: name, type: types.get(name)?.startsWith('image/') ? types.get(name) : undefined } : null;
      },
      open(name) {
        const file = fileAt(name);
        return Promise.resolve(file && { size: file.size, read: () => zip.read(file, MAX_PICTURE_BYTES) });
      },
    };
    return createResourceLoader(source, signal);
  };

  // A book whose contents can't be read is still a book.
  const toc = await readContents().catch(() => []);

  /** The contents: EPUB 3's navigation page, or else EPUB 2's NCX. */
  async function readContents(): Promise<TocEntry[]> {
    const entries: TocEntry[] = [];
    const add = (from: string, label: string, href: string | null, depth: number): void => {
      if (entries.length >= MAX_TOC_ENTRIES || !label) return;
      const target = href === null ? null : targetOf(from, href);
      entries.push({ label, depth, section: () => Promise.resolve(target?.section ?? null), open: () => Promise.resolve(target) });
    };
    const labelOf = (element: Element | undefined): string => element?.textContent.replace(/\s+/g, ' ').trim() ?? '';
    const childrenOf = (element: Element, name: string): Element[] => [...element.children].filter((child) => child.localName === name);

    const nav = [...items.values()].find(({ properties }) => properties.includes('nav'));
    if (nav) {
      const lists = byName(parseMarkup(await readText(nav.path)), 'nav');
      const list = lists.find((element) => words(element.getAttribute('epub:type') ?? element.getAttributeNS('http://www.idpf.org/2007/ops', 'type')).includes('toc')) ?? lists[0];
      const walk = (ol: Element, depth: number): void => {
        for (const li of childrenOf(ol, 'li')) {
          const line = childrenOf(li, 'a')[0] ?? childrenOf(li, 'span')[0];
          add(nav.path, labelOf(line), line?.getAttribute('href') ?? null, depth);
          if (depth < MAX_TOC_DEPTH) for (const inner of childrenOf(li, 'ol')) walk(inner, depth + 1);
        }
      };
      for (const ol of list ? childrenOf(list, 'ol') : []) walk(ol, 0);
      if (entries.length > 0) return entries;
    }
    const ncx = items.get(byName(opf, 'spine')[0]?.getAttribute('toc') ?? '') ?? [...items.values()].find(({ type }) => type === 'application/x-dtbncx+xml');
    if (ncx) {
      const walk = (parent: Element, depth: number): void => {
        for (const point of childrenOf(parent, 'navPoint')) {
          add(ncx.path, labelOf(childrenOf(point, 'navLabel')[0]), childrenOf(point, 'content')[0]?.getAttribute('src') ?? null, depth);
          if (depth < MAX_TOC_DEPTH) walk(point, depth + 1);
        }
      };
      for (const map of byName(await readXml(ncx.path), 'navMap')) walk(map, 0);
    }
    return entries;
  }

  return {
    title: byName(opf, 'title')[0]?.textContent.trim() ?? '',
    sectionCount: spine.length,
    toc,
    async page(section, signal) {
      const item = spine[section];
      if (!item) throw damaged();
      const doc = item.type === SVG_TYPE ? drawingDocument(await readText(item.path))
        : item.type.startsWith('image/') ? pictureDocument(item.path)
          : parseMarkup(await readText(item.path));
      signal.throwIfAborted();
      return makePage(doc, loaderFor(item.path, signal), item.laidOut ? laidOutSize(doc) : null);
    },
    follow: (section, href) => Promise.resolve(targetOf(spine[section]?.path ?? '', href)),
  };
}

/** A page for a chapter that is itself a picture. */
function pictureDocument(path: string): Document {
  const doc = document.implementation.createHTMLDocument('');
  const img = doc.createElement('img');
  img.setAttribute('src', encodeURIComponent(path.slice(path.lastIndexOf('/') + 1)));
  doc.body.append(img);
  return doc;
}

/** A page for a chapter that is itself a drawing, whose pictures are looked for from where it is. */
function drawingDocument(text: string): Document {
  const svg = parseXml(text)?.documentElement;
  if (svg?.localName !== 'svg') throw new ViewerError('damaged');
  const doc = document.implementation.createHTMLDocument('');
  doc.body.append(doc.importNode(svg, true));
  return doc;
}
