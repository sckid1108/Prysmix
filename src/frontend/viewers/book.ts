import './book.css';
import type { Book, BookPage, BookTarget } from '../books/book';
import { ANCHOR, INTERNAL_LINK } from '../books/markup';
import { openBook } from '../books/open';
import { followLink } from '../documents/bind';
import { createSafeFrame, fillFrame, keyPasser, loadFrame } from '../documents/frame';
import { COPY_HINT, type ErrorCause, type Viewer, ViewerError } from './types';

/** The text sizes the toolbar steps through, as scales where 1 is the size a book opens at. */
export const TEXT_SCALES = [0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3] as const;

/**
 * How a book looks where it doesn't say: a column of comfortable width. It comes before the book's own
 * style, which takes over. Links inside the book look as web links do.
 */
const BOOK_STYLE = `
html { font-size: 18px; }
body { box-sizing: border-box; max-inline-size: 42em; margin: 0 auto; padding: 2em 2em 4em; font: 1rem/1.6 Georgia, "Times New Roman", serif; }
img { max-width: 100%; max-height: 100vh; height: auto; object-fit: contain; }
blockquote { margin: 1em 0 1em 1em; }
a { color: #00685f; }`;

/** What stands where a section can't be shown: the ones around it still can. */
const BROKEN_SECTION = "This part of the book can't be shown.";
const TOO_LARGE_SECTION = 'This part of the book is too large for Prysmix to show.';
/** PageUp and PageDown move a screen, less this share of it, which stays in view to read on from. */
const OVERLAP = 0.1;
/** How near the top of the window, in CSS pixels, a place counts as reached. */
const REACHED = 4;

/** Opens a book. Unit tests pass their own. */
export type OpenBook = (path: string, signal: AbortSignal) => Promise<Book>;

/**
 * The e-book viewer, to spec/requirements/books: a book's sections one at a time, each in the frame the
 * HTML preview uses, so nothing in a book runs or reaches the web. The toolbar has the contents, the
 * sections either side and the text's size. PageDown and PageUp go a screen at a time and on into the next
 * section, Home and End to the book's start and end; the arrow keys stay the shell's. Links inside the
 * book are followed here, and web links open in the browser.
 */
export function createBookViewer(host: HTMLElement, open: OpenBook = (path, signal) => openBook(path, signal)): Viewer {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  const frame = createSafeFrame(doc, 'Book');
  const paper = doc.createElement('div');
  paper.className = 'frame-paper';
  paper.append(frame);
  const region = doc.createElement('section');
  region.className = 'document';
  region.append(paper);
  const note = doc.createElement('p');
  note.className = 'book-note';

  const tools = doc.createElement('div');
  tools.className = 'cad-tools';
  const toolbar = doc.createElement('div');
  toolbar.className = 'glass hud cad-toolbar';
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', 'Book tools');
  const counter = doc.createElement('output');
  counter.setAttribute('aria-label', 'Section');
  /** A toolbar button. One drawn as a sign is named by its title. */
  const button = (text: string, title: string, onClick: () => void, named = true): HTMLButtonElement => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.title = title;
    if (named) b.setAttribute('aria-label', title);
    b.addEventListener('click', onClick);
    return b;
  };
  const drawer = doc.createElement('nav');
  drawer.className = 'glass book-contents';
  drawer.setAttribute('aria-label', 'Contents');
  drawer.hidden = true;
  const contentsButton = button('Contents', 'Show or hide the contents', () => { showDrawer(drawer.hidden !== false); }, false);
  contentsButton.setAttribute('aria-expanded', 'false');
  const back = button('‹', 'Previous section', () => { void goTo({ section: section - 1, anchor: null }); });
  const on = button('›', 'Next section', () => { void goTo({ section: section + 1, anchor: null }); });
  const smaller = button('A−', 'Smaller text', () => { stepText(-1); });
  const larger = button('A+', 'Larger text', () => { stepText(1); });
  toolbar.append(contentsButton, back, counter, on, smaller, larger);
  tools.append(toolbar, drawer);

  let book: Book | null = null;
  let view: Document | null = null;
  /** The section asked for last, from 0: the one shown, or the one being turned to. */
  let section = -1;
  /** The section on the page now, -1 before the first. */
  let shown = -1;
  let page: BookPage | null = null;
  /** Why the section on the page couldn't be shown, if it couldn't. */
  let failure: ErrorCause | null = null;
  /** The place in `section` asked for last, for it to open at. */
  let place: { anchor: string | null; atEnd: boolean } = { anchor: null, atEnd: false };
  /**
   * Counts what the user has asked for: each turn, link and contents line. Finding where a link leads can
   * take a while, and by then they may have gone elsewhere.
   */
  let intent = 0;
  /** Where the page stood after going to a place, for the contents to mark that place until it moves. */
  let arrived: { anchor: string; at: number } | null = null;
  /** The section each contents line leads to, found once. */
  let starts: Promise<(number | null)[]> | null = null;
  let textScale: number = 1;
  /** Stops the turn under way when a newer one starts, or the viewer goes. */
  let turning = new AbortController();

  function showDrawer(open: boolean): void {
    drawer.hidden = !open;
    contentsButton.setAttribute('aria-expanded', String(open));
    if (!open) {
      frame.contentWindow?.focus();
      return;
    }
    drawer.querySelector('button')?.focus();
    void markContents().then(() => { if (!drawer.hidden) drawer.querySelector<HTMLElement>('[aria-current="true"]')?.focus(); });
  }

  /** The page's scroller: the frame's own, whatever the book's style does. */
  const scroller = (): Element | null => view?.scrollingElement ?? view?.documentElement ?? null;

  /** How a page is read: down, or for one written in columns (Japanese, Chinese, Mongolian) across, to the left or the right. */
  function reading(area: Element): { at: number; screen: number; length: number; scrollTo: (place: number) => void } {
    const mode = view && win ? win.getComputedStyle(view.body).writingMode : '';
    if (!mode.startsWith('vertical')) {
      return { at: area.scrollTop, screen: area.clientHeight, length: area.scrollHeight, scrollTo: (place) => { area.scrollTop = place; } };
    }
    // Text that runs to the left scrolls to negative places.
    const way = mode === 'vertical-rl' ? -1 : 1;
    return { at: Math.abs(area.scrollLeft), screen: area.clientWidth, length: area.scrollWidth, scrollTo: (place) => { area.scrollLeft = way * place; } };
  }

  /** Sizes the page: the text's scale, and for a page laid out by the book, the scale that fits it whole. */
  function applyScale(): void {
    if (!view) return;
    const size = page?.size;
    const fitted = size ? Math.min(frame.clientWidth / size.width, frame.clientHeight / size.height) : 1;
    view.documentElement.style.setProperty('zoom', String(fitted * textScale));
    smaller.disabled = textScale <= TEXT_SCALES[0];
    larger.disabled = textScale >= (TEXT_SCALES.at(-1) ?? 1);
  }

  function stepText(direction: 1 | -1): void {
    const next = direction > 0 ? TEXT_SCALES.find((scale) => scale > textScale) : TEXT_SCALES.findLast((scale) => scale < textScale);
    const area = scroller();
    if (next === undefined || !area) return;
    // The line at the top stays there, near enough: the text above it grows or shrinks by the same share.
    const before = reading(area);
    const place = before.at / Math.max(1, before.length);
    textScale = next;
    applyScale();
    const after = reading(area);
    after.scrollTo(place * after.length);
  }

  /** Scrolls to the place asked for: the element a link names, or the top (or bottom) of the section. */
  function goToPlace(): void {
    const { anchor, atEnd } = place;
    const element = anchor === null ? null : placesOnPage().get(anchor);
    const area = scroller();
    if (!area) return;
    if (element) {
      element.scrollIntoView({ block: 'start', inline: 'nearest' });
    } else {
      const { length, scrollTo } = reading(area);
      scrollTo(atEnd ? length : 0);
    }
    arrived = anchor !== null && element ? { anchor, at: reading(area).at } : null;
    void markContents();
  }

  /** The elements of the page a link or contents line may lead to, by name, found once for each page. */
  let places: Map<string, Element> | null = null;
  function placesOnPage(): Map<string, Element> {
    if (places) return places;
    const found = new Map<string, Element>();
    for (const element of view?.querySelectorAll(`[${ANCHOR}]`) ?? []) {
      const name = element.getAttribute(ANCHOR) ?? '';
      if (!found.has(name)) found.set(name, element);
    }
    places = found;
    return found;
  }

  /** The contents lines that lead into the section on the page, and the places in it they lead to. */
  let lines: { section: number; before: number; here: Promise<{ line: number; anchor: string | null }[]> } | null = null;

  /**
   * Marks the contents line for what is at the top of the window: the last whose place has been reached,
   * or the one the user came by. Above the first in a section, it is the section's first line, or the last
   * line before it if the section starts with something longer than the window.
   */
  async function markContents(): Promise<void> {
    if (drawer.hidden || !book) return;
    const opened = book;
    starts ??= Promise.all(opened.toc.map((entry) => entry.section().catch(() => null)));
    const sections = await starts;
    const at = shown;
    if (lines?.section !== at) {
      const here = sections.flatMap((start, line) => (start === at ? [line] : []));
      lines = {
        section: at,
        before: sections.findLastIndex((start) => start !== null && start < at),
        here: Promise.all(here.map(async (line) => ({ line, anchor: (await opened.toc[line]?.open().catch(() => null))?.anchor ?? null }))),
      };
    }
    const { before, here } = lines;
    const found = await here;
    const area = scroller();
    if (at !== shown || !area) return;
    const current = lineAt(found, area) ?? before;
    drawer.querySelectorAll('button').forEach((line, i) => { line.setAttribute('aria-current', String(i === current)); });
  }

  /** The contents line of these, all in the section shown, that the window's top is in; null if it is above them all. */
  function lineAt(found: readonly { line: number; anchor: string | null }[], area: Element): number | null {
    const { at, screen } = reading(area);
    if (arrived && Math.abs(arrived.at - at) <= 1) {
      const came = found.findLast(({ anchor }) => anchor === arrived?.anchor);
      if (came) return came.line;
    }
    const mode = view && win ? win.getComputedStyle(view.body).writingMode : '';
    /** How far into the window a place is, the way the page is read. */
    const depthOf = (anchor: string | null): number => {
      const box = anchor === null ? undefined : placesOnPage().get(anchor)?.getBoundingClientRect();
      if (!box) return -Infinity;
      return mode === 'vertical-rl' ? screen - box.right : mode.startsWith('vertical') ? box.left : box.top;
    };
    const reached = found.findLast(({ anchor }) => depthOf(anchor) <= REACHED);
    if (reached) return reached.line;
    const [first] = found;
    return first && depthOf(first.anchor) + at < screen ? first.line : null;
  }

  /** Puts a section on the page in place of the one before it, or the note that says why it isn't there. */
  function putOnPage(next: BookPage | null): void {
    if (!view) return;
    page?.release();
    page = null;
    places = null;
    try {
      if (next) {
        const { size } = next;
        // A page laid out by the book has its own size, and no margins of ours.
        const sheet = size ? `html { margin: 0; padding: 0; } body { margin: 0 auto !important; padding: 0; position: relative; width: ${String(size.width)}px; height: ${String(size.height)}px; overflow: hidden; }` : BOOK_STYLE;
        fillFrame(view, next.root, [sheet, ...next.styles]);
        // A cover, or any page that is one picture, stands in the middle.
        if (!size && view.images.length === 1 && !view.body.textContent.trim()) Object.assign(view.body.style, { textAlign: 'center', padding: '0' });
        page = next;
      }
    } catch {
      next?.release();
      failure = 'damaged';
    }
    if (page) {
      note.remove();
    } else {
      view.body.replaceChildren();
      note.textContent = failure === 'too-large' ? TOO_LARGE_SECTION : BROKEN_SECTION;
      paper.append(note);
    }
    applyScale();
  }

  async function goTo(target: BookTarget, atEnd = false): Promise<void> {
    if (!book || !view || target.section < 0 || target.section >= book.sectionCount) return;
    intent += 1;
    place = { anchor: target.anchor, atEnd };
    if (target.section === section) {
      // A turn under way goes to the place itself once its section is up.
      if (shown === section) goToPlace();
      return;
    }
    ({ section } = target);
    counter.textContent = `${String(section + 1)} / ${String(book.sectionCount)}`;
    back.disabled = section === 0;
    on.disabled = section === book.sectionCount - 1;
    turning.abort(new DOMException('Another section was turned to.', 'AbortError'));
    turning = new AbortController();
    const { signal } = turning;
    const overtaken = (): boolean => signal.aborted;
    let next: BookPage | null = null;
    let reason: ErrorCause | null = null;
    try {
      next = await book.page(section, signal);
    } catch (err) {
      reason = err instanceof ViewerError ? err.reason : 'damaged';
    }
    if (overtaken()) {
      next?.release();
      return;
    }
    failure = reason;
    putOnPage(next);
    shown = section;
    goToPlace();
    // Pictures take their room once they're decoded, which moves the place a link named.
    if (page && (place.anchor !== null || place.atEnd)) {
      const asked = intent;
      await Promise.allSettled([...view.images].map((img) => img.decode()));
      if (!overtaken() && asked === intent) goToPlace();
    }
  }

  /** Moves a screen on or back, into the next or previous section from the end or start of this one. */
  function turn(direction: 1 | -1): void {
    const area = scroller();
    if (!area) return;
    const { at, screen, length, scrollTo } = reading(area);
    const room = direction > 0 ? length - screen - at : at;
    if (room > 1) {
      intent += 1;
      scrollTo(Math.max(0, at + direction * screen * (1 - OVERLAP)));
    } else void goTo({ section: section + direction, anchor: null }, direction < 0);
  }

  // PageUp, PageDown, Home and End are this viewer's (help/keys.ts). They come from the frame too, passed on by keyPasser.
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || host.closest('[inert]')) return;
    if (e.key === 'PageDown') turn(1);
    else if (e.key === 'PageUp') turn(-1);
    else if (e.key === 'Home') void goTo({ section: 0, anchor: null });
    else if (e.key === 'End') void goTo({ section: (book?.sectionCount ?? 0) - 1, anchor: null }, true);
    else return;
    e.preventDefault();
  };

  /** Goes where a link or contents line leads, unless the user has gone elsewhere by the time that is known. */
  async function followTarget(finding: Promise<BookTarget | null> | undefined): Promise<void> {
    intent += 1;
    const asked = intent;
    const target = await finding?.catch(() => null);
    if (target && asked === intent) await goTo(target);
  }

  const onClick = (event: MouseEvent): void => {
    const link = event.target !== null && 'closest' in event.target ? (event.target as Element).closest(`a[${INTERNAL_LINK}]`) : null;
    if (!link) {
      followLink(event);
      return;
    }
    event.preventDefault();
    if (event.type !== 'click') return;
    void followTarget(book?.follow(shown, link.getAttribute(INTERNAL_LINK) ?? ''));
  };

  // Ctrl + wheel (and a touchpad pinch, which comes as one) sizes the text, never the whole app.
  const onWheel = (event: WheelEvent): void => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    if (event.deltaY !== 0) stepText(event.deltaY < 0 ? 1 : -1);
  };

  /** The next frame's look at which contents line the page has scrolled to, if one is due. */
  let marking = 0;
  const onScroll = (): void => {
    if (drawer.hidden || marking || !win) return;
    marking = win.requestAnimationFrame(() => {
      marking = 0;
      void markContents();
    });
  };

  const resizer = new ResizeObserver(() => { if (page?.size) applyScale(); });

  /** Fills the contents drawer. A book with none has no button for it. */
  function fillContents(opened: Book): void {
    const heading = doc.createElement('h2');
    heading.textContent = opened.title || 'Contents';
    const list = doc.createElement('ol');
    for (const { label, depth, open: openEntry } of opened.toc) {
      const line = doc.createElement('button');
      line.type = 'button';
      line.textContent = label;
      line.style.setProperty('--depth', String(depth));
      line.addEventListener('click', () => {
        void followTarget(openEntry());
        showDrawer(false);
      });
      const item = doc.createElement('li');
      item.append(line);
      list.append(item);
    }
    drawer.append(heading, list);
    contentsButton.hidden = opened.toc.length === 0;
  }

  return {
    noSnip: COPY_HINT,

    async load(file, signal) {
      const opened = await open(file.path, signal);
      signal.throwIfAborted();
      const loadedView = await loadFrame(frame, signal, () => {
        host.classList.add('book');
        host.append(region);
      });
      book = opened;
      view = loadedView;
      const stop = (): void => { turning.abort(signal.reason); };
      signal.addEventListener('abort', stop, { once: true });
      await goTo({ section: 0, anchor: null });
      signal.removeEventListener('abort', stop);
      signal.throwIfAborted();
      // A book of one part that can't be shown is a file that can't be: its card says so.
      if (opened.sectionCount === 1 && failure) throw new ViewerError(failure);
      fillContents(opened);
      host.append(tools);
      view.addEventListener('click', onClick);
      view.addEventListener('auxclick', onClick);
      view.addEventListener('keydown', keyPasser(doc));
      view.addEventListener('wheel', onWheel, { passive: false });
      view.addEventListener('scroll', onScroll, { passive: true });
      win?.addEventListener('keydown', onKeyDown);
      resizer.observe(frame);
      frame.contentWindow?.focus();
    },

    dispose() {
      turning.abort(new DOMException('The book was closed.', 'AbortError'));
      win?.removeEventListener('keydown', onKeyDown);
      resizer.disconnect();
      if (marking) win?.cancelAnimationFrame(marking);
      intent += 1;
      page?.release();
      page = null;
      book = null;
      view = null;
      tools.remove();
      region.remove();
      host.classList.remove('book');
    },

    // The text is selected and copied, so there is no picture to snip.
    snapshot: () => Promise.resolve(null),
  };
}
