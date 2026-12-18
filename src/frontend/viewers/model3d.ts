import './model3d.css';
import type * as THREE from 'three';
import { fileSize, openSibling, readFileBytes, readFileErrorOf } from '../../shared/bridge';
import { getExtension } from '../../shared/formats';
import { disposeObject } from '../three/dispose';
import { type FolderReader, isSplatPly, loadMesh, MAX_MODEL_BYTES } from '../three/meshes';
import { nextBackground, sessionViewSettings, type SettingsTarget, type ViewSettings } from '../three/settings';
import { createWebGL2Renderer, type LoadedModel, ModelView, type RendererFactory, sharedRenderer } from '../three/view';
import { type LoadProgress, type Viewer, ViewerError, type ViewerFactory, type ViewerFile } from './types';

/** Where the viewer gets the file and the means to draw it. Unit tests pass their own. */
export interface Model3dDeps extends FolderReader {
  createRenderer: RendererFactory;
  /** `progress` hears how far the model has loaded, from a loader that can tell. */
  loadModel(bytes: Uint8Array, path: string, folder: FolderReader, renderer: THREE.WebGLRenderer, signal: AbortSignal, progress?: LoadProgress): Promise<LoadedModel>;
  /** The viewer a Gaussian splat .ply goes to. The splat viewer itself has none: its loader takes every .ply. */
  splat?: ViewerFactory;
  /** The view settings the toolbar changes. Left out, the session's, so the next 3D file opens with them. */
  settings?: ViewSettings;
}

/**
 * A file handed on to the splat viewer with the bytes the mesh viewer already read, so it
 * isn't read across the bridge twice. The registry's lazy viewer passes the file on as it is.
 */
interface ReadFile extends ViewerFile {
  readonly bytes?: Uint8Array;
}

const asViewerError = (err: unknown): ViewerError => new ViewerError(readFileErrorOf(err) ?? 'damaged');

/** The brightness slider's steps: percent of the studio lights, as ViewSettings keeps them (0 to 2). */
const BRIGHTNESS_STEPS = 100;

/**
 * The 3D mesh viewer, to spec/requirements/models-3d: the model centred and framed
 * on the canvas colour, orbited, panned and zoomed with the mouse, with the toolbar
 * design/model-light.html shows: Textures / Wireframe (W), Brightness, Background (B),
 * Grid (G), Reset view (Home) and Fit (F). A .ply that's a Gaussian splat goes to `deps.splat`.
 */
export function createModel3dViewer(host: HTMLElement, deps: Model3dDeps): Viewer {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  const settings = deps.settings ?? sessionViewSettings;
  const area = doc.createElement('div');
  area.className = 'model-viewport';
  const tools = doc.createElement('div');
  tools.className = 'glass hud model-toolbar';
  tools.setAttribute('role', 'group');
  tools.setAttribute('aria-label', 'Model tools');
  const button = (textContent: string, title: string): HTMLButtonElement => Object.assign(doc.createElement('button'), { type: 'button', textContent, title });
  const wireframeButton = button('Textures', 'Textures / Wireframe (W)');
  wireframeButton.setAttribute('aria-label', 'Textures / Wireframe');
  const brightnessLabel = Object.assign(doc.createElement('label'), { className: 'brightness', textContent: 'Brightness' });
  const brightness = Object.assign(doc.createElement('input'), { type: 'range', min: '0', max: String(2 * BRIGHTNESS_STEPS), title: 'Brightness (arrow keys)' });
  brightnessLabel.append(brightness);
  const backgroundButton = button('Background', '');
  const gridButton = button('Grid', 'Grid (G)');
  const resetButton = button('Reset view', 'Reset view (Home)');
  const fitButton = button('Fit', 'Fit (F)');
  tools.append(wireframeButton, brightnessLabel, backgroundButton, gridButton, resetButton, fitButton);

  /** Keeps the toolbar showing the settings, whichever way they're changed. */
  const toolbarState: SettingsTarget = {
    setWireframe: (on) => { wireframeButton.setAttribute('aria-pressed', String(on)); },
    setBrightness: (scale) => { brightness.value = String(Math.round(scale * BRIGHTNESS_STEPS)); },
    setBackground: () => { backgroundButton.title = `Background: ${nextBackground(settings.background)} (B)`; },
    setGrid: (on) => { gridButton.setAttribute('aria-pressed', String(on)); },
  };

  let view: ModelView | null = null;
  let delegate: Viewer | null = null;
  /** True for a model that carries its own colour (a splat): no wireframe, no brightness. */
  let ownColours = false;
  let detachToolbar: (() => void) | null = null;
  const fit = (): void => { if (delegate) delegate.fit?.(); else view?.fit(); };
  const toggleWireframe = (): void => { if (!ownColours) settings.toggleWireframe(); };
  const resetView = (): void => { view?.resetView(); };

  // W, G, B and Home are this viewer's (help/keys.ts); F is the shell's, which calls fit().
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || host.closest('[inert]')) return;
    const target = e.target as Partial<HTMLInputElement> | null;
    if (target?.isContentEditable || target?.tagName === 'TEXTAREA' || (target?.tagName === 'INPUT' && target.type !== 'range')) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (key === 'w') toggleWireframe();
    else if (key === 'g') settings.toggleGrid();
    else if (key === 'b') settings.cycleBackground();
    // Also keeps a focused slider from jumping to its lowest.
    else if (key === 'Home') resetView();
    else return;
    e.preventDefault();
  };
  // The focused slider's arrows move it (design/README.md): caught before the shell's, which would step to the next file.
  const keepArrowsOnSlider = (e: KeyboardEvent): void => {
    if (e.target === brightness && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) e.stopPropagation();
  };

  const listeners: [EventTarget, string, EventListener, boolean?][] = [
    [wireframeButton, 'click', toggleWireframe],
    [brightness, 'input', () => { settings.setBrightness(Number(brightness.value) / BRIGHTNESS_STEPS); }],
    [backgroundButton, 'click', () => { settings.cycleBackground(); }],
    [gridButton, 'click', () => { settings.toggleGrid(); }],
    [resetButton, 'click', resetView],
    [fitButton, 'click', () => { fit(); }],
    [win ?? doc, 'keydown', onKeyDown as EventListener],
    [win ?? doc, 'keydown', keepArrowsOnSlider as EventListener, true],
  ];

  return {
    async load(file: ReadFile, signal, progress) {
      let { bytes } = file;
      if (!bytes) {
        const size = await deps.fileSize(file.path).catch((err: unknown) => { throw asViewerError(err); });
        signal.throwIfAborted();
        if (size > MAX_MODEL_BYTES) throw new ViewerError('too-large');
        bytes = await deps.readBytes(file.path).catch((err: unknown) => { throw asViewerError(err); });
        signal.throwIfAborted();
      }
      if (deps.splat && getExtension(file.path) === 'ply' && isSplatPly(bytes)) {
        delegate = deps.splat(host);
        const handedOn: ReadFile = { ...file, bytes };
        return delegate.load(handedOn, signal);
      }

      const renderer = sharedRenderer(deps.createRenderer);
      const model = await deps.loadModel(bytes, file.path, deps, renderer, signal, progress);
      const freeModel = (): void => {
        disposeObject(model.root);
        model.release();
      };
      if (signal.aborted) {
        freeModel();
        signal.throwIfAborted();
      }
      host.append(area, tools);
      try {
        view = new ModelView(area, deps.createRenderer, settings);
      } catch (err) {
        // No view took the model, so dispose() can't free it.
        freeModel();
        throw err;
      }
      ownColours = Boolean(model.ownColours);
      wireframeButton.disabled = ownColours;
      brightness.disabled = ownColours;
      detachToolbar = settings.attach(toolbarState);
      for (const [target, type, listener, capture] of listeners) target.addEventListener(type, listener, capture);
      // From here the view owns the model: dispose() frees it, if showing it fails too.
      view.show(model);
    },

    dispose() {
      delegate?.dispose();
      delegate = null;
      detachToolbar?.();
      detachToolbar = null;
      for (const [target, type, listener, capture] of listeners) target.removeEventListener(type, listener, capture);
      view?.dispose();
      view = null;
      area.remove();
      tools.remove();
    },

    fit,

    snapshot(rect) {
      if (delegate) return delegate.snapshot(rect);
      return Promise.resolve(view?.snapshot(rect) ?? null);
    },
  };
}

const DEFAULT_DEPS: Omit<Model3dDeps, 'splat'> = {
  readBytes: readFileBytes,
  fileSize,
  openSibling,
  createRenderer: createWebGL2Renderer,
  loadModel: loadMesh,
};

/** The mesh viewer with the app's own file reads and renderer. */
export const createMeshViewer = (host: HTMLElement, splat: ViewerFactory): Viewer => createModel3dViewer(host, { ...DEFAULT_DEPS, splat });
