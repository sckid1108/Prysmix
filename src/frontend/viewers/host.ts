import type { LoadProgress, Viewer, ViewerFactory, ViewerFile } from './types';

export type LoadOutcome =
  | { status: 'shown'; viewer: Viewer }
  | { status: 'failed'; error: unknown }
  /** A newer file was opened before this one finished: nothing of it reached the screen. */
  | { status: 'overtaken' };

/**
 * Holds the one viewer on screen. Before each load it aborts the load in flight
 * and disposes the current viewer, and it drops any result a newer load overtook.
 * Each load draws into its own container inside `element`, detached as soon as the
 * load is abandoned or fails, so a late viewer can never touch the shown one's DOM.
 */
export class ViewerHost {
  private current: Viewer | null = null;
  private container: HTMLElement | null = null;
  /** The load in flight, if any. A finished load's signal is never aborted. */
  private controller: AbortController | null = null;
  private generation = 0;

  constructor(private readonly element: HTMLElement) {}

  /** The viewer on screen, if any. */
  get viewer(): Viewer | null {
    return this.current;
  }

  /** Abandons the load in flight and frees the viewer on screen. */
  clear(): void {
    this.generation += 1;
    this.controller?.abort();
    this.controller = null;
    this.current?.dispose();
    this.current = null;
    this.container?.remove();
    this.container = null;
  }

  /**
   * Shows `file` with a new viewer from `factory`. `prepare` runs first, under the
   * same signal, for checks the shell makes before any viewer exists. `onProgress` hears
   * how far the viewer has got, until the load finishes or a newer one overtakes it.
   */
  async load(
    file: ViewerFile,
    factory: ViewerFactory,
    prepare?: (signal: AbortSignal) => Promise<void>,
    onProgress?: LoadProgress,
  ): Promise<LoadOutcome> {
    this.clear();
    const generation = this.generation;
    const controller = new AbortController();
    this.controller = controller;
    const container = this.element.ownerDocument.createElement('div');
    container.className = 'viewer';
    this.element.append(container);
    this.container = container;
    const overtaken = (): boolean => generation !== this.generation;
    let finished = false;
    const progress: LoadProgress = (percent) => {
      if (!finished && !overtaken()) onProgress?.(percent);
    };

    let viewer: Viewer | null = null;
    try {
      await prepare?.(controller.signal);
      if (overtaken()) return { status: 'overtaken' };
      viewer = factory(container);
      await viewer.load(file, controller.signal, progress);
    } catch (error) {
      viewer?.dispose();
      if (overtaken()) return { status: 'overtaken' };
      container.remove();
      this.container = null;
      return { status: 'failed', error };
    } finally {
      finished = true;
      if (!overtaken()) this.controller = null;
    }
    if (overtaken()) {
      viewer.dispose();
      return { status: 'overtaken' };
    }
    this.current = viewer;
    return { status: 'shown', viewer };
  }
}
