import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionViewSettings, ViewSettings } from '../../src/frontend/three/settings';
import { CANVAS_COLOUR, frameDistance, type LoadedModel, ModelView, type RendererFactory } from '../../src/frontend/three/view';

/** Frames the view asked for and hasn't been given yet. */
const frames: FrameRequestCallback[] = [];
const fakeWindow = {
  devicePixelRatio: 1,
  requestAnimationFrame: (frame: FrameRequestCallback) => frames.push(frame),
  cancelAnimationFrame: () => { frames.length = 0; },
};

type Listener = (event: unknown) => void;

/** An element as far as the view and its controls use it, which can be sent pointer and wheel events. */
class FakeElement {
  parentElement: FakeElement | null = null;
  clientWidth = 800;
  clientHeight = 600;
  style: Record<string, string> = {};
  ownerDocument = { defaultView: fakeWindow };
  readonly listeners = new Map<string, Listener[]>();
  private captured: number | null = null;
  append(kid: FakeElement): void {
    kid.parentElement = this;
  }
  remove(): void { this.parentElement = null; }
  addEventListener(type: string, fn: Listener): void { this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]); }
  removeEventListener(type: string, fn: Listener): void { this.listeners.set(type, (this.listeners.get(type) ?? []).filter((f) => f !== fn)); }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }; }
  setPointerCapture(id: number): void { this.captured = id; }
  hasPointerCapture(id: number): boolean { return this.captured === id; }
  releasePointerCapture(): void { this.captured = null; }
  send(type: string, event: object): void {
    for (const fn of this.listeners.get(type) ?? []) fn({ preventDefault: () => undefined, ...event });
  }
  /** How many listeners are still attached, but the session's own watch for a lost context on the shared canvas. */
  get listening(): number {
    return [...this.listeners].filter(([type]) => type !== 'webglcontextlost').flatMap(([, fns]) => fns).length;
  }
}

function fakeRenderer() {
  const canvas = new FakeElement();
  return {
    canvas,
    domElement: canvas,
    render: vi.fn<(scene: THREE.Scene, camera: THREE.PerspectiveCamera) => void>(),
    setPixelRatio: vi.fn(),
    setSize: vi.fn(),
    getContext: () => ({ isContextLost: () => false, getError: () => 0, OUT_OF_MEMORY: 0x0505 }),
  };
}

/** A 2 × 4 × 2 box, solid, with a CAD-style edge outline in its own line material. */
function boxModel(): LoadedModel & { faces: THREE.MeshStandardMaterial; edges: THREE.LineBasicMaterial } {
  const faces = new THREE.MeshStandardMaterial();
  const edges = new THREE.LineBasicMaterial();
  const geometry = new THREE.BoxGeometry(2, 4, 2);
  const root = new THREE.Group();
  root.add(new THREE.Mesh(geometry, faces), new THREE.LineSegments(new THREE.EdgesGeometry(geometry), edges));
  return { root, clips: [], release: vi.fn(), faces, edges };
}

/** A model that carries its own colour, as a splat does, drawn with a shader. */
function splatModel(): LoadedModel & { shader: THREE.ShaderMaterial } {
  const shader = new THREE.ShaderMaterial();
  return { root: new THREE.Mesh(new THREE.PlaneGeometry(), shader), clips: [], ownColours: true, release: vi.fn(), shader };
}

let renderer: ReturnType<typeof fakeRenderer>;
let factory: RendererFactory;

beforeEach(() => {
  frames.length = 0;
  vi.stubGlobal('ResizeObserver', function ResizeObserver() { return { observe: vi.fn(), disconnect: vi.fn() }; });
  renderer = fakeRenderer();
  // A fresh factory each test: the view keeps one renderer per factory for the session.
  factory = () => renderer as unknown as THREE.WebGLRenderer;
});
afterEach(() => {
  vi.unstubAllGlobals();
  // The session's settings outlive a test: put back the defaults, with nothing following them.
  Object.assign(sessionViewSettings, new ViewSettings());
});

function openView(model: LoadedModel = boxModel(), settings = new ViewSettings()) {
  const area = new FakeElement();
  const view = new ModelView(area as unknown as HTMLElement, factory, settings);
  view.show(model);
  const [scene, camera] = renderer.render.mock.lastCall ?? [];
  if (!scene || !camera) throw new Error('Nothing was drawn');
  return { view, scene, camera, settings };
}

/** A drag on the view's canvas from (x, y) by (dx, dy), in `steps` moves. */
function drag(dx: number, dy: number, options: { button?: number; shiftKey?: boolean; steps?: number } = {}): void {
  const { button = 0, shiftKey = false, steps = 12 } = options;
  const at = (i: number) => ({ pointerId: 1, button, shiftKey, clientX: 400 + (dx * i) / steps, clientY: 300 + (dy * i) / steps });
  renderer.canvas.send('pointerdown', at(0));
  for (let i = 1; i <= steps; i += 1) renderer.canvas.send('pointermove', at(i));
  renderer.canvas.send('pointerup', at(steps));
}

/** Where the camera looks from, as a unit vector from what it looks at. */
const lookingFrom = (camera: THREE.PerspectiveCamera, target = new THREE.Vector3()): THREE.Vector3 =>
  camera.position.clone().sub(target).normalize();

/** The point `distance` straight ahead of the camera. */
function aimedAt(camera: THREE.PerspectiveCamera, distance: number): THREE.Vector3 {
  return camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(distance).add(camera.position);
}

function lights(scene: THREE.Scene): number[] {
  const found: number[] = [];
  scene.traverse((node) => { if (node instanceof THREE.Light) found.push(node.intensity); });
  return found;
}

const grid = (scene: THREE.Scene): THREE.GridHelper | undefined => scene.children.find((node) => node instanceof THREE.GridHelper);

describe('free rotation', () => {
  it('turns over the top and underneath with no fixed up: half a window\'s drag turns the model upside down, a whole one brings it back', () => {
    const { camera } = openView();
    const start = camera.position.clone();
    const startUp = camera.up.clone();
    expect(startUp.toArray()).toEqual([0, 1, 0]);

    // A full turn is one window height of drag: half of it goes over the top pole to the far side.
    drag(0, 300);
    expect(camera.up.y, 'the camera is upside down').toBeLessThan(-0.9);
    // Half a turn about the screen's own right: the camera is on the far side, looking back.
    expect(lookingFrom(camera).distanceTo(start.clone().negate().normalize())).toBeLessThan(1e-6);
    expect(camera.up.distanceTo(new THREE.Vector3(0, -1, 0))).toBeLessThan(1e-6);
    expect(camera.position.length()).toBeCloseTo(start.length(), 6);

    // On through the bottom pole and round to where it began.
    drag(0, 300);
    expect(camera.position.distanceTo(start)).toBeLessThan(1e-6);
    expect(camera.up.distanceTo(startUp)).toBeLessThan(1e-6);
  });

  it('keeps the camera looking at the model\'s centre, from the same distance, while it turns', () => {
    const { camera } = openView();
    const distance = camera.position.length();
    drag(170, -230);
    expect(camera.position.length()).toBeCloseTo(distance, 9);
    expect(aimedAt(camera, distance).length()).toBeLessThan(1e-6);
  });

  it('stops when the mouse is released: nothing moves after the last drag, and later moves are ignored', () => {
    const { camera } = openView();
    drag(120, 40);
    const after = camera.position.clone();
    for (const frame of frames.splice(0)) frame(0);
    renderer.canvas.send('pointermove', { pointerId: 1, clientX: 700, clientY: 500 });
    expect(camera.position.toArray()).toEqual(after.toArray());
    expect(frames).toEqual([]);
  });

  it('pans with right-drag and with Shift + drag, keeping the angle', () => {
    const { camera } = openView();
    const opening = camera.position.clone();
    const angle = lookingFrom(camera);
    drag(150, 0, { button: 2 });
    const panned = camera.position.clone();
    expect(panned.distanceTo(angle.clone().multiplyScalar(camera.position.length()))).toBeGreaterThan(0.1);
    // The model follows the pointer right, so the camera went left along the screen.
    const right = new THREE.Vector3().crossVectors(camera.up, angle).normalize();
    expect(panned.dot(right)).toBeLessThan(0);
    drag(-150, 0, { shiftKey: true });
    // The same distance back the other way: where it started, still at the same angle.
    expect(camera.position.distanceTo(opening)).toBeLessThan(1e-6);
    expect(camera.getWorldDirection(new THREE.Vector3()).dot(angle)).toBeCloseTo(-1, 6);
  });

  it('zooms toward the pointer with the wheel: closer, the angle kept, and the point under the pointer stays there', () => {
    const { camera } = openView();
    const before = camera.position.length();
    const angle = lookingFrom(camera);
    // Left of centre, wheel up three notches.
    renderer.canvas.send('wheel', { deltaY: -300, deltaMode: 0, clientX: 200, clientY: 300 });
    const ahead = camera.getWorldDirection(new THREE.Vector3());
    expect(ahead.dot(angle)).toBeCloseTo(-1, 6);
    // The camera moved left along the screen, toward the pointer, and in.
    const right = new THREE.Vector3().crossVectors(camera.up, angle).normalize();
    expect(camera.position.dot(right)).toBeLessThan(0);
    expect(camera.position.dot(angle)).toBeLessThan(before * 0.7);
  });
});

describe('F and Home', () => {
  it('F frames the model again from the current angle: the same direction, its centre back in the middle', () => {
    const { view, camera } = openView();
    drag(220, 60);
    drag(90, 0, { button: 2 });
    const direction = camera.getWorldDirection(new THREE.Vector3());

    view.fit();

    expect(camera.getWorldDirection(new THREE.Vector3()).distanceTo(direction)).toBeLessThan(1e-6);
    // Aimed at the model's centre, from the distance that fits it at this angle.
    const distance = camera.position.length();
    expect(aimedAt(camera, distance).length()).toBeLessThan(1e-6);
    const box = new THREE.Box3(new THREE.Vector3(-1, -2, -1), new THREE.Vector3(1, 2, 1));
    expect(distance).toBeCloseTo(frameDistance(box, camera, direction.clone().negate()), 6);
  });

  it('resetView goes back to the opening angle and zoom, upright, after turning, panning and zooming', () => {
    const { view, camera } = openView();
    const opening = { position: camera.position.clone(), up: camera.up.clone(), quaternion: camera.quaternion.clone() };
    drag(0, 300);
    drag(60, 30, { button: 2 });
    renderer.canvas.send('wheel', { deltaY: -200, deltaMode: 0, clientX: 600, clientY: 100 });
    expect(camera.position.distanceTo(opening.position)).toBeGreaterThan(0.5);

    view.resetView();

    expect(camera.position.distanceTo(opening.position)).toBeLessThan(1e-9);
    expect(camera.up.toArray()).toEqual(opening.up.toArray());
    expect(camera.quaternion.angleTo(opening.quaternion)).toBeLessThan(1e-6);
  });
});

describe('view settings', () => {
  it('Wireframe turns a mesh\'s and a CAD part\'s faces to wireframe and back, and leaves the edge lines alone', () => {
    const model = boxModel();
    const { settings } = openView(model);
    expect(model.faces.wireframe).toBe(false);
    settings.toggleWireframe();
    expect(model.faces.wireframe).toBe(true);
    expect('wireframe' in model.edges).toBe(false);
    settings.toggleWireframe();
    expect(model.faces.wireframe).toBe(false);
  });

  it('Brightness scales every studio light and the environment, from none to double', () => {
    const { scene, settings } = openView();
    const base = lights(scene);
    expect(base.length).toBe(4);
    expect(scene.environmentIntensity).toBe(0.5);
    settings.setBrightness(2);
    expect(lights(scene)).toEqual(base.map((intensity) => intensity * 2));
    expect(scene.environmentIntensity).toBe(1);
    settings.setBrightness(0);
    expect(lights(scene)).toEqual(base.map(() => 0));
    // Kept within 0 to 2.
    settings.setBrightness(5);
    expect(lights(scene)).toEqual(base.map((intensity) => intensity * 2));
  });

  it('Background steps canvas, white, grey, black and back to canvas, and Snip fills with it', () => {
    const { scene, settings, view } = openView();
    const background = (): string => `#${(scene.background as THREE.Color).getHexString()}`;
    expect(background()).toBe(CANVAS_COLOUR);
    const seen: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      settings.cycleBackground();
      seen.push(background());
    }
    expect(seen).toEqual(['#ffffff', '#777777', '#000000', CANVAS_COLOUR]);

    settings.cycleBackground();
    const fills: string[] = [];
    const ctx = { set fillStyle(colour: string) { fills.push(colour); }, fillRect: vi.fn(), drawImage: vi.fn(), getImageData: vi.fn(() => null) };
    const area = renderer.canvas.parentElement as unknown as { ownerDocument: object } | null;
    if (!area) throw new Error('The canvas has no area');
    Object.assign(area.ownerDocument, { createElement: () => ({ getContext: () => ctx }) });
    view.snapshot({ x: 0, y: 0, width: 10, height: 10 });
    expect(fills).toEqual(['#ffffff']);
  });

  it('Grid shows and hides a ground grid under the model', () => {
    const { scene, settings } = openView();
    const ground = grid(scene);
    if (!ground) throw new Error('No grid');
    expect(ground.visible).toBe(false);
    // Level with the bottom of the 4-high box, centred at the origin.
    expect(ground.position.y).toBeCloseTo(-2, 6);
    settings.toggleGrid();
    expect(ground.visible).toBe(true);
    settings.toggleGrid();
    expect(ground.visible).toBe(false);
  });

  it('a splat keeps its own colour: no wireframe, and the lights stay as they are', () => {
    const model = splatModel();
    const settings = new ViewSettings();
    settings.toggleWireframe();
    settings.setBrightness(2);
    const { scene } = openView(model, settings);
    expect(model.shader.wireframe).toBe(false);
    expect(lights(scene)).toEqual([1.4, 1.6, 0.7, 0.4]);
    expect(scene.environmentIntensity).toBe(0.5);
  });

  it('carry over to the next 3D file: a second view opens with the session\'s choices', () => {
    const first = new ModelView(new FakeElement() as unknown as HTMLElement, factory);
    first.show(boxModel());
    sessionViewSettings.toggleWireframe();
    sessionViewSettings.setBrightness(1.5);
    sessionViewSettings.cycleBackground();
    sessionViewSettings.toggleGrid();
    first.dispose();

    const model = boxModel();
    const second = new ModelView(new FakeElement() as unknown as HTMLElement, factory);
    second.show(model);
    const [scene] = renderer.render.mock.lastCall ?? [];
    if (!scene) throw new Error('Nothing was drawn');
    expect(model.faces.wireframe).toBe(true);
    expect(lights(scene)).toEqual([1.4 * 1.5, 1.6 * 1.5, 0.7 * 1.5, 0.4 * 1.5].map((n) => expect.closeTo(n, 9) as number));
    expect((scene.background as THREE.Color).getHexString()).toBe('ffffff');
    expect(grid(scene)?.visible).toBe(true);
    second.dispose();
  });

  it('dispose frees the grid, stops following the settings and leaves no listener on the canvas', () => {
    const release = vi.fn();
    const { view, scene, settings } = openView({ ...boxModel(), release });
    const ground = grid(scene);
    if (!ground) throw new Error('No grid');
    const freed = vi.spyOn(ground, 'dispose');
    expect(renderer.canvas.listening).toBeGreaterThan(0);

    view.dispose();

    expect(freed).toHaveBeenCalledOnce();
    expect(grid(scene)).toBeUndefined();
    expect(renderer.canvas.listening).toBe(0);
    expect(release).toHaveBeenCalledOnce();
    settings.toggleGrid();
    settings.setBrightness(2);
    expect(lights(scene)).toEqual([1.4, 1.6, 0.7, 0.4]);
  });
});
