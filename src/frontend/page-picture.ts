import { decodeBase64 } from '../shared/bytes';
import type { SnapRect } from './viewers/types';

/** How long to wait for the page to be drawn without its tools, in ms: a hidden window draws no frames. */
const DRAWN_MS = 200;

/** Resolves once what the page looks like now has been drawn. */
function drawn(win: Window): Promise<void> {
  return new Promise((done) => {
    win.setTimeout(done, DRAWN_MS);
    // The first frame draws the change, and the second comes after it.
    win.requestAnimationFrame(() => win.requestAnimationFrame(() => { done(); }));
  });
}

/** Where `rect`, in CSS pixels, is in a picture `scale` times that size: whole pixels, inside the picture, at least one. */
export function pictureRect(rect: SnapRect, scale: number, width: number, height: number): SnapRect {
  const x = Math.min(Math.max(Math.round(rect.x * scale), 0), width - 1);
  const y = Math.min(Math.max(Math.round(rect.y * scale), 0), height - 1);
  return {
    x,
    y,
    width: Math.max(1, Math.min(Math.round((rect.x + rect.width) * scale), width) - x),
    height: Math.max(1, Math.min(Math.round((rect.y + rect.height) * scale), height) - y),
  };
}

/**
 * The pixels inside `rect` of the page as it is on screen, for what has no pixels of its own to
 * give: a document's text. `take` gives the page as a base64 PNG. The HUD, chevrons, grip and the
 * viewer's own tools step aside until it has.
 */
export async function snapPage(viewport: HTMLElement, rect: SnapRect, take: () => Promise<string>): Promise<ImageData> {
  const doc = viewport.ownerDocument;
  const win = doc.defaultView;
  if (!win) throw new Error('No window to take a picture of');
  const across = win.innerWidth;
  let png: string;
  viewport.classList.add('picturing');
  try {
    await drawn(win);
    png = await take();
  } finally {
    viewport.classList.remove('picturing');
  }
  const picture = await win.createImageBitmap(new Blob([decodeBase64(png) as Uint8Array<ArrayBuffer>], { type: 'image/png' }));
  try {
    const part = pictureRect(rect, picture.width / across, picture.width, picture.height);
    const canvas = doc.createElement('canvas');
    canvas.width = part.width;
    canvas.height = part.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2D canvas to crop the picture with');
    ctx.drawImage(picture, -part.x, -part.y);
    return ctx.getImageData(0, 0, part.width, part.height);
  } finally {
    picture.close();
  }
}
