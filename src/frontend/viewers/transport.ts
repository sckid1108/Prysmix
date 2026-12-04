import type Mpegts from 'mpegts.js';
import { fileSize, readFileBytes, readFileErrorOf } from '../../shared/bridge';
import { getExtension } from '../../shared/formats';
import { ViewerError } from './types';

/**
 * The largest file the media viewer plays through mpegts.js. The WebView can't open these containers by
 * their file URL, so each is read whole across the bridge and demuxed from memory.
 */
const MAX_DEMUXED_BYTES = 200 * 1024 * 1024;

/** The containers the WebView can't open but mpegts.js can, by extension, as its MediaDataSource names them. */
const CONTAINERS: Record<string, 'mpegts' | 'flv'> = { ts: 'mpegts', mts: 'mpegts', m2ts: 'mpegts', flv: 'flv' };

/** Whether `path` is a video the media viewer plays through mpegts.js rather than by its file URL. */
export const isDemuxed = (path: string): boolean => getExtension(path) in CONTAINERS;

/** A file playing through mpegts.js. */
export interface DemuxedSource {
  /** Stops mpegts.js, which ends its MediaSource and revokes that URL, and revokes the URL of the file's bytes. */
  dispose(): void;
}

/**
 * Plays the MPEG transport stream or FLV at `path` on `el`: mpegts.js demuxes it to fragmented MP4 and feeds
 * a MediaSource, from a blob: URL of the bytes, so nothing is fetched from the network. If the sound can't be
 * played, as AC-3 can't, the video plays alone. `onFailed` is told when nothing in the file can be played.
 * Rejects with a ViewerError: `too-large` past MAX_DEMUXED_BYTES, else `not-found` or `no-permission` when
 * the file can't be read. Stops if `signal` aborts.
 */
export async function playDemuxed(el: HTMLMediaElement, path: string, signal: AbortSignal, onFailed: () => void): Promise<DemuxedSource> {
  const asViewerError = (err: unknown): ViewerError => new ViewerError(readFileErrorOf(err) ?? 'damaged');
  const size = await fileSize(path).catch((err: unknown) => { throw asViewerError(err); });
  signal.throwIfAborted();
  if (size > MAX_DEMUXED_BYTES) throw new ViewerError('too-large');
  const bytes = await readFileBytes(path).catch((err: unknown) => { throw asViewerError(err); });
  signal.throwIfAborted();
  // Fetched with the first such file, so nothing else loads it.
  const { default: mpegts } = await import('mpegts.js');
  signal.throwIfAborted();

  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>]));
  let player: Mpegts.Player | null = null;
  const stop = (): void => {
    if (!player) return;
    player.destroy();
    player = null;
  };
  player = mpegts.createPlayer(
    { type: CONTAINERS[getExtension(path)] ?? 'mpegts', url, isLive: false },
    // No worker, and the whole file loaded at once from its blob: URL.
    { enableWorker: false, enableWorkerForMSE: false, lazyLoad: false },
  );
  player.on(mpegts.Events.ERROR, (_type: string, detail: string, info?: { msg?: string }) => {
    // The WebView refused a SourceBuffer for the sound, as for AC-3 without its decoder. mpegts.js goes on
    // feeding the video's, so the video plays alone.
    if (detail === mpegts.ErrorDetails.MEDIA_MSE_ERROR && /\baudio\//.test(info?.msg ?? '')) return;
    // Destroyed once mpegts.js has finished reporting, as it still uses the player after the event.
    setTimeout(() => {
      if (!player) return;
      stop();
      onFailed();
    });
  });
  player.attachMediaElement(el);
  player.load();

  return {
    dispose() {
      stop();
      URL.revokeObjectURL(url);
    },
  };
}
