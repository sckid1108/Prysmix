// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMediaViewer } from '../../src/frontend/viewers/media';
import { ViewerError } from '../../src/frontend/viewers/types';

interface Source { has: Set<string>; attach: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> }
/** The test's own converter and mpegts.js: each opening waits until the test lets it go on. */
const made = vi.hoisted(() => ({
  opening: [] as { resolve: (source: unknown) => void; reject: (err: Error) => void }[],
  demuxed: { dispose: (): unknown => undefined },
  demuxerFails: (): void => undefined,
}));
vi.mock('../../src/frontend/media/convert', () => ({
  canConvert: () => true,
  openConverted: () => new Promise((resolve, reject) => { made.opening.push({ resolve, reject }); }),
}));
vi.mock('../../src/frontend/viewers/transport', () => ({
  isDemuxed: () => true,
  playDemuxed: (_el: unknown, _path: string, _signal: AbortSignal, onFailed: () => void) => { made.demuxerFails = onFailed; return Promise.resolve(made.demuxed); },
}));

const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });
const sourceOf = (): Source => ({ has: new Set(['video', 'audio']), attach: vi.fn(), dispose: vi.fn() });

beforeEach(() => {
  document.body.innerHTML = '<div id="host"></div>';
  made.opening = [];
  made.demuxed = { dispose: vi.fn() };
  vi.stubGlobal('tiny', { api: { call: () => Promise.resolve('ok') } });
  for (const name of ['play', 'pause', 'load'] as const) vi.spyOn(HTMLMediaElement.prototype, name).mockImplementation(() => Promise.resolve());
});

async function open() {
  const host = document.getElementById('host') as HTMLElement;
  const viewer = createMediaViewer(host);
  const stop = new AbortController();
  const loading = viewer.load({ path: 'C:\\a.ts', kind: 'video' }, stop.signal);
  loading.catch(() => undefined);
  await settle();
  const player = host.querySelector('video') as HTMLVideoElement;
  return { viewer, loading, stop, player, playerFails: () => { player.dispatchEvent(new Event('error')); }, demuxerFails: () => { made.demuxerFails(); } };
}

describe('a file that neither the player nor mpegts.js can play', () => {
  it.each([['the player', 'playerFails', 'demuxerFails'], ['mpegts.js', 'demuxerFails', 'playerFails']] as const)('is converted once, though both say so, %s first', async (_, first, second) => {
    const opened = await open();
    // At once, so that each is still being looked into when the other comes.
    opened[first]();
    opened[second]();
    await settle();
    opened[second]();
    await settle();
    expect(made.opening).toHaveLength(1);
    const source = sourceOf();
    made.opening[0]?.resolve(source);
    await settle();
    opened.demuxerFails();
    await settle();
    expect(made.opening).toHaveLength(1);
    expect(source.attach).toHaveBeenCalledTimes(1);
    expect(made.demuxed.dispose).toHaveBeenCalled();
    Object.defineProperty(opened.player, 'videoWidth', { value: 64 });
    opened.player.dispatchEvent(new Event('loadeddata'));
    await expect(opened.loading).resolves.toBeUndefined();
    opened.viewer.dispose();
    expect(source.dispose).toHaveBeenCalledTimes(1);
  });

  it('gets the card if what was converted fails in its turn', async () => {
    const opened = await open();
    opened.demuxerFails();
    await settle();
    made.opening[0]?.resolve(sourceOf());
    await settle();
    opened.playerFails();
    await expect(opened.loading).rejects.toMatchObject({ reason: 'codec' });
    expect(made.opening).toHaveLength(1);
  });

  it('gets the card if it can\'t be converted, whichever heard of it', async () => {
    const opened = await open();
    opened.playerFails();
    opened.demuxerFails();
    await settle();
    made.opening[0]?.reject(new ViewerError('codec'));
    await expect(opened.loading).rejects.toMatchObject({ reason: 'codec' });
  });

  it('is let go of if it is closed while it is still being opened to convert', async () => {
    const opened = await open();
    opened.demuxerFails();
    await settle();
    opened.stop.abort(new Error('overtaken'));
    opened.viewer.dispose();
    const source = sourceOf();
    made.opening[0]?.resolve(source);
    await settle();
    expect(source.attach).not.toHaveBeenCalled();
    expect(source.dispose).toHaveBeenCalledTimes(1);
  });
});
