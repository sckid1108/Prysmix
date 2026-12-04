// The flat, top-down view of a 2D CAD drawing: where it's centred and how far it's zoomed.
// No tilt and no orbit: just pan and zoom, as spec/requirements/cad-2d sets out.

/** A drawing's extent, in drawing units. */
export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** A window size, in CSS pixels. */
export interface Size {
  width: number;
  height: number;
}

/** What the view shows: the drawing point at the window's centre, and CSS pixels per drawing unit. */
export interface CadView {
  x: number;
  y: number;
  scale: number;
  /** The fitted scale, which the readout calls 100%. */
  fitScale: number;
  /** True while fitted, so a resize fits again. */
  fitted: boolean;
}

/** The fitted drawing fills this share of the window on its tighter axis: a small margin around it. */
export const FIT_FILL = 0.92;
/** How far from fitted the zoom may go: 1% to 100,000%. */
const MIN_ZOOM = 0.01;
const MAX_ZOOM = 1000;

/** The drawing fitted and centred, with a small margin. An empty or single-point drawing gets 1 px a unit. */
export function fitView(bounds: Bounds | null, win: Size): CadView {
  if (!bounds) return { x: 0, y: 0, scale: 1, fitScale: 1, fitted: true };
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const scales = [width > 0 ? win.width / width : Infinity, height > 0 ? win.height / height : Infinity];
  const tight = Math.min(...scales);
  const scale = Number.isFinite(tight) && tight > 0 ? tight * FIT_FILL : 1;
  return { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2, scale, fitScale: scale, fitted: true };
}

/** The drawing point under window point (`px`, `py`), counted from the window's top left. */
export function toDrawing(view: CadView, win: Size, px: number, py: number): { x: number; y: number } {
  return { x: view.x + (px - win.width / 2) / view.scale, y: view.y - (py - win.height / 2) / view.scale };
}

/** The view zoomed by `factor`, with the drawing point under (`px`, `py`) staying under it. */
export function zoomAt(view: CadView, win: Size, factor: number, px: number, py: number): CadView {
  const scale = Math.min(view.fitScale * MAX_ZOOM, Math.max(view.fitScale * MIN_ZOOM, view.scale * factor));
  const under = toDrawing(view, win, px, py);
  return {
    ...view,
    x: under.x - (px - win.width / 2) / scale,
    y: under.y + (py - win.height / 2) / scale,
    scale,
    fitted: false,
  };
}

/** The view after the drawing was dragged by (`dx`, `dy`) CSS pixels. */
export function pan(view: CadView, dx: number, dy: number): CadView {
  return { ...view, x: view.x - dx / view.scale, y: view.y + dy / view.scale, fitted: false };
}

/** The readout's zoom, such as `150%`, where 100% is fitted. */
export function zoomPercent(view: CadView): string {
  return `${Math.round((view.scale / view.fitScale) * 100)}%`;
}

/** The orthographic camera's frustum for the view, in drawing units. */
export function frustum(view: CadView, win: Size): { left: number; right: number; top: number; bottom: number } {
  const halfW = win.width / 2 / view.scale;
  const halfH = win.height / 2 / view.scale;
  return { left: view.x - halfW, right: view.x + halfW, top: view.y + halfH, bottom: view.y - halfH };
}
