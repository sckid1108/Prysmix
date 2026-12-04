import './html.css';
import { bindLinks, bindPictures, followLink } from '../documents/bind';
import { FRAME_PAGE, localStyles, readHtml } from '../documents/html';
import { createPictureLoader, type PictureLoader } from '../documents/pictures';
import { readTextFile } from '../documents/read-text';
import { COPY_HINT, type Viewer, type ViewerFactory, ViewerError } from './types';

/**
 * The HTML safe preview (spec/requirements/documents, "HTML"), as design/html-preview.html shows it:
 * the page in a frame on a white sheet. The frame is sandboxed without scripts, so nothing in the page
 * ever runs, and its content security policy allows no network. The page is cleaned first (styles kept). Its
 * pictures and fonts are in-memory copies of files in its own folder, its style sheets are read from there
 * as text, and every `url()` and `@import` in its CSS, linked, inline or in a `style` attribute, is made
 * local the same way or dropped. Everything else is skipped. A click on a web link opens the default browser. The frame keeps the page's own origin and no
 * more: that lets this viewer hear the clicks and keys inside it, which a frame with no scripts can't
 * report any other way.
 */
export const createHtmlViewer: ViewerFactory = (host) => {
  const doc = host.ownerDocument;
  let region: HTMLElement | null = null;
  let pictures: PictureLoader | null = null;

  /** The shell's keys (the arrows between files, F, ?) don't reach the page from inside the frame, so they are passed on. */
  const passKey = (event: KeyboardEvent): void => {
    const copy = new KeyboardEvent(event.type, event);
    doc.dispatchEvent(copy);
    if (copy.defaultPrevented) event.preventDefault();
  };

  const viewer: Viewer = {
    noSnip: COPY_HINT,

    async load(file, signal) {
      const page = readHtml(await readTextFile(file.path, signal));
      bindLinks(page.root);
      const loader = createPictureLoader(file.path, signal);
      pictures = loader;
      const [styles] = await Promise.all([localStyles(page, loader), bindPictures(page.root, (ref) => loader.load(ref))]);
      signal.throwIfAborted();

      const frame = doc.createElement('iframe');
      frame.title = 'HTML safe preview';
      frame.setAttribute('sandbox', 'allow-same-origin');
      frame.srcdoc = FRAME_PAGE;
      // Waits for the frame's own page, and stops at once if the file is overtaken: a frame that is
      // removed before it loads may never say so.
      const ready = new Promise<void>((resolve, reject) => {
        const loaded = (): void => {
          signal.removeEventListener('abort', overtaken);
          resolve();
        };
        const overtaken = (): void => {
          frame.removeEventListener('load', loaded);
          reject(signal.reason as Error);
        };
        signal.addEventListener('abort', overtaken, { once: true });
        frame.addEventListener('load', loaded, { once: true });
      });
      const paper = doc.createElement('div');
      paper.className = 'frame-paper';
      paper.append(frame);
      region = doc.createElement('section');
      region.className = 'document';
      region.append(paper);
      host.classList.add('html-view');
      host.append(region);
      await ready;
      signal.throwIfAborted();

      const view = frame.contentDocument;
      if (!view) throw new ViewerError('damaged');
      for (const css of styles) {
        const element = view.createElement('style');
        element.textContent = css;
        view.head.append(element);
      }
      // The page's own <html> and <body> attributes (class, style, lang) and the body's content, as cleaned.
      const body = page.root.querySelector('body');
      for (const [from, to] of [[page.root, view.documentElement], [body, view.body]] as const) {
        for (const { name, value } of from?.attributes ?? []) to.setAttribute(name, value);
      }
      for (const node of body?.childNodes ?? []) view.body.append(view.importNode(node, true));
      view.addEventListener('click', followLink);
      view.addEventListener('auxclick', followLink);
      view.addEventListener('keydown', passKey);
      // Focus puts the keys that scroll and copy to work at once.
      frame.contentWindow?.focus();
    },

    dispose() {
      region?.remove();
      region = null;
      pictures?.release();
      pictures = null;
      host.classList.remove('html-view');
    },

    // The text is selected and copied, so there is no picture to snip.
    snapshot: () => Promise.resolve(null),
  };
  return viewer;
};
