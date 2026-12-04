import './markdown.css';
import { bindLinks, bindPictures, followLink } from '../documents/bind';
import { renderMarkdown } from '../documents/markdown';
import { createPictureLoader, type PictureLoader } from '../documents/pictures';
import { readTextFile } from '../documents/read-text';
import { COPY_HINT, type Viewer, type ViewerFactory } from './types';

/**
 * The Markdown viewer (spec/requirements/documents, "Markdown" and "Links"), as design/markdown.html
 * shows it: the file rendered on a white sheet, with no source view. The HTML marked makes, and any
 * HTML written in the file, is cleaned before it is shown; pictures come only from the file's own
 * folder, and a link to a web page opens in the default browser when clicked. The sheet is a
 * focusable, scrolling region, so PageUp and PageDown scroll it and Ctrl+C copies what is selected.
 */
export const createMarkdownViewer: ViewerFactory = (host) => {
  const doc = host.ownerDocument;
  let region: HTMLElement | null = null;
  let pictures: PictureLoader | null = null;

  const viewer: Viewer = {
    noSnip: COPY_HINT,

    async load(file, signal) {
      const content = renderMarkdown(await readTextFile(file.path, signal));
      bindLinks(content);
      const loader = createPictureLoader(file.path, signal);
      pictures = loader;
      await bindPictures(content, (ref) => loader.load(ref));
      signal.throwIfAborted();

      const paper = doc.createElement('article');
      paper.className = 'paper';
      paper.append(content);
      region = doc.createElement('section');
      region.className = 'document';
      region.tabIndex = 0;
      region.setAttribute('aria-label', 'Document');
      region.append(paper);
      region.addEventListener('click', followLink);
      region.addEventListener('auxclick', followLink);
      host.classList.add('markdown-view');
      host.append(region);

      // Focus puts the keys that scroll and copy to work at once, without a focus ring the user
      // didn't ask for: it shows once they Tab away and back.
      const shown = region;
      shown.dataset.quiet = '';
      shown.addEventListener('blur', () => { delete shown.dataset.quiet; }, { once: true });
      shown.focus({ preventScroll: true });
    },

    dispose() {
      region?.remove();
      region = null;
      pictures?.release();
      pictures = null;
      host.classList.remove('markdown-view');
    },

    // The text is selected and copied, so there is no picture to snip.
    snapshot: () => Promise.resolve(null),
  };
  return viewer;
};
