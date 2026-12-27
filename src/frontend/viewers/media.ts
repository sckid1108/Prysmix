import './media.css';
import { fileSize, mediaUrl, openFileSource, tiny } from '../../shared/bridge';
import { baseName } from '../../shared/paths';
import { canConvert, type ConvertedFile, openConverted } from '../media/convert';
import { canShowLevels, showLevels } from './levels';
import { type DemuxedSource, isDemuxed, playDemuxed } from './transport';
import { type SnapRect, type Viewer, ViewerError, type ViewerFactory } from './types';

/**
 * Why the WebView couldn't play a file: not found or no permission, as the
 * backend tells, else a codec it lacks. The WebView's media error says neither.
 */
async function playError(path: string): Promise<ViewerError> {
  try {
    const status = await tiny().api.call('fileStatus', { path });
    if (status !== 'ok') return new ViewerError(status);
  } catch {
    // The backend couldn't say: the file was likely there to play.
  }
  return new ViewerError('codec');
}

/** The largest file copied into memory to be played, where tinyjs won't serve it by URL. */
export const MAX_MEDIA_COPY_BYTES = 256 * 1024 * 1024;
const COPY_CHUNK = 8 * 1024 * 1024;

/**
 * A copy of a file that wouldn't play from `url`, tinyjs's plain file URL, for one that tinyjs
 * wouldn't serve: outside the home folder, that is all it says no to. Rejects with a ViewerError:
 * `codec` if tinyjs did serve it, so that it's the WebView that can't play it, and `too-large` for
 * one too large to copy.
 */
async function copyUnserved(path: string, url: string, signal: AbortSignal): Promise<Blob> {
  const served = await fetch(url, { headers: { Range: 'bytes=0-0' }, signal }).then(async (response) => {
    await response.body?.cancel();
    return response.ok;
  }, () => null);
  signal.throwIfAborted();
  const size = await fileSize(path);
  signal.throwIfAborted();
  if (served || size === 0) throw new ViewerError('codec');
  if (size > MAX_MEDIA_COPY_BYTES) throw new ViewerError(served === null ? 'codec' : 'too-large');
  const source = await openFileSource(path);
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let at = 0; at < size; at += COPY_CHUNK) {
    signal.throwIfAborted();
    parts.push(await source.read(at, Math.min(COPY_CHUNK, size - at)) as Uint8Array<ArrayBuffer>);
  }
  signal.throwIfAborted();
  return new Blob(parts);
}

/** Elements that keep Space for themselves when they have focus. */
const OWN_SPACE = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON']);

/**
 * The audio and video viewer: the WebView's own player, streaming the file from
 * disk by its folder grant's URL (else tinyjs's file URL, or a copy in memory of a file that isn't
 * served there), or for a transport stream or FLV, through mpegts.js. What it can't play is converted as
 * it plays (media/convert.ts), on the same player. Video fills the viewer, keeping its proportions; audio
 * sits in a centred card under its file name, with a level display where the WebView can (levels.ts).
 */
export const createMediaViewer: ViewerFactory = (host) => {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  let media: HTMLMediaElement | null = null;
  /** `media`, when the file is a video. */
  let video: HTMLVideoElement | null = null;
  /** What was added to `host`: the video itself, or the audio's card. */
  let root: HTMLElement | null = null;
  /** mpegts.js playing a transport stream or FLV, which the WebView can't open by its file URL. */
  let demuxed: DemuxedSource | null = null;
  /** The URL of the copy being played, if it is one. */
  let copied: string | null = null;
  /** The file being played converted, if it is. */
  let converted: ConvertedFile | null = null;
  /** Stops the level display, if there is one. */
  let stopLevels: (() => void) | null = null;

  /** Space plays and pauses, wherever focus is but in another control. */
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== ' ' || e.ctrlKey || e.altKey || e.metaKey || !media) return;
    // The About box makes the viewport inert while it's open.
    if (host.closest('[inert]')) return;
    // Snip owns the keyboard while its overlay is up.
    if (host.closest('.snipping')) return;
    const target = e.target as { tagName?: string } | null;
    if (target !== media && OWN_SPACE.has(target?.tagName ?? '')) return;
    // Stops the player's own controls handling the same key a second time.
    e.preventDefault();
    if (e.repeat) return;
    if (media.paused) void play(media);
    else media.pause();
  };

  /**
   * True from the WebView's refusal to play with sound until playback is known to
   * have started: while the muted retry is pending, and after it too was refused
   * (as it is for audio).
   */
  let waitingToStart = false;

  /**
   * The first gesture after the WebView refused to play with sound: the sound
   * comes back, and playback not yet known to have started starts now. A gesture
   * on the player itself is left to its own controls. Gestures in the About box,
   * which makes the viewport inert, don't count.
   */
  const onGesture = (e: Event): void => {
    if (host.closest('[inert]')) return;
    stopWaitingForGesture();
    if (!media) return;
    media.muted = false;
    // play() on a playing element does nothing, so this is safe while the muted retry is still pending.
    if (waitingToStart && e.target !== media) void media.play().catch(() => undefined);
    waitingToStart = false;
  };
  const stopWaitingForGesture = (): void => {
    win?.removeEventListener('pointerdown', onGesture, true);
    win?.removeEventListener('keydown', onGesture, true);
  };

  async function play(el: HTMLMediaElement): Promise<void> {
    try {
      await el.play();
    } catch (err) {
      // Paused or disposed before it started (AbortError), or a codec the error event reports.
      if (!(err instanceof Error) || err.name !== 'NotAllowedError' || el !== media) return;
      // The WebView wants a gesture before playing with sound: play muted until one comes.
      el.muted = true;
      waitingToStart = true;
      win?.addEventListener('pointerdown', onGesture, true);
      win?.addEventListener('keydown', onGesture, true);
      const started = await el.play().then(() => true, () => false);
      // Refused again, it stays waiting, unless a gesture already started it meanwhile.
      if (started && el === media) waitingToStart = false;
    }
  }

  const viewer: Viewer = {
    load(file, signal) {
      video = file.kind === 'video' ? doc.createElement('video') : null;
      const el: HTMLMediaElement = video ?? doc.createElement('audio');
      el.controls = true;
      el.preload = 'auto';
      el.setAttribute('aria-label', baseName(file.path));
      if (video) {
        host.classList.add('media-video');
        root = video;
      } else {
        host.classList.add('media-audio');
        root = doc.createElement('section');
        root.className = 'glass card';
        const title = doc.createElement('h1');
        title.textContent = baseName(file.path);
        root.append(title, el);
        if (canShowLevels(el)) {
          const canvas = doc.createElement('canvas');
          canvas.className = 'levels';
          canvas.setAttribute('role', 'img');
          canvas.setAttribute('aria-label', 'Sound level in ten bands, from 32 Hz to 16 kHz');
          root.className += ' with-levels';
          title.after(canvas);
          stopLevels = showLevels(el, canvas);
        }
      }
      host.append(root);
      media = el;
      el.addEventListener('ended', () => { if (el === media) viewer.onEnded?.(); });
      win?.addEventListener('keydown', onKey, true);

      return new Promise<void>((resolve, reject) => {
        const settle = (): void => {
          el.removeEventListener('loadeddata', onLoaded);
          el.removeEventListener('error', onError);
          signal.removeEventListener('abort', onAbort);
        };
        const fail = (err: unknown): void => {
          settle();
          reject(err instanceof ViewerError || signal.aborted ? err as Error : new ViewerError('codec'));
        };
        /** Looking into a file the WebView couldn't play: what the player says of it meanwhile is of no interest. */
        let converting = false;
        /** The one attempt at converting it, whatever asked for that first: the player and mpegts.js may both say that they can't play it. */
        let conversion: Promise<void> | null = null;

        /**
         * Plays the file converted, in place of what failed with `error`: its codecs or its container are ones
         * the WebView doesn't have. Rejects with `error` if it can't be converted either. A video that turns
         * out to have no picture at all is left to `soundOnly`, where the WebView can play that.
         */
        const convert = (error: ViewerError, soundOnly?: () => void): Promise<void> => conversion ??= startConverting(error, soundOnly);
        const startConverting = async (error: ViewerError, soundOnly?: () => void): Promise<void> => {
          if (!canConvert() || (error.reason !== 'codec' && error.reason !== 'too-large')) throw error;
          converting = true;
          const source = await openConverted(file.path, signal).catch((err: unknown) => {
            signal.throwIfAborted();
            // Gone or unreadable is worth saying; else what the WebView said stands.
            throw err instanceof ViewerError && (err.reason === 'not-found' || err.reason === 'no-permission') ? err : new ViewerError('codec');
          });
          if (el !== media || signal.aborted) {
            source.dispose();
            return;
          }
          converting = false;
          // One the WebView can play is left to it. Another, such as an .asf that is a sound, plays converted.
          if (video && !source.has.has('video') && soundOnly) {
            source.dispose();
            soundOnly();
            return;
          }
          demuxed?.dispose();
          demuxed = null;
          converted = source;
          source.attach(el, fail);
          void play(el);
        };

        const onLoaded = (): void => {
          if (converting) return;
          const show = (): void => { settle(); resolve(); };
          // With its sound's codec but not its picture's, the WebView plays the sound under a blank picture.
          if (video && video.videoWidth === 0 && !converted && canConvert()) {
            el.pause();
            convert(new ViewerError('codec'), () => { show(); void play(el); }).catch(fail);
            return;
          }
          show();
        };
        /** tinyjs's plain file URL, while the player is on it: it may be that tinyjs won't serve the file. */
        let unsure: string | null = null;
        // A media error before the first frame: the file is gone or unreadable, tinyjs doesn't serve it, or
        // the WebView can't play it.
        const onError = (): void => {
          if (converting) return;
          const url = unsure;
          unsure = null;
          // What it says of the file itself is of no interest once that is being converted.
          const ofConverted = converted !== null;
          void playError(file.path).then(async (error) => {
            if (ofConverted) throw error;
            if (conversion) return;
            if (error.reason !== 'codec' || url === null) throw error;
            const copy = await copyUnserved(file.path, url, signal);
            if (el !== media) return;
            copied = URL.createObjectURL(copy);
            el.src = copied;
            void play(el);
          }).catch((err: unknown) => {
            if (!(err instanceof ViewerError) || ofConverted) throw err;
            return convert(err);
          }).catch(fail);
        };
        const onAbort = (): void => { settle(); reject(signal.reason as Error); };
        if (signal.aborted) {
          onAbort();
          return;
        }
        el.addEventListener('loadeddata', onLoaded);
        el.addEventListener('error', onError);
        signal.addEventListener('abort', onAbort);
        if (!video || !isDemuxed(file.path)) {
          // Through the file's folder grant, which tinyjs serves on any drive with byte
          // ranges (seeking), not only inside the home folder as its file URL is.
          void mediaUrl(file.path).then(({ url, granted }) => {
            if (el !== media || signal.aborted) return;
            if (!granted) unsure = url;
            el.src = url;
            void play(el);
          });
          return;
        }
        const demuxerFailed = (err: unknown): void => {
          if (el !== media || conversion) return;
          if (err instanceof ViewerError) convert(err).catch(fail);
          else fail(err);
        };
        playDemuxed(el, file.path, signal, () => { demuxerFailed(new ViewerError('codec')); }).then((source) => {
          // Disposed meanwhile, or given up for the converted one: nothing will stop it but this.
          if (el !== media || conversion) {
            source.dispose();
            return;
          }
          demuxed = source;
          void play(el);
        }, demuxerFailed);
      });
    },

    setRepeat: (on) => {
      if (media) media.loop = on;
    },

    dispose() {
      stopLevels?.();
      stopLevels = null;
      win?.removeEventListener('keydown', onKey, true);
      stopWaitingForGesture();
      if (media) {
        media.pause();
        demuxed?.dispose();
        media.removeAttribute('src');
        // With no source, load() makes the WebView let go of the file.
        media.load();
      }
      converted?.dispose();
      converted = null;
      demuxed = null;
      if (copied !== null) URL.revokeObjectURL(copied);
      copied = null;
      root?.remove();
      media = null;
      video = null;
      root = null;
    },

    snapshot(rect: SnapRect) {
      // Audio has no picture, so Snip is disabled on it.
      if (!video || !video.videoWidth || !video.videoHeight) return Promise.resolve(null);
      const { videoWidth, videoHeight } = video;
      // Where object-fit: contain puts the frame inside the element.
      const box = video.getBoundingClientRect();
      const scale = Math.min(box.width / videoWidth, box.height / videoHeight);
      const width = videoWidth * scale;
      const height = videoHeight * scale;
      const left = box.left + (box.width - width) / 2;
      const top = box.top + (box.height - height) / 2;

      // At screen resolution: device pixels, not CSS pixels.
      const ratio = win?.devicePixelRatio ?? 1;
      const canvas = doc.createElement('canvas');
      canvas.width = Math.max(1, Math.round(rect.width * ratio));
      canvas.height = Math.max(1, Math.round(rect.height * ratio));
      const ctx = canvas.getContext('2d');
      if (!ctx) return Promise.resolve(null);
      try {
        ctx.drawImage(video, (left - rect.x) * ratio, (top - rect.y) * ratio, width * ratio, height * ratio);
        return Promise.resolve(ctx.getImageData(0, 0, canvas.width, canvas.height));
      } catch (err) {
        // A tainted canvas (a video the page may not read back) throws here.
        return Promise.reject(err instanceof Error ? err : new Error('The video frame could not be read'));
      }
    },
  };
  return viewer;
};
