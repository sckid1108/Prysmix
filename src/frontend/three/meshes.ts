import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { TDSLoader } from 'three/examples/jsm/loaders/TDSLoader.js';
import { USDZLoader } from 'three/examples/jsm/loaders/USDZLoader.js';
import basisJsUrl from 'three/examples/jsm/libs/basis/basis_transcoder.js?url';
import basisWasmUrl from 'three/examples/jsm/libs/basis/basis_transcoder.wasm?url';
import dracoWasmUrl from 'three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url';
import dracoWrapperUrl from 'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url';
import { getExtension } from '../../shared/formats';
import type { SiblingFile } from '../../shared/bridge';
import { dirname } from '../../shared/paths';
import { resolveSibling } from '../../shared/siblings';
import { ViewerError } from '../viewers/types';
import { disposeObject } from './dispose';
import type { LoadedModel } from './view';

/** Files over this get the "too large" card without being read (spec/requirements/models-3d). */
export const MAX_MODEL_BYTES = 200 * 1024 * 1024;
/** At most this many files beside a model are read for it. */
const MAX_SIBLINGS = 256;

/** How the loader reaches the model's folder. Each call rejects as the bridge does. */
export interface FolderReader {
  readBytes(path: string): Promise<Uint8Array>;
  fileSize(path: string): Promise<number>;
  /**
   * A file the model at `model` refers to, only if it really is in the model's folder or
   * below it, no link on the way followed (the bridge's openSibling); null if not, or if it
   * can't be read. Left out (unit tests), files beside the model are read with the two above.
   */
  openSibling?(model: string, path: string): Promise<SiblingFile | null>;
}

/** The folder of `path` below the model's own folder, as `a/b/` with a trailing slash, or '' for the model's folder. */
function folderBelow(modelPath: string, path: string): string {
  const root = dirname(modelPath).replace(/\\/g, '/').replace(/\/+$/, '');
  const dir = dirname(path).replace(/\\/g, '/').replace(/\/+$/, '');
  return dir.startsWith(`${root}/`) ? `${dir.slice(root.length + 1)}/` : '';
}

/** Where a URL a model refers to goes when it isn't one of the files read for it: nowhere, at once. */
const NOWHERE = 'data:,';

const latin1 = new TextDecoder('latin1');
const utf8 = new TextDecoder();

// --- .ply: mesh or Gaussian splat ---

/** Properties only a Gaussian splat's vertices have (spec/requirements/models-3d). */
const SPLAT_PROPERTIES = ['f_dc_0', 'opacity', 'scale_0', 'rot_0'];

/**
 * Whether a .ply is a Gaussian splat: its header names at least two of the splat
 * properties, so one stray `opacity` on a mesh's vertices doesn't count. Anything
 * else, including a file with no header, is a mesh.
 */
export function isSplatPly(bytes: Uint8Array): boolean {
  const head = latin1.decode(bytes.subarray(0, 64 * 1024));
  const end = head.indexOf('end_header');
  if (!head.startsWith('ply') || end < 0) return false;
  const names = new Set([...head.slice(0, end).matchAll(/^property\s+\S+\s+(\S+)\s*$/gm)].map((m) => m[1]));
  return SPLAT_PROPERTIES.filter((name) => names.has(name)).length >= 2;
}

// --- Files beside the model ---

/** A run of text in a file that names a texture or other file a model loads. */
const SIBLING_NAME = /\.(png|jpe?g|gif|bmp|webp|ktx2|bin|mtl)$/i;
/** What breaks a binary or markup file into runs of text: control characters, quotes and tags. */
// eslint-disable-next-line no-control-regex
const TEXT_BREAKS = /[\u0000-\u001f"<>]+/;
/** The MTL statements that name a texture. */
const MTL_MAPS = /^\s*(map_\w+|bump|norm|disp|refl)\s+(.+?)\s*$/gim;

/** The references a model's own bytes make to other files, as written. */
export function referencesIn(ext: string, bytes: Uint8Array): string[] {
  if (ext === 'gltf') {
    try {
      const json = JSON.parse(utf8.decode(bytes)) as { buffers?: { uri?: unknown }[]; images?: { uri?: unknown }[] };
      return [...(json.buffers ?? []), ...(json.images ?? [])].map((item) => item.uri).filter((uri): uri is string => typeof uri === 'string');
    } catch {
      return [];
    }
  }
  // OBJLoader reads everything after `mtllib ` as one name.
  if (ext === 'obj') return [...utf8.decode(bytes).matchAll(/^\s*mtllib\s+(.+?)\s*$/gm)].flatMap((m) => (m[1] ? [m[1]] : []));
  if (ext === 'mtl') {
    // MTLLoader's own reading of a texture statement, options and all, from the MaterialCreator
    // its parse returns. Three.js doesn't export the class, and @types/three leaves the method out.
    const mtl = new MTLLoader().parse('', '') as unknown as { getTextureParams(value: string, params: object): { url: string } };
    return [...utf8.decode(bytes).matchAll(MTL_MAPS)].map((m) => mtl.getTextureParams(m[2] ?? '', {}).url).filter(Boolean);
  }
  if (ext === 'fbx' || ext === 'dae' || ext === '3ds') {
    return latin1.decode(bytes).split(TEXT_BREAKS).map((run) => run.trim()).filter((run) => SIBLING_NAME.test(run));
  }
  return [];
}

/**
 * The files a model refers to, read from its own folder or below it only, as blob
 * URLs a LoadingManager hands its loaders in place of the names. A reference
 * resolveSibling refuses (`..` out of the folder, an absolute path, `http:`) is
 * never read, nor one that's missing, and every other URL goes nowhere: Prysmix
 * never fetches. `release` revokes the blob URLs.
 */
export class SiblingFiles {
  readonly manager = new THREE.LoadingManager();
  /** Each file read, by its full path. */
  private readonly byPath = new Map<string, { url: string; bytes: Uint8Array }>();
  /**
   * A texture a .mtl names relative to its own folder that was found relative to the
   * model's folder instead (as some exporters write it): the path asked for, to the path read.
   */
  private readonly alias = new Map<string, string>();
  private pending = 0;
  private idleWaiters: (() => void)[] = [];

  private constructor(private readonly modelPath: string) {
    this.manager.setURLModifier((url) => {
      if (/^(data|blob):/i.test(url)) return url;
      const ref = resolveSibling(this.modelPath, url);
      return ref?.kind === 'file' ? (this.entry(ref.path)?.url ?? NOWHERE) : NOWHERE;
    });
    // Counts loads in flight, so `idle` can wait for textures that load after the model is parsed.
    const itemStart = this.manager.itemStart.bind(this.manager);
    const itemEnd = this.manager.itemEnd.bind(this.manager);
    this.manager.itemStart = (url) => {
      this.pending += 1;
      itemStart(url);
    };
    this.manager.itemEnd = (url) => {
      itemEnd(url);
      this.pending -= 1;
      if (this.pending === 0) for (const done of this.idleWaiters.splice(0)) done();
    };
  }

  /** Reads what `bytes`, a model at `modelPath`, refers to, and what its .mtl files refer to in turn. */
  static async gather(modelPath: string, bytes: Uint8Array, folder: FolderReader, signal: AbortSignal): Promise<SiblingFiles> {
    const files = new SiblingFiles(modelPath);
    try {
      let budget = MAX_MODEL_BYTES - bytes.length;
      // Each reference with the folder it is relative to, below the model's: a .mtl's
      // textures are relative to the .mtl, as MTLLoader reads them.
      let refs = referencesIn(getExtension(modelPath), bytes).map((ref) => ({ ref, base: '' }));
      while (refs.length) {
        const next: { ref: string; base: string }[] = [];
        for (const { ref, base } of refs) {
          const target = resolveSibling(modelPath, base + ref);
          if (target?.kind !== 'file' || files.byPath.has(target.path) || files.byPath.size >= MAX_SIBLINGS) continue;
          let path = target.path;
          let read = await files.read(path, budget, folder);
          signal.throwIfAborted();
          if (!read && base) {
            // Not beside the .mtl: some exporters write texture names relative to the model.
            const flat = resolveSibling(modelPath, ref);
            if (flat?.kind === 'file' && !files.byPath.has(flat.path)) {
              read = await files.read(flat.path, budget, folder);
              signal.throwIfAborted();
              if (read) {
                files.alias.set(target.path, flat.path);
                path = flat.path;
              }
            } else if (flat?.kind === 'file' && files.byPath.has(flat.path)) {
              files.alias.set(target.path, flat.path);
            }
          }
          if (!read) continue;
          budget -= read.length;
          if (getExtension(path) === 'mtl') next.push(...referencesIn('mtl', read).map((r) => ({ ref: r, base: folderBelow(modelPath, path) })));
        }
        refs = next;
      }
    } catch (err) {
      files.release();
      throw err;
    }
    return files;
  }

  /** The bytes read for `ref`, a reference as the model wrote it, or null. */
  bytesFor(ref: string): Uint8Array | null {
    const target = resolveSibling(this.modelPath, ref);
    return target?.kind === 'file' ? (this.entry(target.path)?.bytes ?? null) : null;
  }

  /**
   * The folder, below the model's, of the file `ref` names, as MTLLoader takes a base for
   * the textures a .mtl names: `mat/` for `mat/sub.mtl`, '' beside the model.
   */
  folderOf(ref: string): string {
    const target = resolveSibling(this.modelPath, ref);
    return target?.kind === 'file' ? folderBelow(this.modelPath, target.path) : '';
  }

  private entry(path: string): { url: string; bytes: Uint8Array } | undefined {
    const alias = this.alias.get(path);
    return this.byPath.get(path) ?? (alias === undefined ? undefined : this.byPath.get(alias));
  }

  /** Resolves once every load the manager started has ended. */
  idle(): Promise<void> {
    return this.pending === 0 ? Promise.resolve() : new Promise((resolve) => { this.idleWaiters.push(resolve); });
  }

  release(): void {
    for (const { url } of this.byPath.values()) URL.revokeObjectURL(url);
    this.byPath.clear();
  }

  private async read(path: string, budget: number, folder: FolderReader): Promise<Uint8Array | null> {
    try {
      let bytes: Uint8Array;
      if (folder.openSibling) {
        // Only inside the model's folder: a link that leads out is never followed.
        const file = await folder.openSibling(this.modelPath, path);
        if (!file || file.size > budget) return null;
        bytes = await file.read();
      } else {
        if ((await folder.fileSize(path)) > budget) return null;
        bytes = await folder.readBytes(path);
      }
      this.byPath.set(path, { url: URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>])), bytes });
      return bytes;
    } catch {
      // Missing or unreadable: the model shows without it.
      return null;
    }
  }
}

// --- Decoders, bundled with the app ---

/**
 * The decoders' own files, by the names their loaders ask for, at the URLs Vite gave
 * them. Draco's WebAssembly build only: the WebView always has WebAssembly.
 */
const DECODER_FILES: Readonly<Record<string, string>> = {
  'draco_wasm_wrapper.js': dracoWrapperUrl,
  'draco_decoder.wasm': dracoWasmUrl,
  'basis_transcoder.js': basisJsUrl,
  'basis_transcoder.wasm': basisWasmUrl,
};

let decoders: { draco: DRACOLoader; ktx2: KTX2Loader; renderer: THREE.WebGLRenderer } | null = null;
/** The model being parsed: KTX2Loader fetches a glTF's .ktx2 textures through the decoders' manager. */
let parsing: SiblingFiles | null = null;

/** The Draco and KTX2 decoders, made once and kept, with their workers, for the session's renderer. */
function decodersFor(renderer: THREE.WebGLRenderer): { draco: DRACOLoader; ktx2: KTX2Loader } {
  if (decoders?.renderer !== renderer) {
    decoders?.draco.dispose();
    decoders?.ktx2.dispose();
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => DECODER_FILES[url] ?? parsing?.manager.resolveURL(url) ?? NOWHERE);
    decoders = { draco: new DRACOLoader(manager), ktx2: new KTX2Loader(manager).detectSupport(renderer), renderer };
  }
  return decoders;
}

// --- Loading ---

const MODEL_GREY = 0x9aa5b1;

/** A bare geometry as a grey mesh, in its vertex colours when it has them, or as points. */
function plainMesh(geometry: THREE.BufferGeometry, asPoints = false): THREE.Object3D {
  const vertexColors = geometry.hasAttribute('color');
  const color = vertexColors ? 0xffffff : MODEL_GREY;
  if (asPoints) return new THREE.Points(geometry, new THREE.PointsMaterial({ color, vertexColors, size: 2, sizeAttenuation: false }));
  if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, vertexColors, roughness: 0.55, metalness: 0.05 }));
}

/** Takes off every texture that never got a picture (a missing or refused file), so the material shows untextured, not black. */
function dropMissingTextures(root: THREE.Object3D): void {
  root.traverse((node) => {
    const material = (node as Partial<THREE.Mesh>).material;
    for (const m of (Array.isArray(material) ? material : material ? [material] : []) as (THREE.Material & Record<string, unknown>)[]) {
      for (const [key, value] of Object.entries(m)) {
        if (!(value instanceof THREE.Texture) || value.image != null) continue;
        value.dispose();
        m[key] = null;
        m.needsUpdate = true;
      }
    }
  });
}

/** The bytes in an ArrayBuffer of their own, as the loaders want: `bytes` may be a view into a larger one. */
const asBuffer = (bytes: Uint8Array): ArrayBuffer => new Uint8Array(bytes).buffer;

/** Stands a model written Z-up (3MF by its spec, 3DS as 3ds Max writes it) upright in Three.js's Y-up. */
function zUp(root: THREE.Object3D): THREE.Object3D {
  root.rotation.x -= Math.PI / 2;
  return root;
}

async function parse(ext: string, bytes: Uint8Array, files: SiblingFiles, renderer: THREE.WebGLRenderer): Promise<{ root: THREE.Object3D; clips: THREE.AnimationClip[] }> {
  const { manager } = files;
  switch (ext) {
    case 'glb':
    case 'gltf': {
      const { draco, ktx2 } = decodersFor(renderer);
      const loader = new GLTFLoader(manager).setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
      parsing = files;
      try {
        const gltf = await loader.parseAsync(asBuffer(bytes), '');
        return { root: gltf.scene, clips: gltf.animations };
      } finally {
        if (parsing === files) parsing = null;
      }
    }
    case 'obj': {
      const loader = new OBJLoader(manager);
      const libraryRef = referencesIn('obj', bytes).find((ref) => files.bytesFor(ref));
      const library = libraryRef === undefined ? null : files.bytesFor(libraryRef);
      if (library && libraryRef !== undefined) {
        // Its textures are relative to the .mtl's own folder (mat/sub.mtl's color.png is mat/color.png).
        const materials = new MTLLoader(manager).parse(utf8.decode(library), files.folderOf(libraryRef));
        materials.preload();
        loader.setMaterials(materials);
      }
      return { root: loader.parse(utf8.decode(bytes)), clips: [] };
    }
    case 'fbx': {
      const root = new FBXLoader(manager).parse(asBuffer(bytes), '');
      return { root, clips: root.animations };
    }
    case 'stl':
      return { root: plainMesh(new STLLoader(manager).parse(asBuffer(bytes))), clips: [] };
    case 'ply': {
      const geometry = new PLYLoader(manager).parse(asBuffer(bytes));
      // PLYLoader indexes faces: a .ply with none is a point cloud.
      return { root: plainMesh(geometry, !geometry.index), clips: [] };
    }
    case '3mf':
      return { root: zUp(new ThreeMFLoader(manager).parse(asBuffer(bytes))), clips: [] };
    case 'dae': {
      const collada = new ColladaLoader(manager).parse(utf8.decode(bytes), '') as { scene?: THREE.Object3D } | null;
      if (!collada?.scene) throw new ViewerError('damaged');
      return { root: collada.scene, clips: collada.scene.animations };
    }
    case '3ds':
      return { root: zUp(new TDSLoader(manager).parse(asBuffer(bytes), '')), clips: [] };
    case 'usdz':
      return { root: new USDZLoader(manager).parse(asBuffer(bytes)), clips: [] };
    default:
      throw new ViewerError('unsupported');
  }
}

/** Whether anything under `root` has geometry with at least one vertex to draw. */
function hasVertices(root: THREE.Object3D): boolean {
  let found = false;
  root.traverse((node) => {
    const { geometry } = node as Partial<THREE.Mesh>;
    if (geometry instanceof THREE.BufferGeometry && geometry.hasAttribute('position') && geometry.getAttribute('position').count > 0) found = true;
  });
  return found;
}

/**
 * A mesh file's model, with the files beside it read through `folder`. Rejects with
 * ViewerError: `too-large` when memory runs out, `damaged` when the file can't be read.
 */
export async function loadMesh(bytes: Uint8Array, path: string, folder: FolderReader, renderer: THREE.WebGLRenderer, signal: AbortSignal): Promise<LoadedModel> {
  const files = await SiblingFiles.gather(path, bytes, folder, signal);
  let root: THREE.Object3D | null = null;
  try {
    const parsed = await parse(getExtension(path), bytes, files, renderer);
    root = parsed.root;
    // The OBJ, STL and PLY loaders make empty geometry of a file they can't read, rather than throwing.
    if (!hasVertices(root)) throw new ViewerError('damaged');
    await files.idle();
    signal.throwIfAborted();
    dropMissingTextures(root);
    return { root, clips: parsed.clips, release: () => { files.release(); } };
  } catch (err) {
    if (root) disposeObject(root);
    files.release();
    if (err instanceof ViewerError || signal.aborted) throw err;
    throw new ViewerError(err instanceof RangeError ? 'too-large' : 'damaged');
  }
}
