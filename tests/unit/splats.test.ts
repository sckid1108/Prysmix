import { resolveObjectURL } from 'node:buffer';
import { readFileSync } from 'node:fs';
import type { AbortablePromise, DropInViewer } from '@mkkellogg/gaussian-splats-3d';
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSplats } from '../../src/frontend/three/splats';
import type { RendererFactory } from '../../src/frontend/three/view';
import { createModel3dViewer } from '../../src/frontend/viewers/model3d';
import { ViewerError } from '../../src/frontend/viewers/types';

// The library's scene format numbers (SceneFormat in its build): .splat 0, .ksplat 1, .ply 2, .spz 3.
const FORMAT_OF: Readonly<Record<string, number>> = { splat: 0, ksplat: 1, ply: 2, spz: 3 };
/** A blob URL's file as Node resolves it, or undefined for one revoked. */
type NodeBlob = ReturnType<typeof resolveObjectURL>;
const FIXTURES =['cloud.splat', 'cloud.ksplat', 'cloud.ply', 'cloud.spz'];
const fixture = (name: string): Uint8Array => readFileSync(new URL(`../fixtures/splats/${name}`, import.meta.url));
const never = new AbortController().signal;

/** The library's AbortablePromise, as far as it matters: `then` takes no rejection handler, so only `catch` ever sees a failure. */
function loadingOf(outcome: Promise<void>, abort: (reason?: string) => void): AbortablePromise {
  const chain = (p: Promise<unknown>): AbortablePromise => ({
    then: (onResolve) => chain(p.then(() => { onResolve(); })),
    catch: (onFail) => chain(p.catch(onFail)),
    abort,
  });
  return chain(outcome);
}

interface Plan {
  /** How the load ends: it finishes, or fails as the library does for a file it can't parse. */
  ends?: 'finishes' | 'fails';
  /** Holds the load until this settles. */
  until?: Promise<void>;
  /** What the library does when asked to abort: end the load with an error, or ignore it, as it does once it's building. */
  onAbort?: 'ends the load' | 'ignores it';
  /** addSplatScene throws at once, before handing back a load, as it does for a scene it can't start. */
  throws?: boolean;
}

/** A promise and the means to settle it, for holding a load. */
function gate(): { promise: Promise<void>; open(): void } {
  let open = (): void => undefined;
  const promise = new Promise<void>((resolve) => { open = resolve; });
  return { promise, open };
}

/** A DropInViewer's surface, without WebGL: what loadSplats and the view read and call. */
function fakeScene(plan: Plan = {}) {
  let end: (() => void) | undefined;
  const dispose = vi.fn(() => Promise.resolve());
  /** The file behind each URL the library was given, taken as it was called, as the library's own read starts then. */
  const received: NodeBlob[] = [];
  const addSplatScene = vi.fn<(url: string, options: object) => AbortablePromise>((url) => {
    received.push(resolveObjectURL(url));
    if (plan.throws) throw new Error('Cannot add a scene');
    const outcome = new Promise<void>((resolve, reject) => {
      end = () => { reject(new Error('Scene disposed')); };
      void (plan.until ?? Promise.resolve()).then(() => { if (plan.ends === 'fails') reject(new Error('Could not load file')); else resolve(); });
    });
    return loadingOf(outcome, () => { if (plan.onAbort !== 'ignores it') end?.(); });
  });
  const mesh = {
    /** The library's fade-in flag: true for ages after load, which the view must not wait on. */
    visibleRegionChanging: false,
    computeBoundingBox: vi.fn<(applySceneTransforms?: boolean) => THREE.Box3>(() => new THREE.Box3(new THREE.Vector3(-1, -2, -3), new THREE.Vector3(1, 2, 3))),
  };
  const sort = { sortRunning: false, lastSplatSortCount: 0, splatRenderCount: 0 };
  const scene = Object.assign(new THREE.Group(), { viewer: sort, splatMesh: mesh, addSplatScene, dispose });
  return { scene: scene as unknown as DropInViewer, dispose, addSplatScene, mesh, sort, received };
}

/** The bytes behind a blob, or null for none. */
const bytesOf = async (blob: NodeBlob): Promise<Uint8Array | null> => (blob ? new Uint8Array(await blob.arrayBuffer()) : null);
/** The bytes a URL still leads to, or null once it's revoked. */
const bytesAt = (url: string): Promise<Uint8Array | null> => bytesOf(resolveObjectURL(url));

describe('loadSplats', () => {
  it.each(FIXTURES)('gives the library %s as its own format, through a blob URL holding the file\'s bytes', async (name) => {
    const { scene, addSplatScene, received } = fakeScene();
    const bytes = fixture(name);
    await loadSplats(bytes, `C:\\Scans\\${name.toUpperCase()}`, never, () => scene);
    const [url, options] = addSplatScene.mock.calls[0] ?? [];
    expect(url).toMatch(/^blob:/);
    expect(options).toEqual({ format: FORMAT_OF[name.slice(name.indexOf('.') + 1)], showLoadingUI: false });
    expect(await bytesOf(received[0])).toEqual(new Uint8Array(bytes));
  });

  it('revokes the blob URL once the library has loaded the file, not when the scene is freed', async () => {
    const { scene, addSplatScene, received } = fakeScene();
    await loadSplats(fixture('cloud.splat'), 'C:\\a.splat', never, () => scene);
    expect(received[0]).toBeDefined();
    expect(await bytesAt(addSplatScene.mock.calls[0]?.[0] ?? '')).toBeNull();
  });

  it('revokes the blob URL and frees the scene when the library won\'t start the load', async () => {
    const createURL = vi.spyOn(URL, 'createObjectURL');
    const { scene, dispose, addSplatScene } = fakeScene({ throws: true });
    const err: unknown = await loadSplats(fixture('cloud.splat'), 'C:\\a.splat', never, () => scene).catch((e: unknown) => e);
    expect((err as ViewerError).reason).toBe('damaged');
    expect(addSplatScene).toHaveBeenCalledOnce();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(await bytesAt(createURL.mock.results[0]?.value as string)).toBeNull();
    createURL.mockRestore();
  });

  it('refuses a file type the library can\'t read, without making a scene', async () => {
    const makeScene = vi.fn();
    const err: unknown = await loadSplats(new Uint8Array(4), 'C:\\Scans\\cloud.xyz', never, makeScene).catch((e: unknown) => e);
    expect((err as ViewerError).reason).toBe('unsupported');
    expect(makeScene).not.toHaveBeenCalled();
  });

  /** cloud.ply with its header's format line changed. */
  const withFormat = (format: string): Uint8Array =>
    new Uint8Array(Buffer.from(Buffer.from(fixture('cloud.ply')).toString('latin1').replace('binary_little_endian', format), 'latin1'));

  it.each([
    { kind: 'ASCII', bytes: withFormat('ascii') },
    { kind: 'big-endian', bytes: withFormat('binary_big_endian') },
    { kind: 'header-less', bytes: new TextEncoder().encode('not a ply file at all') },
  ])('refuses a $kind PLY as damaged, which the library would show as noise, without making a scene', async ({ bytes }) => {
    const makeScene = vi.fn();
    const err: unknown = await loadSplats(bytes, 'C:\\a.ply', never, makeScene).catch((e: unknown) => e);
    expect((err as ViewerError).reason).toBe('damaged');
    expect(makeScene).not.toHaveBeenCalled();
  });

  it('frames the splats\' own extent, not the quads they\'re drawn as', async () => {
    const { scene, mesh } = fakeScene();
    const model = await loadSplats(fixture('cloud.splat'), 'C:\\a.splat', never, () => scene);
    expect(mesh.computeBoundingBox).toHaveBeenCalledWith(true);
    expect(model.bounds).toEqual(new THREE.Box3(new THREE.Vector3(-1, -2, -3), new THREE.Vector3(1, 2, 3)));
    expect(model.root).toBe(scene);
  });

  it('frees the scene on release', async () => {
    const { scene, dispose } = fakeScene();
    const model = await loadSplats(fixture('cloud.splat'), 'C:\\a.splat', never, () => scene);
    expect(dispose).not.toHaveBeenCalled();
    model.release();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('frees the textures only the splat shader\'s uniforms hold, which the library\'s own dispose leaves on the graphics card', async () => {
    const { scene, dispose } = fakeScene();
    // As the library's SplatMesh is: a mesh whose ShaderMaterial holds a stand-in texture the library keeps no other list of.
    const standIn = new THREE.DataTexture(new Uint32Array(32), 2, 2);
    const other = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    const material = new THREE.ShaderMaterial({ uniforms: { covariancesTextureHalfFloat: { value: standIn }, covariancesAreHalfFloat: { value: 0 } } });
    scene.add(new THREE.Mesh(new THREE.BufferGeometry(), material));
    const freed = vi.spyOn(standIn, 'dispose');
    const untouched = vi.spyOn(other, 'dispose');
    const model = await loadSplats(fixture('cloud.splat'), 'C:\\a.splat', never, () => scene);
    model.release();
    expect(freed).toHaveBeenCalledTimes(1);
    // The textures were freed before the library's dispose, which would have dropped the material.
    expect(freed.mock.invocationCallOrder[0]).toBeLessThan(dispose.mock.invocationCallOrder[0] ?? 0);
    expect(untouched).not.toHaveBeenCalled();
  });

  it('shows a file the library can\'t parse as damaged, and frees what it made, rather than waiting for ever', async () => {
    const { scene, dispose, addSplatScene } = fakeScene({ ends: 'fails' });
    const err: unknown = await loadSplats(fixture('cloud.splat'), 'C:\\a.splat', never, () => scene).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ViewerError);
    expect((err as ViewerError).reason).toBe('damaged');
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(await bytesAt(addSplatScene.mock.calls[0]?.[0] ?? '')).toBeNull();
  });

  it('stops a load overtaken by a newer file, and frees what it made', async () => {
    const controller = new AbortController();
    const hold = gate();
    const { scene, dispose, addSplatScene } = fakeScene({ until: hold.promise });
    const loading = loadSplats(fixture('cloud.splat'), 'C:\\a.splat', controller.signal, () => scene);
    controller.abort();
    await expect(loading).rejects.toBe(controller.signal.reason);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(await bytesAt(addSplatScene.mock.calls[0]?.[0] ?? '')).toBeNull();
  });

  it('frees a scene whose load was overtaken after the library could no longer stop it', async () => {
    const controller = new AbortController();
    const hold = gate();
    const { scene, dispose, addSplatScene } = fakeScene({ until: hold.promise, onAbort: 'ignores it' });
    const loading = loadSplats(fixture('cloud.splat'), 'C:\\a.splat', controller.signal, () => scene);
    controller.abort();
    hold.open();
    await expect(loading).rejects.toBe(controller.signal.reason);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(await bytesAt(addSplatScene.mock.calls[0]?.[0] ?? '')).toBeNull();
  });

  it('says the view still has drawing to do while a sort runs or only some of the splats are sorted, and not for the fade-in the library counts', async () => {
    const { scene, mesh, sort } = fakeScene();
    const model = await loadSplats(fixture('cloud.splat'), 'C:\\a.splat', never, () => scene);
    const busy = (): boolean => model.busy?.() ?? false;
    expect(busy()).toBe(false);
    sort.sortRunning = true;
    expect(busy()).toBe(true);
    sort.sortRunning = false;
    sort.splatRenderCount = 1600;
    sort.lastSplatSortCount = 200;
    expect(busy()).toBe(true);
    sort.lastSplatSortCount = 1600;
    expect(busy()).toBe(false);
    // The library keeps this true for about 1,500 drawn frames, though Instant reveal shows no fade.
    mesh.visibleRegionChanging = true;
    expect(busy()).toBe(false);
  });
});

// --- Through the view: the splat viewer is the mesh viewer with this loader ---

const live = new Map<object, string[]>();
const frames: FrameRequestCallback[] = [];
const fakeWindow = {
  devicePixelRatio: 1,
  requestAnimationFrame: (frame: FrameRequestCallback) => frames.push(frame),
  cancelAnimationFrame: () => { frames.length = 0; },
  // The toolbar's keys listen here.
  addEventListener: (type: string) => { track(fakeWindow, type); },
  removeEventListener: (type: string) => { untrack(fakeWindow, type); },
};
const rootNode = { addEventListener: (type: string) => { track(rootNode, type); }, removeEventListener: (type: string) => { untrack(rootNode, type); } };
const track = (owner: object, type: string): void => { live.set(owner, [...(live.get(owner) ?? []), type]); };
const untrack = (owner: object, type: string): void => {
  const types = live.get(owner) ?? [];
  const index = types.indexOf(type);
  if (index >= 0) types.splice(index, 1);
};
/** Listeners still attached, but the session's own watch for a lost context on the shared canvas. */
const liveCount = (): number => [...live.values()].flat().filter((type) => type !== 'webglcontextlost').length;

class FakeElement {
  parentElement: FakeElement | null = null;
  children: FakeElement[] = [];
  className = '';
  textContent = '';
  title = '';
  type = '';
  clientWidth = 800;
  clientHeight = 600;
  style: Record<string, string> = {};
  ownerDocument = { defaultView: fakeWindow, createElement: () => new FakeElement() };
  setAttribute(): void { /* not needed */ }
  append(...kids: FakeElement[]): void {
    for (const kid of kids) {
      kid.remove();
      kid.parentElement = this;
      this.children.push(kid);
    }
  }
  remove(): void {
    if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
    this.parentElement = null;
  }
  addEventListener(type: string): void { track(this, type); }
  removeEventListener(type: string): void { untrack(this, type); }
  getRootNode(): typeof rootNode { return rootNode; }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }; }
}

describe('the splat viewer', () => {
  let renderer: THREE.WebGLRenderer & { canvas: FakeElement; spies: { render: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn>; forceContextLoss: ReturnType<typeof vi.fn> } };
  let createRenderer: RendererFactory;
  let host: FakeElement;
  let made: ReturnType<typeof fakeScene>;

  beforeEach(() => {
    live.clear();
    frames.length = 0;
    vi.stubGlobal('ResizeObserver', function ResizeObserver() { return { observe: vi.fn(), disconnect: vi.fn() }; });
    const canvas = new FakeElement();
    const spies = { render: vi.fn(), dispose: vi.fn(), forceContextLoss: vi.fn() };
    renderer = {
      canvas, spies, ...spies, domElement: canvas, setPixelRatio: vi.fn(), setSize: vi.fn(),
      getContext: () => ({ isContextLost: () => false, getError: () => 0, OUT_OF_MEMORY: 0x0505 }),
    } as unknown as typeof renderer;
    // A fresh factory each test: the view keeps one renderer per factory for the session.
    createRenderer = () => renderer;
    host = new FakeElement();
    made = fakeScene();
  });

  /** The production viewer, with a fake scene where the library's would be. */
  const open = async (name: string, plan: Plan = {}) => {
    made = fakeScene(plan);
    const viewer = createModel3dViewer(host as unknown as HTMLElement, {
      readBytes: () => Promise.resolve(fixture(name)),
      fileSize: () => Promise.resolve(fixture(name).length),
      createRenderer,
      loadModel: (bytes, path, _folder, _renderer, signal) => loadSplats(bytes, path, signal, () => made.scene),
    });
    await viewer.load({ path: `C:\\Scans\\${name}`, kind: 'splat-3d' }, never);
    return viewer;
  };

  it('frees the scene, its blob URL and every listener on dispose, and keeps the context', async () => {
    const viewer = await open('cloud.splat');
    const url = made.addSplatScene.mock.calls[0]?.[0] ?? '';
    expect(liveCount()).toBeGreaterThan(0);
    expect(made.scene.parent).not.toBeNull();
    expect(host.children.length).toBe(2);

    viewer.dispose();

    expect(made.dispose).toHaveBeenCalledTimes(1);
    expect(await bytesAt(url)).toBeNull();
    expect(made.scene.parent).toBeNull();
    expect(liveCount()).toBe(0);
    expect(host.children).toEqual([]);
    expect(renderer.spies.dispose).not.toHaveBeenCalled();
    expect(renderer.spies.forceContextLoss).not.toHaveBeenCalled();
  });

  it('keeps drawing while the splats sort and stops once they have', async () => {
    const viewer = await open('cloud.splat');
    made.sort.sortRunning = true;
    for (let i = 0; i < 3; i += 1) {
      const frame = frames.pop();
      if (!frame) throw new Error('The view stopped drawing while a sort was running');
      frame(0);
    }
    expect(frames.length).toBe(1);

    made.sort.sortRunning = false;
    const last = frames.pop();
    last?.(0);
    expect(frames.length).toBe(0);
    viewer.dispose();
  });

  it('frames the extent the loader gives, centred, from beyond it', async () => {
    made = fakeScene();
    made.mesh.computeBoundingBox.mockReturnValue(new THREE.Box3(new THREE.Vector3(90, 90, 90), new THREE.Vector3(110, 110, 110)));
    const viewer = createModel3dViewer(host as unknown as HTMLElement, {
      readBytes: () => Promise.resolve(fixture('cloud.splat')),
      fileSize: () => Promise.resolve(1),
      createRenderer,
      loadModel: (bytes, path, _folder, _renderer, signal) => loadSplats(bytes, path, signal, () => made.scene),
    });
    await viewer.load({ path: 'C:\\Scans\\cloud.splat', kind: 'splat-3d' }, never);
    const camera = renderer.spies.render.mock.lastCall?.[1] as THREE.PerspectiveCamera | undefined;
    // The scene is moved to put its middle (100, 100, 100) at the origin, and the camera backs off from a 20-unit cube.
    expect(made.scene.parent?.position.toArray()).toEqual([-100, -100, -100]);
    expect(camera?.position.length()).toBeGreaterThan(20);
    expect(camera?.position.length()).toBeLessThan(120);
    viewer.dispose();
  });

  it('reads a splat .ply across the bridge once, when the mesh viewer hands it on', async () => {
    made = fakeScene();
    const readBytes = vi.fn(() => Promise.resolve(fixture('cloud.ply')));
    const fileSize = vi.fn(() => Promise.resolve(fixture('cloud.ply').length));
    const reader = { readBytes, fileSize, createRenderer };
    const splatViewer = (splatHost: HTMLElement) => createModel3dViewer(splatHost, {
      ...reader,
      loadModel: (bytes, path, _folder, _renderer, signal) => loadSplats(bytes, path, signal, () => made.scene),
    });
    const viewer = createModel3dViewer(host as unknown as HTMLElement, { ...reader, loadModel: () => Promise.reject(new Error('not a mesh')), splat: splatViewer });
    await viewer.load({ path: 'C:\\Scans\\cloud.ply', kind: 'mesh-3d' }, never);
    expect(readBytes).toHaveBeenCalledOnce();
    expect(fileSize).toHaveBeenCalledOnce();
    expect(await bytesOf(made.received[0])).toEqual(new Uint8Array(fixture('cloud.ply')));
    viewer.dispose();
  });

  it('loads a splat .ply itself, with no other viewer to hand it on to', async () => {
    const viewer = await open('cloud.ply');
    expect(made.addSplatScene.mock.calls[0]?.[1]).toEqual({ format: FORMAT_OF.ply, showLoadingUI: false });
    viewer.dispose();
  });
});
