import './html.css';
import { bindLinks, bindPictures, followLink } from '../documents/bind';
import { createSafeFrame, fillFrame, keyPasser, loadFrame } from '../documents/frame';
import { localStyles, readHtml } from '../documents/html';
import { createPictureLoader, type PictureLoader } from '../documents/pictures';
import { readTextFile } from '../documents/read-text';
import { COPY_HINT, type Viewer, type ViewerFactory } from './types';

/**
 * The HTML safe preview (spec/requirements/documents, "HTML"), as design/html-preview.html shows it:
 * the page in a frame on a white sheet. The frame is sandboxed without scripts, so nothing in the page
 * ever runs, and its content security policy allows no network. The page is cleaned first (styles kept). Its
 * pictures and fonts are in-memory copies of files in its own folder, its style sheets are read from there
 * as text, and every `url()` and `@import` in its CSS, linked, inline or in a `style` attribute, is made
 * local the same way or dropped. Everything else is skipped. A click on a web link opens the default browser
 * (documents/frame.ts).
 */
export const createHtmlViewer: ViewerFactory = (host) => {
  const doc = host.ownerDocument;
  let region: HTMLElement | null = null;
  let pictures: PictureLoader | null = null;

  const viewer: Viewer = {
    noSnip: COPY_HINT,

    async load(file, signal) {
      const page = readHtml(await readTextFile(file.path, signal));
      bindLinks(page.root);
      const loader = createPictureLoader(file.path, signal);
      pictures = loader;
      const [styles] = await Promise.all([localStyles(page, loader), bindPictures(page.root, (ref) => loader.load(ref))]);
      signal.throwIfAborted();

      const frame = createSafeFrame(doc, 'HTML safe preview');
      const view = await loadFrame(frame, signal, () => {
        const paper = doc.createElement('div');
        paper.className = 'frame-paper';
        paper.append(frame);
        region = doc.createElement('section');
        region.className = 'document';
        region.append(paper);
        host.classList.add('html-view');
        host.append(region);
      });
      fillFrame(view, page.root, styles);
      view.addEventListener('click', followLink);
      view.addEventListener('auxclick', followLink);
      view.addEventListener('keydown', keyPasser(doc));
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
