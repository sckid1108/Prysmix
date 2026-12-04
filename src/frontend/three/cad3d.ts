import * as THREE from 'three';
import { fileSize, readFileBytes } from '../../shared/bridge';
import { getExtension } from '../../shared/formats';
import { createModel3dViewer } from '../viewers/model3d';
import { ViewerError, type ViewerFactory } from '../viewers/types';
import { type CadPart, type CadReply, type CadRequest, cadFormatOf } from './cad3d-parts';
import { createWebGL2Renderer, type LoadedModel } from './view';

/** The neutral grey of a face whose file gives it no colour. */
const PART_GREY = 0x9aa5ab;
/** The edges' colour: the app's ink (styles.css --ink). */
const EDGE_INK = 0x202c30;

interface Waiting {
  resolve(parts: CadPart[]): void;
  reject(err: Error): void;
}

/**
 * Reads CAD files on one background worker, which `makeWorker` starts when the first file is
 * read and which is then kept, with OpenCascade in it, for every file after. A worker that fails
 * is let go, and the next file starts a fresh one.
 */
export class CadReader {
  private worker: Worker | null = null;
  private readonly waiting = new Map<number, Waiting>();
  private nextId = 1;

  constructor(private readonly makeWorker: () => Worker) {}

  /** The parts in `bytes`, read as the file type of `ext`. Rejects with ViewerError, or with `signal`'s reason. */
  read(bytes: Uint8Array, ext: string, signal: AbortSignal): Promise<CadPart[]> {
    const format = cadFormatOf(ext);
    if (!format) return Promise.reject(new ViewerError('unsupported'));
    if (signal.aborted) return Promise.reject(signal.reason as Error);
    const worker = this.start();
    const id = this.nextId;
    this.nextId += 1;
    return new Promise<CadPart[]>((resolve, reject) => {
      const onAbort = (): void => {
        // The worker still finishes the file; its answer is dropped.
        this.waiting.delete(id);
        reject(signal.reason as Error);
      };
      signal.addEventListener('abort', onAbort, { once: true });
      const settle = (): void => { signal.removeEventListener('abort', onAbort); };
      this.waiting.set(id, {
        resolve: (parts) => { settle(); resolve(parts); },
        reject: (err) => { settle(); reject(err); },
      });
      const request: CadRequest = { id, format, bytes };
      // The file's buffer moves to the worker rather than being copied, if the bytes are all of it.
      const whole = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength;
      worker.postMessage(request, whole ? [bytes.buffer] : []);
    });
  }

  private start(): Worker {
    if (this.worker) return this.worker;
    const worker = this.makeWorker();
    worker.addEventListener('message', (event: MessageEvent<CadReply>) => {
      const reply = event.data;
      const waiting = this.waiting.get(reply.id);
      this.waiting.delete(reply.id);
      if ('parts' in reply) waiting?.resolve(reply.parts);
      else {
        waiting?.reject(new ViewerError('damaged'));
        if (reply.restart) this.stop(worker);
      }
    });
    worker.addEventListener('error', () => { this.stop(worker); });
    this.worker = worker;
    return worker;
  }

  /** Lets `worker` go, and fails every file still waiting on it. */
  private stop(worker: Worker): void {
    if (this.worker !== worker) return;
    worker.terminate();
    this.worker = null;
    for (const waiting of this.waiting.values()) waiting.reject(new ViewerError('damaged'));
    this.waiting.clear();
  }
}

/**
 * The parts as Three.js meshes: each face in its colour, or grey, drawn on both sides (an IGES
 * file's faces may face either way), with the B-rep edges drawn over them in ink.
 */
export function partsToGroup(parts: readonly CadPart[]): THREE.Group {
  const group = new THREE.Group();
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const materialFor = (color: CadPart['runs'][number]['color']): THREE.MeshStandardMaterial => {
    const key = color?.join() ?? 'grey';
    let material = materials.get(key);
    if (!material) {
      material = new THREE.MeshStandardMaterial({
        // OpenCascade's colours are linear RGB, as Three.js takes them.
        color: color ? new THREE.Color(...color) : new THREE.Color(PART_GREY),
        metalness: 0.1,
        roughness: 0.55,
        side: THREE.DoubleSide,
        // Pushes the faces back a little, so their edges draw over them.
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      });
      materials.set(key, material);
    }
    return material;
  };
  const edgeMaterial = new THREE.LineBasicMaterial({ color: EDGE_INK });

  for (const part of parts) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(part.positions, 3));
    if (part.normals) geometry.setAttribute('normal', new THREE.BufferAttribute(part.normals, 3));
    geometry.setIndex(new THREE.BufferAttribute(part.index, 1));
    if (!part.normals) geometry.computeVertexNormals();
    const used: THREE.MeshStandardMaterial[] = [];
    for (const run of part.runs) {
      const material = materialFor(run.color);
      let slot = used.indexOf(material);
      if (slot < 0) slot = used.push(material) - 1;
      geometry.addGroup(run.start, run.count, slot);
    }
    group.add(new THREE.Mesh(geometry, used));

    if (part.edges.length) {
      const edges = new THREE.BufferGeometry();
      edges.setAttribute('position', new THREE.BufferAttribute(part.edges, 3));
      group.add(new THREE.LineSegments(edges, edgeMaterial));
    }
  }
  return group;
}

/** The session's CAD reader, with its worker bundled by Vite. */
const sessionReader = new CadReader(() => new Worker(new URL('./cad3d.worker.ts', import.meta.url), { type: 'module' }));

/**
 * Loads a STEP, IGES or BREP file into a model the shared 3D view draws. The view frees its
 * geometry and materials when the user moves on. Rejects with a ViewerError, or `signal`'s reason.
 */
export async function loadCad(bytes: Uint8Array, path: string, signal: AbortSignal, reader: CadReader = sessionReader): Promise<LoadedModel> {
  const parts = await reader.read(bytes, getExtension(path), signal);
  signal.throwIfAborted();
  return { root: partsToGroup(parts), clips: [], release: () => undefined };
}

/** The 3D CAD viewer: `.step`, `.stp`, `.iges`, `.igs`, `.brep` and `.brp` in the shared 3D view, with Fit, Snip and the same controls as a mesh. */
export const createCad3dViewer: ViewerFactory = (host) => createModel3dViewer(host, {
  readBytes: readFileBytes,
  fileSize,
  createRenderer: createWebGL2Renderer,
  // No folder to read beside a CAD part, and the shared renderer draws it.
  loadModel: (bytes, path, _folder, _renderer, signal) => loadCad(bytes, path, signal),
});
