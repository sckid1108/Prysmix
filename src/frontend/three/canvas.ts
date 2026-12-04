import type { SnapRect } from '../viewers/types';

/**
 * The pixels inside `rect` (CSS pixels in the viewport) of a WebGL view, for Snip:
 * `background` fills the snip first, as the view's backdrop runs past `area` under the
 * HUD's margins, then `canvas` is drawn where `area` sits. Only the canvas is copied,
 * so the viewer's own controls and the shell's overlays never appear in it.
 */
export function copyView(doc: Document, canvas: HTMLCanvasElement, area: HTMLElement, rect: SnapRect, background: string): ImageData | null {
  const ratio = doc.defaultView?.devicePixelRatio ?? 1;
  const out = doc.createElement('canvas');
  out.width = Math.max(1, Math.round(rect.width * ratio));
  out.height = Math.max(1, Math.round(rect.height * ratio));
  const ctx = out.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, out.width, out.height);
  const box = area.getBoundingClientRect();
  ctx.drawImage(canvas, (box.left - rect.x) * ratio, (box.top - rect.y) * ratio, box.width * ratio, box.height * ratio);
  return ctx.getImageData(0, 0, out.width, out.height);
}
