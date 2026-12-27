import './office.css';
import { ANCHOR, INTERNAL_LINK } from '../books/markup';
import { followLink } from '../documents/bind';
import { createSafeFrame, fillFrame, keyPasser, loadFrame } from '../documents/frame';
import { type OfficeDocument, openOfficeDocument } from '../office/document';
import { pageTools, stepZoom, withinZoom } from './page-tools';
import { COPY_HINT, type Viewer } from './types';
import { percent, wheelFactor } from './zoom';

/** The room the page's own scrollbar takes, which is always there. */
const SCROLLBAR = 17;

/**
 * The viewer for word-processor files (spec/requirements/documents, "Word, Rich Text and OpenDocument"): the document's
 * pages in the frame the HTML preview uses, so nothing in one runs or reaches the web. They open fitted to the window's
 * width. A link within the document goes to its place in it, and a web link opens in the browser.
 */
export function createOfficeViewer(host: HTMLElement, open: typeof openOfficeDocument = openOfficeDocument): Viewer {
  const doc = host.ownerDocument;
  const frame = createSafeFrame(doc, 'Document');
  const region = doc.createElement('section');
  region.className = 'document';
  region.append(frame);
  const readout = doc.createElement('output');
  readout.setAttribute('aria-label', 'Zoom');
  /** Does what a button says, and hands the keys back to the page. */
  const then = (act: () => void) => (): void => { act(); frame.contentWindow?.focus(); };
  const tools = pageTools(doc, 'Document tools', readout, [
    { text: '−', title: 'Zoom out', named: true, onClick: then(() => { setScale(stepZoom(scale, -1)); }) },
    { text: '+', title: 'Zoom in', named: true, onClick: then(() => { setScale(stepZoom(scale, 1)); }) },
    { text: 'Fit', title: 'Fit page width (F)', onClick: then(() => { fit(); }) },
  ]);
  let shown: OfficeDocument | null = null;
  let view: Document | null = null;
  let scale = 1;
  let fitted = true;

  /** Shows the pages at `next`, keeping what is in the middle of the window there. */
  function setScale(next: number, fit = false): void {
    fitted = fit;
    scale = withinZoom(next);
    readout.textContent = percent(scale);
    const area = view?.scrollingElement;
    if (!view || !area) return;
    const middle = (area.scrollTop + area.clientHeight / 2) / Math.max(1, area.scrollHeight);
    view.documentElement.style.setProperty('zoom', String(scale));
    if (area.scrollTop > 0) area.scrollTop = middle * area.scrollHeight - area.clientHeight / 2;
  }
  const fit = (): void => {
    if (shown && shown.width > 0) setScale((frame.clientWidth - SCROLLBAR) / shown.width, true);
  };

  const onClick = (event: MouseEvent): void => {
    const link = event.target !== null && 'closest' in event.target ? (event.target as Element).closest(`a[${INTERNAL_LINK}]`) : null;
    if (!link) {
      followLink(event);
      return;
    }
    event.preventDefault();
    if (event.type !== 'click') return;
    const wanted = link.getAttribute(INTERNAL_LINK);
    [...view?.querySelectorAll(`[${ANCHOR}]`) ?? []].find((place) => place.getAttribute(ANCHOR) === wanted)?.scrollIntoView();
  };
  // Ctrl + wheel (and a touchpad pinch, which comes as one) zooms the pages, never the whole app.
  const onWheel = (event: WheelEvent): void => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    setScale(scale * wheelFactor(event.deltaY, event.deltaMode));
  };
  const resizer = new ResizeObserver(() => { if (fitted) fit(); });

  return {
    noSnip: COPY_HINT,
    fit,

    async load(file, signal) {
      shown = await open(file.path, signal);
      view = await loadFrame(frame, signal, () => {
        host.classList.add('office');
        host.append(region, tools);
      });
      fillFrame(view, shown.root, shown.styles);
      fit();
      view.addEventListener('click', onClick);
      view.addEventListener('auxclick', onClick);
      view.addEventListener('keydown', keyPasser(doc));
      view.addEventListener('wheel', onWheel, { passive: false });
      resizer.observe(frame);
      frame.contentWindow?.focus();
    },

    dispose() {
      resizer.disconnect();
      region.remove();
      tools.remove();
      shown?.release();
      shown = null;
      view = null;
      host.classList.remove('office');
    },

    // The text is selected and copied, so there is no picture to snip.
    snapshot: () => Promise.resolve(null),
  };
}
