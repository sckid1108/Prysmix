// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type Book, MAX_CHAPTER_BYTES } from '../../src/frontend/books/book';
import { openMobi } from '../../src/frontend/books/mobi';
import type { FoliateBook } from '../../src/frontend/books/vendor/foliate-mobi';
import { MAX_PICTURE_BYTES, MAX_PICTURES_BYTES, MAX_STYLESHEET_BYTES } from '../../src/frontend/documents/pictures';

/** What the unpacker finds in the book, for limits no fixture can reach. */
const unpacked = vi.hoisted((): { book: unknown } => ({ book: null }));
vi.mock('../../src/frontend/books/vendor/foliate-mobi', () => ({ MOBI: class { open = () => Promise.resolve(unpacked.book); } }));

const never = new AbortController().signal;
const PNG = [0x89, 0x50, 0x4e, 0x47];
/** A picture of `size` bytes, taking no memory worth the name until it is looked at. */
const picture = (size: number): Uint8Array => { const bytes = new Uint8Array(size); bytes.set(PNG); return bytes; };

let blobs: Map<string, Blob>;
beforeEach(() => {
  blobs = new Map();
  URL.createObjectURL = (blob: Blob) => {
    const url = `blob:test/${String(blobs.size + 1)}`;
    blobs.set(url, blob);
    return url;
  };
  URL.revokeObjectURL = (url: string) => { blobs.delete(url); };
});

/** A book of these sections (their size is what the unpacker says), pictures by number from 1, and parts of its text. */
async function bookOf(sections: { html: string; size?: number }[], pictures: Record<number, Uint8Array> = {}, flows: Record<number, string> = {}) {
  const parsed = sections.map(({ html }) => vi.fn(() => Promise.resolve(new DOMParser().parseFromString(html, 'text/html'))));
  const loadResource = vi.fn((index: number) => { const found = pictures[index + 1]; return found ? Promise.resolve(found) : Promise.reject(new Error('none')); });
  unpacked.book = {
    sections: sections.map(({ html, size }, i) => ({ size: size ?? html.length, createDocument: parsed[i] })),
    mobi: { loadResource },
    loadFlow: (index: number) => Promise.resolve(flows[index] === undefined ? undefined : new TextEncoder().encode(flows[index])),
    resolveHref: (href: string) => Promise.resolve({ index: 0, anchor: (doc: Document) => doc.getElementById(href.slice(-1)) }),
    toc: 'abc'.split('').map((id) => ({ label: id, href: `kindle:pos:fid:0001:off:000000000${id}` })),
  } satisfies Partial<FoliateBook>;
  const book: Book = await openMobi(new Uint8Array(readFileSync('tests/fixtures/books/sample.mobi')));
  return { book, parsed, loadResource };
}
const embed = (n: number, mime = 'image/png'): string => `kindle:embed:${n.toString(32).padStart(4, '0')}?mime=${mime}`;

describe('a Kindle book', () => {
  it('refuses a section over the limit before it is parsed, whatever it holds, and shows the next', async () => {
    const { book, parsed } = await bookOf([{ html: '<p>x</p>', size: MAX_CHAPTER_BYTES + 1 }, { html: '<p>Fine</p>', size: MAX_CHAPTER_BYTES }]);
    await expect(book.page(0, never)).rejects.toMatchObject({ reason: 'too-large' });
    expect(parsed[0]).not.toHaveBeenCalled();
    expect((await book.page(1, never)).root.textContent).toContain('Fine');
  });

  it('keeps no picture or style sheet over its limit, and none past what a section may have', async () => {
    const count = Math.ceil(MAX_PICTURES_BYTES / MAX_PICTURE_BYTES) + 3;
    const pictures: Record<number, Uint8Array> = { 1: picture(MAX_PICTURE_BYTES + 1) };
    const largest = picture(MAX_PICTURE_BYTES);
    for (let n = 2; n < count + 2; n++) pictures[n] = largest;
    const { book, loadResource } = await bookOf(
      [{ html: `<link rel="stylesheet" href="kindle:flow:0001?mime=text/css">${Object.keys(pictures).map((n) => `<img src="${embed(Number(n))}">`).join('')}` }, { html: `<img src="${embed(2)}">` }],
      pictures, { 1: ' '.repeat(MAX_STYLESHEET_BYTES + 1) },
    );
    const page = await book.page(0, never);
    expect(page.root.querySelectorAll('img')).toHaveLength(MAX_PICTURES_BYTES / MAX_PICTURE_BYTES);
    expect(page.styles).toEqual([]);
    // Once there is no room, the rest aren't even read.
    expect(loadResource.mock.calls.length).toBeLessThanOrEqual(MAX_PICTURES_BYTES / MAX_PICTURE_BYTES + 2);
    page.release();
    expect((await book.page(1, never)).root.querySelectorAll('img')).toHaveLength(1);
  }, 30_000);

  it('reads a picture named many ways once', async () => {
    const { book, loadResource } = await bookOf([{ html: Array.from({ length: 50 }, (_, i) => `<img src="${embed(1, `image/x${String(i)}`)}">`).join('') }], { 1: picture(8) });
    expect((await book.page(0, never)).root.querySelectorAll('img')).toHaveLength(50);
    expect(loadResource).toHaveBeenCalledTimes(1);
  });

  it('shows a page drawn around one picture as that picture, and any other drawing whole', async () => {
    const svg = (inside: string): string => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 9 9">${inside}</svg>`;
    const { book } = await bookOf(
      [1, 2].map((flow) => ({ html: `<img alt="Plate" src="kindle:flow:000${String(flow)}?mime=image/svg+xml">` })), { 1: picture(8), 2: picture(9) },
      { 1: svg(`<image xlink:href="${embed(1)}"/>`), 2: svg(`<image xlink:href="${embed(1)}"/><text>Fig.</text><image href="${embed(2)}"/>`) },
    );
    const shown = async (section: number): Promise<Blob | undefined> => {
      const img = (await book.page(section, never)).root.querySelector('img');
      expect(img?.getAttribute('alt')).toBe('Plate');
      return blobs.get(img?.getAttribute('src') ?? '');
    };
    expect((await shown(0))?.type).toBe('image/png');
    const whole = await shown(1);
    expect(whole?.type).toBe('image/svg+xml');
    const drawing = new DOMParser().parseFromString(await (whole as Blob).text(), 'image/svg+xml');
    expect(drawing.querySelector('text')?.textContent).toBe('Fig.');
    expect([...drawing.querySelectorAll('image')].map((image) => image.getAttribute('href')?.slice(0, 15))).toEqual(['data:image/png;b', 'data:image/png;b'].map((s) => s.slice(0, 15)));
  });

  it('parses a section once to find all the places its contents name in it', async () => {
    const { book, parsed } = await bookOf([{ html: '<p id="a">A</p><p id="b">B</p><p id="c">C</p>' }]);
    expect(await Promise.all(book.toc.map((entry) => entry.open()))).toEqual(['a', 'b', 'c'].map((anchor) => ({ section: 0, anchor })));
    expect(parsed[0]).toHaveBeenCalledTimes(1);
  });
});
