import { describe, expect, it, vi } from 'vitest';
import { Snip } from '../../src/frontend/snip';

type Listener = (e: unknown) => void;

class FakeTarget {
  listeners = new Map<string, Listener[]>();
  addEventListener(type: string, fn: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  removeEventListener(type: string, fn: Listener): void {
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter((f) => f !== fn));
  }
  fire(type: string, event: object = {}): void {
    for (const fn of this.listeners.get(type) ?? []) fn({ preventDefault: () => undefined, ...event });
  }
}

interface Bounds { left: number; top: number; right: number; bottom: number }

class FakeElement extends FakeTarget {
  children: FakeElement[] = [];
  className = '';
  textContent = '';
  hidden = false;
  style: Record<string, string> = {};
  attrs = new Map<string, string>();
  classes = new Set<string>();
  readonly classList = {
    add: (c: string) => this.classes.add(c),
    remove: (c: string) => this.classes.delete(c),
  };
  width = 0;
  height = 0;
  bounds: Bounds = { left: 0, top: 0, right: 0, bottom: 0 };
  constructor(readonly doc: FakeDocument) {
    super();
  }
  get ownerDocument(): FakeDocument { return this.doc; }
  append(...kids: FakeElement[]): void { this.children.push(...kids); }
  remove(): void {
    for (const el of this.doc.created) el.children = el.children.filter((c) => c !== this);
  }
  setAttribute(name: string, value: string): void { this.attrs.set(name, value); }
  setPointerCapture(): void { /* nothing to capture */ }
  getBoundingClientRect(): Bounds { return this.bounds; }
  getContext(): object | null {
    return this.doc.nullContext ? null : { putImageData: () => undefined };
  }
  toDataURL(): string { return 'data:image/png;base64,UE5H'; }
}

class FakeDocument {
  readonly created: FakeElement[] = [];
  readonly timers: { id: number; fn: () => void }[] = [];
  nullContext = false;
  readonly defaultView = Object.assign(new FakeTarget(), {
    setTimeout: (fn: () => void): number => {
      this.timers.push({ id: this.timers.length + 1, fn });
      return this.timers.length;
    },
    clearTimeout: (): void => undefined,
  });
  createElement(): FakeElement {
    const el = new FakeElement(this);
    this.created.push(el);
    return el;
  }
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const pointer = (x: number, y: number, extra: object = {}) => ({ pointerId: 1, button: 0, buttons: 1, clientX: x, clientY: y, ...extra });

function setUp(bounds: Bounds) {
  const doc = new FakeDocument();
  const viewport = doc.createElement();
  viewport.bounds = bounds;
  const rects: object[] = [];
  const copied: string[] = [];
  const failed: unknown[] = [];
  const snip = new Snip(viewport as unknown as HTMLElement, {
    snapshot: (rect) => {
      rects.push(rect);
      return Promise.resolve({ width: 2, height: 2 } as ImageData);
    },
    copy: (png) => { copied.push(png); return Promise.resolve(); },
    fail: (err) => { failed.push(err); },
  });
  snip.start();
  const overlay = viewport.children[0];
  if (!overlay) throw new Error('no overlay');
  return { doc, viewport, overlay, rects, copied, failed };
}

describe('Snip', () => {
  it('clamps a drag to where the viewport is at each pointer event, not where it was at the start', async () => {
    const { viewport, overlay, rects } = setUp({ left: 0, top: 0, right: 400, bottom: 400 });
    overlay.fire('pointerdown', pointer(100, 100));
    // The window shrinks mid-drag.
    viewport.bounds = { left: 0, top: 0, right: 200, bottom: 200 };
    overlay.fire('pointermove', pointer(350, 350));
    overlay.fire('pointerup', pointer(350, 350));
    await settle();
    expect(rects).toEqual([{ x: 100, y: 100, width: 100, height: 100 }]);
  });

  it('puts the selection where the viewport is now when it has moved', () => {
    const { viewport, overlay } = setUp({ left: 0, top: 0, right: 400, bottom: 400 });
    overlay.fire('pointerdown', pointer(100, 100));
    viewport.bounds = { left: 20, top: 30, right: 400, bottom: 400 };
    overlay.fire('pointermove', pointer(150, 160));
    const selection = overlay.children[0];
    expect(selection?.style).toMatchObject({ left: '80px', top: '70px', width: '50px', height: '60px' });
  });

  it('rejects, with no Copied note and nothing on the clipboard, when there is no 2D context', async () => {
    const { doc, viewport, overlay, copied, failed } = setUp({ left: 0, top: 0, right: 400, bottom: 400 });
    doc.nullContext = true;
    overlay.fire('pointerdown', pointer(10, 10));
    overlay.fire('pointermove', pointer(100, 100));
    overlay.fire('pointerup', pointer(100, 100));
    await settle();
    expect(copied).toEqual([]);
    expect(failed).toHaveLength(1);
    expect(viewport.children.some((c) => c.textContent === 'Copied')).toBe(false);
  });

  it('turns a drag up and to the left into a rectangle from its top-left corner', async () => {
    const { overlay, rects } = setUp({ left: 0, top: 0, right: 400, bottom: 400 });
    overlay.fire('pointerdown', pointer(300, 250));
    overlay.fire('pointermove', pointer(120, 90));
    const selection = overlay.children[0];
    expect(selection?.style).toMatchObject({ left: '120px', top: '90px', width: '180px', height: '160px' });
    overlay.fire('pointerup', pointer(120, 90));
    await settle();
    expect(rects).toEqual([{ x: 120, y: 90, width: 180, height: 160 }]);
  });

  it('gives the snapshot window coordinates, from a start outside the viewport clamped to its edge', async () => {
    const { overlay, rects } = setUp({ left: 50, top: 40, right: 450, bottom: 340 });
    overlay.fire('pointerdown', pointer(10, 10));
    overlay.fire('pointermove', pointer(160, 140));
    const selection = overlay.children[0];
    // The selection box is placed inside the viewport; the snapshot rect is in the window.
    expect(selection?.style).toMatchObject({ left: '0px', top: '0px', width: '110px', height: '100px' });
    overlay.fire('pointerup', pointer(160, 140));
    await settle();
    expect(rects).toEqual([{ x: 50, y: 40, width: 110, height: 100 }]);
  });

  it.each([
    { what: '3 px wide', to: [103, 200] },
    { what: '3 px tall', to: [200, 103] },
    { what: 'a click with no drag', to: [100, 100] },
  ])('cancels a drag under 4 x 4 pixels ($what) without copying', async ({ to: [x = 0, y = 0] }) => {
    const { viewport, overlay, rects, copied } = setUp({ left: 0, top: 0, right: 400, bottom: 400 });
    overlay.fire('pointerdown', pointer(100, 100));
    overlay.fire('pointermove', pointer(x, y));
    overlay.fire('pointerup', pointer(x, y));
    await settle();
    expect(rects).toEqual([]);
    expect(copied).toEqual([]);
    expect(viewport.children).not.toContain(overlay);
  });

  it('copies a drag of exactly 4 x 4 pixels', async () => {
    const { overlay, rects, copied } = setUp({ left: 0, top: 0, right: 400, bottom: 400 });
    overlay.fire('pointerdown', pointer(100, 100));
    overlay.fire('pointermove', pointer(104, 104));
    overlay.fire('pointerup', pointer(104, 104));
    await settle();
    expect(rects).toEqual([{ x: 100, y: 100, width: 4, height: 4 }]);
    expect(copied).toHaveLength(1);
  });

  it('cancels on Esc mid-drag: the overlay, its dimming and its key handler go, and nothing is copied', async () => {
    const { doc, viewport, overlay, rects } = setUp({ left: 0, top: 0, right: 400, bottom: 400 });
    expect(viewport.classes.has('snipping')).toBe(true);
    overlay.fire('pointerdown', pointer(10, 10));
    overlay.fire('pointermove', pointer(200, 200));
    const preventDefault = vi.fn();
    doc.defaultView.fire('keydown', { key: 'Escape', preventDefault, stopImmediatePropagation: vi.fn() });
    await settle();
    expect(preventDefault).toHaveBeenCalled();
    expect(viewport.children).not.toContain(overlay);
    expect(viewport.classes.has('snipping')).toBe(false);
    expect(doc.defaultView.listeners.get('keydown')).toEqual([]);
    expect(rects).toEqual([]);
  });

  it('keeps the shell\'s shortcuts from acting while it is up, without cancelling', () => {
    const { doc, viewport, overlay } = setUp({ left: 0, top: 0, right: 400, bottom: 400 });
    const stopImmediatePropagation = vi.fn();
    doc.defaultView.fire('keydown', { key: 'ArrowRight', stopImmediatePropagation });
    expect(stopImmediatePropagation).toHaveBeenCalled();
    expect(viewport.children).toContain(overlay);
  });

  it('cancels on a right-click and keeps the menu that follows it shut', () => {
    const { doc, viewport, overlay, rects } = setUp({ left: 0, top: 0, right: 400, bottom: 400 });
    overlay.fire('pointerdown', pointer(10, 10, { button: 2, buttons: 2 }));
    expect(viewport.children).not.toContain(overlay);
    expect(viewport.classes.has('snipping')).toBe(false);
    const preventDefault = vi.fn();
    doc.defaultView.fire('contextmenu', { preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    // Only that one menu is stopped.
    expect(doc.defaultView.listeners.get('contextmenu')).toEqual([]);
    expect(rects).toEqual([]);
  });

  it('stops waiting for a menu at the next press after a middle click', () => {
    const { doc, overlay } = setUp({ left: 0, top: 0, right: 400, bottom: 400 });
    overlay.fire('pointerdown', pointer(10, 10, { button: 1, buttons: 4 }));
    doc.defaultView.fire('pointerdown', pointer(10, 10));
    const preventDefault = vi.fn();
    doc.defaultView.fire('contextmenu', { preventDefault });
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it('cancels when another button is pressed during a left drag', async () => {
    const { viewport, overlay, rects } = setUp({ left: 0, top: 0, right: 400, bottom: 400 });
    overlay.fire('pointerdown', pointer(10, 10));
    overlay.fire('pointermove', pointer(200, 200));
    overlay.fire('pointermove', pointer(210, 210, { buttons: 3 }));
    await settle();
    expect(viewport.children).not.toContain(overlay);
    expect(rects).toEqual([]);
  });

  it('cancels on pointercancel, and on a contextmenu that reaches the overlay, whose menu it stops', () => {
    const first = setUp({ left: 0, top: 0, right: 400, bottom: 400 });
    first.overlay.fire('pointerdown', pointer(10, 10));
    first.overlay.fire('pointercancel');
    expect(first.viewport.children).not.toContain(first.overlay);

    const second = setUp({ left: 0, top: 0, right: 400, bottom: 400 });
    const preventDefault = vi.fn();
    second.overlay.fire('contextmenu', { preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    expect(second.viewport.children).not.toContain(second.overlay);
  });

  it('shows the Copied note and times it out on the document\'s own window', async () => {
    const { doc, viewport, overlay, copied, failed } = setUp({ left: 0, top: 0, right: 400, bottom: 400 });
    overlay.fire('pointerdown', pointer(10, 10));
    overlay.fire('pointermove', pointer(100, 100));
    overlay.fire('pointerup', pointer(100, 100));
    await settle();
    expect(failed).toEqual([]);
    expect(copied).toEqual(['UE5H']);
    expect(viewport.children.some((c) => c.textContent === 'Copied')).toBe(true);
    expect(doc.timers).toHaveLength(1);
    doc.timers[0]?.fn();
    expect(viewport.children.some((c) => c.textContent === 'Copied')).toBe(false);
  });
});
