import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type FolderReader, isSplatPly, loadMesh, MAX_MODEL_BYTES, SiblingFiles } from '../../src/frontend/three/meshes';
import { ViewSettings } from '../../src/frontend/three/settings';
import { frameDistance, ModelView, type RendererFactory } from '../../src/frontend/three/view';
import { createModel3dViewer, type Model3dDeps } from '../../src/frontend/viewers/model3d';
import { type Viewer, ViewerError } from '../../src/frontend/viewers/types';

const FOLDER = 'C:\\Models';
const fixture = (name: string): Uint8Array => readFileSync(new URL(`../fixtures/model3d/${name}`, import.meta.url));
const at = (name: string): string => `${FOLDER}\\${name}`;
const never = new AbortController().signal;

/** The model's folder, holding the fixtures, recording every path asked for. Anything else is missing. */
function folder(): FolderReader & { asked: string[] } {
  const asked: string[] = [];
  const find = (path: string): Uint8Array => {
    asked.push(path);
    if (!path.startsWith(`${FOLDER}\\`)) throw new Error('not-found');
    try {
      return fixture(path.slice(FOLDER.length + 1));
    } catch {
      throw new Error('not-found');
    }
  };
  return {
    asked,
    readBytes: (path) => Promise.resolve().then(() => find(path)),
    fileSize: (path) => Promise.resolve().then(() => find(path).length),
  };
}

/**
 * There's no DOM in Node: an <img> that fails to load whatever it's given stands in
 * for the WebView's, so every texture is one that isn't there.
 */
beforeEach(() => {
  vi.stubGlobal('document', {
    createElementNS: () => {
      const listeners = new Map<string, () => void>();
      return {
        addEventListener: (type: string, fn: () => void) => { listeners.set(type, fn); },
        removeEventListener: () => undefined,
        set src(_url: string) { setTimeout(() => listeners.get('error')?.(), 0); },
      };
    },
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('.ply detection', () => {
  it('sends a .ply with Gaussian splat properties to the splat viewer', () => {
    expect(isSplatPly(fixture('splat.ply'))).toBe(true);
  });

  it('keeps every other .ply a mesh: plain, with one stray splat-like property, or with no header', () => {
    expect(isSplatPly(fixture('vessel.ply'))).toBe(false);
    const oneStray = 'ply\nformat ascii 1.0\nelement vertex 1\nproperty float x\nproperty float opacity\nend_header\n0 1\n';
    expect(isSplatPly(new TextEncoder().encode(oneStray))).toBe(false);
    expect(isSplatPly(new TextEncoder().encode('property float f_dc_0\nproperty float rot_0\n'))).toBe(false);
  });
});

describe('files beside a model', () => {
  it('reads an .obj\'s .mtl and the texture the .mtl names, from the model\'s folder', async () => {
    const disk = folder();
    const files = await SiblingFiles.gather(at('vessel.obj'), fixture('vessel.obj'), disk, never);
    expect(disk.asked).toEqual([at('vessel.mtl'), at('vessel.mtl'), at('clay.png'), at('clay.png')]);
    expect(files.manager.resolveURL('clay.png')).toMatch(/^blob:/);
    files.release();
  });

  it('never reads a reference that leaves the folder, is absolute or points to the web, and loads it from nowhere', async () => {
    const disk = folder();
    const files = await SiblingFiles.gather(at('references.gltf'), fixture('references.gltf'), disk, never);
    // Only the missing one inside the folder was looked for.
    expect(disk.asked).toEqual([at('gone.png')]);
    for (const ref of ['../outside.png', 'https://example.com/clay.png', 'C:\\Windows\\clay.png', 'gone.png']) {
      expect(files.manager.resolveURL(ref), ref).toBe('data:,');
    }
    files.release();
  });

  /** A folder holding `files` (by name below FOLDER, with / between folders), recording every path asked for. */
  function memoryFolder(files: Record<string, string>): FolderReader & { asked: string[] } {
    const asked: string[] = [];
    const byPath = new Map(Object.entries(files).map(([name, text]) => [at(name.replace(/\//g, '\\')), new TextEncoder().encode(text)]));
    const find = (path: string): Uint8Array => {
      asked.push(path);
      const bytes = byPath.get(path);
      if (!bytes) throw new Error('not-found');
      return bytes;
    };
    return {
      asked,
      readBytes: (path) => Promise.resolve().then(() => find(path)),
      fileSize: (path) => Promise.resolve().then(() => find(path).length),
    };
  }

  it("reads a texture a nested .mtl names from the .mtl's own folder, as MTLLoader resolves it", async () => {
    const disk = memoryFolder({ 'ship.obj': 'mtllib mat/sub.mtl\n', 'mat/sub.mtl': 'newmtl m\nmap_Kd color.png\n', 'mat/color.png': 'png', 'color.png': 'wrong' });
    const files = await SiblingFiles.gather(at('ship.obj'), new TextEncoder().encode('mtllib mat/sub.mtl\n'), disk, never);
    expect(disk.asked).toContain(at('mat\\color.png'));
    expect(disk.asked).not.toContain(at('color.png'));
    expect(files.folderOf('mat/sub.mtl')).toBe('mat/');
    expect(files.manager.resolveURL('mat/color.png')).toMatch(/^blob:/);
    files.release();
  });

  it("falls back to the model's folder for a nested .mtl's texture written relative to the model", async () => {
    const disk = memoryFolder({ 'mat/sub.mtl': 'newmtl m\nmap_Kd tex/color.png\n', 'tex/color.png': 'png' });
    const files = await SiblingFiles.gather(at('ship.obj'), new TextEncoder().encode('mtllib mat/sub.mtl\n'), disk, never);
    // MTLLoader asks for it from the .mtl's folder; it is served from the model's.
    expect(files.manager.resolveURL('mat/tex/color.png')).toMatch(/^blob:/);
    expect(files.manager.resolveURL('mat/tex/color.png')).toBe(files.manager.resolveURL('tex/color.png'));
    files.release();
  });

  it('skips a file that would take the model past the size limit', async () => {
    const disk = folder();
    disk.fileSize = () => Promise.resolve(MAX_MODEL_BYTES);
    const files = await SiblingFiles.gather(at('vessel.obj'), fixture('vessel.obj'), disk, never);
    expect(files.manager.resolveURL('vessel.mtl')).toBe('data:,');
    files.release();
  });
});

/** A WebGL renderer as far as the view uses it, with a canvas that records its listeners. */
function fakeRenderer() {
  const canvas = new FakeElement();
  const spies = { render: vi.fn(), dispose: vi.fn(), forceContextLoss: vi.fn() };
  return {
    canvas,
    spies,
    ...spies,
    domElement: canvas,
    setPixelRatio: vi.fn(),
    setSize: vi.fn(),
    getContext: () => ({ isContextLost: () => false, getError: () => 0, OUT_OF_MEMORY: 0x0505 }),
    // What KTX2Loader.detectSupport asks of it, for a glTF.
    extensions: { has: () => false },
  } as unknown as THREE.WebGLRenderer & { canvas: FakeElement; spies: typeof spies };
}

/** Every listener attached anywhere, as `owner:type`. */
const live = new Map<object, string[]>();
/** Frames the view asked for and hasn't been given yet. */
const frames: FrameRequestCallback[] = [];
const fakeWindow = {
  devicePixelRatio: 1,
  requestAnimationFrame: (frame: FrameRequestCallback) => frames.push(frame),
  cancelAnimationFrame: () => { frames.length = 0; },
  handlers: new Map<string, EventListener[]>(),
  addEventListener(type: string, fn: EventListener) { track(fakeWindow, type); listen(fakeWindow.handlers, type, fn); },
  removeEventListener(type: string, fn: EventListener) { untrack(fakeWindow, type); unlisten(fakeWindow.handlers, type, fn); },
};
const listen = (handlers: Map<string, EventListener[]>, type: string, fn: EventListener): void => {
  handlers.set(type, [...(handlers.get(type) ?? []), fn]);
};
const unlisten = (handlers: Map<string, EventListener[]>, type: string, fn: EventListener): void => {
  handlers.set(type, (handlers.get(type) ?? []).filter((f) => f !== fn));
};
/** Calls every listener for `type` on `handlers`' owner with `event`. */
const fire = (handlers: Map<string, EventListener[]>, type: string, event: object = {}): void => {
  for (const fn of handlers.get(type) ?? []) fn(event as Event);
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
  disabled = false;
  value = '';
  readonly attributes = new Map<string, string>();
  readonly handlers = new Map<string, EventListener[]>();
  ownerDocument = { defaultView: fakeWindow, createElement: () => new FakeElement() };
  setAttribute(name: string, value: string): void { this.attributes.set(name, value); }
  closest(): null { return null; }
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
  addEventListener(type: string, fn: EventListener): void { track(this, type); listen(this.handlers, type, fn); }
  removeEventListener(type: string, fn: EventListener): void { untrack(this, type); unlisten(this.handlers, type, fn); }
  getRootNode(): typeof rootNode { return rootNode; }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }; }
}

describe('the 3D mesh viewer', () => {
  let createRenderer: RendererFactory & ReturnType<typeof vi.fn>;
  let renderer: ReturnType<typeof fakeRenderer>;
  let disk: ReturnType<typeof folder>;
  let made: THREE.Object3D[];
  let deps: Model3dDeps;
  const splat = { load: vi.fn(() => Promise.resolve()), dispose: vi.fn(), snapshot: vi.fn(() => Promise.resolve(null)) } satisfies Viewer;

  beforeEach(() => {
    live.clear();
    frames.length = 0;
    vi.stubGlobal('ResizeObserver', function ResizeObserver() { return { observe: vi.fn(), disconnect: vi.fn() }; });
    renderer = fakeRenderer();
    // A fresh factory each test: the view keeps one renderer per factory for the session.
    createRenderer = vi.fn(() => renderer) as RendererFactory & ReturnType<typeof vi.fn>;
    disk = folder();
    made = [];
    deps = {
      ...disk,
      createRenderer,
      loadModel: async (bytes, path, reader, r, signal) => {
        const model = await loadMesh(bytes, path, reader, r, signal);
        made.push(model.root);
        return model;
      },
      splat: vi.fn(() => splat),
    };
  });

  const open = async (name: string, host = new FakeElement()): Promise<{ viewer: Viewer; host: FakeElement }> => {
    const viewer = createModel3dViewer(host as unknown as HTMLElement, deps);
    await viewer.load({ path: at(name), kind: 'mesh-3d' }, never);
    return { viewer, host };
  };

  it('frees on dispose every geometry, material and blob URL load made, and every listener, but keeps the context', async () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    const { viewer, host } = await open('vessel.obj');
    const root = made[0];
    if (!root) throw new Error('Nothing was loaded');
    const disposed: ReturnType<typeof vi.spyOn>[] = [];
    root.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      disposed.push(vi.spyOn(node.geometry as THREE.BufferGeometry, 'dispose'));
      for (const material of [node.material].flat() as THREE.Material[]) disposed.push(vi.spyOn(material, 'dispose'));
    });
    expect(disposed.length).toBeGreaterThanOrEqual(2);
    expect(liveCount()).toBeGreaterThan(0);
    expect(host.children.length).toBe(2);

    viewer.dispose();

    for (const spy of disposed) expect(spy).toHaveBeenCalledTimes(1);
    // The .mtl's and the texture's.
    expect(revoke).toHaveBeenCalledTimes(2);
    expect(liveCount()).toBe(0);
    expect(host.children).toEqual([]);
    expect(root.parent).toBeNull();
    expect(renderer.spies.dispose).not.toHaveBeenCalled();
    expect(renderer.spies.forceContextLoss).not.toHaveBeenCalled();
  });

  it('reuses one WebGL context across two models, moving its canvas to the new one', async () => {
    const first = await open('vessel.stl');
    first.viewer.dispose();
    const second = await open('vessel.ply');
    expect(createRenderer).toHaveBeenCalledTimes(1);
    expect(renderer.canvas.parentElement?.parentElement).toBe(second.host);
    expect(renderer.spies.render).toHaveBeenCalled();
    second.viewer.dispose();
  });

  it('shows a model whose texture is missing, untextured', async () => {
    deps.readBytes = (path) => (path.endsWith('.png') ? Promise.reject(new Error('not-found')) : disk.readBytes(path));
    const { viewer } = await open('vessel.obj');
    const materials: THREE.MeshPhongMaterial[] = [];
    made[0]?.traverse((node) => { if (node instanceof THREE.Mesh) materials.push(node.material as THREE.MeshPhongMaterial); });
    expect(materials.length).toBeGreaterThan(0);
    for (const material of materials) {
      expect(material.map).toBeNull();
      expect(material.color.getHex()).not.toBe(0xffffff);
    }
    viewer.dispose();
  });

  it('plays the first animation in a loop, drawing frame after frame', async () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const { viewer } = await open('vessel.glb');
    const turned = made[0]?.getObjectByName('vessel');
    if (!turned) throw new Error('No animated node');
    const angles: number[] = [];
    // vessel.glb turns a quarter turn every second, about Y, for four seconds; past the end it starts again.
    for (const time of [500, 1500, 4500]) {
      now = time;
      const frame = frames.pop();
      if (!frame) throw new Error('The animation stopped drawing');
      frame(time);
      angles.push(2 * Math.acos(turned.quaternion.w));
    }
    expect(angles[0]).toBeCloseTo(Math.PI / 4, 2);
    expect(angles[1]).toBeCloseTo((3 * Math.PI) / 4, 2);
    expect(angles[2]).toBeCloseTo(Math.PI / 4, 2);
    expect(frames.length).toBe(1);
    viewer.dispose();
  });

  /** Spies on the dispose of every geometry and material under `root`. */
  const spyOnDisposal = (root: THREE.Object3D): ReturnType<typeof vi.spyOn>[] => {
    const spies: ReturnType<typeof vi.spyOn>[] = [];
    root.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      spies.push(vi.spyOn(node.geometry as THREE.BufferGeometry, 'dispose'));
      for (const material of [node.material].flat() as THREE.Material[]) spies.push(vi.spyOn(material, 'dispose'));
    });
    return spies;
  };

  it('frees a model whose load was overtaken while it was parsed, graph and blob URLs both', async () => {
    const controller = new AbortController();
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    let spies: ReturnType<typeof vi.spyOn>[] = [];
    deps.loadModel = async (bytes, path, reader, r, signal) => {
      const model = await loadMesh(bytes, path, reader, r, signal);
      spies = spyOnDisposal(model.root);
      controller.abort();
      return model;
    };
    const viewer = createModel3dViewer(new FakeElement() as unknown as HTMLElement, deps);
    await expect(viewer.load({ path: at('vessel.obj'), kind: 'mesh-3d' }, controller.signal)).rejects.toThrow();
    expect(spies.length).toBeGreaterThan(0);
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledTimes(2);
  });

  it('frees the model when the view can\'t be made to take it', async () => {
    let spies: ReturnType<typeof vi.spyOn>[] = [];
    deps.loadModel = async (bytes, path, reader, r, signal) => {
      const model = await loadMesh(bytes, path, reader, r, signal);
      spies = spyOnDisposal(model.root);
      // The view watches its area's size: make that fail as it's built.
      vi.stubGlobal('ResizeObserver', function ResizeObserver() { throw new Error('no observer'); });
      return model;
    };
    const host = new FakeElement();
    const viewer = createModel3dViewer(host as unknown as HTMLElement, deps);
    await expect(viewer.load({ path: at('vessel.stl'), kind: 'mesh-3d' }, never)).rejects.toThrow('no observer');
    viewer.dispose();
    expect(spies.length).toBeGreaterThan(0);
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
  });

  it('frames a model with no extent, a single point, from a distance', async () => {
    deps.loadModel = () => {
      const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([3, 4, 5], 3));
      return Promise.resolve({ root: new THREE.Points(geometry), clips: [], release: () => undefined });
    };
    // Any file to read: loadModel above makes the model.
    const { viewer } = await open('vessel.stl');
    const camera = renderer.spies.render.mock.lastCall?.[1] as THREE.PerspectiveCamera | undefined;
    // A unit away, not the hundredth of one OrbitControls would clamp a camera sitting on its target to.
    expect(camera?.position.length()).toBeGreaterThan(0.5);
    viewer.dispose();
  });

  it('hands a Gaussian splat .ply to the splat viewer', async () => {
    const { viewer } = await open('splat.ply');
    expect(deps.splat).toHaveBeenCalledOnce();
    // With the bytes already read, so the splat viewer doesn't read them again.
    expect(splat.load).toHaveBeenCalledWith({ path: at('splat.ply'), kind: 'mesh-3d', bytes: fixture('splat.ply') }, never);
    expect(createRenderer).not.toHaveBeenCalled();
    viewer.dispose();
    expect(splat.dispose).toHaveBeenCalled();
  });

  describe('the toolbar', () => {
    /** The toolbar's controls, by their text, and the brightness slider. */
    const toolbar = (host: FakeElement) => {
      const tools = host.children.find((c) => c.className.includes('model-toolbar'));
      if (!tools) throw new Error('No toolbar');
      const byText = (text: string): FakeElement => {
        const found = tools.children.find((c) => c.textContent === text);
        if (!found) throw new Error(`No ${text}`);
        return found;
      };
      const slider = byText('Brightness').children[0];
      if (!slider) throw new Error('No slider');
      return { byText, slider, click: (text: string) => { fire(byText(text).handlers, 'click'); } };
    };
    const press = (key: string, target: object | null = null) => {
      const event = { key, target, ctrlKey: false, altKey: false, metaKey: false, defaultPrevented: false, preventDefault: vi.fn() };
      fire(fakeWindow.handlers, 'keydown', event);
      return event;
    };

    it('changes the view settings from each control, and shows them', async () => {
      const settings = new ViewSettings();
      deps.settings = settings;
      const { viewer, host } = await open('vessel.stl');
      const bar = toolbar(host);
      expect(bar.byText('Textures').attributes.get('aria-pressed')).toBe('false');
      expect(bar.byText('Background').title).toBe('Background: white (B)');
      expect(bar.slider.value).toBe('100');

      bar.click('Textures');
      expect(settings.wireframe).toBe(true);
      expect(bar.byText('Textures').attributes.get('aria-pressed')).toBe('true');
      bar.click('Background');
      expect(settings.background).toBe('white');
      expect(bar.byText('Background').title).toBe('Background: grey (B)');
      bar.click('Grid');
      expect(settings.grid).toBe(true);
      expect(bar.byText('Grid').attributes.get('aria-pressed')).toBe('true');
      bar.slider.value = '40';
      fire(bar.slider.handlers, 'input');
      expect(settings.brightness).toBeCloseTo(0.4);
      viewer.dispose();
    });

    it('W, G, B and Home act in the 3D view, and stop once it\'s gone', async () => {
      const settings = new ViewSettings();
      deps.settings = settings;
      const { viewer, host } = await open('vessel.stl');
      expect(press('W').preventDefault).toHaveBeenCalled();
      press('g');
      press('B');
      expect([settings.wireframe, settings.grid, settings.background]).toEqual([true, true, 'white']);
      const resetView = vi.spyOn(ModelView.prototype, 'resetView');
      expect(press('Home').preventDefault).toHaveBeenCalled();
      expect(resetView).toHaveBeenCalledOnce();
      // A key the viewer doesn't own is left alone.
      expect(press('x').preventDefault).not.toHaveBeenCalled();
      // The brightness slider's arrows are its own, kept from the shell's file stepping.
      const stopPropagation = vi.fn();
      fire(fakeWindow.handlers, 'keydown', { key: 'ArrowRight', target: toolbar(host).slider, stopPropagation });
      expect(stopPropagation).toHaveBeenCalled();

      viewer.dispose();
      press('w');
      expect(settings.wireframe).toBe(true);
    });

    it('opens the next file with the choices the last one left', async () => {
      const settings = new ViewSettings();
      deps.settings = settings;
      const first = await open('vessel.stl');
      press('w');
      press('b');
      press('b');
      toolbar(first.host).slider.value = '150';
      fire(toolbar(first.host).slider.handlers, 'input');
      first.viewer.dispose();

      const second = await open('vessel.ply');
      const bar = toolbar(second.host);
      expect(bar.byText('Textures').attributes.get('aria-pressed')).toBe('true');
      expect(bar.byText('Background').title).toBe('Background: black (B)');
      expect(bar.slider.value).toBe('150');
      second.viewer.dispose();
    });

    it('for a model with its own colours, a splat, greys out Textures and Brightness, and W does nothing', async () => {
      const settings = new ViewSettings();
      deps.settings = settings;
      deps.loadModel = () => Promise.resolve({ root: new THREE.Group(), clips: [], ownColours: true, release: () => undefined });
      const { viewer, host } = await open('vessel.stl');
      const bar = toolbar(host);
      expect(bar.byText('Textures').disabled).toBe(true);
      expect(bar.slider.disabled).toBe(true);
      expect(bar.byText('Grid').disabled).toBe(false);
      press('w');
      bar.click('Textures');
      expect(settings.wireframe).toBe(false);
      viewer.dispose();
    });
  });

  it('shows the "too large" card for a file over 200 MB without reading it', async () => {
    const readBytes = vi.spyOn(deps, 'readBytes');
    deps.fileSize = () => Promise.resolve(MAX_MODEL_BYTES + 1);
    const err: unknown = await open('vessel.stl').catch((e: unknown) => e);
    expect((err as ViewerError).reason).toBe('too-large');
    expect(readBytes).not.toHaveBeenCalled();
  });

  it('stops a load overtaken while the file\'s size was asked for, without reading it', async () => {
    const controller = new AbortController();
    const readBytes = vi.spyOn(deps, 'readBytes');
    deps.fileSize = async (path) => {
      const size = await disk.fileSize(path);
      controller.abort();
      return size;
    };
    const viewer = createModel3dViewer(new FakeElement() as unknown as HTMLElement, deps);
    const err: unknown = await viewer.load({ path: at('vessel.stl'), kind: 'mesh-3d' }, controller.signal).catch((e: unknown) => e);
    expect(err).toBe(controller.signal.reason);
    expect(readBytes).not.toHaveBeenCalled();
  });

  it('shows the graphics card where WebGL 2 is missing', async () => {
    deps.createRenderer = () => { throw new ViewerError('no-webgl'); };
    const err: unknown = await open('vessel.stl').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ViewerError);
    expect((err as ViewerError).message).toBe("This computer's graphics can't show 3D files.");
  });

  it('shows the "too large" card when the graphics run out of memory drawing the model', async () => {
    renderer.getContext = () => ({ isContextLost: () => false, getError: () => 0x0505, OUT_OF_MEMORY: 0x0505 }) as unknown as WebGL2RenderingContext;
    const err: unknown = await open('vessel.stl').catch((e: unknown) => e);
    expect((err as ViewerError).reason).toBe('too-large');
  });

  it('shows the "damaged" card for a file its loader can\'t read', async () => {
    deps.readBytes = () => Promise.resolve(new TextEncoder().encode('not a model'));
    const err: unknown = await open('vessel.fbx').catch((e: unknown) => e);
    expect((err as ViewerError).reason).toBe('damaged');
  });

  // Each one its loader parses, without throwing, into geometry with no vertices.
  it.each([
    { name: 'vessel.obj', text: 'not a model\n' },
    // Past the 84 bytes a binary STL's header and face count take, so STLLoader reads it as text.
    { name: 'vessel.stl', text: `solid ${'broken'.repeat(16)}\nendsolid broken\n` },
    { name: 'vessel.ply', text: 'ply\nformat ascii 1.0\nelement vertex 0\nend_header\n' },
  ])('shows the "damaged" card for a $name that holds nothing to draw, not an empty view', async ({ name, text }) => {
    deps.readBytes = () => Promise.resolve(new TextEncoder().encode(text));
    const err: unknown = await open(name).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ViewerError);
    expect((err as ViewerError).reason).toBe('damaged');
  });
});

describe('framing', () => {
  it('sets the camera back just far enough that every corner is in view, with a margin', () => {
    const camera = new THREE.PerspectiveCamera(40, 4 / 3);
    const box = new THREE.Box3(new THREE.Vector3(-1, -2, -1), new THREE.Vector3(1, 2, 1));
    const direction = new THREE.Vector3(0, 0, 1);
    const distance = frameDistance(box, camera, direction);
    // The front face's top edge sets it: 1 forward, 2 up, at half of 40 degrees.
    const exact = 1 + 2 / Math.tan(THREE.MathUtils.degToRad(20));
    expect(distance).toBeGreaterThan(exact);
    expect(distance).toBeLessThan(exact * 1.2);
  });
});
