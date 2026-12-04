import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fitView, pan, toDrawing, zoomAt, zoomPercent } from '../../src/frontend/cad2d/camera';
import { applySheet, collectLayers, layerVisibility } from '../../src/frontend/cad2d/controls';
import { load2DCADFromBuffer } from '../../src/frontend/cad2d/loader';
import { type Cad2dDeps, type CadRenderer, createCad2dViewer } from '../../src/frontend/viewers/cad2d';
import { ViewerError } from '../../src/frontend/viewers/types';

const fixture = (name: string): Uint8Array => readFileSync(new URL(`../fixtures/cad2d/${name}`, import.meta.url));

const WIN = { width: 800, height: 600 };

describe('the 2D CAD view', () => {
  const bounds = { minX: 0, minY: 0, maxX: 100, maxY: 50 };

  it('fits the drawing centred, with a small margin on its tighter axis', () => {
    const view = fitView(bounds, WIN);
    expect([view.x, view.y]).toEqual([50, 25]);
    // Width is tighter: 800 / 100 = 8 px a unit, less the margin.
    expect(view.scale).toBeCloseTo(8 * 0.92);
    expect(zoomPercent(view)).toBe('100%');
    const left = toDrawing(view, WIN, 0, 300);
    expect(left.x).toBeLessThan(0);
    expect(left.x).toBeGreaterThan(-5);
  });

  it('gives an empty drawing a usable view', () => {
    expect(fitView(null, WIN)).toMatchObject({ x: 0, y: 0, scale: 1 });
    expect(fitView({ minX: 3, minY: 4, maxX: 3, maxY: 4 }, WIN)).toMatchObject({ x: 3, y: 4, scale: 1 });
  });

  it('reads Y upward, as drawings do', () => {
    const view = fitView(bounds, WIN);
    expect(toDrawing(view, WIN, 400, 300)).toEqual({ x: 50, y: 25 });
    expect(toDrawing(view, WIN, 400, 0).y).toBeGreaterThan(25);
  });

  it('zooms toward the pointer, keeping the drawing point under it', () => {
    const view = fitView(bounds, WIN);
    const before = toDrawing(view, WIN, 120, 90);
    const zoomed = zoomAt(view, WIN, 2, 120, 90);
    const after = toDrawing(zoomed, WIN, 120, 90);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
    expect(zoomPercent(zoomed)).toBe('200%');
    expect(zoomed.fitted).toBe(false);
  });

  it('pans with the drag, so the point grabbed stays under the pointer', () => {
    const view = fitView(bounds, WIN);
    const grabbed = toDrawing(view, WIN, 200, 200);
    const moved = toDrawing(pan(view, 30, -40), WIN, 230, 160);
    expect(moved.x).toBeCloseTo(grabbed.x);
    expect(moved.y).toBeCloseTo(grabbed.y);
  });
});

describe('the sheet', () => {
  /** A line, a label stand-in and a red line, as entities.ts makes them. */
  function drawing(): { root: THREE.Group; white: THREE.LineBasicMaterial; red: THREE.LineBasicMaterial; recolor: ReturnType<typeof vi.fn> } {
    const root = new THREE.Group();
    const white = new THREE.LineBasicMaterial({ color: 0xffffff });
    const red = new THREE.LineBasicMaterial({ color: 0xff0000 });
    root.add(new THREE.Line(new THREE.BufferGeometry(), white), new THREE.Line(new THREE.BufferGeometry(), red));
    const recolor = vi.fn((hex: string) => { label.userData.colorHex = hex; });
    const label = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
    label.userData = { isCadText: true, colorHex: '#ffffff', recolorText: recolor };
    root.add(label);
    return { root, white, red, recolor };
  }

  it('draws colour 7 strokes and text black on the light sheet and white on the dark one, other colours as they are', () => {
    const { root, white, red, recolor } = drawing();
    applySheet(root, 'light');
    expect([white.color.getHex(), red.color.getHex()]).toEqual([0x000000, 0xff0000]);
    expect(recolor).toHaveBeenLastCalledWith('#000000');
    applySheet(root, 'dark');
    expect([white.color.getHex(), red.color.getHex()]).toEqual([0xffffff, 0xff0000]);
    expect(recolor).toHaveBeenLastCalledWith('#ffffff');
  });
});

describe('layer visibility', () => {
  it('starts a layer that is off in the file unchecked, its drawables hidden but its group shown', async () => {
    const root = await load2DCADFromBuffer(fixture('entities.dxf'), 'entities.dxf');
    const walls = root.getObjectByName('Walls');
    if (!walls) throw new Error('No Walls layer');
    walls.visible = false;
    const layers = collectLayers(root);
    const shown = layerVisibility(root, layers);
    expect(shown.get('Walls')).toBe(false);
    expect(shown.get('Doors')).toBe(true);
    expect(walls.visible).toBe(true);
    expect(layers.get('Walls')?.every((node) => !node.visible)).toBe(true);
    expect(layers.get('Doors')?.every((node) => node.visible)).toBe(true);
  });
});

// --- dispose(), against a small stand-in for the DOM ---

interface Listener {
  target: string;
  type: string;
  fn: unknown;
  capture: boolean;
}

/** Every listener still attached, across the fake elements and window. */
const live: Listener[] = [];
let nextId = 0;

const captureOf = (options?: boolean | AddEventListenerOptions | EventListenerOptions): boolean =>
  typeof options === 'boolean' ? options : (options?.capture ?? false);

const sameListener = (a: Listener, b: Listener): boolean => a.target === b.target && a.type === b.type && a.fn === b.fn && a.capture === b.capture;

/** As the DOM does: a listener is identified by its type, function and capture flag, and adding it twice does nothing. */
function listen(target: string, type: string, fn: unknown, options?: boolean | AddEventListenerOptions): void {
  const added = { target, type, fn, capture: captureOf(options) };
  if (!live.some((l) => sameListener(l, added))) live.push(added);
}

/** Takes off only the listener that was added with this same type, function and capture flag. */
function unlisten(target: string, type: string, fn: unknown, options?: boolean | EventListenerOptions): void {
  const removed = { target, type, fn, capture: captureOf(options) };
  const at = live.findIndex((l) => sameListener(l, removed));
  if (at >= 0) live.splice(at, 1);
}

/** What's attached, as `target:type`. */
const liveKeys = (): string[] => live.map((l) => `${l.target}:${l.type}`);

class FakeElement {
  readonly id = `el${String(nextId++)}`;
  parent: FakeElement | null = null;
  children: unknown[] = [];
  hidden = false;
  textContent = '';
  className = '';
  clientWidth = 800;
  clientHeight = 600;
  readonly attrs = new Map<string, string>();
  readonly classes = new Set<string>();
  readonly classList = {
    add: (...names: string[]) => { for (const n of names) this.classes.add(n); },
    remove: (...names: string[]) => { for (const n of names) this.classes.delete(n); },
    toggle: (name: string, on: boolean) => { if (on) this.classes.add(name); else this.classes.delete(name); },
  };
  setAttribute(name: string, value: string): void { this.attrs.set(name, value); }
  append(...kids: unknown[]): void {
    for (const kid of kids) {
      if (kid instanceof FakeElement) {
        kid.remove();
        kid.parent = this;
      }
      this.children.push(kid);
    }
  }
  remove(): void {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  addEventListener(type: string, fn: unknown, options?: boolean | AddEventListenerOptions): void { listen(this.id, type, fn, options); }
  removeEventListener(type: string, fn: unknown, options?: boolean | EventListenerOptions): void { unlisten(this.id, type, fn, options); }
  closest(): null { return null; }
  setPointerCapture(): void { /* no pointer here */ }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }; }
}

const fakeWindow = {
  devicePixelRatio: 1,
  addEventListener: (type: string, fn: unknown, options?: boolean | AddEventListenerOptions) => { listen('window', type, fn, options); },
  removeEventListener: (type: string, fn: unknown, options?: boolean | EventListenerOptions) => { unlisten('window', type, fn, options); },
  requestAnimationFrame: () => 1,
  cancelAnimationFrame: () => undefined,
};

function fakeHost(): FakeElement & { ownerDocument: unknown } {
  const host = new FakeElement() as FakeElement & { ownerDocument: unknown };
  host.ownerDocument = { defaultView: fakeWindow, createElement: () => new FakeElement() };
  return host;
}

function fakeRenderer() {
  const canvas = new FakeElement();
  return {
    domElement: canvas as unknown as HTMLCanvasElement,
    setPixelRatio: vi.fn(),
    setSize: vi.fn(),
    render: vi.fn(),
    dispose: vi.fn(),
    forceContextLoss: vi.fn(),
  } satisfies CadRenderer;
}

/** Every geometry, material and texture under `root`, each with a spy on its dispose. */
function spyOnResources(root: THREE.Object3D): ReturnType<typeof vi.spyOn>[] {
  const spies: ReturnType<typeof vi.spyOn>[] = [];
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh || node instanceof THREE.Line || node instanceof THREE.Points)) return;
    spies.push(vi.spyOn(node.geometry as THREE.BufferGeometry, 'dispose'));
    const material = node.material as THREE.Material & { map?: THREE.Texture | null };
    spies.push(vi.spyOn(material, 'dispose'));
    if (material.map) spies.push(vi.spyOn(material.map, 'dispose'));
  });
  return spies;
}

describe('the 2D CAD viewer', () => {
  const resizer = { observe: vi.fn(), disconnect: vi.fn() };
  let drawn: THREE.Group | null;
  let renderer: ReturnType<typeof fakeRenderer>;
  let deps: Cad2dDeps;

  beforeEach(() => {
    live.length = 0;
    drawn = null;
    resizer.observe.mockClear();
    resizer.disconnect.mockClear();
    vi.stubGlobal('ResizeObserver', function ResizeObserver() { return resizer; });
    renderer = fakeRenderer();
    deps = {
      readBytes: () => Promise.resolve(fixture('entities.dxf')),
      loadDrawing: async (bytes, path) => {
        const root = await load2DCADFromBuffer(bytes, path);
        // In the WebView each label is painted onto a canvas texture; there's no canvas here, so give them one.
        root.traverse((node) => {
          if ((node.userData as { isCadText?: boolean }).isCadText && node instanceof THREE.Mesh) {
            (node.material as THREE.MeshBasicMaterial).map = new THREE.Texture();
          }
        });
        drawn = root;
        return root;
      },
      createRenderer: () => renderer,
    };
  });

  it('frees on dispose every geometry, material, texture and listener load made, and the WebGL context', async () => {
    const host = fakeHost();
    const viewer = createCad2dViewer(host as unknown as HTMLElement, deps);
    await viewer.load({ path: 'C:\\d\\entities.dxf', kind: 'cad-2d' }, new AbortController().signal);
    const root = drawn;
    if (!root) throw new Error('Nothing was loaded');
    const spies = spyOnResources(root);
    expect(spies.length).toBeGreaterThan(20);
    const textures: THREE.Texture[] = [];
    root.traverse((node) => {
      const map = node instanceof THREE.Mesh ? (node.material as THREE.MeshBasicMaterial).map : null;
      if (map) textures.push(map);
    });
    expect(textures.length).toBeGreaterThan(0);
    // The window's listener and the drawing area's outlive nothing on their own: they must be taken off.
    // The controls' own button listeners go with the detached buttons.
    const area = host.children[0] as FakeElement;
    const lasting = (): string[] => liveKeys().filter((key) => key.startsWith('window:') || key.startsWith(`${area.id}:`));
    expect(lasting()).toEqual(expect.arrayContaining(['window:keydown', `${area.id}:wheel`, `${area.id}:pointerdown`, `${area.id}:pointermove`]));
    expect(host.children.length).toBeGreaterThan(0);
    expect(root.parent).not.toBeNull();

    viewer.dispose();

    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(renderer.forceContextLoss).toHaveBeenCalledTimes(1);
    expect(resizer.disconnect).toHaveBeenCalled();
    expect(lasting()).toEqual([]);
    expect(host.children).toEqual([]);
    expect(root.parent).toBeNull();
    expect([...host.classes]).toEqual([]);
  });

  it('frees a drawing whose load was overtaken, without ever making a renderer', async () => {
    const host = fakeHost();
    const createRenderer = vi.spyOn(deps, 'createRenderer');
    const controller = new AbortController();
    const base = { ...deps };
    let spies: ReturnType<typeof vi.spyOn>[] = [];
    deps.loadDrawing = async (bytes, path) => {
      const root = await base.loadDrawing(bytes, path);
      spies = spyOnResources(root);
      controller.abort();
      return root;
    };
    const viewer = createCad2dViewer(host as unknown as HTMLElement, deps);
    await expect(viewer.load({ path: 'entities.dxf', kind: 'cad-2d' }, controller.signal)).rejects.toThrow();
    viewer.dispose();
    expect(spies.length).toBeGreaterThan(0);
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
    expect(createRenderer).not.toHaveBeenCalled();
    expect(liveKeys().filter((key) => key.startsWith('window:'))).toEqual([]);
    expect(host.children).toEqual([]);
  });

  it('puts up the white sheet only once the drawing is ready, so the loading pill keeps the app\'s canvas', async () => {
    const host = fakeHost();
    let release: (bytes: Uint8Array) => void = () => undefined;
    deps.readBytes = () => new Promise((resolve) => { release = resolve; });
    const viewer = createCad2dViewer(host as unknown as HTMLElement, deps);
    const loading = viewer.load({ path: 'entities.dxf', kind: 'cad-2d' }, new AbortController().signal);
    await Promise.resolve();
    expect([...host.classes]).toEqual([]);
    expect(host.children).toEqual([]);
    release(fixture('entities.dxf'));
    await loading;
    expect(host.classes.has('cad2d')).toBe(true);
    expect(host.children.length).toBeGreaterThan(0);
  });

  it('never puts up the sheet for a file LibreDWG can\'t read', async () => {
    const host = fakeHost();
    deps.readBytes = () => Promise.resolve(new TextEncoder().encode('hello, I am not a DXF file'));
    const viewer = createCad2dViewer(host as unknown as HTMLElement, deps);
    const err: unknown = await viewer.load({ path: 'broken.dxf', kind: 'cad-2d' }, new AbortController().signal).catch((e: unknown) => e);
    expect((err as ViewerError).reason).toBe('damaged');
    expect([...host.classes]).toEqual([]);
    expect(host.children).toEqual([]);
  });

  it('shows the not-found card for a file that has gone', async () => {
    deps.readBytes = () => Promise.reject('not-found'); // eslint-disable-line @typescript-eslint/prefer-promise-reject-errors
    const viewer = createCad2dViewer(fakeHost() as unknown as HTMLElement, deps);
    const err: unknown = await viewer.load({ path: 'gone.dwg', kind: 'cad-2d' }, new AbortController().signal).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ViewerError);
    expect((err as ViewerError).reason).toBe('not-found');
  });
});
