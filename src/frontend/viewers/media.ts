import './media.css';
import { mediaUrl, tiny } from '../../shared/bridge';
import { baseName } from '../../shared/paths';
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

/** Elements that keep Space for themselves when they have focus. */
const OWN_SPACE = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON']);

/**
 * The audio and video viewer: the WebView's own player, streaming the file from
 * disk by its folder grant's URL (else tinyjs's file URL), or for a transport stream or FLV, through mpegts.js. Video fills the viewer, keeping its proportions; audio
 * sits in a centred card under its file name.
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
      // design/audio.html and design/video.html play on a loop.
      el.loop = true;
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
      }
      host.append(root);
      media = el;
      win?.addEventListener('keydown', onKey, true);

      return new Promise<void>((resolve, reject) => {
        const settle = (): void => {
          el.removeEventListener('loadeddata', onLoaded);
          el.removeEventListener('error', onError);
          signal.removeEventListener('abort', onAbort);
        };
        const onLoaded = (): void => { settle(); resolve(); };
        // A media error before the first frame: the file is gone or unreadable, or the WebView can't play it.
        const onError = (): void => {
          settle();
          void playError(file.path).then(reject);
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
          void mediaUrl(file.path).then((url) => {
            if (el !== media || signal.aborted) return;
            el.src = url;
            void play(el);
          });
          return;
        }
        const fail = (err: unknown): void => {
          settle();
          reject(err instanceof Error ? err : new ViewerError('damaged'));
        };
        playDemuxed(el, file.path, signal, () => { fail(new ViewerError('codec')); }).then((source) => {
          // Disposed meanwhile: nothing will stop it but this.
          if (el !== media) {
            source.dispose();
            return;
          }
          demuxed = source;
          void play(el);
        }, fail);
      });
    },

    dispose() {
      win?.removeEventListener('keydown', onKey, true);
      stopWaitingForGesture();
      if (media) {
        media.pause();
        demuxed?.dispose();
        media.removeAttribute('src');
        // With no source, load() makes the WebView let go of the file.
        media.load();
      }
      demuxed = null;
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
