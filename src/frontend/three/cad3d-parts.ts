import type { OcctColor, OcctImport, OcctMesh, OcctResult } from 'occt-import-js';

/** The file types OpenCascade reads, by the reader each takes. */
export type CadFormat = 'step' | 'iges' | 'brep';

const FORMAT_BY_EXTENSION: Readonly<Record<string, CadFormat>> = {
  step: 'step', stp: 'step', iges: 'iges', igs: 'iges', brep: 'brep', brp: 'brep',
};

/** The reader for a file extension, or null if OpenCascade doesn't read it. */
export const cadFormatOf = (ext: string): CadFormat | null => FORMAT_BY_EXTENSION[ext] ?? null;

/** A run of triangles, one face or several in a row that share a colour. */
export interface CadFaceRun {
  /** The first index into `CadPart.index` (three per triangle) and how many indices. */
  start: number;
  count: number;
  /** In linear RGB, as Three.js takes it, or null for the neutral grey. */
  color: OcctColor | null;
}

/** One mesh of a CAD part, in typed arrays that move to the page without a copy. */
export interface CadPart {
  positions: Float32Array;
  normals: Float32Array | null;
  index: Uint32Array;
  runs: CadFaceRun[];
  /** The B-rep's edges, as line segments: two points (six numbers) each. */
  edges: Float32Array;
}

/** What the page asks the worker: the file's bytes, read as `format`. */
export interface CadRequest {
  id: number;
  format: CadFormat;
  bytes: Uint8Array;
}

/**
 * What the worker answers: the parts, or that the file couldn't be read. `restart` says the reader
 * threw, which may leave OpenCascade's memory broken, so the page should start a fresh worker.
 */
export type CadReply = { id: number; parts: CadPart[] } | { id: number; failed: true; restart: boolean };

const sameColour = (a: OcctColor | null, b: OcctColor | null): boolean =>
  a === b || (a !== null && b !== null && a[0] === b[0] && a[1] === b[1] && a[2] === b[2]);

/** The mesh's faces as runs of one colour: each face's own, else the mesh's, else null (grey). */
function faceRuns(mesh: OcctMesh, triangles: number): CadFaceRun[] {
  const fallback = mesh.color ?? null;
  const faces = mesh.brep_faces?.length ? mesh.brep_faces : [{ first: 0, last: triangles - 1, color: null }];
  const runs: CadFaceRun[] = [];
  for (const face of faces) {
    const color = face.color ?? fallback;
    const start = face.first * 3;
    const count = (face.last - face.first + 1) * 3;
    const last = runs.at(-1);
    if (last && last.start + last.count === start && sameColour(last.color, color)) last.count += count;
    else runs.push({ start, count, color });
  }
  return runs;
}

/** Which B-rep face each triangle belongs to. */
function faceOfTriangle(mesh: OcctMesh, triangles: number): Uint32Array {
  const faceOf = new Uint32Array(triangles);
  mesh.brep_faces?.forEach((face, f) => { faceOf.fill(f, face.first, face.last + 1); });
  return faceOf;
}

/**
 * The B-rep's edges: where two faces meet, and the rim of an open face. OpenCascade meshes each
 * face on its own, so the vertices along an edge are repeated on both faces: they're matched by
 * position, to a millionth of the part's size. A triangle side that two triangles of one face
 * share is inside that face, and isn't drawn.
 */
export function brepEdges(positions: Float32Array, index: Uint32Array, faceOf: Uint32Array): Float32Array {
  let extent = 0;
  for (let i = 0; i < positions.length; i += 1) extent = Math.max(extent, Math.abs(positions[i] ?? 0));
  const step = extent * 1e-6 || 1e-9;
  const welded = new Map<string, number>();
  const corners: number[] = [];
  const idOf = new Uint32Array(positions.length / 3);
  for (let v = 0; v < idOf.length; v += 1) {
    const x = positions[v * 3] ?? 0;
    const y = positions[v * 3 + 1] ?? 0;
    const z = positions[v * 3 + 2] ?? 0;
    const key = `${Math.round(x / step)},${Math.round(y / step)},${Math.round(z / step)}`;
    let id = welded.get(key);
    if (id === undefined) {
      id = corners.length / 3;
      welded.set(key, id);
      corners.push(x, y, z);
    }
    idOf[v] = id;
  }

  const INSIDE = -1;
  const BETWEEN = -2;
  const count = corners.length / 3;
  /** Each triangle side, by its two corners: the face that has it, or INSIDE or BETWEEN once a second triangle has it too. */
  const sides = new Map<number, number>();
  for (let t = 0; t < faceOf.length; t += 1) {
    const face = faceOf[t] ?? 0;
    for (let k = 0; k < 3; k += 1) {
      const a = idOf[index[t * 3 + k] ?? 0] ?? 0;
      const b = idOf[index[t * 3 + ((k + 1) % 3)] ?? 0] ?? 0;
      if (a === b) continue;
      const key = Math.min(a, b) * count + Math.max(a, b);
      const seen = sides.get(key);
      if (seen === undefined) sides.set(key, face);
      else if (seen >= 0) sides.set(key, seen === face ? INSIDE : BETWEEN);
    }
  }

  const edges: number[] = [];
  for (const [key, state] of sides) {
    if (state === INSIDE) continue;
    const a = Math.floor(key / count);
    const b = key % count;
    edges.push(corners[a * 3] ?? 0, corners[a * 3 + 1] ?? 0, corners[a * 3 + 2] ?? 0, corners[b * 3] ?? 0, corners[b * 3 + 1] ?? 0, corners[b * 3 + 2] ?? 0);
  }
  return new Float32Array(edges);
}

/**
 * Turns OpenCascade's result into parts, with the buffers to transfer to the page. Frees the
 * result as it goes: each mesh's arrays are dropped once copied, and `result.meshes` is left
 * empty, so nothing of it outlives the call. Throws if the file gave no triangles.
 */
export function convertResult(result: OcctResult): { parts: CadPart[]; transfer: ArrayBuffer[] } {
  const meshes = result.meshes ?? [];
  const parts: CadPart[] = [];
  try {
    if (!result.success) throw new Error('OpenCascade could not read the file');
    for (let mesh = meshes.shift(); mesh; mesh = meshes.shift()) {
      const positions = new Float32Array(mesh.attributes.position.array);
      const normals = mesh.attributes.normal ? new Float32Array(mesh.attributes.normal.array) : null;
      const index = mesh.index ? new Uint32Array(mesh.index.array) : Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);
      mesh.attributes = { position: { array: [] } };
      delete mesh.index;
      const triangles = index.length / 3;
      if (triangles === 0) continue;
      parts.push({ positions, normals, index, runs: faceRuns(mesh, triangles), edges: brepEdges(positions, index, faceOfTriangle(mesh, triangles)) });
    }
  } finally {
    meshes.length = 0;
  }
  if (parts.length === 0) throw new Error('The file has no faces');
  const transfer = parts.flatMap((p) => [p.positions.buffer, p.index.buffer, p.edges.buffer, ...(p.normals ? [p.normals.buffer] : [])]);
  return { parts, transfer: transfer as ArrayBuffer[] };
}

function readWith(engine: OcctImport, format: CadFormat, bytes: Uint8Array): OcctResult {
  if (format === 'iges') return engine.ReadIgesFile(bytes, null);
  if (format === 'brep') return engine.ReadBrepFile(bytes, null);
  return engine.ReadStepFile(bytes, null);
}

/**
 * The worker's message handler. OpenCascade starts on the first request, once, and is kept for the
 * next: `start` runs again only if starting it failed. Each reply goes to `post` with the buffers to transfer.
 */
export function cadRequestHandler(start: () => Promise<OcctImport>, post: (reply: CadReply, transfer: ArrayBuffer[]) => void): (request: CadRequest) => Promise<void> {
  let engine: Promise<OcctImport> | null = null;
  return async ({ id, format, bytes }) => {
    let ready: OcctImport;
    try {
      engine ??= start();
      ready = await engine;
    } catch {
      engine = null;
      post({ id, failed: true, restart: false }, []);
      return;
    }
    let result: OcctResult;
    try {
      result = readWith(ready, format, bytes);
    } catch {
      post({ id, failed: true, restart: true }, []);
      return;
    }
    try {
      const { parts, transfer } = convertResult(result);
      post({ id, parts }, transfer);
    } catch {
      post({ id, failed: true, restart: false }, []);
    }
  };
}
