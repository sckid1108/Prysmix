import './cad2d.css';
import * as THREE from 'three';
import { fileSize, readFileBytes, readFileErrorOf } from '../../shared/bridge';
import * as view from '../cad2d/camera';
import { applySheet, type CadControls, collectLayers, createControls, layerVisibility, SHEETS } from '../cad2d/controls';
import { load2DCADFromBuffer } from '../cad2d/loader';
import { copyView } from '../three/canvas';
import { disposeObject } from '../three/dispose';
import { type SnapRect, type Viewer, ViewerError } from './types';
import { wheelFactor } from './zoom';

/** The parts of THREE.WebGLRenderer the viewer uses. */
export type CadRenderer = Pick<THREE.WebGLRenderer, 'domElement' | 'setPixelRatio' | 'setSize' | 'render' | 'dispose' | 'forceContextLoss'>;

/** Where the viewer gets the file and the means to draw it. Unit tests pass their own. */
export interface Cad2dDeps {
  readBytes(path: string): Promise<Uint8Array>;
  /** The file's size, checked against MAX_DRAWING_BYTES before it's read. Left out, nothing is checked. */
  sizeOf?(path: string): Promise<number>;
  /** The drawing as a Three.js group, one child group per layer. Rejects with ViewerError('damaged'). */
  loadDrawing(bytes: Uint8Array, path: string): Promise<THREE.Group>;
  createRenderer(): CadRenderer;
}

/** The most bytes a DWG or DXF file may have: LibreDWG reads it whole into its heap. */
export const MAX_DRAWING_BYTES = 200 * 1024 * 1024;

const DEFAULT_DEPS: Cad2dDeps = {
  readBytes: readFileBytes,
  sizeOf: fileSize,
  loadDrawing: load2DCADFromBuffer,
  // preserveDrawingBuffer lets Snip read the drawing back.
  createRenderer: () => new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }),
};

/** The drawing's extent in drawing units, or null if it draws nothing. */
function boundsOf(root: THREE.Object3D): view.Bounds | null {
  const box = new THREE.Box3().setFromObject(root);
  return box.isEmpty() ? null : { minX: box.min.x, minY: box.min.y, maxX: box.max.x, maxY: box.max.y };
}

/**
 * The 2D CAD viewer for .dxf and .dwg, to spec/requirements/cad-2d: a flat top-down
 * view that pans by dragging, zooms toward the pointer with the wheel, and fits on
 * opening and with F, R or Fit. B switches the sheet, L opens the Layers drawer.
 */
export function createCad2dViewer(host: HTMLElement, deps: Cad2dDeps = DEFAULT_DEPS): Viewer {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  const area = doc.createElement('div');
  area.className = 'cad-viewport';

  let root: THREE.Group | null = null;
  let renderer: CadRenderer | null = null;
  let controls: CadControls | null = null;
  let bounds: view.Bounds | null = null;
  let size: view.Size = { width: 0, height: 0 };
  let current: view.CadView = view.fitView(null, { width: 1, height: 1 });
  let pointer: { x: number; y: number } | null = null;
  let drag: { id: number; x: number; y: number } | null = null;
  let frame: number | null = null;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1e6, 1e6);
  camera.position.z = 1;

  const areaSize = (): view.Size => ({ width: Math.max(1, area.clientWidth), height: Math.max(1, area.clientHeight) });

  function render(): void {
    if (!renderer) return;
    Object.assign(camera, view.frustum(current, size));
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }

  /** Draws on the next frame, so a burst of wheel or pointer events draws once. */
  function requestRender(): void {
    frame ??= win?.requestAnimationFrame(() => {
      frame = null;
      render();
    }) ?? null;
  }

  function updateReadout(): void {
    const at = pointer && view.toDrawing(current, size, pointer.x, pointer.y);
    controls?.setReadout(at ? at.x.toFixed(2) : '—', at ? at.y.toFixed(2) : '—', view.zoomPercent(current));
  }

  function show(next: view.CadView): void {
    current = next;
    updateReadout();
    requestRender();
  }

  const fit = (): void => { if (root) show(view.fitView(bounds, size)); };

  /** The pointer's place in the drawing area, in CSS pixels from its top left. */
  function local(e: MouseEvent): { x: number; y: number } {
    const box = area.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  }

  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    pointer = local(e);
    show(view.zoomAt(current, size, wheelFactor(e.deltaY, e.deltaMode), pointer.x, pointer.y));
  };
  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.button !== 1) return;
    e.preventDefault();
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    area.setPointerCapture(e.pointerId);
    area.classList.add('cad-dragging');
  };
  const onPointerMove = (e: PointerEvent): void => {
    pointer = local(e);
    if (drag?.id !== e.pointerId) {
      updateReadout();
      return;
    }
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    show(view.pan(current, dx, dy));
  };
  const onPointerUp = (e: PointerEvent): void => {
    if (drag?.id !== e.pointerId) return;
    drag = null;
    area.classList.remove('cad-dragging');
  };
  const onPointerLeave = (): void => {
    if (drag) return;
    pointer = null;
    updateReadout();
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || host.closest('[inert]')) return;
    const target = e.target as Partial<HTMLInputElement> | null;
    if (target?.isContentEditable || target?.tagName === 'TEXTAREA' || (target?.tagName === 'INPUT' && target.type !== 'checkbox')) return;
    const key = e.key.toLowerCase();
    // F is the shell's, which calls fit().
    if (key === 'r') fit();
    else if (key === 'b') controls?.toggleSheet();
    else if (key === 'l') controls?.toggleLayers();
    else return;
    e.preventDefault();
  };

  const resizer = new ResizeObserver(() => {
    const next = areaSize();
    if (!renderer || (next.width === size.width && next.height === size.height)) return;
    size = next;
    renderer.setSize(size.width, size.height);
    const fitted = view.fitView(bounds, size);
    // A fitted drawing fits again. A zoomed one keeps its centre and scale, and 100% stays fitted.
    show(current.fitted ? fitted : { ...current, fitScale: fitted.fitScale });
  });

  const viewer: Viewer = {
    async load(file, signal) {
      if (deps.sizeOf) {
        const size = await deps.sizeOf(file.path).catch((err: unknown) => {
          throw new ViewerError(readFileErrorOf(err) ?? 'damaged');
        });
        if (size > MAX_DRAWING_BYTES) throw new ViewerError('too-large');
        signal.throwIfAborted();
      }
      const bytes = await deps.readBytes(file.path).catch((err: unknown) => {
        throw new ViewerError(readFileErrorOf(err) ?? 'damaged');
      });
      signal.throwIfAborted();
      root = await deps.loadDrawing(bytes, file.path);
      signal.throwIfAborted();

      bounds = boundsOf(root);
      const layers = collectLayers(root);
      controls = createControls(doc, layers, layerVisibility(root, layers), {
        fit,
        redraw: requestRender,
        sheetChanged: (sheet) => {
          if (!root) return;
          scene.background = new THREE.Color(SHEETS[sheet].background);
          applySheet(root, sheet);
          host.classList.toggle('cad-dark', sheet === 'dark');
          requestRender();
        },
        drawerToggled: (open) => { host.classList.toggle('cad-layers-open', open); },
      });
      scene.background = new THREE.Color(SHEETS.light.background);
      applySheet(root, 'light');
      scene.add(root);

      renderer = deps.createRenderer();
      renderer.setPixelRatio(win?.devicePixelRatio ?? 1);
      // Only now the sheet goes up, so the loading pill and any error card keep the app's canvas behind them.
      host.classList.add('cad2d');
      host.append(area);
      size = areaSize();
      renderer.setSize(size.width, size.height);
      area.append(renderer.domElement);
      host.append(...controls.elements);

      area.addEventListener('wheel', onWheel, { passive: false });
      area.addEventListener('pointerdown', onPointerDown);
      area.addEventListener('pointermove', onPointerMove);
      area.addEventListener('pointerup', onPointerUp);
      area.addEventListener('pointercancel', onPointerUp);
      area.addEventListener('pointerleave', onPointerLeave);
      win?.addEventListener('keydown', onKeyDown);
      resizer.observe(area);
      current = view.fitView(bounds, size);
      updateReadout();
      render();
    },

    dispose() {
      if (frame !== null) win?.cancelAnimationFrame(frame);
      frame = null;
      drag = null;
      resizer.disconnect();
      area.removeEventListener('wheel', onWheel);
      area.removeEventListener('pointerdown', onPointerDown);
      area.removeEventListener('pointermove', onPointerMove);
      area.removeEventListener('pointerup', onPointerUp);
      area.removeEventListener('pointercancel', onPointerUp);
      area.removeEventListener('pointerleave', onPointerLeave);
      win?.removeEventListener('keydown', onKeyDown);
      if (root) {
        scene.remove(root);
        disposeObject(root);
        root = null;
      }
      if (renderer) {
        renderer.dispose();
        // Hands the WebGL context back now, not whenever the canvas is collected.
        renderer.forceContextLoss();
        renderer.domElement.remove();
        renderer = null;
      }
      for (const element of controls?.elements ?? []) element.remove();
      controls = null;
      area.remove();
      host.classList.remove('cad2d', 'cad-dark', 'cad-layers-open');
    },

    fit,

    snapshot(rect: SnapRect) {
      if (!renderer || !controls) return Promise.resolve(null);
      render();
      // The sheet runs past the drawing area, under the margins the HUD sits in.
      const sheet = `#${SHEETS[controls.sheet].background.toString(16).padStart(6, '0')}`;
      return Promise.resolve(copyView(doc, renderer.domElement, area, rect, sheet));
    },
  };
  return viewer;
}
