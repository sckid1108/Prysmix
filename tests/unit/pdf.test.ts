import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { GlobalWorkerOptions, PDFDataRangeTransport } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { BundledData, type Cancellable, openPdf, type PdfDocument, type PdfLoading, type PdfPage } from '../../src/frontend/documents/pdfjs';
import { createPdfViewer, fitWidthScale, pageInView, type PdfDeps } from '../../src/frontend/viewers/pdf';
import { stepZoom, ZOOM_STEPS } from '../../src/frontend/viewers/page-tools';
import { ViewerError } from '../../src/frontend/viewers/types';
import type { FileSource } from '../../src/shared/bridge';

const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(new URL(`../fixtures/documents/${name}`, import.meta.url)));
const FILE = { path: 'C:\\Docs\\manual.pdf', kind: 'pdf' } as const;
const MB = 1024 * 1024;
const GB = 1024 * MB;
/** A Letter page at 100%: 612 x 792 points, at 4/3 CSS pixels each. */
const PAGE = { width: 816, height: 1056 };

// --- Just enough DOM for the viewer: Node has none ---

type Listener = (e: unknown) => void;

/** Event listeners by type, as an element or the window keeps them. */
class FakeTarget {
  readonly listeners = new Map<string, Set<Listener>>();
  addEventListener(type: string, listener: Listener): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }
  removeEventListener(type: string, listener: Listener): void { this.listeners.get(type)?.delete(listener); }
  /** Calls every listener for the event's type, and returns the event. */
  dispatch<T extends object>(type: string, event: T = {} as T): T {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener(event);
    return event;
  }
  listenerCount(): number { return [...this.listeners.values()].reduce((n, set) => n + set.size, 0); }
}

class FakeElement extends FakeTarget {
  parent: FakeElement | null = null;
  children: FakeElement[] = [];
  className = '';
  textContent = '';
  title = '';
  type = '';
  tabIndex = -1;
  width = 300;
  height = 150;
  /** The furthest the element scrolls, as a browser keeps scrollTop inside it. */
  maxScroll = Infinity;
  private scrolled = 0;
  get scrollTop(): number { return this.scrolled; }
  set scrollTop(value: number) { this.scrolled = Math.max(0, Math.min(this.maxScroll, value)); }
  scrollHeight = 0;
  offsetTop = 0;
  offsetHeight = 0;
  /** Set when a popup makes the viewer inert. */
  inert = false;
  clientWidth = 1024;
  clientHeight = 600;
  clientLeft = 0;
  clientTop = 0;
  /** Where the element sits on screen, for getBoundingClientRect. */
  box = { left: 0, top: 0, width: 0, height: 0 };
  readonly dataset: Record<string, string> = {};
  readonly attrs = new Map<string, string>();
  readonly classes = new Set<string>();
  readonly style = Object.assign(new Map<string, string>(), {
    setProperty(this: Map<string, string>, name: string, value: string) { this.set(name, value); },
  }) as Map<string, string> & Record<string, string> & { setProperty(name: string, value: string): void };
  readonly classList = {
    add: (...names: string[]) => { for (const n of names) this.classes.add(n); },
    remove: (...names: string[]) => { for (const n of names) this.classes.delete(n); },
  };
  constructor(readonly tag: string, readonly ownerDocument: FakeDocument) { super(); }
  setAttribute(name: string, value: string): void { this.attrs.set(name, value); }
  closest(selector: string): FakeElement | null {
    if (selector !== '[inert]') throw new Error(`closest(${selector}) isn't faked`);
    return this.inert ? this : (this.parent?.closest(selector) ?? null);
  }
  getBoundingClientRect() {
    const { left, top, width, height } = this.box;
    return { left, top, width, height, x: left, y: top, right: left + width, bottom: top + height };
  }
  /** A 2D context that records what's drawn, in order. */
  getContext(): FakeContext { return new FakeContext(this.ownerDocument.drawn); }
  append(...kids: FakeElement[]): void {
    for (const kid of kids) {
      kid.remove();
      kid.parent = this;
      this.children.push(kid);
    }
  }
  prepend(kid: FakeElement): void {
    kid.remove();
    kid.parent = this;
    this.children.unshift(kid);
  }
  replaceWith(next: FakeElement): void {
    const parent = this.parent;
    if (!parent) return;
    next.remove();
    parent.children[parent.children.indexOf(this)] = next;
    next.parent = parent;
    this.parent = null;
  }
  replaceChildren(): void {
    for (const kid of [...this.children]) kid.remove();
  }
  remove(): void {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  /** Every element below this one. */
  all(): FakeElement[] {
    return this.children.flatMap((c) => [c, ...c.all()]);
  }
}

/** The app's canvas colour, which styles.css gives the body. */
const BACKDROP = 'rgb(18, 18, 20)';

type Drawn = readonly [string, ...unknown[]];

class FakeContext {
  fillStyle = '';
  constructor(private readonly drawn: Drawn[]) {}
  fillRect(...args: number[]): void { this.drawn.push(['fillRect', this.fillStyle, ...args]); }
  save(): void { this.drawn.push(['save']); }
  restore(): void { this.drawn.push(['restore']); }
  beginPath(): void { this.drawn.push(['beginPath']); }
  rect(...args: number[]): void { this.drawn.push(['rect', ...args]); }
  clip(): void { this.drawn.push(['clip']); }
  drawImage(image: unknown, ...args: number[]): void { this.drawn.push(['drawImage', image, ...args]); }
  getImageData(_x: number, _y: number, width: number, height: number) { return { width, height }; }
}

class FakeDocument {
  readonly body: FakeElement = new FakeElement('body', this);
  readonly defaultView = Object.assign(new FakeTarget(), {
    devicePixelRatio: 1,
    // Only the body has a colour: the viewer's own elements are see-through.
    getComputedStyle: (element: FakeElement) => ({ backgroundColor: element === this.body ? BACKDROP : 'rgba(0, 0, 0, 0)' }),
  });
  readonly canvases: FakeElement[] = [];
  /** What every snapshot context drew, in order. */
  readonly drawn: Drawn[] = [];
  createElement(tag: string): FakeElement {
    const element = new FakeElement(tag, this);
    if (tag === 'canvas') this.canvases.push(element);
    return element;
  }
}

/** The IntersectionObservers the viewer made, so a test can say which pages are near the view. */
const observers: FakeIntersectionObserver[] = [];
class FakeIntersectionObserver {
  readonly observed: FakeElement[] = [];
  disconnected = false;
  constructor(private readonly callback: (entries: { target: FakeElement; isIntersecting: boolean }[]) => void) {
    observers.push(this);
  }
  observe(element: FakeElement): void { this.observed.push(element); }
  disconnect(): void { this.disconnected = true; }
  /** Reports pages `near` (by number) as near the view, and the rest as not. */
  show(...near: number[]): void {
    this.callback(this.observed.map((target, i) => ({ target, isIntersecting: near.includes(i + 1) })));
  }
}

beforeEach(() => {
  observers.length = 0;
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
  vi.stubGlobal('ResizeObserver', class { observe(): void { /* no layout here */ } disconnect(): void { /* nor here */ } });
});
afterEach(() => { vi.unstubAllGlobals(); });

// --- A fake pdf.js document, recording what the viewer asks of it ---

interface Draw extends Cancellable {
  readonly scale: number;
  readonly cancel: Mock<() => void>;
  finish(): void;
}

/** A task the test settles, as pdf.js's render and layer tasks settle when they're done. */
function task(scale: number, settled: boolean): Draw {
  let finish = (): void => undefined;
  const promise = settled ? Promise.resolve() : new Promise<void>((resolve) => { finish = resolve; });
  return { scale, promise, cancel: vi.fn<() => void>(), finish: () => { finish(); } };
}

function fakePage(settled: boolean) {
  const renders: Draw[] = [];
  const layers: Draw[] = [];
  const page = {
    ...PAGE,
    release: vi.fn(),
    render: vi.fn((canvas: HTMLCanvasElement, scale: number) => {
      canvas.width = Math.floor(PAGE.width * scale);
      canvas.height = Math.floor(PAGE.height * scale);
      const draw = task(scale, settled);
      renders.push(draw);
      return draw;
    }),
    drawLayers: vi.fn((_element: HTMLElement, scale: number) => {
      const draw = task(scale, true);
      layers.push(draw);
      return draw;
    }),
  } satisfies PdfPage;
  return Object.assign(page, { renders, layers });
}

function fakeDocument(pageCount: number, { settled = true } = {}) {
  const pages = Array.from({ length: pageCount }, () => fakePage(settled));
  const pdf: PdfDocument = {
    pageCount,
    page: (n) => {
      const page = pages[n - 1];
      return page ? Promise.resolve(page) : Promise.reject(new Error(`no page ${n}`));
    },
  };
  return { pdf, pages };
}

/** The viewer's file and pdf.js, with `opened` settling how the test says. */
function setUp(opened: Promise<PdfDocument>, size = 1000) {
  const doc = new FakeDocument();
  const host = doc.createElement('div');
  const destroy = vi.fn(() => Promise.resolve());
  const read = vi.fn<FileSource['read']>(() => Promise.resolve(new Uint8Array(0)));
  const deps = {
    openSource: vi.fn<PdfDeps['openSource']>(() => Promise.resolve({ size, read })),
    open: vi.fn<PdfDeps['open']>((): PdfLoading => ({ promise: opened, destroy })),
  } satisfies PdfDeps;
  const viewer = createPdfViewer(host as unknown as HTMLElement, deps);
  const column = (): FakeElement | undefined => host.children.find((c) => c.className === 'pdf-pages');
  const pageElements = (): FakeElement[] => column()?.children ?? [];
  return { doc, host, deps, read, destroy, viewer, column, pageElements };
}

const never = (): AbortSignal => new AbortController().signal;
/** Lets pending promise callbacks run. */
const settle = async (): Promise<void> => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

describe('the PDF viewer opening a file', () => {
  it('opens the file to be read in pieces, hands it to pdf.js, and lays out every page in a column, fitted to the width', async () => {
    const { pdf } = fakeDocument(3);
    const { host, deps, viewer, column, pageElements } = setUp(Promise.resolve(pdf));
    await viewer.load(FILE, never());

    expect(deps.openSource).toHaveBeenCalledWith(FILE.path);
    expect(deps.open).toHaveBeenCalledWith(await deps.openSource.mock.results[0]?.value);
    expect(host.classes.has('pdf')).toBe(true);
    expect(column()?.attrs.get('aria-label')).toBe('PDF pages');
    expect(viewer.pageCount).toBe(3);
    expect(pageElements().map((p) => p.dataset.page)).toEqual(['1', '2', '3']);

    // 1024 px wide, less 20 px each side, over a page 816 px wide at 100%.
    const fitted = (1024 - 40) / PAGE.width;
    expect(viewer.scale).toBeCloseTo(fitted);
    for (const element of pageElements()) {
      expect(parseFloat(element.style.width ?? '')).toBeCloseTo(PAGE.width * fitted);
      expect(parseFloat(element.style.height ?? '')).toBeCloseTo(PAGE.height * fitted);
    }
    // Fitted past 100%, it still opens at the top of the first page, not zoomed about the middle.
    expect(fitted).toBeGreaterThan(1);
    expect(column()?.scrollTop).toBe(0);
  });

  it('draws only the pages near the view, each with its text and annotation layers, and frees those that leave it', async () => {
    const { pdf, pages } = fakeDocument(4);
    const { viewer, pageElements } = setUp(Promise.resolve(pdf));
    await viewer.load(FILE, never());
    const [observer] = observers;
    if (!observer) throw new Error('no IntersectionObserver');
    expect(observer.observed).toEqual(pageElements());

    observer.show(1, 2);
    await settle();
    expect(pages.map((p) => p.render.mock.calls.length)).toEqual([1, 1, 0, 0]);
    expect(pages[0]?.renders[0]?.scale).toBeCloseTo(viewer.scale);
    expect(pages.map((p) => p.drawLayers.mock.calls.length)).toEqual([1, 1, 0, 0]);
    const [first, second] = pageElements();
    expect(first?.children[0]?.tag).toBe('canvas');
    expect(second?.children[0]?.tag).toBe('canvas');

    // Scrolled on: page 1 leaves the view, page 3 comes into it.
    const firstCanvas = first?.children[0];
    observer.show(2, 3);
    await settle();
    expect(first?.children).toEqual([]);
    expect(firstCanvas?.width).toBe(0);
    expect(pages[0]?.layers[0]?.cancel).toHaveBeenCalled();
    expect(pages[0]?.release).toHaveBeenCalled();
    expect(pages.map((p) => p.render.mock.calls.length)).toEqual([1, 1, 1, 0]);
  });

  it('zooms in and out a step at a time, redrawing the pages in view at the new scale, and fits again', async () => {
    const { pdf, pages } = fakeDocument(2);
    const { viewer, pageElements } = setUp(Promise.resolve(pdf));
    await viewer.load(FILE, never());
    observers[0]?.show(1);
    await settle();
    const fitted = viewer.scale;

    viewer.zoomIn();
    expect(viewer.scale).toBe(1.25);
    expect(parseFloat(pageElements()[0]?.style.width ?? '')).toBeCloseTo(PAGE.width * 1.25);
    await settle();
    expect(pages[0]?.renders.map((r) => r.scale)).toEqual([fitted, 1.25]);
    // The new drawing took the old one's place.
    expect(pageElements()[0]?.children.filter((c) => c.tag === 'canvas')).toHaveLength(1);

    viewer.zoomOut();
    viewer.zoomOut();
    expect(viewer.scale).toBe(1);
    viewer.fit();
    expect(viewer.scale).toBeCloseTo(fitted);
  });

  it('snips the app\'s backdrop and the drawn pages, clipped to the column\'s view', async () => {
    const { pdf } = fakeDocument(2);
    const { doc, viewer, column, pageElements } = setUp(Promise.resolve(pdf));
    await viewer.load(FILE, never());
    observers[0]?.show(1, 2);
    await settle();
    const area = column();
    const [first, second] = pageElements().map((p) => p.children[0]);
    if (!area || !first || !second) throw new Error('no pages drawn');
    // The column sits 100 px in and 50 px down, inside a 2 px edge. Page 1 is scrolled
    // partly above it; page 2 lies wholly outside the snip.
    area.box = { left: 100, top: 50, width: 1028, height: 604 };
    area.clientLeft = 2;
    area.clientTop = 2;
    first.box = { left: 120, top: -150, width: 984, height: 1273 };
    second.box = { left: 120, top: 1143, width: 984, height: 1273 };

    const image = await viewer.snapshot({ x: 10, y: 20, width: 1200, height: 800 });
    expect(image).toEqual({ width: 1200, height: 800 });
    expect(doc.drawn).toEqual([
      ['fillRect', BACKDROP, 0, 0, 1200, 800],
      ['save'],
      ['beginPath'],
      ['rect', 92, 32, 1024, 600],
      ['clip'],
      ['drawImage', first, 110, -170, 984, 1273],
      ['restore'],
    ]);
  });

  it('steps through the zoom levels and stops at either end', () => {
    expect(stepZoom(1, 1)).toBe(1.1);
    expect(stepZoom(1, -1)).toBe(0.9);
    expect(stepZoom(1.2, 1)).toBe(1.25);
    expect(stepZoom(1.2, -1)).toBe(1.1);
    expect(stepZoom(ZOOM_STEPS[ZOOM_STEPS.length - 1] ?? 0, 1)).toBe(4);
    expect(stepZoom(0.25, -1)).toBe(0.25);
    expect(fitWidthScale(PAGE.width, 100_000)).toBe(4);
    expect(fitWidthScale(PAGE.width, 100)).toBe(0.25);
  });
});

/** A key press, as the window's keydown listeners get it. */
const keyDown = (key: string, held: Partial<Record<'ctrlKey' | 'altKey' | 'metaKey' | 'defaultPrevented', boolean>> = {}) =>
  ({ key, ctrlKey: false, altKey: false, metaKey: false, defaultPrevented: false, ...held, preventDefault: vi.fn() });

/** Lays the pages out as the browser would: each as tall as the viewer sized it, 20 px apart. */
function layOut(area: FakeElement, pages: FakeElement[]): void {
  let top = 0;
  for (const page of pages) {
    page.offsetTop = top;
    page.offsetHeight = parseFloat(page.style.height ?? '0');
    top += page.offsetHeight + 20;
  }
  area.scrollHeight = top - 20;
  area.maxScroll = area.scrollHeight - area.clientHeight;
}

/** A viewer showing `pageCount` pages, laid out, with its toolbar's parts. */
async function opened(pageCount: number) {
  const { pdf } = fakeDocument(pageCount);
  const setup = setUp(Promise.resolve(pdf));
  await setup.viewer.load(FILE, never());
  const area = setup.column();
  if (!area) throw new Error('no column');
  layOut(area, setup.pageElements());
  const tools = setup.host.children.find((c) => c.className === 'cad-tools');
  const toolbar = tools?.children[0];
  const [counter, zoomOut, zoomIn, fit] = toolbar?.children ?? [];
  if (!toolbar || !counter || !zoomOut || !zoomIn || !fit) throw new Error('no toolbar');
  const win = setup.doc.defaultView;
  return { ...setup, area, tools, toolbar, counter, zoomOut, zoomIn, fit, win, press: (key: string) => win.dispatch('keydown', keyDown(key)) };
}

describe('the PDF toolbar, keys and wheel', () => {
  it('puts the toolbar top right, as design/pdf.html has it: the page counter, zoom out and in, and Fit', async () => {
    const { toolbar, counter, zoomOut, zoomIn, fit } = await opened(12);
    expect(toolbar.className).toBe('glass hud cad-toolbar');
    expect(toolbar.attrs.get('role')).toBe('group');
    expect(toolbar.attrs.get('aria-label')).toBe('PDF tools');
    expect([counter.tag, counter.attrs.get('aria-label'), counter.textContent]).toEqual(['output', 'Page', '1 / 12']);
    expect([zoomOut, zoomIn, fit].map((b) => [b.tag, b.type, b.textContent, b.title, b.attrs.get('aria-label')])).toEqual([
      ['button', 'button', '−', 'Zoom out', 'Zoom out'],
      ['button', 'button', '+', 'Zoom in', 'Zoom in'],
      ['button', 'button', 'Fit', 'Fit page width (F)', undefined],
    ]);
  });

  it('zooms with its buttons, and Fit fits the page width again', async () => {
    const { viewer, zoomOut, zoomIn, fit } = await opened(2);
    const fitted = viewer.scale;
    zoomIn.dispatch('click');
    expect(viewer.scale).toBe(1.25);
    zoomOut.dispatch('click');
    expect(viewer.scale).toBe(1.1);
    zoomOut.dispatch('click');
    expect(viewer.scale).toBe(1);
    fit.dispatch('click');
    expect(viewer.scale).toBeCloseTo(fitted);
  });

  it('counts the page in view as the column scrolls', async () => {
    const { area, counter, pageElements } = await opened(4);
    const [, second, third] = pageElements();
    if (!second || !third) throw new Error('no pages');
    area.scrollTop = second.offsetTop + 100;
    area.dispatch('scroll');
    expect(counter.textContent).toBe('2 / 4');
    // Page 3 now fills more than half the view.
    area.scrollTop = third.offsetTop - 200;
    area.dispatch('scroll');
    expect(counter.textContent).toBe('3 / 4');
    area.scrollTop = area.maxScroll;
    area.dispatch('scroll');
    expect(counter.textContent).toBe('4 / 4');
  });

  it('goes a page down and up with PageDown and PageUp, and to the first and last with Home and End', async () => {
    const { area, counter, pageElements, press } = await opened(4);
    const tops = pageElements().map((p) => p.offsetTop);
    const pageDown = press('PageDown');
    expect(pageDown.preventDefault).toHaveBeenCalled();
    expect([area.scrollTop, counter.textContent]).toEqual([tops[1], '2 / 4']);
    press('PageDown');
    expect([area.scrollTop, counter.textContent]).toEqual([tops[2], '3 / 4']);
    press('PageUp');
    expect([area.scrollTop, counter.textContent]).toEqual([tops[1], '2 / 4']);
    press('End');
    expect([area.scrollTop, counter.textContent]).toEqual([tops[3], '4 / 4']);
    // There's no page past the last.
    press('PageDown');
    expect(counter.textContent).toBe('4 / 4');
    press('Home');
    expect([area.scrollTop, counter.textContent]).toEqual([0, '1 / 4']);
    press('PageUp');
    expect([area.scrollTop, counter.textContent]).toEqual([0, '1 / 4']);
  });

  it('keeps the page it went to near the end, where the column can\'t scroll that page to the top', async () => {
    const { area, counter, viewer, press } = await opened(4);
    // In a view this tall, page 3's top lies past the column's furthest scroll.
    area.clientHeight = 2700;
    layOut(area, area.children);
    viewer.goToPage(3);
    expect(area.scrollTop).toBe(area.maxScroll);
    area.dispatch('scroll');
    expect(counter.textContent).toBe('3 / 4');
    press('PageUp');
    area.dispatch('scroll');
    expect(counter.textContent).toBe('2 / 4');
    // Scrolled on by the user, the counter reads the view again.
    area.scrollTop = area.maxScroll;
    area.dispatch('scroll');
    expect(counter.textContent).toBe('4 / 4');
  });

  it('leaves keys alone with Ctrl, Alt or the Windows key held, once handled, and behind a popup', async () => {
    const { host, area, counter, win } = await opened(4);
    for (const held of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { defaultPrevented: true }] as const) {
      const e = win.dispatch('keydown', keyDown('PageDown', held));
      expect(e.preventDefault).not.toHaveBeenCalled();
    }
    host.inert = true;
    win.dispatch('keydown', keyDown('End'));
    expect([area.scrollTop, counter.textContent]).toEqual([0, '1 / 4']);
    // Other keys are the shell's, or the WebView's.
    host.inert = false;
    for (const key of ['f', 'ArrowRight', 'c', ' ']) expect(win.dispatch('keydown', keyDown(key)).preventDefault).not.toHaveBeenCalled();
  });

  it('zooms with Ctrl + wheel, never the whole app, and leaves a plain wheel to scroll', async () => {
    const { host, viewer } = await opened(2);
    const fitted = viewer.scale;
    const plain = host.dispatch('wheel', { ctrlKey: false, deltaY: -100, deltaMode: 0, preventDefault: vi.fn() });
    expect(plain.preventDefault).not.toHaveBeenCalled();
    expect(viewer.scale).toBe(fitted);
    const zoom = host.dispatch('wheel', { ctrlKey: true, deltaY: -100, deltaMode: 0, preventDefault: vi.fn() });
    expect(zoom.preventDefault).toHaveBeenCalled();
    expect(viewer.scale).toBeCloseTo(fitted * Math.exp(0.2));
    host.dispatch('wheel', { ctrlKey: true, deltaY: 100, deltaMode: 0, preventDefault: vi.fn() });
    expect(viewer.scale).toBeCloseTo(fitted);
  });

  it('takes the toolbar down and stops listening when it goes', async () => {
    const { host, area, win, viewer, press } = await opened(3);
    viewer.dispose();
    expect(host.children).toEqual([]);
    expect([host.listenerCount(), area.listenerCount(), win.listenerCount()]).toEqual([0, 0, 0]);
    press('End');
    expect(area.scrollTop).toBe(0);
  });

  it('finds the page in view: the first filling half the view or showing half itself, and the last at the end', () => {
    // Pages 1000 px tall, 20 px apart, in a view 600 px tall.
    const tall = (i: number) => ({ top: i * 1020, height: 1000 });
    const view = (scrollTop: number) => ({ scrollTop, clientHeight: 600, scrollHeight: 5 * 1020 - 20 });
    expect(pageInView(5, tall, view(0))).toBe(1);
    expect(pageInView(5, tall, view(690))).toBe(1);
    expect(pageInView(5, tall, view(720))).toBe(2);
    expect(pageInView(5, tall, view(5080 - 600))).toBe(5);
    // Small pages, 200 px tall: the first one mostly shown.
    const small = (i: number) => ({ top: i * 220, height: 200 });
    expect(pageInView(10, small, { scrollTop: 330, clientHeight: 600, scrollHeight: 2180 })).toBe(3);
    // Everything fits: the first page, not the last.
    expect(pageInView(2, small, { scrollTop: 0, clientHeight: 600, scrollHeight: 420 })).toBe(1);
    expect(pageInView(0, small, view(0))).toBe(0);
  });
});

describe('the PDF viewer refusing a file', () => {
  it('gives the password card for a protected PDF', async () => {
    const { viewer } = setUp(Promise.reject(new ViewerError('password')));
    await expect(viewer.load(FILE, never())).rejects.toMatchObject({ reason: 'password' });
  });

  it('gives the damaged card for a PDF pdf.js can\'t read, or whose first page fails', async () => {
    const { viewer } = setUp(Promise.reject(new Error('Invalid PDF structure')));
    await expect(viewer.load(FILE, never())).rejects.toMatchObject({ reason: 'damaged' });
    const { viewer: noPages } = setUp(Promise.resolve(fakeDocument(0).pdf));
    await expect(noPages.load(FILE, never())).rejects.toMatchObject({ reason: 'damaged' });
  });

  it('gives the too-large card past 1 GB, without reading the file', async () => {
    const { viewer, deps, read } = setUp(Promise.resolve(fakeDocument(1).pdf), GB + 1);
    await expect(viewer.load(FILE, never())).rejects.toMatchObject({ reason: 'too-large' });
    expect(deps.open).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });

  // 300 MB is past the old 200 MB limit: the owner's test book is 305.7 MB.
  it.each([['300 MB', 300 * MB], ['exactly 1 GB', GB]])('opens a PDF of %s', async (_, size) => {
    const { viewer, deps } = setUp(Promise.resolve(fakeDocument(1).pdf), size);
    await viewer.load(FILE, never());
    expect(deps.open).toHaveBeenCalledOnce();
  });

  it('says a file that has gone is missing', async () => {
    const { viewer, deps } = setUp(Promise.resolve(fakeDocument(1).pdf));
    deps.openSource.mockRejectedValue('not-found');
    await expect(viewer.load(FILE, never())).rejects.toMatchObject({ reason: 'not-found' });
  });

  it('says a file that can no longer be read, part-way through opening, can\'t be opened', async () => {
    const { viewer } = setUp(Promise.reject('no-permission')); // eslint-disable-line @typescript-eslint/prefer-promise-reject-errors
    await expect(viewer.load(FILE, never())).rejects.toMatchObject({ reason: 'no-permission' });
  });
});

describe('the PDF viewer letting go', () => {
  it('destroys the document, stops and frees every canvas, and leaves the host as it found it', async () => {
    // Page 2's drawing never finishes before the viewer goes.
    const { pdf, pages } = fakeDocument(2, { settled: false });
    const { doc, host, destroy, viewer, column } = setUp(Promise.resolve(pdf));
    await viewer.load(FILE, never());
    observers[0]?.show(1, 2);
    await settle();
    pages[0]?.renders[0]?.finish();
    await settle();
    expect(doc.canvases.some((c) => c.parent)).toBe(true);
    const area = column();

    viewer.dispose();
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(pages[1]?.renders[0]?.cancel).toHaveBeenCalled();
    expect(pages[0]?.layers[0]?.cancel).toHaveBeenCalled();
    expect(doc.canvases.map((c) => [c.width, c.height])).toEqual(doc.canvases.map(() => [0, 0]));
    expect(doc.canvases.every((c) => c.parent === null)).toBe(true);
    expect(area?.all()).toEqual([]);
    expect(host.children).toEqual([]);
    expect(host.classes.size).toBe(0);
    expect(observers[0]?.disconnected).toBe(true);
  });

  it('destroys a document still opening when the file is overtaken, and puts nothing on screen', async () => {
    let open: (pdf: PdfDocument) => void = () => undefined;
    const { host, destroy, viewer } = setUp(new Promise((resolve) => { open = resolve; }));
    const controller = new AbortController();
    const loading = viewer.load(FILE, controller.signal);
    await settle();
    expect(destroy).not.toHaveBeenCalled();

    controller.abort();
    expect(destroy).toHaveBeenCalledTimes(1);
    open(fakeDocument(1).pdf);
    await expect(loading).rejects.toHaveProperty('name', 'AbortError');
    // The shell disposes a viewer whose load failed.
    viewer.dispose();
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(host.children).toEqual([]);
    expect(observers).toEqual([]);
  });

  it('doesn\'t read or open a file overtaken while its size was checked', async () => {
    const controller = new AbortController();
    const { viewer, deps } = setUp(Promise.resolve(fakeDocument(1).pdf));
    const read = vi.fn<FileSource['read']>();
    deps.openSource.mockImplementation(() => {
      controller.abort();
      return Promise.resolve({ size: 1000, read });
    });
    await expect(viewer.load(FILE, controller.signal)).rejects.toHaveProperty('name', 'AbortError');
    expect(read).not.toHaveBeenCalled();
    expect(deps.open).not.toHaveBeenCalled();
  });
});

describe('opening PDFs with pdf.js', () => {
  // In Node, pdf.js runs its worker on this thread, from the file.
  beforeEach(() => {
    GlobalWorkerOptions.workerSrc = pathToFileURL('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs').href;
  });

  /**
   * multipage.pdf grown past 64 KiB, as a large PDF is: an incremental update adds an object of
   * `padding` bytes that no page uses, after the four pages, and a new cross-reference section
   * that points back to the fixture's own.
   */
  function largeMultipage(padding = 64 * 1024): Uint8Array {
    const original = fixture('multipage.pdf');
    const text = new TextDecoder('latin1').decode(original);
    const previous = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(text)?.[1];
    const root = /\/Root (\d+ \d+ R)/.exec(text)?.[1];
    if (!previous || !root) throw new Error('multipage.pdf has no classic trailer to update');
    const object = `\n12 0 obj\n<< /Length ${String(padding)} >>\nstream\n${'%'.repeat(padding)}\nendstream\nendobj\n`;
    const xrefAt = original.length + object.length;
    const update = `${object}xref\n12 1\n${String(original.length + 1).padStart(10, '0')} 00000 n \n`
      + `trailer\n<< /Size 13 /Root ${root} /Prev ${previous} >>\nstartxref\n${String(xrefAt)}\n%%EOF\n`;
    const bytes = new Uint8Array(original.length + update.length);
    bytes.set(original);
    bytes.set(new TextEncoder().encode(update), original.length);
    return bytes;
  }

  /** A PDF as a file source, counting the bytes its reads give. After `hold`, reads wait until `release`. */
  function countingSource(name: string, bytes = fixture(name)) {
    const reads: [offset: number, length: number][] = [];
    let held: Promise<void> | null = null;
    let release: () => void = () => undefined;
    const source: FileSource = {
      size: bytes.length,
      read: async (offset, length) => {
        reads.push([offset, length]);
        await held;
        return bytes.slice(offset, offset + length);
      },
    };
    const bytesRead = (): number => reads.reduce((sum, [offset, length]) => sum + Math.max(0, Math.min(length, bytes.length - offset)), 0);
    const hold = (): void => { held = new Promise((resolve) => { release = resolve; }); };
    return { bytes, source, reads, bytesRead, hold, release: () => { release(); } };
  }

  it('opens the multi-page fixture with its four Letter pages', async () => {
    const loading = openPdf(countingSource('multipage.pdf').source, () => undefined);
    const pdf = await loading.promise;
    expect(pdf.pageCount).toBe(4);
    const page = await pdf.page(4);
    expect(page.width).toBeCloseTo(PAGE.width);
    expect(page.height).toBeCloseTo(PAGE.height);
    await loading.destroy();
  });

  it('reads only the pieces the first page needs, not the whole file, a chunk at a time', async () => {
    const { bytes, source, reads, bytesRead } = countingSource('multipage.pdf', largeMultipage());
    const loading = openPdf(source, () => undefined, 1024);
    const pdf = await loading.promise;
    expect(pdf.pageCount).toBe(4);
    const first = await pdf.page(1);
    expect(first.width).toBeCloseTo(PAGE.width);
    // Nor does it go on to read the rest of the file meanwhile.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(reads[0]).toEqual([0, 1024]);
    expect(reads.length).toBeGreaterThan(1);
    expect(bytesRead()).toBeLessThan(bytes.length / 4);
    await loading.destroy();
  });

  it('rejects the password-protected fixture with the password card', async () => {
    const loading = openPdf(countingSource('password.pdf').source, () => undefined);
    await expect(loading.promise).rejects.toEqual(new ViewerError('password'));
    await loading.destroy();
  });

  it('rejects the damaged fixture with the damaged card', async () => {
    const loading = openPdf(countingSource('damaged.pdf').source, () => undefined, 16);
    await expect(loading.promise).rejects.toEqual(new ViewerError('damaged'));
    await loading.destroy();
  });

  it('rejects with the read\'s own failure where the file can\'t be read part-way through', async () => {
    const { source } = countingSource('multipage.pdf');
    const failing: FileSource = { size: source.size, read: (offset, length) => (offset === 0 ? source.read(offset, length) : Promise.reject('no-permission')) }; // eslint-disable-line @typescript-eslint/prefer-promise-reject-errors
    const loading = openPdf(failing, () => undefined, 128);
    await expect(loading.promise).rejects.toBe('no-permission');
    await loading.destroy();
  });

  it('opens a file whose reads give fewer bytes than asked for, reading on for the rest', async () => {
    const { source } = countingSource('multipage.pdf');
    // Each read gives at most 50 bytes, as a busy disk or network share may.
    const short: FileSource = { size: source.size, read: (offset, length) => source.read(offset, Math.min(length, 50)) };
    const loading = openPdf(short, () => undefined, 128);
    const doc = await loading.promise;
    expect(doc.pageCount).toBeGreaterThan(1);
    await loading.destroy();
  });

  it('rejects as damaged, rather than waiting for good, when the file is cut short while it is read', async () => {
    const { source } = countingSource('multipage.pdf');
    // The file had its size when it was opened; past the first piece, reads now give nothing.
    const cut: FileSource = { size: source.size, read: (offset, length) => (offset === 0 ? source.read(offset, length) : Promise.resolve(new Uint8Array(0))) };
    const loading = openPdf(cut, () => undefined, 128);
    const outcome = await Promise.race([
      loading.promise.then(() => 'opened', (err: unknown) => err),
      new Promise((resolve) => setTimeout(() => { resolve('still pending'); }, 2000)),
    ]);
    expect(outcome).toEqual(new ViewerError('damaged'));
    await loading.destroy();
  });

  it('drops pieces that arrive after the document is destroyed, and stops opening it', async () => {
    const onDataRange = vi.spyOn(PDFDataRangeTransport.prototype, 'onDataRange');
    const { source, reads, hold, release } = countingSource('multipage.pdf', largeMultipage());
    const loading = openPdf(source, () => undefined, 1024);
    const opened = loading.promise.catch((err: unknown) => err);
    // The first piece is on its way: the next, which pdf.js asks for, waits.
    hold();
    await vi.waitFor(() => { expect(reads.length).toBeGreaterThan(1); });
    await loading.destroy();
    release();
    await new Promise((resolve) => setTimeout(resolve, 10));
    // Handed to pdf.js, it would fail an assertion: nothing waits for it any more.
    expect(onDataRange).not.toHaveBeenCalled();
    expect(await opened).toEqual(new Error('The PDF was let go before it opened.'));
  });

});

describe('the files pdf.js asks the page for', () => {
  /** Serves each bundled file's URL from the repository, as the app's own server would, and records each URL asked for. */
  function serveBundle(): string[] {
    const asked: string[] = [];
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      asked.push(url);
      const path = url.startsWith('/') ? `.${url}` : '';
      return Promise.resolve(existsSync(path) ? new Response(readFileSync(path)) : new Response(null, { status: 404 }));
    }));
    return asked;
  }
  const shipped = (path: string): Uint8Array => new Uint8Array(readFileSync(`node_modules/pdfjs-dist/${path}`));

  // What pdfjs-dist 6.5.438's worker sends for Helvetica, the CMap UniJIS-UCS2-H and a JPEG 2000 image.
  it.each([
    ['a standard font', 'standardFontDataUrl', 'LiberationSans-Regular.ttf', 'standard_fonts'],
    ['a CMap', 'cMapUrl', 'UniJIS-UCS2-H.bcmap', 'cmaps'],
    ['a WASM decoder', 'wasmUrl', 'openjpeg.wasm', 'wasm'],
  ])('serves %s from the bundle', async (_what, kind, filename, folder) => {
    const asked = serveBundle();
    const bytes = await new BundledData().fetch({ kind, filename });
    expect(bytes).toEqual(shipped(`${folder}/${filename}`));
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatch(new RegExp(`/${folder}/${filename.replace('.', '\\.')}$`));
  });

  it('refuses a file that isn\'t bundled, without asking for anything', async () => {
    const asked = serveBundle();
    await expect(new BundledData().fetch({ kind: 'wasmUrl', filename: 'quickjs-eval.wasm' })).rejects.toThrow('isn\'t bundled');
    await expect(new BundledData().fetch({ kind: 'iccUrl', filename: 'CGATS001Compat-v2-micro.icc' })).rejects.toThrow('isn\'t bundled');
    expect(asked).toEqual([]);
  });

  it('fails when the bundled file can\'t be read', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(null, { status: 404 }))));
    await expect(new BundledData().fetch({ kind: 'cMapUrl', filename: 'UniJIS-UCS2-H.bcmap' })).rejects.toThrow('404');
  });
});
