import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { type SnapRect, ViewerError } from '../viewers/types';
import { copyView } from './canvas';
import { FreeControls } from './controls';
import { disposeObject } from './dispose';
import { BACKGROUNDS, type SettingsTarget, sessionViewSettings, type ViewSettings } from './settings';

/** The app's canvas colour (styles.css --canvas), which 3D views sit on by default. */
export const CANVAS_COLOUR = BACKGROUNDS.canvas;
/** The studio environment's strength at brightness 1. */
const ENVIRONMENT_INTENSITY = 0.5;
/** The ground grid's lines: mid greys that show on every background. */
const GRID_LINES = [0x6f7a7e, 0xa3adb0] as const;
/** How many cells the grid has across. */
const GRID_CELLS = 20;

/** Makes the WebGL renderer. Throws ViewerError('no-webgl') where WebGL 2 can't run. */
export type RendererFactory = () => THREE.WebGLRenderer;

/** A model ready to show: its scene graph, its animations, and what to free with it besides its graph. */
export interface LoadedModel {
  root: THREE.Object3D;
  clips: readonly THREE.AnimationClip[];
  /** The model's extent, for a graph whose geometry doesn't give it (a splat's quads aren't its splats). */
  bounds?: THREE.Box3;
  /** True for a model that carries its own colour, as splats do: lighting and wireframe don't apply to it. */
  ownColours?: boolean;
  /** True while the model has more to draw without anyone touching it, as a splat's depth sort does. The view keeps drawing meanwhile. */
  busy?(): boolean;
  /** Frees what the loader made outside the graph, such as blob URLs. */
  release(): void;
}

/** A WebGL 2 renderer on a new canvas. preserveDrawingBuffer lets Snip read the view back. */
export const createWebGL2Renderer: RendererFactory = () => {
  const canvas = document.createElement('canvas');
  const attributes = { antialias: true, preserveDrawingBuffer: true };
  const context = canvas.getContext('webgl2', attributes) as WebGL2RenderingContext | null;
  if (!context) throw new ViewerError('no-webgl');
  try {
    const renderer = new THREE.WebGLRenderer({ canvas, context, ...attributes });
    renderer.toneMapping = THREE.NeutralToneMapping;
    return renderer;
  } catch {
    throw new ViewerError('no-webgl');
  }
};

interface Shared {
  renderer: THREE.WebGLRenderer;
  /** The soft studio light that PBR materials reflect, made once for the context. */
  environment: THREE.Texture | null;
}

/** One renderer for each factory, kept for the session: the app passes one factory, so it has one WebGL context. */
const shared = new WeakMap<RendererFactory, Shared>();

function sharedFor(factory: RendererFactory): Shared {
  let entry = shared.get(factory);
  if (!entry) {
    const made: Shared = { renderer: factory(), environment: null };
    // A lost context can't be reused: the next model makes a new one.
    made.renderer.domElement.addEventListener('webglcontextlost', () => {
      if (shared.get(factory) === made) shared.delete(factory);
    });
    shared.set(factory, made);
    entry = made;
  }
  return entry;
}

/** The session's renderer for `factory`, made on first use. Throws ViewerError('no-webgl'). */
export function sharedRenderer(factory: RendererFactory): THREE.WebGLRenderer {
  return sharedFor(factory).renderer;
}

function studioEnvironment(entry: Shared): THREE.Texture | null {
  // Only a real renderer can bake it: unit tests pass a stand-in.
  if (!entry.environment && entry.renderer instanceof THREE.WebGLRenderer) {
    const pmrem = new THREE.PMREMGenerator(entry.renderer);
    const room = new RoomEnvironment();
    entry.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
  }
  return entry.environment;
}

/** Where the camera looks from, relative to the model: in front, a little right and above. */
const VIEW_DIRECTION = new THREE.Vector3(0.45, 0.35, 1).normalize();
/** How much of the window the framed model leaves free around it. */
const FRAME_MARGIN = 1.12;

/**
 * The distance from the model's centre (the origin) along `direction` at which
 * every corner of `box` is inside the camera's view.
 */
export function frameDistance(box: THREE.Box3, camera: THREE.PerspectiveCamera, direction: THREE.Vector3): number {
  const back = direction.clone().normalize();
  const right = new THREE.Vector3().crossVectors(camera.up, back).normalize();
  const up = new THREE.Vector3().crossVectors(back, right);
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const tanH = tanV * camera.aspect;
  let distance = 0;
  const corner = new THREE.Vector3();
  for (let i = 0; i < 8; i += 1) {
    corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
    const toward = corner.dot(back);
    distance = Math.max(distance, toward + Math.abs(corner.dot(up)) / tanV, toward + Math.abs(corner.dot(right)) / tanH);
  }
  return distance * FRAME_MARGIN;
}

/** A light and its strength at brightness 1. */
interface StudioLight {
  light: THREE.Light;
  intensity: number;
}

/**
 * The 3D view that meshes, splats and 3D CAD share: the session's renderer drawn
 * into `area`, with soft studio lighting. Left-drag turns the model freely, with no
 * fixed up; right-drag or Shift + drag pans, and the wheel zooms toward the pointer.
 * It takes up the session's view settings (wireframe, brightness, background, grid)
 * and follows them as they change. It draws only when something moves.
 */
export class ModelView implements SettingsTarget {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.01, 1000);
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: FreeControls;
  private readonly resizer: ResizeObserver;
  private readonly clock = new THREE.Clock();
  private readonly win: Window | null;
  private readonly pivot = new THREE.Group();
  private readonly lights: StudioLight[] = [];
  private readonly background = new THREE.Color(CANVAS_COLOUR);
  /** The background as CSS, for Snip to fill with. */
  private backgroundColour: string = CANVAS_COLOUR;
  private grid: THREE.GridHelper | null = null;
  private gridShown = false;
  private detachSettings: (() => void) | null = null;
  private model: LoadedModel | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private frame: number | null = null;
  private bounds = new THREE.Box3();

  constructor(private readonly area: HTMLElement, factory: RendererFactory, private readonly settings: ViewSettings = sessionViewSettings) {
    this.win = area.ownerDocument.defaultView;
    const entry = sharedFor(factory);
    this.renderer = entry.renderer;
    this.scene.background = this.background;
    this.scene.environment = studioEnvironment(entry);
    this.scene.environmentIntensity = ENVIRONMENT_INTENSITY;
    const sky = new THREE.HemisphereLight(0xffffff, 0x8d9ca0, 1.4);
    this.lights.push({ light: sky, intensity: sky.intensity });
    for (const [x, y, z, intensity] of [[4, 8, 6, 1.6], [-6, 3, -4, 0.7], [0, -5, 6, 0.4]] as const) {
      const light = new THREE.DirectionalLight(0xffffff, intensity);
      light.position.set(x, y, z);
      this.lights.push({ light, intensity });
    }
    for (const { light } of this.lights) this.scene.add(light);
    this.scene.add(this.pivot);

    this.renderer.setPixelRatio(this.win?.devicePixelRatio ?? 1);
    area.append(this.renderer.domElement);
    this.controls = new FreeControls(this.camera, this.renderer.domElement);
    this.controls.addEventListener('change', this.requestFrame);
    this.resizer = new ResizeObserver(this.resize);
    this.resizer.observe(area);
    this.resize();
  }

  /**
   * Shows `model` centred and framed from the opening angle, playing its first animation in a loop,
   * with the session's view settings. Throws ViewerError('too-large') if the graphics ran out of memory drawing it.
   */
  show(model: LoadedModel): void {
    this.model = model;
    const box = model.bounds?.clone() ?? new THREE.Box3().setFromObject(model.root);
    const centre = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
    this.pivot.position.copy(centre).negate();
    this.pivot.add(model.root);
    this.bounds = box.isEmpty() ? new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1)) : box.translate(centre.negate());
    this.grid = this.makeGrid();
    this.scene.add(this.grid);

    const clip = model.clips[0];
    if (clip) {
      this.mixer = new THREE.AnimationMixer(model.root);
      this.mixer.clipAction(clip).setLoop(THREE.LoopRepeat, Infinity).play();
      this.clock.getDelta();
    }
    this.detachSettings = this.settings.attach(this);
    this.resetView();
    this.render();
    const gl = this.renderer.getContext();
    if (gl.isContextLost() || gl.getError() === gl.OUT_OF_MEMORY) throw new ViewerError('too-large');
  }

  /** Frames the whole model again from the current angle (F): the same direction, at the distance that fits it. */
  fit(): void {
    const direction = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    this.frameFrom(direction.lengthSq() > 0 ? direction : VIEW_DIRECTION);
  }

  /** Back to the opening angle and zoom (Home), upright. */
  resetView(): void {
    this.camera.up.set(0, 1, 0);
    this.frameFrom(VIEW_DIRECTION);
  }

  /** Shows meshes and CAD faces as wireframe, or solid. A splat has no wireframe. */
  setWireframe(on: boolean): void {
    if (!this.model || this.model.ownColours) return;
    this.model.root.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      for (const material of [node.material].flat() as THREE.Material[]) {
        if ('wireframe' in material && material.wireframe !== on) {
          material.wireframe = on;
          material.needsUpdate = true;
        }
      }
    });
    this.requestFrame();
  }

  /** Scales the studio lights by `scale`. A splat, which carries its own colour, keeps them as they are. */
  setBrightness(scale: number): void {
    const applied = this.model?.ownColours ? 1 : scale;
    for (const { light, intensity } of this.lights) light.intensity = intensity * applied;
    this.scene.environmentIntensity = ENVIRONMENT_INTENSITY * applied;
    this.requestFrame();
  }

  setBackground(colour: string): void {
    this.backgroundColour = colour;
    this.background.set(colour);
    this.requestFrame();
  }

  setGrid(on: boolean): void {
    this.gridShown = on;
    if (this.grid) this.grid.visible = on;
    this.requestFrame();
  }

  /** The view inside `rect`, on its background, without any overlay. */
  snapshot(rect: SnapRect): ImageData | null {
    this.render();
    return copyView(this.area.ownerDocument, this.renderer.domElement, this.area, rect, this.backgroundColour);
  }

  /** Frees the model, its animation, the grid and the view's listeners. The renderer stays for the next model. */
  dispose(): void {
    if (this.frame !== null) this.win?.cancelAnimationFrame(this.frame);
    this.frame = null;
    this.detachSettings?.();
    this.detachSettings = null;
    this.resizer.disconnect();
    this.controls.removeEventListener('change', this.requestFrame);
    this.controls.dispose();
    if (this.grid) {
      this.scene.remove(this.grid);
      this.grid.dispose();
      this.grid = null;
    }
    if (this.model) {
      this.mixer?.stopAllAction();
      this.mixer?.uncacheRoot(this.model.root);
      this.mixer = null;
      this.pivot.remove(this.model.root);
      disposeObject(this.model.root);
      this.model.release();
      this.model = null;
    }
    // A newer view may have taken the canvas already.
    if (this.renderer.domElement.parentElement === this.area) this.renderer.domElement.remove();
  }

  /** Puts the camera along `direction` from the model's centre, at the distance that frames it all. */
  private frameFrom(direction: THREE.Vector3): void {
    const back = direction.clone().normalize();
    const size = this.bounds.getSize(new THREE.Vector3()).length() || 1;
    // A model with no extent (one point) still gets the camera off it, past minDistance.
    const distance = frameDistance(this.bounds, this.camera, back) || size;
    this.camera.near = Math.max(size / 1000, distance / 1000);
    this.camera.far = distance + size * 50;
    this.camera.position.copy(back).multiplyScalar(distance);
    this.camera.updateProjectionMatrix();
    this.controls.target.set(0, 0, 0);
    this.controls.minDistance = size / 100;
    this.controls.maxDistance = distance * 20;
    this.controls.update();
    this.requestFrame();
  }

  /** A ground grid under the model, twice its widest footprint, hidden unless the settings show it. */
  private makeGrid(): THREE.GridHelper {
    const size = this.bounds.getSize(new THREE.Vector3());
    const grid = new THREE.GridHelper((Math.max(size.x, size.z) || 1) * 2, GRID_CELLS, ...GRID_LINES);
    grid.position.y = this.bounds.min.y;
    grid.visible = this.gridShown;
    return grid;
  }

  private render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private readonly requestFrame = (): void => {
    this.frame ??= this.win?.requestAnimationFrame(this.tick) ?? null;
  };

  private readonly tick = (): void => {
    this.frame = null;
    this.mixer?.update(this.clock.getDelta());
    this.render();
    if (this.mixer || this.model?.busy?.()) this.requestFrame();
  };

  private readonly resize = (): void => {
    const width = Math.max(1, this.area.clientWidth);
    const height = Math.max(1, this.area.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.requestFrame();
  };
}

