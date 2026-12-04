import './text.css';
import { getExtension } from '../../shared/formats';
import { highlight, prettyJson, type Run } from '../documents/highlight';
import { readTextFile } from '../documents/read-text';
import { COPY_HINT, type Viewer, type ViewerFactory } from './types';

/** The runs as text nodes and spans, built node by node: no markup is ever parsed. */
function buildRuns(doc: Document, runs: readonly Run[]): DocumentFragment {
  const fragment = doc.createDocumentFragment();
  for (const { text, classes } of runs) {
    if (classes) {
      const span = doc.createElement('span');
      span.className = classes;
      span.textContent = text;
      fragment.append(span);
    } else {
      fragment.append(doc.createTextNode(text));
    }
  }
  return fragment;
}

/**
 * The text, data and code viewer (spec/requirements/documents, "Text and code"), as
 * design/json.html and design/code.html show it: the file on a white sheet in a fixed-width font,
 * long lines wrapped, code and data highlighted and JSON laid out neatly. The sheet is a
 * focusable, scrolling region, so PageUp and PageDown scroll it and Ctrl+C copies what is selected.
 */
export const createTextViewer: ViewerFactory = (host) => {
  const doc = host.ownerDocument;
  let region: HTMLElement | null = null;

  const viewer: Viewer = {
    noSnip: COPY_HINT,

    async load(file, signal) {
      const read = await readTextFile(file.path, signal);
      const extension = getExtension(file.path);
      const pretty = extension === 'json' ? prettyJson(read) : null;
      const text = pretty ?? read;
      // Invalid JSON is shown as it is, in plain text.
      const runs = extension === 'json' && pretty === null ? null : highlight(text, extension);

      const code = doc.createElement('code');
      code.append(runs ? buildRuns(doc, runs) : doc.createTextNode(text));
      const source = doc.createElement('pre');
      source.className = 'source';
      source.append(code);
      region = doc.createElement('section');
      region.className = 'document';
      region.tabIndex = 0;
      region.setAttribute('aria-label', 'File contents');
      region.append(source);
      host.classList.add('text-view');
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
      host.classList.remove('text-view');
    },

    // The text is selected and copied, so there is no picture to snip.
    snapshot: () => Promise.resolve(null),
  };
  return viewer;
};
