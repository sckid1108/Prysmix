import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeBase64 } from '../../src/shared/bytes';
import { FORMATS, viewableKinds } from '../../src/shared/formats';
import { MAX_TEXT_BYTES } from '../../src/shared/text';
import { createCad2dViewer } from '../../src/frontend/viewers/cad2d';
import { createImageViewer } from '../../src/frontend/viewers/image';
import { createMediaViewer } from '../../src/frontend/viewers/media';
import { createSplatViewer } from '../../src/frontend/three/splats';
import { createMeshViewer } from '../../src/frontend/viewers/model3d';
import { createCad3dViewer } from '../../src/frontend/three/cad3d';
import { createHtmlViewer } from '../../src/frontend/viewers/html';
import { createMarkdownViewer } from '../../src/frontend/viewers/markdown';
import { createTableViewer } from '../../src/frontend/viewers/table';
import { createTextViewer } from '../../src/frontend/viewers/text';
import { createLazyCad2dViewer, createLazyCad3dViewer, createLazyHtmlViewer, createLazyMarkdownViewer, createLazyMeshViewer, createLazySplatViewer, createLazyTableViewer, createLazyTextViewer, createMagickViewer, createVideoViewer, viewerFor } from '../../src/frontend/viewers/registry';
import { CARD_SENTENCES, type Viewer, ViewerError, type ViewerFile } from '../../src/frontend/viewers/types';

// The image viewer needs a DOM; the registry only has to hand it the right decoder.
vi.mock('../../src/frontend/viewers/image', () => ({ createImageViewer: vi.fn(() => ({}) as Viewer) }));

// So does the media viewer: the registry only has to hand it the file.
const media = vi.hoisted(() => ({
  load: vi.fn(() => Promise.resolve()),
  dispose: vi.fn(),
  snapshot: vi.fn(() => Promise.resolve(null)),
}));
vi.mock('../../src/frontend/viewers/media', () => ({ createMediaViewer: vi.fn(() => media) }));

// So does the CAD viewer, and WebGL: the registry only has to fetch it and hand it on.
const cad = vi.hoisted(() => ({
  load: vi.fn(() => Promise.resolve()),
  dispose: vi.fn(),
  fit: vi.fn(),
  snapshot: vi.fn(() => Promise.resolve(null)),
}));
vi.mock('../../src/frontend/viewers/cad2d', () => ({ createCad2dViewer: vi.fn(() => cad) }));

// And the mesh viewer.
const mesh = vi.hoisted(() => ({
  load: vi.fn(() => Promise.resolve()),
  dispose: vi.fn(),
  fit: vi.fn(),
  snapshot: vi.fn(() => Promise.resolve(null)),
}));
vi.mock('../../src/frontend/viewers/model3d', () => ({ createMeshViewer: vi.fn(() => mesh) }));

// And the splat viewer.
const splats = vi.hoisted(() => ({
  load: vi.fn(() => Promise.resolve()),
  dispose: vi.fn(),
  fit: vi.fn(),
  snapshot: vi.fn(() => Promise.resolve(null)),
}));
vi.mock('../../src/frontend/three/splats', () => ({ createSplatViewer: vi.fn(() => splats) }));

// And the 3D CAD viewer.
const cad3d = vi.hoisted(() => ({
  load: vi.fn(() => Promise.resolve()),
  dispose: vi.fn(),
  fit: vi.fn(),
  snapshot: vi.fn(() => Promise.resolve(null)),
}));
vi.mock('../../src/frontend/three/cad3d', () => ({ createCad3dViewer: vi.fn(() => cad3d) }));

// And the text viewer.
const text = vi.hoisted(() => ({
  load: vi.fn(() => Promise.resolve()),
  dispose: vi.fn(),
  snapshot: vi.fn(() => Promise.resolve(null)),
  noSnip: 'Select text and press Ctrl+C to copy it',
}));
vi.mock('../../src/frontend/viewers/text', () => ({ createTextViewer: vi.fn(() => text) }));

// And the table viewer.
const table = vi.hoisted(() => ({
  load: vi.fn(() => Promise.resolve()),
  dispose: vi.fn(),
  snapshot: vi.fn(() => Promise.resolve(null)),
  noSnip: 'Select text and press Ctrl+C to copy it',
}));
vi.mock('../../src/frontend/viewers/table', () => ({ createTableViewer: vi.fn(() => table) }));

// And the Markdown viewer.
const markdown = vi.hoisted(() => ({
  load: vi.fn(() => Promise.resolve()),
  dispose: vi.fn(),
  snapshot: vi.fn(() => Promise.resolve(null)),
  noSnip: 'Select text and press Ctrl+C to copy it',
}));
vi.mock('../../src/frontend/viewers/markdown', () => ({ createMarkdownViewer: vi.fn(() => markdown) }));

// And the HTML safe preview.
const html = vi.hoisted(() => ({
  load: vi.fn(() => Promise.resolve()),
  dispose: vi.fn(),
  snapshot: vi.fn(() => Promise.resolve(null)),
  noSnip: 'Select text and press Ctrl+C to copy it',
}));
vi.mock('../../src/frontend/viewers/html', () => ({ createHtmlViewer: vi.fn(() => html) }));

const host = {} as HTMLElement;

/** The backend's answers to the `.ts` check: `call` stands in for `tiny.api.call`. */
const bridge = vi.hoisted(() => ({ call: vi.fn() }));

/** Backs the bridge with a file of these bytes (reported as `size` long, if given). */
function fileOf(bytes: Uint8Array, size = bytes.length): void {
  bridge.call.mockImplementation((name: string) => {
    if (name === 'fileSize') return Promise.resolve(size);
    if (name === 'readFileBytes') return Promise.resolve(encodeBase64(bytes));
    return Promise.reject(new Error(`unexpected ${name}`));
  });
}

/** A transport stream of 10 packets: the sync byte 0x47 every 188 bytes. */
function transportStream(): Uint8Array {
  const bytes = new Uint8Array(10 * 188).fill(1);
  for (let i = 0; i < 10; i++) bytes[i * 188] = 0x47;
  return bytes;
}

beforeEach(() => {
  bridge.call.mockReset();
  vi.mocked(createMediaViewer).mockClear();
  vi.mocked(createTextViewer).mockClear();
  vi.mocked(createTableViewer).mockClear();
  vi.mocked(createMarkdownViewer).mockClear();
  vi.mocked(createHtmlViewer).mockClear();
  html.load.mockClear();
  html.dispose.mockClear();
  markdown.load.mockClear();
  markdown.dispose.mockClear();
  table.load.mockClear();
  table.dispose.mockClear();
  text.load.mockClear();
  text.dispose.mockClear();
  media.load.mockClear();
  media.dispose.mockClear();
  vi.stubGlobal('tiny', { api: bridge });
});

async function loadWith(file: ViewerFile, release?: Parameters<typeof viewerFor>[1]): Promise<unknown> {
  try {
    await viewerFor(file.kind, release)(host).load(file, new AbortController().signal);
    return 'shown';
  } catch (err) {
    return err;
  }
}

describe('viewer registry', () => {
  it('gives audio the media viewer, and video the media viewer behind the .ts check', async () => {
    expect(viewerFor('audio')).toBe(createMediaViewer);
    expect(viewerFor('video')).toBe(createVideoViewer);
    const file = { path: '/p/clip.mp4', kind: 'video' } as const;
    const signal = new AbortController().signal;
    const viewer = createVideoViewer(host);
    await viewer.load(file, signal);
    expect(createMediaViewer).toHaveBeenCalledWith(host);
    expect(media.load).toHaveBeenCalledWith(file, signal, undefined);
    expect(bridge.call).not.toHaveBeenCalled(); // Only a .ts file is looked inside.
    viewer.dispose();
    expect(media.dispose).toHaveBeenCalled();
  });

  it("gives the WebView's own image formats the image viewer", () => {
    expect(viewerFor('native-image')).toBe(createImageViewer);
  });

  it('gives the formats ImageMagick decodes the image viewer, decoding with ImageMagick', () => {
    expect(viewerFor('magick-image')).toBe(createMagickViewer);
    const element = {} as HTMLElement;
    createMagickViewer(element);
    expect(createImageViewer).toHaveBeenCalledWith(element, 'magick');
  });

  it('gives every v1 kind its own viewer', () => {
    const v1 = FORMATS.filter((f) => f.release === 'v1').map((f) => f.kind);
    expect(v1.sort()).toEqual([...viewableKinds('v1')].sort());
    for (const kind of v1) {
      expect([createImageViewer, createMagickViewer, createVideoViewer, createMediaViewer]).toContain(viewerFor(kind));
    }
  });

  it('gives 2D CAD the CAD viewer, fetched when a drawing first opens', async () => {
    expect(viewerFor('cad-2d')).toBe(createLazyCad2dViewer);
    const element = {} as HTMLElement;
    const viewer = createLazyCad2dViewer(element);
    expect(createCad2dViewer).not.toHaveBeenCalled();
    const file = { path: '/p/plan.dwg', kind: 'cad-2d' } as const;
    const signal = new AbortController().signal;
    await viewer.load(file, signal);
    expect(createCad2dViewer).toHaveBeenCalledWith(element);
    expect(cad.load).toHaveBeenCalledWith(file, signal, undefined);
    viewer.fit?.();
    expect(cad.fit).toHaveBeenCalled();
    const rect = { x: 0, y: 0, width: 1, height: 1 };
    await viewer.snapshot(rect);
    expect(cad.snapshot).toHaveBeenCalledWith(rect);
    viewer.dispose();
    expect(cad.dispose).toHaveBeenCalled();
  });

  it('makes no CAD viewer for a drawing overtaken while its code was fetched', async () => {
    const controller = new AbortController();
    const loading = createLazyCad2dViewer({} as HTMLElement).load({ path: '/p/a.dxf', kind: 'cad-2d' }, controller.signal);
    controller.abort();
    await expect(loading).rejects.toThrow();
    expect(createCad2dViewer).not.toHaveBeenCalled();
  });

  it('gives 3D meshes the mesh viewer, fetched when a model first opens, with splats sent to their own viewer', async () => {
    expect(viewerFor('mesh-3d')).toBe(createLazyMeshViewer);
    const element = {} as HTMLElement;
    const viewer = createLazyMeshViewer(element);
    expect(createMeshViewer).not.toHaveBeenCalled();
    const file = { path: '/p/vase.glb', kind: 'mesh-3d' } as const;
    const signal = new AbortController().signal;
    await viewer.load(file, signal);
    expect(createMeshViewer).toHaveBeenCalledWith(element, createLazySplatViewer);
    expect(mesh.load).toHaveBeenCalledWith(file, signal, undefined);
    viewer.fit?.();
    expect(mesh.fit).toHaveBeenCalled();
    viewer.dispose();
    expect(mesh.dispose).toHaveBeenCalled();
  });

  it('gives splats the splat viewer, fetched when a splat first opens, and the splat .ply a mesh hands on too', async () => {
    expect(viewerFor('splat-3d')).toBe(createLazySplatViewer);
    const element = {} as HTMLElement;
    const viewer = createLazySplatViewer(element);
    expect(createSplatViewer).not.toHaveBeenCalled();
    const file = { path: '/p/scan.spz', kind: 'splat-3d' } as const;
    const signal = new AbortController().signal;
    await viewer.load(file, signal);
    expect(createSplatViewer).toHaveBeenCalledWith(element);
    expect(splats.load).toHaveBeenCalledWith(file, signal, undefined);
    viewer.fit?.();
    expect(splats.fit).toHaveBeenCalled();
    viewer.dispose();
    expect(splats.dispose).toHaveBeenCalled();
  });

  it('gives 3D CAD the CAD part viewer, fetched when a part first opens, and passes on how far it has loaded', async () => {
    expect(viewerFor('cad-3d')).toBe(createLazyCad3dViewer);
    const element = {} as HTMLElement;
    const viewer = createLazyCad3dViewer(element);
    expect(createCad3dViewer).not.toHaveBeenCalled();
    const file = { path: '/p/bracket.step', kind: 'cad-3d' } as const;
    const signal = new AbortController().signal;
    const progress = vi.fn();
    await viewer.load(file, signal, progress);
    expect(createCad3dViewer).toHaveBeenCalledWith(element);
    expect(cad3d.load).toHaveBeenCalledWith(file, signal, progress);
    viewer.fit?.();
    expect(cad3d.fit).toHaveBeenCalled();
    const rect = { x: 0, y: 0, width: 1, height: 1 };
    await viewer.snapshot(rect);
    expect(cad3d.snapshot).toHaveBeenCalledWith(rect);
    viewer.dispose();
    expect(cad3d.dispose).toHaveBeenCalled();
  });

  it('gives the text, data and code kinds the text viewer, fetched when such a file first opens, and its Snip reason', async () => {
    for (const kind of ['text', 'data', 'code'] as const) expect(viewerFor(kind), kind).toBe(createLazyTextViewer);
    const element = {} as HTMLElement;
    const viewer = createLazyTextViewer(element);
    expect(createTextViewer).not.toHaveBeenCalled();
    expect(viewer.noSnip).toBeUndefined(); // Until a viewer is chosen.
    const file = { path: '/p/notes.txt', kind: 'text' } as const;
    const signal = new AbortController().signal;
    await viewer.load(file, signal);
    expect(createTextViewer).toHaveBeenCalledWith(element);
    expect(text.load).toHaveBeenCalledWith(file, signal, undefined);
    expect(viewer.noSnip).toBe('Select text and press Ctrl+C to copy it');
    viewer.dispose();
    expect(text.dispose).toHaveBeenCalled();
  });

  it('gives the table kind the table viewer, fetched when a table first opens, and its Snip reason', async () => {
    expect(viewerFor('table')).toBe(createLazyTableViewer);
    const element = {} as HTMLElement;
    const viewer = createLazyTableViewer(element);
    expect(createTableViewer).not.toHaveBeenCalled();
    const file = { path: '/p/register.csv', kind: 'table' } as const;
    const signal = new AbortController().signal;
    await viewer.load(file, signal);
    expect(createTableViewer).toHaveBeenCalledWith(element);
    expect(createTextViewer).not.toHaveBeenCalled();
    expect(table.load).toHaveBeenCalledWith(file, signal, undefined);
    expect(viewer.noSnip).toBe('Select text and press Ctrl+C to copy it');
    viewer.dispose();
    expect(table.dispose).toHaveBeenCalled();
  });

  it('gives the markdown kind the Markdown viewer, fetched when a Markdown file first opens, and its Snip reason', async () => {
    expect(viewerFor('markdown')).toBe(createLazyMarkdownViewer);
    const element = {} as HTMLElement;
    const viewer = createLazyMarkdownViewer(element);
    expect(createMarkdownViewer).not.toHaveBeenCalled();
    const file = { path: '/p/notes.md', kind: 'markdown' } as const;
    const signal = new AbortController().signal;
    await viewer.load(file, signal);
    expect(createMarkdownViewer).toHaveBeenCalledWith(element);
    expect(createTextViewer).not.toHaveBeenCalled();
    expect(markdown.load).toHaveBeenCalledWith(file, signal, undefined);
    expect(viewer.noSnip).toBe('Select text and press Ctrl+C to copy it');
    viewer.dispose();
    expect(markdown.dispose).toHaveBeenCalled();
  });

  it('gives the html kind the HTML safe preview, fetched when a page first opens, and its Snip reason', async () => {
    expect(viewerFor('html')).toBe(createLazyHtmlViewer);
    const element = {} as HTMLElement;
    const viewer = createLazyHtmlViewer(element);
    expect(createHtmlViewer).not.toHaveBeenCalled();
    const file = { path: '/p/bulletin.html', kind: 'html' } as const;
    const signal = new AbortController().signal;
    await viewer.load(file, signal);
    expect(createHtmlViewer).toHaveBeenCalledWith(element);
    expect(createMarkdownViewer).not.toHaveBeenCalled();
    expect(html.load).toHaveBeenCalledWith(file, signal, undefined);
    expect(viewer.noSnip).toBe('Select text and press Ctrl+C to copy it');
    viewer.dispose();
    expect(html.dispose).toHaveBeenCalled();
  });

  it('plays a .ts file that is a transport stream, wherever its case', async () => {
    for (const path of ['/p/match.ts', 'C:\\clips\\MATCH.TS']) {
      fileOf(transportStream());
      const file = { path, kind: 'video' } as const;
      expect(await loadWith(file), path).toBe('shown');
      expect(media.load).toHaveBeenLastCalledWith(file, expect.anything(), undefined);
    }
  });

  it('sends a .ts file that reads as text to the text viewer as code (TypeScript), not to the player', async () => {
    fileOf(new TextEncoder().encode('export const answer: number = 42;\n'));
    expect(await loadWith({ path: '/p/app.ts', kind: 'video' })).toBe('shown');
    expect(text.load).toHaveBeenCalledWith({ path: '/p/app.ts', kind: 'code' }, expect.anything(), undefined);
    expect(createMediaViewer).not.toHaveBeenCalled();
  });

  it('plays a .ts file that is neither a transport stream nor text, so the player says why it cannot', async () => {
    fileOf(Uint8Array.of(0, 0, 1, 0xba, 0, 1));
    expect(await loadWith({ path: '/p/odd.ts', kind: 'video' })).toBe('shown');
    expect(media.load).toHaveBeenCalled();
  });

  it('plays a .ts file too large to be text without reading it', async () => {
    fileOf(new TextEncoder().encode('looks like text'), MAX_TEXT_BYTES + 1);
    expect(await loadWith({ path: '/p/big.ts', kind: 'video' })).toBe('shown');
    expect(bridge.call).not.toHaveBeenCalledWith('readFileBytes', expect.anything());
    expect(media.load).toHaveBeenCalled();
  });

  it('leaves a .ts file that cannot be read to the player, which reports why', async () => {
    bridge.call.mockRejectedValue('not-found');
    expect(await loadWith({ path: '/p/gone.ts', kind: 'video' })).toBe('shown');
    expect(media.load).toHaveBeenCalled();
  });

  it('makes no player for a .ts file overtaken while it was looked inside', async () => {
    fileOf(transportStream());
    const controller = new AbortController();
    const loading = createVideoViewer(host).load({ path: '/p/a.ts', kind: 'video' }, controller.signal);
    controller.abort();
    await expect(loading).rejects.toThrow();
    expect(createMediaViewer).not.toHaveBeenCalled();
    // Overtaken while the size was asked for: the file's bytes are never carried across the bridge.
    expect(bridge.call).toHaveBeenCalledWith('fileSize', { path: '/p/a.ts' });
    expect(bridge.call).not.toHaveBeenCalledWith('readFileBytes', expect.anything());
  });

  it('gives every kind Prysmix knows a viewer in this release', async () => {
    for (const { kind, pending } of FORMATS) {
      const err = await loadWith({ path: '/p/x', kind });
      if (pending) expect((err as ViewerError).reason, kind).toBe('coming-soon');
      else expect(err, kind).not.toMatchObject({ reason: 'coming-soon' });
    }
    // It loads every viewer with all its libraries, which takes seconds on a busy machine.
  }, 30_000);

  it('shows "coming soon" for a kind from a later release than the one running', async () => {
    for (const file of [{ path: '/p/vase.glb', kind: 'mesh-3d' }, { path: '/p/bracket.step', kind: 'cad-3d' }] as const) {
      const err = await loadWith(file, 'v1.1');
      expect((err as ViewerError).reason, file.kind).toBe('coming-soon');
      expect((err as ViewerError).message).toBe('Viewing this file type is coming soon.');
    }
  });

  it('lets a release that has the kind show it', async () => {
    expect(await loadWith({ path: '/p/a.dxf', kind: 'cad-2d' }, 'v1')).toBeInstanceOf(ViewerError);
    expect(viewerFor('magick-image', 'v1')).toBe(createMagickViewer);
  });

  it('says an unknown type is not supported', async () => {
    const err = await loadWith({ path: '/p/a.xyz', kind: null });
    expect((err as ViewerError).reason).toBe('unsupported');
  });

  it('has the spec sentence for every error cause', () => {
    expect(CARD_SENTENCES).toEqual({
      unsupported: "This file type isn't supported.",
      'coming-soon': 'Viewing this file type is coming soon.',
      'not-found': "This file can't be found. It may have been moved or deleted.",
      'no-permission': "Prysmix doesn't have permission to open this file.",
      damaged: "This file looks damaged, or it's in a version of the format Prysmix can't read.",
      codec: "This video (or audio) uses a format your computer can't play.",
      'too-large': 'This file is too large for Prysmix to show.',
      'no-webgl': "This computer's graphics can't show 3D files.",
      password: "This PDF is password-protected, and Prysmix doesn't open protected files.",
      protected: "This file is password-protected or copy-protected, and Prysmix doesn't open protected files.",
    });
  });
});
