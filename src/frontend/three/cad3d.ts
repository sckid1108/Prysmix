import * as THREE from 'three';
import { fileSize, readFileBytes } from '../../shared/bridge';
import { getExtension } from '../../shared/formats';
import { createModel3dViewer } from '../viewers/model3d';
import { type LoadProgress, ViewerError, type ViewerFactory } from '../viewers/types';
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

/** A file to read: what is sent to the worker, and who waits for its parts. */
interface Job {
  request: CadRequest;
  waiting: Waiting;
}

/**
 * Reads CAD files on one background worker, which `makeWorker` starts when the first file is
 * read and which is then kept, with OpenCascade in it, for every file after. The worker reads
 * one file at a time; the others wait here, their bytes still on this side. A file overtaken
 * while the worker reads it stops the worker, so a newer file never waits behind work nobody
 * wants and a late answer for it can't be taken for another file's; the next file starts a
 * fresh worker. A worker that fails is let go the same way.
 */
export class CadReader {
  private worker: Worker | null = null;
  /** The file the worker is reading, if any. */
  private current: Job | null = null;
  /** Files waiting for the worker, oldest first. */
  private queue: Job[] = [];
  private nextId = 1;

  constructor(private readonly makeWorker: () => Worker) {}

  /** The parts in `bytes`, read as the file type of `ext`. Rejects with ViewerError, or with `signal`'s reason. */
  read(bytes: Uint8Array, ext: string, signal: AbortSignal): Promise<CadPart[]> {
    const format = cadFormatOf(ext);
    if (!format) return Promise.reject(new ViewerError('unsupported'));
    if (signal.aborted) return Promise.reject(signal.reason as Error);
    const id = this.nextId;
    this.nextId += 1;
    return new Promise<CadPart[]>((resolve, reject) => {
      const job: Job = {
        request: { id, format, bytes },
        waiting: {
          resolve: (parts) => { settle(); resolve(parts); },
          reject: (err) => { settle(); reject(err); },
        },
      };
      const onAbort = (): void => {
        if (this.current === job) {
          // The worker is busy with a file nobody wants: stop it rather than wait for it.
          this.current = null;
          this.stopWorker();
        } else {
          this.queue = this.queue.filter((queued) => queued !== job);
        }
        reject(signal.reason as Error);
        this.next();
      };
      signal.addEventListener('abort', onAbort, { once: true });
      const settle = (): void => { signal.removeEventListener('abort', onAbort); };
      this.queue.push(job);
      this.next();
    });
  }

  /** Sends the oldest waiting file to the worker, if it's free. */
  private next(): void {
    if (this.current) return;
    const job = this.queue.shift();
    if (!job) return;
    const worker = this.start();
    this.current = job;
    const { bytes } = job.request;
    // The file's buffer moves to the worker rather than being copied, if the bytes are all of it.
    const whole = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength;
    worker.postMessage(job.request, whole ? [bytes.buffer] : []);
  }

  private start(): Worker {
    if (this.worker) return this.worker;
    const worker = this.makeWorker();
    worker.addEventListener('message', (event: MessageEvent<CadReply>) => {
      const reply = event.data;
      // An answer from a worker that was let go, or for a file no longer read, is stale.
      const job = this.current;
      if (this.worker !== worker || job?.request.id !== reply.id) return;
      this.current = null;
      if ('parts' in reply) {
        job.waiting.resolve(reply.parts);
      } else {
        job.waiting.reject(new ViewerError('damaged'));
        if (reply.restart) this.stopWorker();
      }
      this.next();
    });
    worker.addEventListener('error', () => {
      if (this.worker !== worker) return;
      const job = this.current;
      this.current = null;
      this.stopWorker();
      job?.waiting.reject(new ViewerError('damaged'));
      this.next();
    });
    this.worker = worker;
    return worker;
  }

  /** Lets the worker go; the next file starts a fresh one. */
  private stopWorker(): void {
    this.worker?.terminate();
    this.worker = null;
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
 * Seconds OpenCascade takes to read a megabyte of CAD file: the owner's 24.9 MB STEP file took
 * 63 s. It reports no progress of its own, so the loading percent is estimated from this.
 */
export const CAD_SECONDS_PER_MB = 2.5;
const BYTES_PER_MB = 1024 * 1024;
/** No percent for this long, so a quick file keeps the plain loading pill. */
export const SHOW_AFTER_MS = 1000;
/** How often the estimate is looked at again. */
const TICK_MS = 250;

/**
 * How far OpenCascade has probably got with a file of `byteLength` bytes after `elapsedMs`, as a
 * whole percent. It rises steadily to 90 by the time the file should take (at least 1 s), then
 * creeps on ever more slowly, never past 99.
 */
export function estimatedPercent(elapsedMs: number, byteLength: number): number {
  const expectedMs = Math.max(1000, (byteLength / BYTES_PER_MB) * CAD_SECONDS_PER_MB * 1000);
  const t = Math.max(0, elapsedMs);
  const percent = t <= expectedMs ? (90 * t) / expectedMs : 90 + 9 * (1 - Math.exp(-(t - expectedMs) / expectedMs));
  return Math.min(99, Math.floor(percent));
}

/**
 * Reports the estimate to `progress` each time its whole percent changes, from `SHOW_AFTER_MS` on,
 * until the returned stop is called or `signal` aborts.
 */
function startEstimate(byteLength: number, signal: AbortSignal, progress: LoadProgress): () => void {
  const start = Date.now();
  let last = -1;
  const timer = setInterval(() => {
    const elapsed = Date.now() - start;
    if (elapsed < SHOW_AFTER_MS) return;
    const percent = estimatedPercent(elapsed, byteLength);
    if (percent === last) return;
    last = percent;
    progress(percent);
  }, TICK_MS);
  const stop = (): void => {
    clearInterval(timer);
    signal.removeEventListener('abort', stop);
  };
  signal.addEventListener('abort', stop, { once: true });
  return stop;
}

/**
 * Loads a STEP, IGES or BREP file into a model the shared 3D view draws. The view frees its
 * geometry and materials when the user moves on. While the worker reads the file, `progress`
 * hears an estimate of how far it has got. Rejects with a ViewerError, or `signal`'s reason.
 */
export async function loadCad(
  bytes: Uint8Array,
  path: string,
  signal: AbortSignal,
  reader: CadReader = sessionReader,
  progress?: LoadProgress,
): Promise<LoadedModel> {
  // Taken before the read, which moves the bytes to the worker.
  const stopEstimate = progress ? startEstimate(bytes.byteLength, signal, progress) : undefined;
  let parts: CadPart[];
  try {
    parts = await reader.read(bytes, getExtension(path), signal);
  } finally {
    stopEstimate?.();
  }
  signal.throwIfAborted();
  return { root: partsToGroup(parts), clips: [], release: () => undefined };
}

/** The 3D CAD viewer: `.step`, `.stp`, `.iges`, `.igs`, `.brep` and `.brp` in the shared 3D view, with Fit, Snip and the same controls as a mesh. */
export const createCad3dViewer: ViewerFactory = (host) => createModel3dViewer(host, {
  readBytes: readFileBytes,
  fileSize,
  createRenderer: createWebGL2Renderer,
  // No folder to read beside a CAD part, and the shared renderer draws it.
  loadModel: (bytes, path, _folder, _renderer, signal, progress) => loadCad(bytes, path, signal, sessionReader, progress),
});
