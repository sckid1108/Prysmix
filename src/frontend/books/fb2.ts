/** Reads FictionBook 2 books (.fb2, and .fbz, which is one zipped): a single XML file, its pictures in it as base64. */
import { decodeBase64 } from '../../shared/bytes';
import { createResourceLoader, type ResourceSource } from '../documents/pictures';
import { ViewerError } from '../viewers/types';
import { type Book, type BookTarget, MAX_CHAPTER_BYTES, MAX_TOC_DEPTH, MAX_TOC_ENTRIES, type TocEntry } from './book';
import { byName, imageHref, makePage, parseXml } from './markup';

/** The most bytes a FictionBook may have: it is one XML file, read whole. */
export const MAX_FB2_BYTES = 100 * 1024 * 1024;

/** FictionBook's text elements that have an HTML one. Any other element shows what is in it. */
const INLINE: Readonly<Record<string, string>> = {
  strong: 'strong', emphasis: 'em', strikethrough: 's', sub: 'sub', sup: 'sup', code: 'code',
  p: 'p', table: 'table', tr: 'tr', td: 'td', th: 'th',
};
/** Its blocks, by what stands for each and the class it gets. */
const BLOCKS: Readonly<Record<string, readonly [tag: string, className: string]>> = {
  epigraph: ['blockquote', 'epigraph'], cite: ['blockquote', 'cite'], annotation: ['div', 'annotation'], poem: ['div', 'poem'],
  stanza: ['p', 'stanza'], v: ['span', 'verse'], 'text-author': ['p', 'text-author'], subtitle: ['p', 'subtitle'], date: ['p', 'date'],
};

const STYLE = [
  'h1, h2, h3, h4, h5, h6 { text-align: center; }', 'h1 p, h2 p, h3 p, h4 p, h5 p, h6 p { margin: 0; }',
  '.epigraph { margin-left: 40%; font-style: italic; }', '.text-author { text-align: right; }', '.subtitle { text-align: center; font-weight: bold; }',
  '.poem { margin-left: 2em; }', '.verse { display: block; }', 'td, th { border: 1px solid #c2ced0; padding: 0.3em 0.6em; }', 'table { border-collapse: collapse; }',
  'img { display: block; margin: 1em auto; }',
].join('\n');

const childrenOf = (element: Element, name: string): Element[] => [...element.children].filter((child) => child.localName === name);
const labelOf = (element: Element): string => (childrenOf(element, 'title')[0]?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The book's text, in the encoding its first line names; without one, it is UTF-8 (or UTF-16 with a byte-order mark). */
function decodeXml(bytes: Uint8Array): string {
  const head = new TextDecoder('windows-1252').decode(bytes.subarray(0, 200));
  const utf16 = (bytes[0] === 0xff && bytes[1] === 0xfe) ? 'utf-16le' : (bytes[0] === 0xfe && bytes[1] === 0xff) ? 'utf-16be' : null;
  const named = /^[^<]*<\?xml[^>]*\bencoding\s*=\s*["']([\w.:-]+)["']/i.exec(head)?.[1];
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(utf16 ?? named ?? 'utf-8');
  } catch {
    decoder = new TextDecoder('utf-8');
  }
  // The text is no longer in the encoding it names, which a parser could take it at its word for.
  return decoder.decode(bytes).replace(/^(\uFEFF?\s*<\?xml[^>]*?)\s+encoding\s*=\s*["'][^"']*["']/i, '$1');
}

/** One page of the book: the elements it shows, in order, and how deep their titles are. */
interface Section {
  elements: Element[];
  isTitlePage?: true;
}

/** The bytes `text` takes in UTF-8. */
function utf8Length(text: string): number {
  let bytes = text.length;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    // Half a pair of surrogates is two bytes of its four.
    if (code > 0x7f) bytes += code > 0x7ff && (code < 0xd800 || code > 0xdfff) ? 2 : 1;
  }
  return bytes;
}

/** Whether these elements, with their markup, take more than MAX_CHAPTER_BYTES in the file. It stops counting there. */
function isTooLarge(elements: readonly Element[]): boolean {
  let bytes = 0;
  for (const element of elements) {
    const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT | NodeFilter.SHOW_CDATA_SECTION);
    for (let node: Node | null = element; node; node = walker.nextNode()) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        // `<name/>`, and for each attribute ` name="value"`.
        bytes += node.nodeName.length + 3;
        for (const { name, value } of (node as Element).attributes) bytes += name.length + utf8Length(value) + 4;
      } else {
        bytes += utf8Length(node.nodeValue ?? '');
      }
      if (bytes > MAX_CHAPTER_BYTES) return true;
    }
  }
  return false;
}

/** Whether a file's first bytes look like a FictionBook. */
export const looksLikeFb2 = (bytes: Uint8Array): boolean =>
  /<FictionBook[\s>]/.test(new TextDecoder(bytes[0] === 0xff ? 'utf-16le' : bytes[0] === 0xfe ? 'utf-16be' : 'windows-1252').decode(bytes));

/** Opens a FictionBook. Throws a ViewerError. */
export function openFb2(bytes: Uint8Array): Book {
  const xml = parseXml(decodeXml(bytes));
  const book = xml?.documentElement;
  if (book?.localName !== 'FictionBook') throw new ViewerError('damaged');

  const pictures = new Map(childrenOf(book, 'binary').map((binary) => [binary.getAttribute('id') ?? '', binary]));
  const info = byName(book, 'title-info')[0];
  const sections: Section[] = [];
  const bodies = childrenOf(book, 'body');
  const cover = info ? [...childrenOf(info, 'coverpage'), ...childrenOf(info, 'annotation')] : [];
  const lead = bodies[0] ? [...bodies[0].children].filter(({ localName }) => localName !== 'section') : [];
  if (cover.length + lead.length > 0) sections.push({ elements: [...cover.slice(0, 1), ...lead, ...cover.slice(1)], isTitlePage: true });
  for (const [i, body] of bodies.entries()) {
    const inner = childrenOf(body, 'section');
    // The main text, a page for each section; the notes and comments after it, a page for each body.
    if (i === 0) sections.push(...inner.map((section) => ({ elements: [section] })));
    else sections.push({ elements: [body] });
  }
  if (sections.length === 0) throw new ViewerError('damaged');

  /** Which page each id is on. */
  const placeOf = new Map<string, number>();
  for (const [i, { elements }] of sections.entries()) {
    for (const element of elements) {
      for (const named of [element, ...element.querySelectorAll('[id]')]) {
        const id = named.getAttribute('id');
        if (id !== null && !placeOf.has(id)) placeOf.set(id, i);
      }
    }
  }

  const toc: TocEntry[] = [];
  /** A contents line for each titled section. One with no id is marked with one of ours, to scroll to. */
  const addToc = (element: Element, section: number, depth: number): void => {
    const label = labelOf(element);
    if (label && toc.length < MAX_TOC_ENTRIES) {
      if (depth > 0 && !element.hasAttribute('id')) element.setAttribute('id', `prysmix-toc-${String(toc.length)}`);
      const target: BookTarget = { section, anchor: depth > 0 ? element.getAttribute('id') : null };
      toc.push({ label, depth, section: () => Promise.resolve(section), open: () => Promise.resolve(target) });
    }
    if (element.localName === 'section' && depth < MAX_TOC_DEPTH) for (const inner of childrenOf(element, 'section')) addToc(inner, section, label ? depth + 1 : depth);
  };
  sections.forEach(({ elements, isTitlePage }, i) => {
    if (!isTitlePage) for (const element of elements) addToc(element, i, 0);
  });

  /** Adds what `from` shows to `to`, as HTML. `level` is how deep its titles are. */
  const convert = (from: Node, to: Element, level: number): void => {
    const doc = to.ownerDocument;
    for (const node of from.childNodes) {
      if (node.nodeType === Node.TEXT_NODE || node.nodeType === Node.CDATA_SECTION_NODE) {
        to.append(node.textContent ?? '');
        continue;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      convertElement(node as Element, to, level, doc);
    }
  };
  const convertElement = (element: Element, to: Element, level: number, doc: Document): void => {
    const name = element.localName;
    const add = (tag: string, className = '', inside = level): void => {
      const made = doc.createElement(tag);
      if (className) made.className = className;
      const id = element.getAttribute('id');
      if (id !== null) made.id = id;
      for (const span of ['colspan', 'rowspan', 'align']) {
        const value = element.getAttribute(span);
        if (value !== null && (tag === 'td' || tag === 'th')) made.setAttribute(span, value);
      }
      convert(element, made, inside);
      to.append(made);
    };
    const inline = INLINE[name];
    const block = BLOCKS[name];
    if (name === 'section' || name === 'body') add('section', '', level + 1);
    else if (name === 'title') add(`h${String(Math.min(6, Math.max(1, level)))}`);
    else if (name === 'empty-line') to.append(doc.createElement('br'));
    else if (name === 'image') {
      const img = doc.createElement('img');
      img.setAttribute('src', imageHref(element) ?? '');
      img.setAttribute('alt', element.getAttribute('alt') ?? element.getAttribute('title') ?? '');
      to.append(img);
    } else if (name === 'a') {
      const link = doc.createElement('a');
      link.setAttribute('href', imageHref(element) ?? '');
      convert(element, link, level);
      // A note's mark sits above the line, as in print.
      to.append(element.getAttribute('type') === 'note' ? raised(doc, link) : link);
    } else if (inline) add(inline);
    else if (block) add(block[0], block[1]);
    else convert(element, to, level);
  };
  const raised = (doc: Document, link: Element): Element => {
    const sup = doc.createElement('sup');
    sup.append(link);
    return sup;
  };

  const source: ResourceSource = {
    resolve(ref) {
      const binary = pictures.get(ref.replace(/^\s*#/, ''));
      return binary ? { kind: 'file', path: binary.getAttribute('id') ?? '', type: (binary.getAttribute('content-type') ?? '').replace('image/jpg', 'image/jpeg').toLowerCase() } : null;
    },
    open(id) {
      const base64 = pictures.get(id)?.textContent.replace(/\s+/g, '') ?? '';
      return Promise.resolve({ size: Math.floor(base64.length * 0.75), read: () => Promise.resolve(decodeBase64(base64)) });
    },
  };

  return {
    title: info ? byName(info, 'book-title')[0]?.textContent.trim() ?? '' : '',
    sectionCount: sections.length,
    toc,
    async page(index, signal) {
      const section = sections[index];
      if (!section) throw new ViewerError('damaged');
      if (isTooLarge(section.elements)) throw new ViewerError('too-large');
      const doc = document.implementation.createHTMLDocument('');
      const style = doc.createElement('style');
      style.textContent = STYLE;
      doc.head.append(style);
      for (const element of section.elements) convertElement(element, doc.body, section.isTitlePage ? 1 : 0, doc);
      signal.throwIfAborted();
      return makePage(doc, createResourceLoader(source, signal));
    },
    follow(_section, href) {
      const id = href.replace(/^\s*#/, '');
      const section = placeOf.get(id);
      return Promise.resolve(section === undefined ? null : { section, anchor: id });
    },
  };
}
