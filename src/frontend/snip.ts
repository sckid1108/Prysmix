import './snip.css';
import type { SnapRect } from './viewers/types';

/** A drag smaller than this on either axis, in CSS pixels, cancels. */
const MIN_SIZE = 4;
/** How long the "Copied" note stays, in milliseconds. */
const COPIED_MS = 1500;

export interface SnipOptions {
  /** The pixels on screen inside a rect, or null if there's nothing to copy now. */
  snapshot(rect: SnapRect): Promise<ImageData | null>;
  /** Puts a base64-encoded PNG on the clipboard. */
  copy(png: string): Promise<void>;
  /** Reports a snip that failed. */
  fail(err: unknown): void;
}

/** The ImageData as base64-encoded PNG data. */
function toPng(doc: Document, data: ImageData): string {
  const canvas = doc.createElement('canvas');
  canvas.width = data.width;
  canvas.height = data.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2D canvas to encode the snip with');
  ctx.putImageData(data, 0, 0);
  return canvas.toDataURL('image/png').slice('data:image/png;base64,'.length);
}

/**
 * Snip, as spec/requirements/snip-and-edit says: an overlay on `viewport` that
 * dims it under a crosshair, takes a dragged rectangle, and copies what's on screen
 * inside it to the clipboard as a PNG. Esc, a right-click or a drag under 4 x 4
 * pixels cancels. The HUD and chevrons are hidden while it's up, and the copy
 * comes from the viewer's own pixels, or a picture of the page without them, so neither they
 * nor the grip are ever in it.
 */
export class Snip {
  private overlay: HTMLElement | null = null;
  /** The document's frame that had the keys when the overlay went up: it gets them back. */
  private keysFrom: HTMLElement | null = null;
  private note: { el: HTMLElement; timer: number } | null = null;

  constructor(private readonly viewport: HTMLElement, private readonly options: SnipOptions) {}

  /** Puts the overlay up. */
  start(): void {
    if (this.overlay) return;
    this.hideNote();
    const doc = this.viewport.ownerDocument;
    const overlay = doc.createElement('div');
    overlay.className = 'snip';
    const selection = doc.createElement('div');
    selection.className = 'snip-selection';
    selection.hidden = true;
    const hint = doc.createElement('p');
    hint.className = 'glass snip-hint';
    hint.textContent = 'Drag to copy a region · Esc to cancel';
    overlay.append(selection, hint);

    let origin: { id: number; x: number; y: number } | null = null;
    let rect: SnapRect = { x: 0, y: 0, width: 0, height: 0 };
    // The bounds are read at each event: the window can be resized while Snip is up.
    const clampX = (x: number, b: DOMRect): number => Math.min(Math.max(x, b.left), b.right);
    const clampY = (y: number, b: DOMRect): number => Math.min(Math.max(y, b.top), b.bottom);

    overlay.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) {
        this.cancelByButton();
        return;
      }
      const b = this.viewport.getBoundingClientRect();
      origin = { id: e.pointerId, x: clampX(e.clientX, b), y: clampY(e.clientY, b) };
      overlay.setPointerCapture(e.pointerId);
    });
    overlay.addEventListener('pointermove', (e) => {
      // Another button pressed during a drag comes as a move with more buttons down, not a pointerdown.
      if (e.buttons & ~1) {
        this.cancelByButton();
        return;
      }
      if (origin?.id !== e.pointerId) return;
      const bounds = this.viewport.getBoundingClientRect();
      const x = clampX(e.clientX, bounds);
      const y = clampY(e.clientY, bounds);
      // The origin is clamped again: the viewport can shrink or move mid-drag.
      const ox = clampX(origin.x, bounds);
      const oy = clampY(origin.y, bounds);
      rect = { x: Math.min(x, ox), y: Math.min(y, oy), width: Math.abs(x - ox), height: Math.abs(y - oy) };
      Object.assign(selection.style, {
        left: `${rect.x - bounds.left}px`,
        top: `${rect.y - bounds.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      });
      selection.hidden = false;
      overlay.classList.add('snip-dragging');
    });
    overlay.addEventListener('pointerup', (e) => {
      if (origin?.id !== e.pointerId) return;
      origin = null;
      this.cancel();
      if (rect.width >= MIN_SIZE && rect.height >= MIN_SIZE) void this.copy(rect);
    });
    overlay.addEventListener('pointercancel', () => { this.cancel(); });
    overlay.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.cancel();
    });

    this.viewport.append(overlay);
    this.viewport.classList.add('snipping');
    doc.defaultView?.addEventListener('keydown', this.onKey, true);
    this.overlay = overlay;
    // Keys pressed in a document's frame never reach this window, so Esc wouldn't.
    const focused = doc.activeElement as HTMLElement | null;
    if (focused?.tagName === 'IFRAME') {
      this.keysFrom = focused;
      overlay.tabIndex = -1;
      overlay.focus({ preventScroll: true });
    }
  }

  /** Takes the overlay down without copying. */
  cancel(): void {
    if (!this.overlay) return;
    this.viewport.ownerDocument.defaultView?.removeEventListener('keydown', this.onKey, true);
    this.overlay.remove();
    this.overlay = null;
    this.viewport.classList.remove('snipping');
    this.keysFrom?.focus({ preventScroll: true });
    this.keysFrom = null;
  }

  /**
   * Cancels for a button other than the main one. The overlay is gone before a
   * right-click's contextmenu event arrives, so the next one is stopped here,
   * keeping the WebView's own menu shut. A contextmenu that never comes (a
   * middle click, say) stops being waited for at the next press.
   */
  private cancelByButton(): void {
    this.cancel();
    const win = this.viewport.ownerDocument.defaultView;
    if (!win) return;
    const onMenu = (e: Event): void => {
      e.preventDefault();
      stop();
    };
    const stop = (): void => {
      win.removeEventListener('contextmenu', onMenu, true);
      win.removeEventListener('pointerdown', stop, true);
    };
    win.addEventListener('contextmenu', onMenu, true);
    win.addEventListener('pointerdown', stop, true);
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    // While the overlay is up, the shell's shortcuts don't act. Esc cancels.
    e.stopImmediatePropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      this.cancel();
    } else if (e.key === ' ') {
      // A focused <video controls> would otherwise toggle playback.
      e.preventDefault();
    }
  };

  private async copy(rect: SnapRect): Promise<void> {
    try {
      const data = await this.options.snapshot(rect);
      if (!data) return;
      await this.options.copy(toPng(this.viewport.ownerDocument, data));
      this.showNote();
    } catch (err) {
      this.options.fail(err);
    }
  }

  private showNote(): void {
    this.hideNote();
    const doc = this.viewport.ownerDocument;
    const win = doc.defaultView;
    if (!win) return;
    const el = doc.createElement('p');
    el.className = 'glass snip-hint';
    el.setAttribute('role', 'status');
    el.textContent = 'Copied';
    this.viewport.append(el);
    this.note = { el, timer: win.setTimeout(() => { this.hideNote(); }, COPIED_MS) };
  }

  private hideNote(): void {
    if (!this.note) return;
    this.viewport.ownerDocument.defaultView?.clearTimeout(this.note.timer);
    this.note.el.remove();
    this.note = null;
  }
}
