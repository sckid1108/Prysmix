import type { FileKind } from '../../shared/formats';

/** Why a file can't be shown: each cause in spec/requirements/opening-files. */
export type ErrorCause =
  | 'unsupported'
  | 'coming-soon'
  | 'not-found'
  | 'no-permission'
  | 'damaged'
  | 'codec'
  | 'too-large'
  | 'no-webgl'
  | 'password'
  | 'protected';

/** The error card's sentence for each cause, word for word from spec/requirements/opening-files. */
export const CARD_SENTENCES: Readonly<Record<ErrorCause, string>> = {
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
};

/** What a viewer's `load` rejects with, for the shell to turn into the error card. */
export class ViewerError extends Error {
  override readonly name = 'ViewerError';
  constructor(readonly reason: ErrorCause) {
    super(CARD_SENTENCES[reason]);
  }
}

/** What Snip's tooltip says of the text on a document (spec/requirements/documents, "Snip and copy"). */
export const COPY_HINT = 'Select text and press Ctrl+C to copy it';

/** The file a viewer is asked to show. `kind` is null when Prysmix doesn't know the type. */
export interface ViewerFile {
  path: string;
  kind: FileKind | null;
}

/** An area of the viewport, in CSS pixels. */
export interface SnapRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Told how far a file has loaded, as a whole percent from 0 to 99. */
export type LoadProgress = (percent: number) => void;

/** One kind of file's viewer. A new one is made for each file the shell shows. */
export interface Viewer {
  /**
   * Shows the file in the viewer's host element. Rejects with a ViewerError. If
   * `signal` aborts, because a newer file was opened, it stops and frees what it made.
   * A viewer that can tell how far it has got reports it to `progress`.
   */
  load(file: ViewerFile, signal: AbortSignal, progress?: LoadProgress): Promise<void>;
  /** Frees everything the file used and stops playback. */
  dispose(): void;
  /** Fits the file to the window (F). */
  fit?(): void;
  /** Shows the file at actual size (1). */
  actualSize?(): void;
  /** The pixels on screen inside `rect`, for Snip, or null where the viewer has none to give. */
  snapshot(rect: SnapRect): Promise<ImageData | null>;
  /**
   * Set on a document's viewer, whose text the page draws, so it has no pixels to give: Snip takes them
   * from a picture of the page (page-picture.ts), or is disabled where there is none. Its tooltip says
   * this, which tells the user how to copy the text itself.
   */
  readonly noSnip?: string;
  /** The viewer's own HUD controls, if it has any. */
  readonly hudControls?: readonly HTMLElement[];
  /** Set on a viewer with a player: plays the video or song again each time it ends, or once. */
  readonly setRepeat?: ((on: boolean) => void) | undefined;
  /** Set by the shell: a video or song played to its end, and isn't repeating. */
  onEnded?: () => void;
}

/** Makes a viewer that draws into `host`. */
export type ViewerFactory = (host: HTMLElement) => Viewer;
