import './comic.css';
import type { Comic } from '../archives/comic';
import { getExtension } from '../../shared/formats';
import { PICTURE_TYPES } from '../documents/pictures';
import { createPictureSurface, type Picture } from './picture';
import { type LoadProgress, type Viewer, ViewerError } from './types';

/** Where the viewer opens a comic and decodes a page the WebView can't. Unit tests pass their own. */
export interface ComicViewerDeps {
  open(path: string, signal: AbortSignal, progress?: LoadProgress): Promise<Comic>;
  decode(bytes: Uint8Array, name: string, signal: AbortSignal): Promise<Picture>;
}

// Both are fetched the first time a comic needs them.
const DEFAULT_DEPS: ComicViewerDeps = {
  open: async (path, signal, progress) => (await import('../archives/comic')).openComic(path, signal, progress),
  decode: async (bytes, name, signal) => (await import('./magick')).magickPicture(name, signal, () => Promise.resolve(bytes)),
};

/** The comic viewer, with the pages its toolbar and keys turn. */
export interface ComicViewer extends Viewer {
  readonly pageCount: number;
  /** Shows page `pageNumber` (from 1, kept inside the comic). Settles once it is up, or a newer turn took over. */
  goToPage(pageNumber: number): Promise<void>;
}

/** What stands where a page can't be shown: the pages around it still can. */
const BROKEN_PAGE = "This page can't be shown.";
const TOO_LARGE_PAGE = 'This page is too large for Prysmix to show.';
/** What the toolbar says of a comic that is damaged or cut off, and why. */
const INCOMPLETE = 'Incomplete';
const INCOMPLETE_HINT = 'This file is damaged or cut off, so pages may be missing.';

/**
 * The comic viewer, to spec/requirements/books: one page at a time on a picture surface, so a page
 * opens fitted and zooms and pans as an image does. The toolbar and PageUp, PageDown, Home and End
 * turn the pages; the arrow keys stay the shell's, which step from file to file.
 */
export function createComicViewer(host: HTMLElement, deps: ComicViewerDeps = DEFAULT_DEPS): ComicViewer {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  const surface = createPictureSurface(host);
  const note = doc.createElement('p');
  note.className = 'comic-note';

  // The toolbar, top right, as the PDF viewer's: the page counter, the pages either side, and Fit.
  const tools = doc.createElement('div');
  tools.className = 'cad-tools';
  const toolbar = doc.createElement('div');
  toolbar.className = 'glass hud cad-toolbar';
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', 'Comic tools');
  const counter = doc.createElement('output');
  counter.setAttribute('aria-label', 'Page');
  const button = (text: string, title: string, onClick: () => void): HTMLButtonElement => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.title = title;
    b.setAttribute('aria-label', title);
    b.addEventListener('click', onClick);
    return b;
  };
  const back = button('‹', 'Previous page (PageUp)', () => { void turnTo(page - 1); });
  const on = button('›', 'Next page (PageDown)', () => { void turnTo(page + 1); });
  toolbar.append(back, counter, on, button('Fit', 'Fit to window (F)', () => { surface.fit(); }));
  tools.append(toolbar);

  let comic: Comic | null = null;
  /** The page shown or being turned to, from 1. */
  let page = 0;
  /** Stops the turn under way when a newer one starts, or the viewer goes. */
  let turning = new AbortController();
  /** The next page's bytes, read ahead while this one is looked at. */
  let ahead: { page: number; bytes: Promise<Uint8Array<ArrayBuffer>> } | null = null;

  const readPage = (pageNumber: number): Promise<Uint8Array<ArrayBuffer>> => {
    if (ahead?.page === pageNumber) return ahead.bytes;
    return comic ? comic.read(pageNumber - 1) : Promise.reject(new Error('No comic is open.'));
  };

  async function turnTo(pageNumber: number): Promise<void> {
    const count = comic?.pages.length ?? 0;
    const next = Math.min(count, Math.max(1, pageNumber));
    if (!comic || next === page) return;
    page = next;
    counter.textContent = `${String(page)} / ${String(count)}`;
    back.disabled = page === 1;
    on.disabled = page === count;
    turning.abort(new DOMException('Another page was turned to.', 'AbortError'));
    turning = new AbortController();
    const { signal } = turning;
    const name = comic.pages[page - 1] ?? '';
    const bytes = readPage(page);
    // A page named wrongly is still tried by the WebView, which goes by its bytes, and then by ImageMagick.
    const asIs = async (): Promise<Picture> => {
      const url = URL.createObjectURL(new Blob([await bytes], { type: PICTURE_TYPES[getExtension(name)] ?? '' }));
      return { url, release: () => { URL.revokeObjectURL(url); } };
    };
    try {
      // ImageMagick's worker takes the bytes away with it, so it gets a copy: the page may be shown again.
      await surface.show([asIs, async (s) => deps.decode((await bytes).slice(), name, s)], name, signal);
      note.remove();
    } catch (err) {
      if (signal.aborted) return;
      surface.clear();
      note.textContent = err instanceof ViewerError && err.reason === 'too-large' ? TOO_LARGE_PAGE : BROKEN_PAGE;
      host.prepend(note);
    }
    const following = page + 1;
    ahead = following <= count ? { page: following, bytes: comic.read(following - 1) } : null;
    // Its failure is that page's, when it is turned to.
    ahead?.bytes.catch(() => undefined);
  }

  // PageUp, PageDown, Home and End are this viewer's (help/keys.ts); F and 1 are the shell's.
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || host.closest('[inert]')) return;
    if (e.key === 'PageDown') void turnTo(page + 1);
    else if (e.key === 'PageUp') void turnTo(page - 1);
    else if (e.key === 'Home') void turnTo(1);
    else if (e.key === 'End') void turnTo(comic?.pages.length ?? 0);
    else return;
    e.preventDefault();
  };

  return {
    hudControls: [surface.readout],
    get pageCount() { return comic?.pages.length ?? 0; },
    goToPage: turnTo,

    async load(file, signal, progress) {
      const opened = await deps.open(file.path, signal, progress);
      signal.throwIfAborted();
      comic = opened;
      const stop = (): void => { turning.abort(signal.reason); };
      signal.addEventListener('abort', stop, { once: true });
      await turnTo(1);
      signal.removeEventListener('abort', stop);
      signal.throwIfAborted();
      if (opened.incomplete) {
        const mark = doc.createElement('span');
        mark.className = 'comic-incomplete';
        mark.textContent = INCOMPLETE;
        mark.title = INCOMPLETE_HINT;
        mark.setAttribute('role', 'note');
        mark.setAttribute('aria-label', INCOMPLETE_HINT);
        on.after(mark);
      }
      host.append(tools);
      win?.addEventListener('keydown', onKeyDown);
    },

    dispose() {
      turning.abort(new DOMException('The comic was closed.', 'AbortError'));
      win?.removeEventListener('keydown', onKeyDown);
      comic = null;
      ahead = null;
      note.remove();
      tools.remove();
      surface.dispose();
    },

    fit: () => { surface.fit(); },
    actualSize: () => { surface.actualSize(); },
    snapshot: (rect) => surface.snapshot(rect),
  };
}
