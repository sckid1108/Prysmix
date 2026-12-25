import type { ErrorCause } from '../viewers/types';

/** What the page tells the converting worker (convert.worker.ts). Times are in seconds from the film's start. */
export type ToConverter =
  | { kind: 'open'; name: string; size: number }
  /** The answer to a `read`. */
  | { kind: 'bytes'; id: number; bytes: Uint8Array | null }
  /** Convert from `time` on, in place of any run before it, as far as `until`. */
  | { kind: 'start'; run: number; time: number; until: number }
  /** Go on, as far as this. */
  | { kind: 'more'; until: number };

/** One of the two things a film has. */
export type TrackKind = 'video' | 'audio';

/** What the worker tells the page. */
export type FromConverter =
  | { kind: 'read'; id: number; position: number; length: number }
  /** What is in the file, as the types of its tracks once converted. A film with neither can't be played. */
  | { kind: 'opened'; duration: number; types: Partial<Record<TrackKind, string>> }
  /** A piece of a track's MP4, to append to its SourceBuffer. */
  | { kind: 'piece'; run: number; track: TrackKind; bytes: Uint8Array<ArrayBuffer> }
  /** It has got as far as it was told to go, and waits for `more`. */
  | { kind: 'resting'; run: number }
  /** The film's end. */
  | { kind: 'end'; run: number }
  | { kind: 'failed'; reason: ErrorCause; detail: string };
