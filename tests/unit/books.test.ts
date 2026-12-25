// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Book, BookPage } from '../../src/frontend/books/book';
import { MAX_CHAPTER_BYTES } from '../../src/frontend/books/book';
import { parseMarkup } from '../../src/frontend/books/markup';
import { openBook } from '../../src/frontend/books/open';
import type { ViewerError } from '../../src/frontend/viewers/types';
import { sourceOf, zip, type ZipPart } from './zip-build';

const never = new AbortController().signal;
const JPEG_START = Uint8Array.of(0xff, 0xd8, 0xff);
const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(`tests/fixtures/books/${name}`));
const openBytes = (bytes: Uint8Array): Promise<Book> => openBook('/b/x', never, () => Promise.resolve(sourceOf(bytes)));
const text = (page: BookPage): string => page.root.querySelector('body')?.textContent.replace(/\s+/g, ' ').trim() ?? '';

async function reason(promise: Promise<unknown>): Promise<string> {
  const err = await promise.then(() => null, (e: unknown) => e);
  expect(err).toMatchObject({ name: 'ViewerError' });
  return (err as ViewerError).reason;
}

/** The blob each object URL stands for: jsdom makes none of its own. */
let blobs: Map<string, Blob>;
beforeEach(() => {
  blobs = new Map();
  URL.createObjectURL = (blob: Blob) => {
    const url = `blob:test/${String(blobs.size + 1)}`;
    blobs.set(url, blob);
    return url;
  };
  URL.revokeObjectURL = (url: string) => { blobs.delete(url); };
  // foliate's KF8 reader escapes attribute values with it.
  vi.stubGlobal('CSS', { escape: (value: string) => value.replace(/["\\]/g, '\\$&') });
});
afterEach(() => { vi.unstubAllGlobals(); });

/** The anchors a cleaned page kept, as the viewer finds them. */
const anchors = (page: BookPage): string[] => [...page.root.querySelectorAll('[data-prysmix-id]')].map((el) => el.getAttribute('data-prysmix-id') ?? '');
const internal = (page: BookPage): [string, string][] =>
  [...page.root.querySelectorAll('a[data-prysmix-href]')].map((a) => [a.textContent, a.getAttribute('data-prysmix-href') ?? '']);

describe('parseMarkup', () => {
  it('reads XHTML as XHTML: an empty <title/> or <a/> does not swallow what follows', () => {
    const doc = parseMarkup('<html xmlns="http://www.w3.org/1999/xhtml"><head><title/></head><body><p>One<a id="x"/> two&nbsp;three &amp; four</p></body></html>');
    expect(doc.querySelector('body')?.textContent).toBe('One two\u00a0three & four');
    expect(doc.querySelector('a')?.textContent).toBe('');
  });

  it('reads markup that is not well formed as HTML, with its empty elements still empty', () => {
    const doc = parseMarkup('<html><head><title/></head><body><p>One<br>two <a id="x"/>three<p>four</body></html>');
    expect(doc.querySelector('body')?.textContent).toBe('Onetwo threefour');
    expect(doc.querySelector('a')?.textContent).toBe('');
  });
});

describe('an EPUB', () => {
  it('has its title, its chapters in the spine\'s order, and its nested contents', async () => {
    const book = await openBytes(fixture('sample.epub'));
    expect(book.title).toBe('The Bench Notebook');
    expect(book.sectionCount).toBe(4);
    expect(book.toc.map(({ label, depth }) => [label, depth])).toEqual([['1. Power on', 0], ['2. The noise floor', 0], ['Averaging', 1]]);
    expect(await book.toc[2]?.open()).toEqual({ section: 2, anchor: 'averaging' });
    expect(text(await book.page(1, never))).toMatch(/^1\. Power on The bench supply/);
  });

  it('shows a cover drawn as an SVG around one picture as that picture', async () => {
    const page = await (await openBytes(fixture('sample.epub'))).page(0, never);
    const img = page.root.querySelector('img');
    expect(blobs.get(img?.getAttribute('src') ?? '')?.type).toBe('image/png');
  });

  it("takes a chapter's pictures and style from the book, never from the web, and runs nothing", async () => {
    const page = await (await openBytes(fixture('sample.epub'))).page(1, never);
    expect(blobs.get(page.root.querySelector('img')?.getAttribute('src') ?? '')?.type).toBe('image/png');
    expect(page.root.querySelector('script')).toBeNull();
    const css = page.styles.join('\n');
    expect(css).toContain('h1 { color: #00685f; }');
    expect(css).not.toContain('example.com');
    expect(css).not.toContain('@import');
    page.release();
    expect(blobs.size).toBe(0);
  });

  it('keeps web links, and marks the links inside the book with where they lead', async () => {
    const book = await openBytes(fixture('sample.epub'));
    const page = await book.page(1, never);
    expect([...page.root.querySelectorAll('a:not([data-prysmix-href])')].map((a) => a.getAttribute('href'))).toEqual(['https://example.com/method']);
    expect(internal(page)).toEqual([['1', 'notes.xhtml#n1'], ['later on', 'two.xhtml#averaging']]);
    expect(await book.follow(1, 'notes.xhtml#n1')).toEqual({ section: 3, anchor: 'n1' });
    expect(await book.follow(3, 'one.xhtml#r1')).toEqual({ section: 1, anchor: 'r1' });
    expect(await book.follow(1, '#r1')).toEqual({ section: 1, anchor: 'r1' });
    expect(await book.follow(1, 'two.xhtml')).toEqual({ section: 2, anchor: null });
    for (const nowhere of ['gone.xhtml', '../../../etc/passwd', '%zz', 'mailto:a@b.c', 'javascript:alert(1)']) expect(await book.follow(1, nowhere), nowhere).toBeNull();
    expect(anchors(page)).toContain('r1');
  });

  it('is refused when its text is encrypted, but not when only its fonts are scrambled', async () => {
    expect(await reason(openBytes(fixture('protected.epub')))).toBe('protected');
    const fonts = '<encryption xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/></enc:EncryptedData></encryption>';
    expect((await openBytes(zip([...EPUB2, { name: 'META-INF/encryption.xml', data: fonts }]))).sectionCount).toBe(1);
  });

  const CONTAINER = '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="b.opf"/></rootfiles></container>';
  const opf = (body: string): string => `<package xmlns="http://www.idpf.org/2007/opf"><metadata/>${body}</package>`;
  const EPUB2: ZipPart[] = [
    { name: 'META-INF/container.xml', data: CONTAINER },
    { name: 'b.opf', data: opf('<manifest><item id="n" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="a" href="A%20b.html" media-type="application/xhtml+xml"/></manifest><spine toc="n"><itemref idref="a"/><itemref idref="missing"/></spine>') },
    { name: 'toc.ncx', data: '<ncx><navMap><navPoint><navLabel><text>Start</text></navLabel><content src="A%20b.html#s"/><navPoint><navLabel><text>In</text></navLabel><content src="A%20b.html"/></navPoint></navPoint></navMap></ncx>' },
    { name: 'A b.html', data: '<p id="s">Hello</p>' },
  ];

  it('of version 2 has the contents its NCX lists', async () => {
    const book = await openBytes(zip(EPUB2));
    expect(book.toc.map(({ label, depth }) => [label, depth])).toEqual([['Start', 0], ['In', 1]]);
    expect(await book.toc[0]?.open()).toEqual({ section: 0, anchor: 's' });
  });

  it('with laid-out pages gives their size', async () => {
    const parts = EPUB2.map((part) => part.name === 'b.opf' ? { ...part, data: opf('<metadata><meta property="rendition:layout">pre-paginated</meta></metadata><manifest><item id="a" href="A%20b.html" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/></spine>') }
      : part.name === 'A b.html' ? { ...part, data: '<html><head><meta name="viewport" content="width=1200, height=1600"/></head><body>x</body></html>' } : part);
    expect((await (await openBytes(zip(parts))).page(0, never)).size).toEqual({ width: 1200, height: 1600 });
    expect((await (await openBytes(zip(EPUB2))).page(0, never)).size).toBeNull();
  });

  const withChapter = (html: string, extra: ZipPart[] = []): Promise<Book> =>
    openBytes(zip([...EPUB2.slice(0, 3), { name: 'A b.html', data: `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:xlink="http://www.w3.org/1999/xlink"><body>${html}</body></html>` }, ...extra]));
  const PNG = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 1);
  /** The drawing the page's one picture shows. */
  const drawing = async (page: BookPage): Promise<Document> => {
    const [img, ...more] = page.root.querySelectorAll('img');
    expect(more).toEqual([]);
    const blob = blobs.get(img?.getAttribute('src') ?? '');
    expect(blob?.type).toBe('image/svg+xml');
    return new DOMParser().parseFromString(await (blob as Blob).text(), 'image/svg+xml');
  };

  it('keeps every picture, the text and the shapes of a drawing that has more than one picture', async () => {
    const book = await withChapter(
      '<svg xmlns="http://www.w3.org/2000/svg" class="plate" width="300" height="200" viewBox="0 0 300 200"><image x="5" width="100" height="90" xlink:href="a.png"/><text x="10" y="120">Fig. 1</text><path d="M0 0L9 9"/><image href="b.png" width="50" height="40"/><image href="https://example.com/c.png"/></svg>',
      [{ name: 'a.png', data: PNG }, { name: 'b.png', data: Uint8Array.of(...PNG, 2) }],
    );
    const page = await book.page(0, never);
    const img = page.root.querySelector('img');
    expect([img?.className, img?.getAttribute('width'), img?.getAttribute('height')]).toEqual(['plate', '300', '200']);
    const svg = await drawing(page);
    expect(svg.querySelector('text')?.textContent).toBe('Fig. 1');
    expect(svg.querySelector('path')).not.toBeNull();
    // An SVG shown as a picture loads nothing, so its own pictures are in it.
    expect([...svg.querySelectorAll('image')].map((image) => image.getAttribute('href'))).toEqual(['data:image/png;base64,iVBORwE=', 'data:image/png;base64,iVBORwEC', null]);
    expect(svg.documentElement.outerHTML).not.toMatch(/a\.png|example\.com/);
    page.release();
    expect(blobs.size).toBe(0);
  });

  it.each([
    ['words over it', '<image href="a.png"/><text>Title</text>'],
    ['a shape over it', '<g><image href="a.png"/></g><rect width="4" height="4"/>'],
    ['a turn', '<g transform="rotate(90)"><image href="a.png"/></g>'],
    ['a mask', '<image href="a.png" mask="url(#m)"/>'],
  ])('keeps a drawing whole that frames one picture with %s', async (_what, inside) => {
    const svg = await drawing(await (await withChapter(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9">${inside}</svg>`, [{ name: 'a.png', data: PNG }])).page(0, never));
    expect(svg.querySelector('image')?.getAttribute('href')).toMatch(/^data:image\/png/);
  });

  it('shows a chapter that is a drawing itself with the pictures it names', async () => {
    const parts = EPUB2.map((part) => part.name === 'b.opf' ? { ...part, data: opf('<manifest><item id="a" href="p/a.svg" media-type="image/svg+xml"/></manifest><spine><itemref idref="a"/></spine>') } : part);
    const book = await openBytes(zip([...parts, { name: 'p/a.svg', data: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><image href="../a.png"/><text>Hi</text></svg>' }, { name: 'a.png', data: PNG }]));
    expect((await drawing(await book.page(0, never))).querySelector('image')?.getAttribute('href')).toMatch(/^data:image\/png/);
  });

  it('that has two different files at one path uses neither, and one packed twice as one', async () => {
    const image = '<img src="a.png" alt="A"/>';
    const same = await withChapter(image, [{ name: 'a.png', data: PNG }, { name: 'a.png', data: PNG }]);
    expect((await same.page(0, never)).root.querySelector('img')).not.toBeNull();
    const differing = await withChapter(image, [{ name: 'a.png', data: PNG }, { name: 'a.png', data: JPEG_START }]);
    expect((await differing.page(0, never)).root.querySelector('img')).toBeNull();
    expect(await reason(withChapter('', [{ name: 'b.opf', data: 'another' }]))).toBe('damaged');
  });

  it('that lists no chapters, or is a ZIP of something else, gets the damaged card', async () => {
    expect(await reason(openBytes(zip(EPUB2.slice(0, 1))))).toBe('damaged');
    expect(await reason(openBytes(zip([{ name: 'a.txt', data: 'a' }])))).toBe('damaged');
  });

  it('gives a chapter that is missing or too large its own card, and the rest still show', async () => {
    const book = await openBytes(zip([...EPUB2.slice(0, 3), { name: 'A b.html', data: 'x', claimedSize: MAX_CHAPTER_BYTES + 1 }]));
    expect(await reason(book.page(0, never))).toBe('too-large');
  });
});

describe.each(['sample.mobi', 'sample.azw3'])('a Kindle book, %s', (name) => {
  it('has its title, its chapters and their contents', async () => {
    const book = await openBytes(fixture(name));
    expect(book.title).toBe('The Bench Notebook');
    const pages = await Promise.all(Array.from({ length: book.sectionCount }, (_, i) => book.page(i, never)));
    expect(pages.some((page) => /1\. Power on.*five volts/.test(text(page)))).toBe(true);
    expect(pages.some((page) => /Sixteen readings halve/.test(text(page)))).toBe(true);
  });

  it('shows its pictures from the book itself', async () => {
    const book = await openBytes(fixture(name));
    const pages = await Promise.all(Array.from({ length: book.sectionCount }, (_, i) => book.page(i, never)));
    const sources = pages.flatMap((page) => [...page.root.querySelectorAll('img')].map((img) => img.getAttribute('src') ?? ''));
    expect(sources.length).toBeGreaterThanOrEqual(2);
    for (const src of sources) expect(blobs.get(src)?.type, src).toMatch(/^image\/(?:png|jpeg|gif)$/);
    expect(pages.some((page) => page.root.querySelector('.skipped'))).toBe(false);
  });

  it('follows a link to another chapter, to the place it names', async () => {
    const book = await openBytes(fixture(name));
    for (let i = 0; i < book.sectionCount; i++) {
      const link = internal(await book.page(i, never)).find(([label]) => label === 'later on');
      if (!link) continue;
      const target = await book.follow(i, link[1]);
      const page = await book.page(target?.section ?? -1, never);
      const place = page.root.querySelector(`[data-prysmix-id="${target?.anchor ?? ''}"]`);
      expect(`${place?.textContent ?? ''}${place?.nextElementSibling?.textContent ?? ''}${place?.parentElement?.textContent ?? ''}`).toContain('Averaging');
      return;
    }
    throw new Error('No link');
  });
});

describe('a Kindle book', () => {
  it('that is copy-protected is refused, and so is one of a kind that cannot be read', async () => {
    expect(await reason(openBytes(fixture('protected.azw')))).toBe('protected');
    expect(await reason(openBytes(fixture('sample.mobi').slice(0, 3000)))).toBe('damaged');
    expect(await reason(openBytes(new TextEncoder().encode('TPZ0'.repeat(50))))).toBe('damaged');
  });
});

describe.each(['sample.fb2', 'sample.fbz'])('a FictionBook, %s', (name) => {
  it('has a title page, then a page for each section, in the encoding it names', async () => {
    const book = await openBytes(fixture(name));
    expect(book.title).toBe('The Bench Notebook');
    expect(book.sectionCount).toBe(4);
    expect(text(await book.page(0, never))).toContain('Notes from a small lab.');
    expect(text(await book.page(1, never))).toContain('Измерь дважды.');
    expect(book.toc.map(({ label, depth }) => [label, depth])).toEqual([['1. Power on', 0], ['2. The noise floor', 0], ['Averaging', 1], ['Notes', 0]]);
  });

  it('turns its own elements into headings, verse, tables, pictures and links', async () => {
    const book = await openBytes(fixture(name));
    const cover = await book.page(0, never);
    expect(blobs.get(cover.root.querySelector('img')?.getAttribute('src') ?? '')?.type).toBe('image/png');
    const one = await book.page(1, never);
    expect(one.root.querySelector('h1, h2')?.textContent).toBe('1. Power on');
    expect(one.root.querySelector('strong')?.textContent).toBe('five');
    expect(one.root.querySelector('blockquote')?.textContent).toContain('Anon');
    expect(one.root.querySelector('img')?.getAttribute('alt')).toBe('A sine wave');
    expect(internal(one)).toEqual([['[1]', '#n1'], ['later on', '#avg']]);
    expect(await book.follow(1, '#n1')).toEqual({ section: 3, anchor: 'n1' });
    expect(await book.follow(1, '#avg')).toEqual({ section: 2, anchor: 'avg' });
    expect(await book.follow(1, '#gone')).toBeNull();
    const two = await book.page(2, never);
    expect(two.root.querySelectorAll('td')).toHaveLength(2);
    expect(two.root.querySelector('.stanza')?.textContent).toContain('Read it once');
  });
});

describe('a FictionBook section', () => {
  const fb2 = (section: string): Uint8Array => new TextEncoder().encode(`<?xml version="1.0"?><FictionBook><body><section>${section}</section><section><p>After</p></section></body></FictionBook>`);

  it.each([
    ['letters of more than one byte', `<p>${'я'.repeat(MAX_CHAPTER_BYTES / 2)}</p>`],
    ['markup', `<p id="${'a'.repeat(MAX_CHAPTER_BYTES)}"/>`],
  ])('over the limit in %s is refused before any of it is converted, and the next still shows', async (_what, section) => {
    const book = await openBytes(fb2(section));
    const making = vi.spyOn(document.implementation, 'createHTMLDocument');
    expect(await reason(book.page(0, never))).toBe('too-large');
    expect(making).not.toHaveBeenCalled();
    making.mockRestore();
    expect(text(await book.page(1, never))).toBe('After');
  }, 60_000);
});

describe('a file that is no book', () => {
  it('gets the damaged card', async () => {
    expect(await reason(openBytes(new Uint8Array()))).toBe('damaged');
    expect(await reason(openBytes(new TextEncoder().encode('<?xml version="1.0"?><note/>')))).toBe('damaged');
  });
});
