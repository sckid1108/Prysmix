/** Zoom and pan for a picture in a window, as spec/requirements/images sets them out. */

/** The zoom limits: 5% to 3200%. */
export const MIN_SCALE = 0.05;
export const MAX_SCALE = 32;

export interface Size {
  width: number;
  height: number;
}

/** Where the picture is drawn: its top-left corner in the window, and its scale (1 is actual size). */
export interface View {
  x: number;
  y: number;
  scale: number;
  /** True while the picture is fitted, so a resize fits it again. */
  fitted: boolean;
}

const clampScale = (scale: number): number => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

/** The fitted scale: a large picture is scaled down to fit, a smaller one stays at actual size. */
export function fitScale(image: Size, window: Size): number {
  if (image.width <= 0 || image.height <= 0) return 1;
  return clampScale(Math.min(1, window.width / image.width, window.height / image.height));
}

/**
 * Keeps the picture in reach: on an axis where it's smaller than the window it's
 * centred, and on one where it's larger no gap opens at either edge.
 */
function place(offset: number, extent: number, window: number): number {
  if (extent <= window) return (window - extent) / 2;
  return Math.min(0, Math.max(window - extent, offset));
}

function placed(image: Size, window: Size, x: number, y: number, scale: number, fitted: boolean): View {
  return {
    x: place(x, image.width * scale, window.width),
    y: place(y, image.height * scale, window.height),
    scale,
    fitted,
  };
}

/** The picture fitted and centred, even one so large that 5% still overflows the window. */
export function fit(image: Size, window: Size): View {
  const scale = fitScale(image, window);
  const x = (window.width - image.width * scale) / 2;
  const y = (window.height - image.height * scale) / 2;
  return placed(image, window, x, y, scale, true);
}

/**
 * The picture at `scale`, with the picture's point under window point (`px`, `py`)
 * staying under it.
 */
export function zoomAt(view: View, image: Size, window: Size, scale: number, px: number, py: number): View {
  const next = clampScale(scale);
  const ratio = next / view.scale;
  return placed(image, window, px - (px - view.x) * ratio, py - (py - view.y) * ratio, next, false);
}

/** The picture at actual size, keeping the point at the window's centre where it was. */
export function actualSize(view: View, image: Size, window: Size): View {
  return zoomAt(view, image, window, 1, window.width / 2, window.height / 2);
}

/** The picture moved by (`dx`, `dy`), on each axis where it's larger than the window. */
export function pan(view: View, image: Size, window: Size, dx: number, dy: number): View {
  return placed(image, window, view.x + dx, view.y + dy, view.scale, view.fitted);
}

/**
 * The picture after the window changed from `before` to `after`: a fitted one is
 * fitted again, and a zoomed one keeps the point at the window's centre there.
 */
export function resize(view: View, image: Size, before: Size, after: Size): View {
  if (view.fitted) return fit(image, after);
  const x = view.x + (after.width - before.width) / 2;
  const y = view.y + (after.height - before.height) / 2;
  return placed(image, after, x, y, view.scale, false);
}

/** The zoom readout's text, such as `150%`. */
export function percent(scale: number): string {
  return `${Math.round(scale * 100)}%`;
}

/**
 * What a wheel turn multiplies the scale by: each 100 px of `deltaY` (wheel down)
 * zooms out by about a fifth, and up zooms in as much. `deltaMode` 1 counts lines, 2 pages.
 */
export function wheelFactor(deltaY: number, deltaMode = 0): number {
  const pixels = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? 800 : 1);
  return Math.exp(-pixels * 0.002);
}

/** The scale a wheel turn asks for, within the zoom limits. */
export function wheelScale(scale: number, deltaY: number, deltaMode = 0): number {
  return clampScale(scale * wheelFactor(deltaY, deltaMode));
}

/** An image's decoded size Prysmix will show: at most 16,384 px on a side and 256 megapixels. */
export function withinLimits(image: Size): boolean {
  return image.width <= 16_384 && image.height <= 16_384 && image.width * image.height <= 256_000_000;
}
