// @mkkellogg/gaussian-splats-3d ships no type declarations. These cover the parts Prysmix uses.
declare module '@mkkellogg/gaussian-splats-3d' {
  import type * as THREE from 'three';

  export const SceneFormat: { readonly Splat: 0; readonly KSplat: 1; readonly Ply: 2; readonly Spz: 3 };
  export const SceneRevealMode: { readonly Default: 0; readonly Gradual: 1; readonly Instant: 2 };

  export interface DropInViewerOptions {
    /** Use a SharedArrayBuffer to talk to the sort worker, which needs a cross-origin isolated page. */
    sharedMemoryForWorkers?: boolean;
    sceneRevealMode?: number;
  }

  export interface AddSplatSceneOptions {
    format?: number;
    showLoadingUI?: boolean;
  }

  /**
   * What addSplatScene returns: not a Promise, though `await` accepts it. Its `then` ignores
   * a rejection handler, so `await` never sees a failure: only `catch` does.
   */
  export interface AbortablePromise {
    then(onResolve: () => void): AbortablePromise;
    catch(onFail: (error: unknown) => void): AbortablePromise;
    abort(reason?: string): void;
  }

  /** A Gaussian splat scene that draws as part of a Three.js scene, sorting its splats on a worker. */
  export class DropInViewer extends THREE.Group {
    constructor(options?: DropInViewerOptions);
    readonly viewer: {
      /** A depth sort is running on the worker. */
      readonly sortRunning: boolean;
      /** Splats the last finished sort covered, and how many the scene has to draw. Unequal while a sort is partial. */
      readonly lastSplatSortCount: number;
      readonly splatRenderCount: number;
    };
    readonly splatMesh: { computeBoundingBox(applySceneTransforms?: boolean): THREE.Box3 } | null;
    addSplatScene(path: string, options?: AddSplatSceneOptions): AbortablePromise;
    /** Frees the splats' textures and geometry and stops the sort worker. Resolves once it has. */
    dispose(): Promise<void>;
  }
}
