// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Book, BookPage, BookTarget } from '../../src/frontend/books/book';
import { createBookViewer } from '../../src/frontend/viewers/book';
import { ViewerError } from '../../src/frontend/viewers/types';
import type { Viewer } from '../../src/frontend/viewers/types';

const never = new AbortController().signal;

/** A promise the test settles when it likes. */
function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (err: Error) => void = () => undefined;
  const promise = new Promise<T>((ok, no) => { resolve = ok; reject = no; });
  return { promise, resolve, reject };
}

/** A section as a page: `html` in its body. */
function pageOf(html: string): BookPage {
  const doc = document.implementation.createHTMLDocument('');
  doc.body.innerHTML = html;
  return { root: doc.documentElement, styles: [], size: null, release: vi.fn() };
}

let scrolled: string[];
beforeEach(() => {
  document.body.innerHTML = '<div id="host"></div>';
  vi.stubGlobal('ResizeObserver', class { observe = vi.fn(); disconnect = vi.fn(); });
  scrolled = [];
});

/** An open book of three sections, each with two places in it, and what the test holds back. */
async function open(parts: Partial<Book> = {}): Promise<{ viewer: Viewer; host: HTMLElement; view: Document; counter: () => string | null; shown: () => string }> {
  const book: Book = {
    title: 'T', sectionCount: 3, toc: [],
    page: (section) => Promise.resolve(pageOf(`<p data-prysmix-id="a${String(section)}">Section ${String(section + 1)}</p><p data-prysmix-id="b${String(section)}"></p><a href="#" data-prysmix-href="x${String(section)}">go</a>`)),
    follow: () => Promise.resolve(null), ...parts,
  };
  const host = document.getElementById('host') as HTMLElement;
  const viewer = createBookViewer(host, () => Promise.resolve(book));
  await viewer.load({ path: '/b', kind: 'ebook' }, never);
  const view = host.querySelector('iframe')?.contentDocument as Document;
  (view.defaultView as unknown as { Element: typeof Element }).Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this.getAttribute('data-prysmix-id') ?? ''); };
  return { viewer, host, view, counter: () => host.querySelector('output')?.textContent ?? null, shown: () => view.querySelector('p')?.textContent ?? '' };
}
const button = (host: HTMLElement, name: string): HTMLButtonElement => [...host.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === name || b.textContent === name) as HTMLButtonElement;
const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 5); });
const entry = (label: string, target: Promise<BookTarget | null>): Book['toc'][number] => ({ label, depth: 0, section: () => Promise.resolve(null), open: () => target });

describe('the book viewer', () => {
  it('leaves the page the user turned to when a slower Contents line is found at last', async () => {
    const line = deferred<BookTarget | null>();
    const { host, counter, shown } = await open({ toc: [entry('Far', line.promise)] });
    button(host, 'Far').click();
    button(host, 'Next section').click();
    await settle();
    expect(counter()).toBe('2 / 3');
    line.resolve({ section: 2, anchor: null });
    await settle();
    expect([counter(), shown()]).toEqual(['2 / 3', 'Section 2']);
  });

  it('goes where the last of two lines leads, whichever is found first', async () => {
    const lines = [deferred<BookTarget | null>(), deferred<BookTarget | null>()] as const;
    const { host, counter } = await open({ toc: [entry('One', lines[0].promise), entry('Two', lines[1].promise)] });
    button(host, 'One').click();
    button(host, 'Two').click();
    lines[1].resolve({ section: 1, anchor: null });
    await settle();
    lines[0].resolve({ section: 2, anchor: null });
    await settle();
    expect(counter()).toBe('2 / 3');
  });

  it('goes to the last place asked for in a section still loading, and not before it is up', async () => {
    const slow = deferred<BookPage>();
    const { host, shown } = await open({
      toc: [entry('First', Promise.resolve({ section: 1, anchor: 'a1' })), entry('Second', Promise.resolve({ section: 1, anchor: 'b1' }))],
      page: (section) => (section === 1 ? slow.promise : Promise.resolve(pageOf('<p data-prysmix-id="b1">Old</p>'))),
    });
    button(host, 'First').click();
    await settle();
    button(host, 'Second').click();
    await settle();
    expect(scrolled).toEqual([]);
    slow.resolve(pageOf('<p data-prysmix-id="a1">New</p><p data-prysmix-id="b1"></p>'));
    await settle();
    expect(shown()).toBe('New');
    expect(new Set(scrolled)).toEqual(new Set(['b1']));
  });

  it('follows a link from the section it is in, not the one being turned to', async () => {
    const slow = deferred<BookPage>();
    const follow = vi.fn(() => Promise.resolve({ section: 2, anchor: null }));
    const { host, view, counter } = await open({ follow, page: (section) => (section === 1 ? slow.promise : Promise.resolve(pageOf(`<p>${String(section)}</p><a href="#" data-prysmix-href="x">go</a>`))) });
    button(host, 'Next section').click();
    view.querySelector('a')?.click();
    await settle();
    expect(follow).toHaveBeenCalledWith(0, 'x');
    expect(counter()).toBe('3 / 3');
  });

  it('does nothing for a link found after the book is closed, or one that leads nowhere', async () => {
    const line = deferred<BookTarget | null>();
    const page = vi.fn(() => Promise.resolve(pageOf('<p>x</p>')));
    const broken = Promise.reject<BookTarget | null>(new Error('no'));
    broken.catch(() => undefined);
    const { viewer, host } = await open({ page, toc: [entry('Late', line.promise), entry('Broken', broken)] });
    button(host, 'Broken').click();
    button(host, 'Late').click();
    viewer.dispose();
    line.resolve({ section: 2, anchor: null });
    await settle();
    expect(page).toHaveBeenCalledTimes(1);
  });

  it.each(['too-large', 'protected', 'damaged'] as const)("gives a book of one section the section's own card: %s", async (reason) => {
    await expect(open({ sectionCount: 1, page: () => Promise.reject(new ViewerError(reason)) })).rejects.toMatchObject({ reason });
  });

  it('says why one section of several is not there, and shows the next', async () => {
    const pages = [() => Promise.reject(new ViewerError('too-large')), () => Promise.reject(new Error('x')), () => Promise.resolve(pageOf('<p>Fine</p>'))];
    const { host, shown } = await open({ page: (section) => pages[section]?.() ?? Promise.reject(new Error()) });
    expect(host.querySelector('.book-note')?.textContent).toBe('This part of the book is too large for Prysmix to show.');
    button(host, 'Next section').click();
    await settle();
    expect(host.querySelector('.book-note')?.textContent).toBe("This part of the book can't be shown.");
    button(host, 'Next section').click();
    await settle();
    expect(host.querySelector('.book-note')).toBeNull();
    expect(shown()).toBe('Fine');
  });

  it('says a section that cannot be put on the page is not there, and still shows the next', async () => {
    const { host, view, shown, counter } = await open();
    const fail = vi.spyOn(view, 'createDocumentFragment').mockImplementationOnce(() => { throw new RangeError('Maximum call stack size exceeded'); });
    button(host, 'Next section').click();
    await settle();
    expect(fail).toHaveBeenCalled();
    expect([counter(), view.body.textContent]).toEqual(['2 / 3', '']);
    expect(host.querySelector('.book-note')).not.toBeNull();
    button(host, 'Next section').click();
    await settle();
    expect([counter(), shown()]).toEqual(['3 / 3', 'Section 3']);
  });
});
