/** What the viewers that zoom a document's pages share: the steps, and the toolbar. */

/** The zoom levels zoom in and out step through, as scales where 1 is 100%. */
export const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4] as const;
export const MIN_SCALE = ZOOM_STEPS[0];
export const MAX_SCALE = ZOOM_STEPS[ZOOM_STEPS.length - 1] ?? 4;

/** The next zoom step past `scale`, up (1) or down (-1). */
export function stepZoom(scale: number, direction: 1 | -1): number {
  const next = direction > 0 ? ZOOM_STEPS.find((s) => s > scale + 1e-6) : [...ZOOM_STEPS].reverse().find((s) => s < scale - 1e-6);
  return next ?? (direction > 0 ? MAX_SCALE : MIN_SCALE);
}

/** `scale` within the zoom limits. */
export const withinZoom = (scale: number): number => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

export interface ToolButton {
  /** What it shows. One drawn as a sign is `named` by its title. */
  text: string;
  title: string;
  onClick: () => void;
  named?: boolean;
}

/** A document's toolbar, top right: a readout, such as the page counter, then the buttons. Returns what goes on the page. */
export function pageTools(doc: Document, label: string, readout: HTMLElement, buttons: readonly ToolButton[]): HTMLElement {
  const tools = doc.createElement('div');
  tools.className = 'cad-tools';
  const toolbar = doc.createElement('div');
  toolbar.className = 'glass hud cad-toolbar';
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', label);
  toolbar.append(readout, ...buttons.map(({ text, title, onClick, named }) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.title = title;
    if (named) button.setAttribute('aria-label', title);
    button.addEventListener('click', onClick);
    return button;
  }));
  tools.append(toolbar);
  return tools;
}
