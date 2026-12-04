import { DropInViewer, SceneFormat, SceneRevealMode } from '@mkkellogg/gaussian-splats-3d';
import * as THREE from 'three';
import { fileSize, readFileBytes } from '../../shared/bridge';
import { getExtension } from '../../shared/formats';
import { createModel3dViewer } from '../viewers/model3d';
import { ViewerError, type ViewerFactory } from '../viewers/types';
import { createWebGL2Renderer, type LoadedModel } from './view';

/** The library's name for each splat file type. A splat .ply reaches here from the mesh viewer. */
const SCENE_FORMATS: Readonly<Record<string, number>> = {
  splat: SceneFormat.Splat,
  ksplat: SceneFormat.KSplat,
  spz: SceneFormat.Spz,
  ply: SceneFormat.Ply,
};

/**
 * A splat scene that sorts on a worker, which can't share memory with the page here: that
 * takes a cross-origin isolated page. The splats show at once, with no fade-in to draw through.
 */
const newScene = (): DropInViewer => new DropInViewer({ sharedMemoryForWorkers: false, sceneRevealMode: SceneRevealMode.Instant });

/**
 * Frees the textures the splats' shader holds in its uniforms. The library frees the data textures
 * it keeps a list of, but also makes a 2 × 2 stand-in the shader insists on, which only the
 * uniform refers to: left alone, every splat file opened would leave one texture on the graphics card.
 * Runs before the scene's own dispose(), which drops the material.
 */
function freeUniformTextures(scene: THREE.Object3D): void {
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !(node.material instanceof THREE.ShaderMaterial)) return;
    for (const uniform of Object.values(node.material.uniforms)) {
      if (uniform.value instanceof THREE.Texture) uniform.value.dispose();
    }
  });
}

/**
 * Loads a splat file into a scene the shared 3D view draws like any model. The library
 * reads its input from a URL, so the bytes the viewer already read go in as a blob URL,
 * revoked once the load settles: nothing is fetched. Rejects with a ViewerError; if `signal` aborts, it frees what it made.
 */
export async function loadSplats(bytes: Uint8Array, path: string, signal: AbortSignal, makeScene: () => DropInViewer = newScene): Promise<LoadedModel> {
  const format = SCENE_FORMATS[getExtension(path)];
  if (format === undefined) throw new ViewerError('unsupported');
  // The library reads every PLY as binary little-endian, and shows an ASCII or big-endian one as noise rather than failing.
  if (format === SceneFormat.Ply && !/^format binary_little_endian\b/m.test(new TextDecoder('latin1').decode(bytes.subarray(0, 64 * 1024)))) {
    throw new ViewerError('damaged');
  }

  const scene = makeScene();
  // dispose() is async: it waits for the worker's sort. The scene is gone for good once it settles.
  const release = (): void => {
    freeUniformTextures(scene);
    scene.dispose().catch(() => undefined);
  };

  // The library has read the file once its load settles, so the URL goes then, however it ended.
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>]));
  let cancel: (() => void) | undefined;
  try {
    const loading = scene.addSplatScene(url, { format, showLoadingUI: false });
    cancel = (): void => { loading.abort('Overtaken by a newer file'); };
    signal.addEventListener('abort', cancel, { once: true });
    // Not `await loading`: its then() drops a rejection handler, so a failed load would never end.
    await new Promise<void>((resolve, reject) => { loading.then(() => { resolve(); }).catch(reject); });
  } catch {
    release();
    signal.throwIfAborted();
    throw new ViewerError('damaged');
  } finally {
    if (cancel) signal.removeEventListener('abort', cancel);
    URL.revokeObjectURL(url);
  }
  if (signal.aborted) {
    release();
    signal.throwIfAborted();
  }

  const mesh = scene.splatMesh;
  return {
    root: scene,
    clips: [],
    bounds: mesh?.computeBoundingBox(true),
    ownColours: true,
    // A moved camera starts a depth sort, which finishes on the worker after the frame that asked for it,
    // and a big change runs in several partial sorts: the view has to keep drawing until the last lands.
    // Not the library's visibleRegionChanging: it counts a fade-in that only moves as frames are drawn,
    // and that Instant reveal never shows, so waiting on it would draw about 1,500 idle frames.
    busy: () => scene.viewer.sortRunning || scene.viewer.lastSplatSortCount !== scene.viewer.splatRenderCount,
    release,
  };
}

/** The splat viewer: `.splat`, `.ksplat`, `.spz` and splat `.ply` in the shared 3D view, with Fit, Snip and the same controls as a mesh. */
export const createSplatViewer: ViewerFactory = (host) => createModel3dViewer(host, {
  readBytes: readFileBytes,
  fileSize,
  createRenderer: createWebGL2Renderer,
  // No folder to read beside a splat, and the shared renderer draws it.
  loadModel: (bytes, path, _folder, _renderer, signal) => loadSplats(bytes, path, signal),
});
