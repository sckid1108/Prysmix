import { ViewerError } from '../viewers/types';
import { FRAME_PAGE } from './html';

/**
 * The frame a document's own page is shown in, by the HTML preview and the book viewer. It is sandboxed
 * without scripts, so nothing in it ever runs, and its content security policy allows no network. It keeps
 * the app's own origin and no more: that lets the viewer fill it, and hear the clicks and keys inside it,
 * which a frame with no scripts can't report any other way.
 */
export function createSafeFrame(doc: Document, title: string): HTMLIFrameElement {
  const frame = doc.createElement('iframe');
  frame.title = title;
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.srcdoc = FRAME_PAGE;
  return frame;
}

/**
 * Has `attach` put the frame on the page, and waits for the frame's own empty page. It stops at once if
 * `signal` aborts: a frame that is removed before it loads may never say so. Rejects with a ViewerError
 * if there is no page to fill.
 */
export async function loadFrame(frame: HTMLIFrameElement, signal: AbortSignal, attach: () => void): Promise<Document> {
  const ready = new Promise<void>((resolve, reject) => {
    const loaded = (): void => {
      signal.removeEventListener('abort', overtaken);
      resolve();
    };
    const overtaken = (): void => {
      frame.removeEventListener('load', loaded);
      reject(signal.reason as Error);
    };
    signal.addEventListener('abort', overtaken, { once: true });
    frame.addEventListener('load', loaded, { once: true });
  });
  attach();
  await ready;
  signal.throwIfAborted();
  const view = frame.contentDocument;
  if (!view) throw new ViewerError('damaged');
  return view;
}

/** Marks what `fillFrame` put in the frame's head, to take out again for the next page. */
const FILLED = 'data-prysmix-style';

/**
 * Shows a cleaned page in the frame, in place of any before it: its style after the frame's own, its
 * `<html>` and `<body>` attributes (class, style, lang), and the body's content.
 */
export function fillFrame(view: Document, root: Element, styles: readonly string[]): void {
  for (const style of view.head.querySelectorAll(`[${FILLED}]`)) style.remove();
  for (const css of styles) {
    const element = view.createElement('style');
    element.setAttribute(FILLED, '');
    element.textContent = css;
    view.head.append(element);
  }
  const body = root.querySelector('body');
  for (const [from, to] of [[root, view.documentElement], [body, view.body]] as const) {
    for (const { name } of [...to.attributes]) to.removeAttribute(name);
    for (const { name, value } of from?.attributes ?? []) to.setAttribute(name, value);
  }
  // One at a time: a flat page can have more elements side by side than a call can have arguments.
  const content = view.createDocumentFragment();
  for (let node = body?.firstChild ?? null; node; node = node.nextSibling) content.append(view.importNode(node, true));
  view.body.replaceChildren(content);
}

/** Passes the shell's keys on: the arrows between files, F and ? don't reach the app's page from inside a frame. */
export function keyPasser(doc: Document): (event: KeyboardEvent) => void {
  return (event) => {
    const copy = new KeyboardEvent(event.type, event);
    doc.dispatchEvent(copy);
    if (copy.defaultPrevented) event.preventDefault();
  };
}
