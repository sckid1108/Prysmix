import { tiny } from '../shared/bridge';

/** The smallest page area Prysmix can be resized to. */
export const MIN_WIDTH = 640;
export const MIN_HEIGHT = 480;

const CENTRED_KEY = 'windowCentred';

/**
 * Sets the minimum size, and centres the window the first time Prysmix runs.
 * tinyjs.json has no minimum-size or centring key, so both go through the bridge.
 * After the first run, tinyjs's rememberWindows puts the window back where it was.
 */
export async function setUpWindow(): Promise<void> {
  const win = tiny().win;
  win.setMinSize(MIN_WIDTH, MIN_HEIGHT);
  if ((await tiny().store.get(CENTRED_KEY)) !== true) {
    win.center();
    await tiny().store.set(CENTRED_KEY, true);
  }
}

/**
 * Makes `grip` resize the window when dragged, never below the minimum size.
 * tinyjs's setSize isn't bound by setMinSize, so the size is clamped here.
 * Moves are coalesced to one setSize per frame, and the last size is always sent on release.
 */
export function attachSizingGrip(grip: HTMLElement): void {
  let start: { x: number; y: number; width: number; height: number } | null = null;
  let pending: { width: number; height: number } | null = null;
  let sent = { width: 0, height: 0 };
  let frame = 0;

  const flush = (): void => {
    frame = 0;
    if (!pending) return;
    if (pending.width !== sent.width || pending.height !== sent.height) {
      tiny().win.setSize(pending.width, pending.height);
      sent = pending;
    }
    pending = null;
  };

  const track = (e: PointerEvent): void => {
    if (!start) return;
    pending = {
      width: Math.max(MIN_WIDTH, Math.round(start.width + e.clientX - start.x)),
      height: Math.max(MIN_HEIGHT, Math.round(start.height + e.clientY - start.y)),
    };
    frame ||= requestAnimationFrame(flush);
  };

  const finish = (e: PointerEvent): void => {
    if (!start) return;
    cancelAnimationFrame(frame);
    flush();
    start = null;
    // A cancelled pointer may already have lost its capture, and releasing it again would throw.
    if (grip.hasPointerCapture(e.pointerId)) grip.releasePointerCapture(e.pointerId);
  };

  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    // The window's top-left corner stays put while it resizes, so client coordinates stay comparable.
    start = { x: e.clientX, y: e.clientY, width: window.innerWidth, height: window.innerHeight };
    sent = { width: start.width, height: start.height };
  });
  grip.addEventListener('pointermove', track);
  grip.addEventListener('pointerup', (e) => {
    track(e);
    finish(e);
  });
  grip.addEventListener('pointercancel', finish);
}
