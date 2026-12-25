import { type FileSource, openFileSource, readFileErrorOf } from '../../shared/bridge';
import { baseName } from '../../shared/paths';
import { type ErrorCause, ViewerError } from '../viewers/types';
import type { FromConverter, ToConverter, TrackKind } from './messages';

/** How far ahead of where the film is playing it is converted, in seconds. */
export const AHEAD = 20;
/** How much of what has been played is kept, in seconds, for going back without converting it again. */
export const BEHIND = 30;
/** Seeks closer together than this, in ms, as when the seek bar is dragged, count as one. */
export const SEEK_PAUSE_MS = 120;
/** A converter that says nothing for this long, in ms, when it has work to do is taken to be stuck. */
export const SILENCE_LIMIT_MS = 60_000;

/** Where the file is read and converted. Unit tests pass their own. */
export interface ConvertDeps {
  openSource(path: string): Promise<FileSource>;
  makeWorker(): Worker;
  makeMediaSource(): MediaSource;
}

const DEFAULT_DEPS: ConvertDeps = {
  openSource: openFileSource,
  makeWorker: () => new Worker(new URL('./convert.worker.ts', import.meta.url), { type: 'module' }),
  makeMediaSource: () => new MediaSource(),
};

/** A film or sound that is ready to play converted. */
export interface ConvertedFile {
  /** Which of the two it has. */
  readonly has: ReadonlySet<TrackKind>;
  /** Plays it on `el`, which must be let go of again before `dispose`. `onFailed` hears of a failure on the way, once. */
  attach(el: HTMLMediaElement, onFailed: (error: ViewerError) => void): void;
  dispose(): void;
}

/** Whether this WebView can do it at all. */
export const canConvert = (): boolean => typeof MediaSource !== 'undefined' && typeof VideoEncoder !== 'undefined' && typeof AudioEncoder !== 'undefined' && typeof Worker !== 'undefined';

/** Appends pieces to one track's SourceBuffer, one after another, as it takes them. */
class Track {
  private readonly queue: (() => void)[] = [];

  constructor(readonly buffer: SourceBuffer, private readonly source: MediaSource, private readonly onChange: () => void, private readonly onError: (err: unknown) => void) {
    buffer.addEventListener('updateend', () => { this.next(); this.onChange(); });
  }

  get busy(): boolean { return this.buffer.updating || this.queue.length > 0; }

  append(bytes: Uint8Array<ArrayBuffer>): void {
    this.queue.push(() => { this.buffer.appendBuffer(bytes); });
    this.next();
  }

  remove(from: number, to: number): void {
    this.queue.push(() => { this.buffer.remove(from, to); });
    this.next();
  }

  /** Drops what waits and all that is there. */
  restart(): void {
    this.queue.length = 0;
    // Stops an append under way. A source that has ended has none, and a removal can't be stopped, only waited for.
    try {
      if (this.source.readyState === 'open') this.buffer.abort();
    } catch {
      // The removal's own `updateend` goes on with the queue.
    }
    this.remove(0, Infinity);
  }

  private next(): void {
    if (this.buffer.updating || this.source.readyState === 'closed') return;
    try {
      this.queue.shift()?.();
    } catch (err) {
      this.onError(err);
    }
  }
}

/**
 * Opens the film or sound at `path` to be played converted (converter.ts), for one the WebView can't play itself:
 * a worker of its own reads and decodes it, a little ahead of where it is playing. Rejects with a ViewerError:
 * `codec` if there is nothing in it that can be played, else why it can't be read. Stops if `signal` aborts.
 * Nothing is written to disk, and nothing fetched.
 */
export async function openConverted(path: string, signal: AbortSignal, deps: ConvertDeps = DEFAULT_DEPS): Promise<ConvertedFile> {
  const file = await deps.openSource(path).catch((err: unknown) => { throw new ViewerError(readFileErrorOf(err) ?? 'damaged'); });
  signal.throwIfAborted();
  const worker = deps.makeWorker();
  const tell = (message: ToConverter, transfer: Transferable[] = []): void => { worker.postMessage(message, transfer); };

  let disposed = false;
  let silence: ReturnType<typeof setTimeout> | undefined;
  /** What is waited for: first the file's contents, then each thing the converter has to say. */
  let hear: (message: FromConverter) => void = () => undefined;
  let fail: (reason: ErrorCause) => void = () => undefined;
  /** Why the file couldn't be read, if a read failed: the converter only knows that it did. */
  let unread: ErrorCause | null = null;

  const listen = (working: boolean): void => {
    clearTimeout(silence);
    if (working && !disposed) silence = setTimeout(() => { fail('damaged'); }, SILENCE_LIMIT_MS);
  };
  const dispose = (): void => {
    disposed = true;
    clearTimeout(silence);
    worker.terminate();
  };
  worker.addEventListener('error', () => { fail('damaged'); });
  worker.addEventListener('message', (event: MessageEvent<FromConverter>) => {
    if (disposed) return;
    const message = event.data;
    if (message.kind === 'read') {
      const { id } = message;
      // Slow reading is not a stuck converter.
      clearTimeout(silence);
      const length = Math.max(0, Math.min(message.length, file.size - message.position));
      void (length === 0 ? Promise.resolve(new Uint8Array()) : file.read(message.position, length)).then(
        (bytes) => { if (!disposed) { listen(true); tell({ kind: 'bytes', id, bytes }, [bytes.buffer]); } },
        (err: unknown) => {
          unread = readFileErrorOf(err) ?? 'damaged';
          if (!disposed) { listen(true); tell({ kind: 'bytes', id, bytes: null }); }
        },
      );
    } else if (message.kind === 'failed') {
      fail(unread ?? message.reason);
    } else {
      hear(message);
    }
  });

  const opened = await new Promise<Extract<FromConverter, { kind: 'opened' }>>((resolve, reject) => {
    const onAbort = (): void => { reject(signal.reason as Error); };
    signal.addEventListener('abort', onAbort, { once: true });
    const settle = (): void => { signal.removeEventListener('abort', onAbort); };
    hear = (message) => { if (message.kind === 'opened') { settle(); resolve(message); } };
    fail = (reason) => { settle(); reject(new ViewerError(reason)); };
    listen(true);
    tell({ kind: 'open', name: baseName(path), size: file.size });
  }).catch((err: unknown) => {
    dispose();
    throw err;
  });
  clearTimeout(silence);
  fail = () => undefined;

  let detach = (): void => undefined;
  return {
    has: new Set(Object.keys(opened.types) as TrackKind[]),

    attach(el, onFailed) {
      const source = deps.makeMediaSource();
      const url = URL.createObjectURL(source);
      const tracks = new Map<TrackKind, Track>();
      let run = 0;
      let ended = false;
      let seeking: ReturnType<typeof setTimeout> | undefined;
      /** How far the converter was last told to go. */
      let until = 0;
      /** Whether anything has come of the run under way. */
      let found = false;

      const start = (time: number): void => {
        run += 1;
        ended = false;
        found = false;
        until = time + AHEAD;
        listen(true);
        tell({ kind: 'start', run, time, until });
      };
      const isBuffered = (time: number): boolean => {
        const { buffered } = el;
        for (let i = 0; i < buffered.length; i++) {
          // Close to the end of what there is, more is on its way.
          if (time >= buffered.start(i) - 0.05 && time <= buffered.end(i)) return true;
        }
        return false;
      };
      /** Keeps converting ahead of the player, and lets go of what is long past. */
      const keepUp = (): void => {
        if (seeking !== undefined || source.readyState === 'closed') return;
        const now = el.currentTime;
        for (const track of tracks.values()) {
          const { buffered } = track.buffer;
          if (!track.busy && buffered.length > 0 && buffered.start(0) < now - 2 * BEHIND) track.remove(0, now - BEHIND);
        }
        if (!ended && now + AHEAD > until + 1) {
          until = now + AHEAD;
          listen(true);
          tell({ kind: 'more', until });
        }
      };
      const finish = (): void => {
        if (ended && source.readyState === 'open' && ![...tracks.values()].some(({ busy }) => busy)) source.endOfStream();
      };
      const giveUp = (reason: ErrorCause): void => {
        fail = () => undefined;
        listen(false);
        onFailed(new ViewerError(reason));
        // If it was playing, it plays to the end of what there is.
        ended = true;
        finish();
      };
      fail = giveUp;

      hear = (message) => {
        if (message.kind === 'opened' || message.kind === 'read' || message.kind === 'failed' || message.run !== run) return;
        if (message.kind === 'end') {
          listen(false);
          if (!found) {
            // A file that was cut short ends before the length it gives. There, the film starts again.
            if (el.currentTime > 0) el.currentTime = 0;
            else giveUp('damaged');
            return;
          }
          ended = true;
          finish();
        } else if (message.kind === 'resting') {
          listen(false);
        } else {
          found = true;
          listen(true);
          tracks.get(message.track)?.append(message.bytes);
        }
      };

      const onSeeking = (): void => {
        if (isBuffered(el.currentTime)) return;
        clearTimeout(seeking);
        seeking = setTimeout(() => {
          seeking = undefined;
          if (source.readyState === 'closed' || isBuffered(el.currentTime)) return;
          for (const track of tracks.values()) track.restart();
          start(el.currentTime);
        }, SEEK_PAUSE_MS);
      };

      source.addEventListener('sourceopen', () => {
        try {
          for (const kind of ['video', 'audio'] as const) {
            const type = opened.types[kind];
            if (type !== undefined) tracks.set(kind, new Track(source.addSourceBuffer(type), source, finish, () => { giveUp('codec'); }));
          }
          if (opened.duration > 0) source.duration = opened.duration;
          start(0);
        } catch {
          giveUp('codec');
        }
      }, { once: true });
      el.addEventListener('seeking', onSeeking);
      el.addEventListener('timeupdate', keepUp);
      el.src = url;
      detach = () => {
        clearTimeout(seeking);
        el.removeEventListener('seeking', onSeeking);
        el.removeEventListener('timeupdate', keepUp);
        URL.revokeObjectURL(url);
      };
    },

    dispose() {
      detach();
      dispose();
    },
  };
}
