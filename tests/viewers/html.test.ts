// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHtmlViewer } from '../../src/frontend/viewers/html';
import { ViewerError } from '../../src/frontend/viewers/types';

vi.mock('../../src/frontend/documents/read-text', () => ({ readTextFile: () => Promise.resolve('<h1>Bench</h1>') }));

const file = { path: '/p/bulletin.html', kind: 'html' } as const;

/** The host the viewer draws into. It is not in the document, so its frame never loads: the test says when. */
const host = (): HTMLElement => document.createElement('div');

afterEach(() => { vi.restoreAllMocks(); });

describe('the HTML viewer waiting for its frame', () => {
  it('stops with the abort reason when the file is overtaken while the frame has not loaded, and lets go of the frame\'s load event', async () => {
    const element = host();
    const removed = vi.spyOn(HTMLIFrameElement.prototype, 'removeEventListener');
    const controller = new AbortController();
    const loading = createHtmlViewer(element).load(file, controller.signal);
    await vi.waitFor(() => { expect(element.querySelector('iframe')).not.toBeNull(); });
    expect(removed).not.toHaveBeenCalled();
    controller.abort(new Error('overtaken'));
    await expect(loading).rejects.toThrow('overtaken');
    expect(removed).toHaveBeenCalledWith('load', expect.any(Function));
  });

  it('lets go of the abort signal once the frame has loaded', async () => {
    const element = host();
    const controller = new AbortController();
    const removed = vi.spyOn(controller.signal, 'removeEventListener');
    const loading = createHtmlViewer(element).load(file, controller.signal);
    await vi.waitFor(() => { expect(element.querySelector('iframe')).not.toBeNull(); });
    expect(removed).not.toHaveBeenCalled();
    element.querySelector('iframe')?.dispatchEvent(new Event('load'));
    // This frame is not in a document, so it has none of its own to fill: the viewer says the file is damaged.
    await expect(loading).rejects.toBeInstanceOf(ViewerError);
    expect(removed).toHaveBeenCalledWith('abort', expect.any(Function));
  });

  it('shows no frame once it has been disposed', async () => {
    const element = host();
    const controller = new AbortController();
    const viewer = createHtmlViewer(element);
    const loading = viewer.load(file, controller.signal);
    await vi.waitFor(() => { expect(element.querySelector('iframe')).not.toBeNull(); });
    viewer.dispose();
    controller.abort();
    await expect(loading).rejects.toThrow();
    expect(element.querySelector('iframe')).toBeNull();
    expect(element.classList.contains('html-view')).toBe(false);
  });
});
