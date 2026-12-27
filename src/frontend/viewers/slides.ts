import './slides.css';
import { PptxViewer } from '@aiden0z/pptx-renderer';
import { tiny } from '../../shared/bridge';
import { followLink, webLink } from '../documents/bind';
import { MAX_UNPACKED_BYTES, readOfficeFile } from '../office/file';
import { pageTools, stepZoom, withinZoom } from './page-tools';
import { COPY_HINT, type Viewer, ViewerError } from './types';
import { wheelFactor } from './zoom';

/** What the slides lie on. They are drawn in a tree of their own, which the app's styles don't reach. */
const SHEET = `
:host { display: block; }
a { color: inherit; }
img, video { max-width: none; }`;

/** The renderer's own way of following a link, which would open a window of the app's: `url` is on the web. */
interface Navigation { slideIndex?: number; url?: string }

/**
 * The presentation viewer (spec/requirements/documents, "Presentations"): the slides one under another, as they are
 * laid out, with their pictures, tables and charts, but not their animations. Only those near the view are drawn.
 * Nothing in a presentation runs, and nothing it points to on the web is fetched. The toolbar counts the slides and
 * zooms; PageUp, PageDown, Home and End go from slide to slide.
 */
export function createSlidesViewer(host: HTMLElement, read: typeof readOfficeFile = readOfficeFile): Viewer {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  const area = doc.createElement('div');
  area.className = 'slide-pages';
  area.tabIndex = 0;
  area.setAttribute('aria-label', 'Slides');
  const counter = doc.createElement('output');
  counter.setAttribute('aria-label', 'Slide');
  let slides: PptxViewer | null = null;
  /** 1 is fitted to the width. */
  let zoom = 1;
  let shown = 0;

  const tools = pageTools(doc, 'Slide tools', counter, [
    { text: '−', title: 'Zoom out', named: true, onClick: () => { setZoom(stepZoom(zoom, -1)); } },
    { text: '+', title: 'Zoom in', named: true, onClick: () => { setZoom(stepZoom(zoom, 1)); } },
    { text: 'Fit', title: 'Fit page width (F)', onClick: () => { setZoom(1); } },
  ]);

  function setZoom(next: number): void {
    const wanted = withinZoom(next);
    if (!slides || wanted === zoom) return;
    zoom = wanted;
    void slides.setZoom(zoom * 100).catch(() => undefined);
  }

  function count(slide: number): void {
    shown = slide;
    counter.textContent = `${String(slide + 1)} / ${String(slides?.slideCount ?? 0)}`;
  }

  function goTo(slide: number): void {
    const last = (slides?.slideCount ?? 0) - 1;
    const wanted = Math.min(last, Math.max(0, slide));
    if (!slides || wanted < 0) return;
    count(wanted);
    void slides.goToSlide(wanted, { block: 'start', behavior: 'instant' }).catch(() => undefined);
  }

  // PageUp, PageDown, Home and End are this viewer's (help/keys.ts); F is the shell's, which calls fit().
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || host.closest('[inert]')) return;
    if (e.key === 'PageDown') goTo(shown + 1);
    else if (e.key === 'PageUp') goTo(shown - 1);
    else if (e.key === 'Home') goTo(0);
    else if (e.key === 'End') goTo(Infinity);
    else return;
    e.preventDefault();
  };
  // Ctrl + wheel (and a touchpad pinch, which comes as one) zooms the slides, never the whole app.
  const onWheel = (e: WheelEvent): void => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    setZoom(zoom * wheelFactor(e.deltaY, e.deltaMode));
  };

  return {
    noSnip: COPY_HINT,
    fit: () => { setZoom(1); },

    async load(file, signal) {
      const { bytes, kind } = await read(file.path, signal);
      if (kind !== 'powerpoint') throw new ViewerError('damaged');
      const holder = doc.createElement('div');
      const tree = holder.attachShadow({ mode: 'open' });
      const style = doc.createElement('style');
      style.textContent = SHEET;
      const column = doc.createElement('div');
      tree.append(style, column);
      tree.addEventListener('click', (e) => { followLink(e as MouseEvent); });
      tree.addEventListener('auxclick', (e) => { followLink(e as MouseEvent); });
      area.append(holder);
      host.classList.add('slides');
      host.append(area, tools);

      const viewer = new PptxViewer(column, {
        externalMedia: 'block',
        // It would look for pdf.js on its own.
        pdfjs: false,
        scrollContainer: area,
        lazyMedia: true,
        lazySlides: true,
        // The file has been looked at already (office/file.ts).
        zipLimits: { maxEntries: 100_000, maxEntryUncompressedBytes: MAX_UNPACKED_BYTES, maxTotalUncompressedBytes: MAX_UNPACKED_BYTES, maxMediaBytes: MAX_UNPACKED_BYTES, maxConcurrency: 8 },
        onSlideChange: count,
      });
      slides = viewer;
      // A shape's link: to another slide, or to the web, which is for the browser.
      Object.assign(viewer, {
        handleNavigate: ({ slideIndex, url }: Navigation) => {
          const web = webLink(url ?? null);
          if (slideIndex !== undefined) goTo(slideIndex);
          else if (web !== null) tiny().app.shell.open(web);
        },
      });
      try {
        await viewer.open(bytes, { signal, listOptions: { windowed: true, initialSlides: 3, batchSize: 4 } });
      } catch {
        signal.throwIfAborted();
        throw new ViewerError('damaged');
      }
      signal.throwIfAborted();
      if (viewer.slideCount === 0) throw new ViewerError('damaged');
      count(0);
      host.addEventListener('wheel', onWheel, { passive: false });
      win?.addEventListener('keydown', onKeyDown);
      area.focus({ preventScroll: true });
    },

    dispose() {
      host.removeEventListener('wheel', onWheel);
      win?.removeEventListener('keydown', onKeyDown);
      slides?.destroy();
      slides = null;
      area.remove();
      tools.remove();
      host.classList.remove('slides');
    },

    // The text is selected and copied, so there is no picture to snip.
    snapshot: () => Promise.resolve(null),
  };
}
