import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { OcctImport, OcctResult } from 'occt-import-js';
import * as THREE from 'three';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAD_SECONDS_PER_MB, CadReader, estimatedPercent, loadCad, partsToGroup, SHOW_AFTER_MS } from '../../src/frontend/three/cad3d';
import { type CadPart, type CadReply, type CadRequest, cadRequestHandler, convertResult } from '../../src/frontend/three/cad3d-parts';
import { disposeObject } from '../../src/frontend/three/dispose';
import { ViewerError } from '../../src/frontend/viewers/types';

const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(new URL(`../fixtures/cad3d/${name}`, import.meta.url)));
const never = new AbortController().signal;

/** OpenCascade itself, from node_modules, as the worker runs it. */
let occt: OcctImport;
beforeAll(async () => {
  const start = createRequire(import.meta.url)('occt-import-js') as () => Promise<OcctImport>;
  occt = await start();
}, 60_000);

/** The bracket's colours (tests/fixtures/cad3d/make_cad3d.mjs), in the linear RGB OpenCascade gives, to two places. */
const CLAY = '0.60,0.08,0.04';
const STEEL = '0.04,0.18,0.51';
const GOLD = '0.85,0.48,0.02';
const GREEN = '0.03,0.34,0.11';
const colourOf = (c: readonly number[] | null): string | null => c?.map((v) => v.toFixed(2)).join() ?? null;

/** The edge segments as sorted point pairs, rounded, so two lists compare whatever their order. */
function segments(edges: Float32Array): string[] {
  const out: string[] = [];
  for (let i = 0; i < edges.length; i += 6) {
    const a = [...edges.subarray(i, i + 3)].map((v) => v.toFixed(3)).join();
    const b = [...edges.subarray(i + 3, i + 6)].map((v) => v.toFixed(3)).join();
    out.push([a, b].sort().join(' '));
  }
  return out.sort();
}

describe('convertResult', () => {
  it('gives each face of a STEP part its own colour, and the 18 edges of the L-shaped solid', () => {
    const { parts } = convertResult(occt.ReadStepFile(fixture('bracket.step'), null));
    expect(parts).toHaveLength(1);
    const [part] = parts as [CadPart];
    expect(part.index.length).toBe(20 * 3);
    expect(part.runs.map((r) => colourOf(r.color))).toEqual([CLAY, STEEL, GOLD, STEEL]);
    // The runs cover every triangle once, in order.
    expect(part.runs.reduce((at, r) => (r.start === at ? at + r.count : NaN), 0)).toBe(part.index.length);
    // 6 round the foot, 6 round the top, 6 up the sides: none across a face's middle.
    expect(new Set(segments(part.edges)).size).toBe(18);
    expect(segments(part.edges)).toContain('0.000,0.000,0.000 40.000,0.000,0.000');
    expect(segments(part.edges)).not.toContain('0.000,0.000,0.000 40.000,10.000,0.000');
  });

  it('colours every face with the part colour when the file colours the whole solid', () => {
    const { parts } = convertResult(occt.ReadStepFile(fixture('bracket.stp'), null));
    expect(parts.flatMap((p) => p.runs.map((r) => colourOf(r.color)))).toEqual([GREEN]);
  });

  it('leaves faces with no colour in the file to the grey (null), and still finds every edge', () => {
    for (const [name, read] of [['bracket.brep', 'ReadBrepFile'], ['bracket.igs', 'ReadIgesFile']] as const) {
      const { parts } = convertResult(occt[read](fixture(name), null));
      expect(parts.flatMap((p) => p.runs.map((r) => r.color)), name).toEqual(parts.map(() => null));
      expect(new Set(parts.flatMap((p) => segments(p.edges))).size, name).toBe(18);
    }
  });

  it('reads an IGES file as a part per face, each in its colour', () => {
    const { parts } = convertResult(occt.ReadIgesFile(fixture('bracket.iges'), null));
    expect(parts).toHaveLength(8);
    expect(new Set(parts.map((p) => colourOf(p.runs[0]?.color ?? null)))).toEqual(new Set([CLAY, STEEL, GOLD]));
  });

  it("frees OpenCascade's result once converted, and hands over every buffer it made", () => {
    const result = occt.ReadStepFile(fixture('bracket.step'), null);
    const mesh = result.meshes?.[0];
    const { parts, transfer } = convertResult(result);
    expect(result.meshes).toEqual([]);
    expect(mesh?.attributes.position.array).toEqual([]);
    expect(mesh?.index).toBeUndefined();
    const [part] = parts as [CadPart];
    expect(transfer).toEqual(expect.arrayContaining([part.positions.buffer, part.index.buffer, part.edges.buffer]));
    expect(transfer).toHaveLength(part.normals ? 4 : 3);
  });

  it('throws for a damaged file, which OpenCascade gives no meshes for', () => {
    const result = occt.ReadStepFile(fixture('damaged.step'), null);
    expect(result.success).toBe(false);
    expect(() => convertResult(result)).toThrow();
  });

  it('throws for a file that reads but has no faces, and still frees what it was given', () => {
    const result: OcctResult = { success: true, meshes: [{ attributes: { position: { array: [] } }, index: { array: [] } }] };
    expect(() => convertResult(result)).toThrow();
    expect(result.meshes).toEqual([]);
  });
});

describe("the worker's request handler", () => {
  const request = (id: number): CadRequest => ({ id, format: 'step', bytes: fixture('bracket.step') });

  it('starts OpenCascade on the first request only, and keeps it for the next', async () => {
    const start = vi.fn(() => Promise.resolve(occt));
    const post = vi.fn();
    const handle = cadRequestHandler(start, post);
    expect(start).not.toHaveBeenCalled();
    await handle(request(1));
    await handle(request(2));
    expect(start).toHaveBeenCalledTimes(1);
    expect(post.mock.calls.map(([reply]) => 'parts' in (reply as CadReply))).toEqual([true, true]);
  });

  it('transfers the parts\' buffers with the reply', async () => {
    const post = vi.fn();
    await cadRequestHandler(() => Promise.resolve(occt), post)(request(7));
    const [reply, transfer] = post.mock.calls[0] as [CadReply, ArrayBuffer[]];
    if (!('parts' in reply)) throw new Error('No parts');
    expect(reply.id).toBe(7);
    expect(transfer).toContain(reply.parts[0]?.positions.buffer);
  });

  it('tries starting OpenCascade again on the next request if it failed to start', async () => {
    const start = vi.fn().mockRejectedValueOnce(new Error('no WASM')).mockResolvedValue(occt);
    const post = vi.fn();
    const handle = cadRequestHandler(start, post);
    await handle(request(1));
    await handle(request(2));
    expect(start).toHaveBeenCalledTimes(2);
    expect(post.mock.calls.map(([reply]) => reply as CadReply)).toEqual([
      { id: 1, failed: true, restart: false },
      expect.objectContaining({ id: 2, parts: expect.any(Array) as unknown }),
    ]);
  });

  it('answers a damaged file with a failure, keeping the worker', async () => {
    const post = vi.fn();
    await cadRequestHandler(() => Promise.resolve(occt), post)({ id: 3, format: 'step', bytes: fixture('damaged.step') });
    expect(post).toHaveBeenCalledWith({ id: 3, failed: true, restart: false }, []);
  });

  it('asks for a fresh worker when OpenCascade throws, which can leave its memory broken', async () => {
    const post = vi.fn();
    const broken = { ...occt, ReadStepFile: () => { throw new Error('abort()'); } };
    await cadRequestHandler(() => Promise.resolve(broken), post)(request(4));
    expect(post).toHaveBeenCalledWith({ id: 4, failed: true, restart: true }, []);
  });
});

/** A worker that records what it's sent and answers when the test says. */
class FakeWorker extends EventTarget {
  readonly sent: { request: CadRequest; transfer: Transferable[] }[] = [];
  readonly terminate = vi.fn();
  postMessage(request: CadRequest, transfer: Transferable[]): void {
    this.sent.push({ request, transfer });
  }
  reply(data: CadReply): void {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }
}

const PART: CadPart = {
  positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
  normals: null,
  index: new Uint32Array([0, 1, 2]),
  runs: [{ start: 0, count: 3, color: [1, 0, 0] }],
  edges: new Float32Array([0, 0, 0, 1, 0, 0]),
};

describe('CadReader', () => {
  function reader(): { cad: CadReader; workers: FakeWorker[]; make: () => Worker } {
    const workers: FakeWorker[] = [];
    const make = vi.fn(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    return { cad: new CadReader(make), workers, make };
  }

  it('starts no worker until the first CAD file is read', () => {
    const { make } = reader();
    expect(make).not.toHaveBeenCalled();
  });

  it('starts one worker on the first read and keeps it for the next', async () => {
    const { cad, workers, make } = reader();
    const first = cad.read(new Uint8Array(4), 'step', never);
    expect(make).toHaveBeenCalledTimes(1);
    workers[0]?.reply({ id: 1, parts: [PART] });
    await expect(first).resolves.toEqual([PART]);
    const second = cad.read(new Uint8Array(4), 'igs', never);
    workers[0]?.reply({ id: 2, parts: [PART] });
    await expect(second).resolves.toEqual([PART]);
    expect(make).toHaveBeenCalledTimes(1);
    expect(workers[0]?.sent.map((s) => s.request.format)).toEqual(['step', 'iges']);
  });

  it("moves the file's buffer to the worker when the bytes are all of it, and copies a slice", () => {
    const { cad, workers } = reader();
    const whole = new Uint8Array(8);
    void cad.read(whole, 'brp', never).catch(() => undefined);
    void cad.read(new Uint8Array(new ArrayBuffer(16), 4, 8), 'brep', never).catch(() => undefined);
    // One file at a time: the second is sent once the first is answered.
    expect(workers[0]?.sent).toHaveLength(1);
    workers[0]?.reply({ id: 1, parts: [] });
    expect(workers[0]?.sent.map((s) => s.transfer)).toEqual([[whole.buffer], []]);
  });

  it('gives the damaged card when the worker fails a file, and keeps the worker', async () => {
    const { cad, workers, make } = reader();
    const read = cad.read(new Uint8Array(4), 'step', never);
    workers[0]?.reply({ id: 1, failed: true, restart: false });
    await expect(read).rejects.toEqual(new ViewerError('damaged'));
    expect(workers[0]?.terminate).not.toHaveBeenCalled();
    void cad.read(new Uint8Array(4), 'step', never);
    expect(make).toHaveBeenCalledTimes(1);
  });

  it('lets a worker go when it asks for a restart or errors, and starts a fresh one for the next file', async () => {
    const { cad, workers, make } = reader();
    const read = cad.read(new Uint8Array(4), 'step', never);
    workers[0]?.reply({ id: 1, failed: true, restart: true });
    await expect(read).rejects.toEqual(new ViewerError('damaged'));
    expect(workers[0]?.terminate).toHaveBeenCalled();

    const waiting = cad.read(new Uint8Array(4), 'step', never);
    expect(make).toHaveBeenCalledTimes(2);
    workers[1]?.dispatchEvent(new Event('error'));
    await expect(waiting).rejects.toEqual(new ViewerError('damaged'));
    expect(workers[1]?.terminate).toHaveBeenCalled();
  });

  it('drops a file overtaken by a newer one, stopping the worker busy with it, and ignores its late answer', async () => {
    const { cad, workers } = reader();
    const controller = new AbortController();
    const read = cad.read(new Uint8Array(4), 'step', controller.signal);
    controller.abort(new Error('Overtaken'));
    await expect(read).rejects.toThrow('Overtaken');
    expect(workers[0]?.terminate).toHaveBeenCalled();
    expect(() => { workers[0]?.reply({ id: 1, parts: [PART] }); }).not.toThrow();
  });

  it("reads the newer file once on a fresh worker, never failing it with the abandoned one's late restart", async () => {
    const { cad, workers, make } = reader();
    const controller = new AbortController();
    const a = cad.read(new Uint8Array(4), 'step', controller.signal);
    controller.abort(new Error('Overtaken'));
    await expect(a).rejects.toThrow('Overtaken');
    const b = cad.read(new Uint8Array(4), 'step', never);
    expect(make).toHaveBeenCalledTimes(2);
    // A's worker answers late, asking for a restart: B is on another worker and doesn't hear it.
    workers[0]?.reply({ id: 1, failed: true, restart: true });
    workers[1]?.reply({ id: 2, parts: [PART] });
    await expect(b).resolves.toEqual([PART]);
    expect(workers[1]?.sent).toHaveLength(1);
  });

  it('drops a waiting file overtaken before the worker reaches it, without sending it', async () => {
    const { cad, workers } = reader();
    const first = cad.read(new Uint8Array(4), 'step', never);
    const controller = new AbortController();
    const second = cad.read(new Uint8Array(4), 'step', controller.signal);
    const third = cad.read(new Uint8Array(4), 'igs', never);
    controller.abort(new Error('Overtaken'));
    await expect(second).rejects.toThrow('Overtaken');
    expect(workers[0]?.terminate).not.toHaveBeenCalled();
    workers[0]?.reply({ id: 1, parts: [PART] });
    await expect(first).resolves.toEqual([PART]);
    workers[0]?.reply({ id: 3, parts: [] });
    await expect(third).resolves.toEqual([]);
    expect(workers[0]?.sent.map((s) => s.request.id)).toEqual([1, 3]);
  });

  it("still fails the newer file with its own real error", async () => {
    const { cad, workers } = reader();
    const b = cad.read(new Uint8Array(4), 'step', never);
    workers[0]?.reply({ id: 1, failed: true, restart: false });
    await expect(b).rejects.toEqual(new ViewerError('damaged'));
  });

  it('says a file type OpenCascade does not read is not supported, without starting the worker', async () => {
    const { cad, make } = reader();
    await expect(cad.read(new Uint8Array(4), 'glb', never)).rejects.toEqual(new ViewerError('unsupported'));
    expect(make).not.toHaveBeenCalled();
  });
});

describe('partsToGroup and loadCad', () => {
  it('draws each face run in its colour, grey where the file gives none, with the edges in ink over them', () => {
    const grey: CadPart = { ...PART, runs: [{ start: 0, count: 3, color: null }] };
    const group = partsToGroup([PART, grey]);
    const meshes = group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
    const lines = group.children.filter((c): c is THREE.LineSegments => c instanceof THREE.LineSegments);
    expect(meshes).toHaveLength(2);
    expect(lines).toHaveLength(2);
    const colours = meshes.map((m) => ((m.material as THREE.MeshStandardMaterial[])[0]?.color.getHexString()));
    expect(colours).toEqual(['ff0000', new THREE.Color(0x9aa5ab).getHexString()]);
    expect(meshes[0]?.geometry.groups).toEqual([{ start: 0, count: 3, materialIndex: 0 }]);
    expect((meshes[0]?.material as THREE.MeshStandardMaterial[])[0]?.polygonOffset).toBe(true);
    expect((lines[0]?.material as THREE.LineBasicMaterial).color.getHexString()).toBe('202c30');
    expect(lines[0]?.geometry.getAttribute('position').count).toBe(2);
  });

  it('frees every geometry and material when the view lets the part go', () => {
    const group = partsToGroup([PART, PART]);
    const freed = vi.fn();
    group.traverse((node) => {
      if (!(node instanceof THREE.Mesh || node instanceof THREE.LineSegments)) return;
      (node.geometry as THREE.BufferGeometry).addEventListener('dispose', freed);
      for (const material of [node.material as THREE.Material | THREE.Material[]].flat()) material.addEventListener('dispose', freed);
    });
    disposeObject(group);
    // Four geometries; the two meshes share one face material, and the edges one line material.
    expect(freed).toHaveBeenCalledTimes(4 + 2 * 1 + 2 * 1);
  });

  it('builds nothing for a part overtaken while the worker read it', async () => {
    const controller = new AbortController();
    const cad = { read: vi.fn(() => { controller.abort(new Error('Overtaken')); return Promise.resolve([PART]); }) } as unknown as CadReader;
    await expect(loadCad(new Uint8Array(4), 'C:\\Parts\\bracket.step', controller.signal, cad)).rejects.toThrow('Overtaken');
  });

  it('loads a part from its file extension into a model for the shared view', async () => {
    const read = vi.fn(() => Promise.resolve([PART]));
    const model = await loadCad(new Uint8Array(4), 'C:\\Parts\\Bracket.STP', never, { read } as unknown as CadReader);
    expect(read).toHaveBeenCalledWith(expect.any(Uint8Array), 'stp', never);
    expect(model.root.children).toHaveLength(2);
    expect(model.clips).toEqual([]);
  });
});

const MB = 1024 * 1024;

describe('estimatedPercent', () => {
  // 10 MB at 2.5 s a megabyte: the file should take 25 s.
  const T = 10 * CAD_SECONDS_PER_MB * 1000;

  it('rises steadily to 90 by the time the file should take, then creeps on, never past 99', () => {
    expect(estimatedPercent(0, 10 * MB)).toBe(0);
    expect(estimatedPercent(T / 2, 10 * MB)).toBe(45);
    expect(estimatedPercent(T, 10 * MB)).toBe(90);
    expect(estimatedPercent(2 * T, 10 * MB)).toBe(95);
    expect(estimatedPercent(10 * T, 10 * MB)).toBe(98);
    expect(estimatedPercent(1000 * T, 10 * MB)).toBeLessThanOrEqual(99);
  });

  it('never goes down', () => {
    let last = 0;
    for (let t = 0; t <= 20 * T; t += 97) {
      const percent = estimatedPercent(t, 10 * MB);
      expect(percent).toBeGreaterThanOrEqual(last);
      last = percent;
    }
  });

  it('gives a tiny file at least a second', () => {
    expect(estimatedPercent(500, 10)).toBe(45);
    expect(estimatedPercent(1000, 10)).toBe(90);
  });
});

describe('loadCad progress', () => {
  /** A reader whose read settles when the test says. */
  function heldReader(): { reader: CadReader; finish: (parts: CadPart[]) => void; fail: (err: Error) => void } {
    let finish: (parts: CadPart[]) => void = () => undefined;
    let fail: (err: Error) => void = () => undefined;
    const read = (): Promise<CadPart[]> => new Promise((resolve, reject) => { finish = resolve; fail = reject; });
    return { reader: { read } as unknown as CadReader, finish: (parts) => { finish(parts); }, fail: (err) => { fail(err); } };
  }

  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('reports nothing in the first second, then the rising estimate, and stops once the parts arrive', async () => {
    const { reader, finish } = heldReader();
    const progress = vi.fn();
    // 4 MB should take 10 s: 9% a second.
    const loading = loadCad(new Uint8Array(4 * MB), 'C:\\Parts\\big.step', never, reader, progress);
    await vi.advanceTimersByTimeAsync(SHOW_AFTER_MS - 1);
    expect(progress).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(progress.mock.calls).toEqual([[9]]);
    await vi.advanceTimersByTimeAsync(1000);
    // A tick every 250 ms, each 2.25% on.
    expect(progress.mock.calls.map(([p]) => p as number)).toEqual([9, 11, 13, 15, 18]);
    finish([PART]);
    await loading;
    progress.mockClear();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(progress).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reports each whole percent once, however many ticks it lasts', async () => {
    const { reader } = heldReader();
    const progress = vi.fn();
    // 20 MB should take 50 s: from 1 s to 2 s the five ticks read 1.8, 2.25, 2.7, 3.15 and 3.6.
    const controller = new AbortController();
    void loadCad(new Uint8Array(20 * MB), 'C:\\Parts\\huge.step', controller.signal, reader, progress);
    await vi.advanceTimersByTimeAsync(2000);
    expect(progress.mock.calls.map(([p]) => p as number)).toEqual([1, 2, 3]);
    controller.abort();
  });

  it('stops when reading fails', async () => {
    const { reader, fail } = heldReader();
    const progress = vi.fn();
    const loading = loadCad(new Uint8Array(4 * MB), 'C:\\Parts\\big.step', never, reader, progress);
    await vi.advanceTimersByTimeAsync(1500);
    expect(progress).toHaveBeenCalled();
    fail(new ViewerError('damaged'));
    await expect(loading).rejects.toEqual(new ViewerError('damaged'));
    progress.mockClear();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(progress).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops when the file is overtaken, even before the read gives up', async () => {
    // This reader never settles: only the signal stops the estimate.
    const { reader } = heldReader();
    const controller = new AbortController();
    const progress = vi.fn();
    void loadCad(new Uint8Array(4 * MB), 'C:\\Parts\\big.step', controller.signal, reader, progress);
    await vi.advanceTimersByTimeAsync(1500);
    expect(progress).toHaveBeenCalled();
    controller.abort(new Error('Overtaken'));
    progress.mockClear();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(progress).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
