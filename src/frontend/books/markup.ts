/** Turns a section of a book into a page the viewer can show: read, marked with where its links lead, cleaned and made local. */
import { bindLinks, bindPictures, webLink } from '../documents/bind';
import { localStyles, readHtml } from '../documents/html';
import type { PictureLoader } from '../documents/pictures';
import type { BookPage } from './book';

/** An element's name for a link to lead to. Its own id may not survive the cleaning, which drops names a page could abuse. */
export const ANCHOR = 'data-prysmix-id';
/** Where a link inside the book leads, as the book wrote it. */
export const INTERNAL_LINK = 'data-prysmix-href';

const XHTML = 'http://www.w3.org/1999/xhtml';
const SVG = 'http://www.w3.org/2000/svg';
const XLINK = 'http://www.w3.org/1999/xlink';

const XML_ENTITIES = new Set(['amp', 'lt', 'gt', 'quot', 'apos']);
/** Elements that HTML itself writes with no end tag. */
const VOID_ELEMENTS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
/** An element written `<x/>`, which HTML would take for its start alone. */
const SELF_CLOSED = /<([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'"<>])*?)\/>/gi;

/** HTML's named characters (`&nbsp;`), which XML has not got, as themselves. */
function withoutNamedEntities(markup: string): string {
  const inert = document.implementation.createHTMLDocument('').createElement('p');
  const seen = new Map<string, string>();
  return markup.replace(/&([a-z][a-z0-9]{1,30});/gi, (whole, name: string) => {
    if (XML_ENTITIES.has(name)) return whole;
    let char = seen.get(name);
    if (char === undefined) {
      inert.innerHTML = whole;
      char = inert.textContent;
      // Never markup: an entity for `<` or `&` under another name stays one.
      if (/[<&]/.test(char)) char = whole;
      seen.set(name, char);
    }
    return char;
  });
}

/**
 * A section's markup as a document that loads and runs nothing. Books are XHTML, which is read as
 * XML so that an empty `<title/>` or `<a/>` ends where it says; one that isn't well formed is read as HTML.
 */
export function parseMarkup(markup: string): Document {
  const parser = new DOMParser();
  const xml = parser.parseFromString(withoutNamedEntities(markup), 'application/xhtml+xml');
  if (xml.documentElement.localName === 'html' && xml.documentElement.namespaceURI === XHTML && !xml.querySelector('parsererror')) return xml;
  return parser.parseFromString(
    markup.replace(SELF_CLOSED, (whole, name: string, rest: string) => (VOID_ELEMENTS.has(name.toLowerCase()) ? whole : `<${name}${rest}></${name}>`)),
    'text/html',
  );
}

/** An XML file of a book (its package, its contents), or null if it isn't well formed. */
export function parseXml(text: string): Document | null {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  return doc.getElementsByTagName('parsererror').length > 0 ? null : doc;
}

/** The elements called `name` under `root`, whatever namespace a book put them in. */
export const byName = (root: Document | Element, name: string): Element[] => [...root.getElementsByTagNameNS('*', name)];

/** The name a link may lead to `element` by: its id, or the older `name`, or a Kindle book's `aid`. */
export const anchorOf = (element: Element): string | null => element.getAttribute('id') ?? element.getAttribute('name') ?? element.getAttribute('aid');

/** What an SVG's `<image>` shows. */
export const imageHref = (image: Element): string | null => image.getAttribute('href') ?? image.getAttributeNS(XLINK, 'href') ?? image.getAttribute('xlink:href');

/** What a drawing that only frames a picture may have besides it. */
const FRAME_ELEMENTS = new Set(['svg', 'g', 'image', 'title', 'desc', 'metadata']);
/** What would make its picture look other than it is. */
const PICTURE_CHANGES = ['transform', 'clip-path', 'mask', 'filter', 'opacity', 'style', 'class'];

/**
 * What the one picture is that a drawing shows and nothing else, as most covers are drawn; null for any
 * other drawing: one with more pictures, with words or shapes, or that turns or cuts its picture.
 */
function framedPicture(svg: Element): string | null {
  const inside = [...svg.querySelectorAll('*')];
  const images = inside.filter(({ localName }) => localName === 'image');
  const [image] = images;
  if (!image || images.length > 1 || inside.some(({ localName }) => !FRAME_ELEMENTS.has(localName))) return null;
  if (inside.some((element) => PICTURE_CHANGES.some((name) => element.hasAttribute(name)))) return null;
  return imageHref(image);
}

/** The attributes a drawing's picture keeps from it: what styles it, its size in the page, and what a link may lead to. */
const KEPT_FROM_DRAWING = ['id', 'class', 'style', 'width', 'height'];

/**
 * Makes the page's drawings pictures, as the cleaning drops SVG. One that only frames a picture becomes that
 * picture. Any other becomes a picture of itself, in which nothing can run or load, so the pictures in it are
 * written into it. What it gives is the URL of each of those, by the name the page has for it until it's clean.
 */
async function drawingsToPictures(doc: Document, loader: PictureLoader): Promise<Map<string, string>> {
  const drawn = new Map<string, string>();
  for (const svg of doc.querySelectorAll('svg')) {
    // One inside another is part of it.
    if (svg.parentElement?.closest('svg')) continue;
    const img = doc.createElementNS(XHTML, 'img');
    const framed = framedPicture(svg);
    if (framed !== null) {
      img.setAttribute('src', framed);
    } else {
      for (const image of [...svg.getElementsByTagNameNS('*', 'image')]) {
        const href = imageHref(image);
        const picture = href === null ? null : await loader.loadInline(href);
        for (const name of ['href', 'xlink:href']) image.removeAttribute(name);
        image.removeAttributeNS(XLINK, 'href');
        if (picture !== null) image.setAttribute('href', picture);
      }
      for (const name of KEPT_FROM_DRAWING) {
        const value = svg.getAttribute(name);
        if (value !== null) img.setAttribute(name, value);
      }
      // HTML's parser gives an inline SVG its namespace, but its attributes need not say so to be read alone.
      if (!svg.hasAttribute('xmlns') && svg.namespaceURI !== SVG) svg.setAttribute('xmlns', SVG);
      const name = `prysmix-drawing-${String(drawn.size)}`;
      drawn.set(name, loader.addDrawing(new XMLSerializer().serializeToString(svg)));
      img.setAttribute('src', name);
    }
    img.setAttribute('alt', svg.getAttribute('aria-label') ?? svg.querySelector('title')?.textContent ?? '');
    svg.replaceWith(img);
  }
  return drawn;
}

/** Marks each element a link may lead to, and each link that leads into the book: any that isn't a web address. */
function markLinks(doc: Document): void {
  for (const element of doc.querySelectorAll('[id], [name], [aid]')) element.setAttribute(ANCHOR, anchorOf(element) ?? '');
  for (const link of doc.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href');
    if (href !== null && webLink(href) === null) link.setAttribute(INTERNAL_LINK, href);
  }
}

/** The document as HTML text: XHTML's empty elements get end tags, so reading it back as HTML gives the same page. */
function toHtml(doc: Document): string {
  const html = document.implementation.createHTMLDocument('');
  html.replaceChild(html.adoptNode(doc.documentElement), html.documentElement);
  return html.documentElement.outerHTML;
}

/**
 * A section as a page to show. It goes through the HTML preview's own cleaning (documents/clean.ts),
 * and its pictures, fonts and style sheets come from `loader`, which reads only from the book.
 */
export async function makePage(doc: Document, loader: PictureLoader, size: BookPage['size'] = null): Promise<BookPage> {
  try {
    const drawn = await drawingsToPictures(doc, loader);
    markLinks(doc);
    const page = readHtml(toHtml(doc), { mathMl: true });
    bindLinks(page.root);
    // The cleaning takes a link's address if it isn't one a page may have. These get a stand-in, so that they
    // look and tab like links; the viewer goes by the mark, and nothing ever navigates (documents/bind.ts).
    for (const link of page.root.querySelectorAll(`a[${INTERNAL_LINK}]`)) link.setAttribute('href', '#');
    const pictureFor = (ref: string): Promise<string | null> => Promise.resolve(drawn.get(ref) ?? loader.load(ref));
    const [styles] = await Promise.all([localStyles(page, loader), bindPictures(page.root, pictureFor)]);
    return { root: page.root, styles, size, release: () => { loader.release(); } };
  } catch (err) {
    loader.release();
    throw err;
  }
}
