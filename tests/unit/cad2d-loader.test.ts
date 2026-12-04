import { readFileSync } from 'node:fs';
import { LibreDwg } from '@mlightcad/libredwg-web';
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { load2DCADFromBuffer } from '../../src/frontend/cad2d/loader';
import { ViewerError } from '../../src/frontend/viewers/types';

const fixture = (name: string): Uint8Array => readFileSync(new URL(`../fixtures/cad2d/${name}`, import.meta.url));

type Drawable = THREE.Line | THREE.Mesh | THREE.Points;

function asDrawable(obj: THREE.Object3D): Drawable {
  if (obj instanceof THREE.Line || obj instanceof THREE.Mesh || obj instanceof THREE.Points) return obj;
  throw new Error(`${obj.type} isn't drawable`);
}

const positionsOf = (obj: THREE.Object3D): THREE.BufferAttribute =>
  asDrawable(obj).geometry.getAttribute('position') as THREE.BufferAttribute;

/** An object's geometry vertices in drawing coordinates, after every INSERT transform above it. */
function worldPoints(obj: THREE.Object3D): [number, number, number][] {
  obj.updateWorldMatrix(true, false);
  const position = positionsOf(obj);
  const out: [number, number, number][] = [];
  for (let i = 0; i < position.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(obj.matrixWorld);
    out.push([round(v.x), round(v.y), round(v.z)]);
  }
  return out;
}

const round = (n: number): number => Math.round(n * 1e6) / 1e6 + 0;

function colorOf(obj: THREE.Object3D): number {
  const material = asDrawable(obj).material;
  if (Array.isArray(material) || !('color' in material) || !(material.color instanceof THREE.Color)) {
    throw new Error('no single coloured material');
  }
  return material.color.getHex();
}

/** Every drawable (line, mesh or points) under `root`. */
function drawables(root: THREE.Object3D): Drawable[] {
  const out: Drawable[] = [];
  root.traverse((node) => {
    if (node instanceof THREE.Line || node instanceof THREE.Mesh || node instanceof THREE.Points) out.push(node);
  });
  return out;
}

function child(root: THREE.Object3D, layer: string, index: number): THREE.Object3D {
  const found = root.getObjectByName(layer)?.children[index];
  if (!found) throw new Error(`no child ${String(index)} on layer ${layer}`);
  return found;
}

describe('load2DCADFromBuffer on the DXF fixture', () => {
  let root: THREE.Group;
  beforeAll(async () => {
    root = await load2DCADFromBuffer(fixture('entities.dxf'), 'C:\\drawings\\entities.dxf');
  });

  it('groups model space by layer, skipping the XLINE and leaving out paper space', () => {
    expect(root.name).toBe('CAD2DRoot');
    expect(root.children.map((group) => [group.name, group.children.length])).toEqual([
      ['Walls', 8],
      ['Doors', 2],
      ['Notes', 3],
      ['Title', 1],
      // The LOOPA insert. The XLINE beside it draws nothing.
      ['0', 1],
    ]);
    const all = drawables(root).flatMap(worldPoints);
    expect(all.some(([x]) => x >= 500)).toBe(false);
  });

  it('draws a LINE in its layer\'s colour when it is by layer, and a CIRCLE in its own', () => {
    const line = child(root, 'Walls', 0);
    expect(line).toBeInstanceOf(THREE.Line);
    expect(worldPoints(line)).toEqual([[0, 0, 0], [10, 5, 0]]);
    expect(colorOf(line)).toBe(0xff0000);

    const circle = child(root, 'Walls', 1);
    expect(circle).toBeInstanceOf(THREE.LineLoop);
    for (const [x, y] of worldPoints(circle)) expect(Math.hypot(x - 1, y - 2)).toBeCloseTo(4);
    expect(colorOf(circle)).toBe(0x00ff00);
  });

  it('draws an ARC anticlockwise from its start angle to its end angle', () => {
    const pts = worldPoints(child(root, 'Walls', 2));
    expect(pts[0]).toEqual([22, 0, 0]);
    expect(pts.at(-1)).toEqual([20, 2, 0]);
    for (const [x, y] of pts) {
      expect(Math.hypot(x - 20, y)).toBeCloseTo(2);
      expect(x).toBeGreaterThanOrEqual(20);
      expect(y).toBeGreaterThanOrEqual(0);
    }
  });

  it('follows a POLYLINE\'s bulge as a half circle and closes it', () => {
    const pts = worldPoints(child(root, 'Walls', 3));
    const arc = pts.filter(([x, y]) => y < 0 || (y === 0 && x > 0 && x < 2));
    expect(arc.length).toBeGreaterThan(2);
    for (const [x, y] of arc) expect(Math.hypot(x - 1, y)).toBeCloseTo(1);
    expect(Math.min(...pts.map(([, y]) => y))).toBeCloseTo(-1);
    expect(pts).toContainEqual([2, 2, 0]);
    expect(pts[0]).toEqual([0, 0, 0]);
    expect(pts.at(-1)).toEqual([0, 0, 0]);
  });

  it('follows an LWPOLYLINE\'s bulge of 0.5 and leaves it open, in its layer\'s colour', () => {
    const lw = child(root, 'Doors', 0);
    const pts = worldPoints(lw);
    // Bulge 0.5 over a chord of 4: sagitta 1, radius 2.5, centre (32, 1.5).
    const arc = pts.filter(([x, y]) => y < 0 || (y === 0 && x < 34));
    expect(arc.length).toBeGreaterThan(2);
    for (const [x, y] of arc) expect(Math.hypot(x - 32, y - 1.5)).toBeCloseTo(2.5);
    expect(Math.min(...pts.map(([, y]) => y))).toBeCloseTo(-1);
    expect(pts[0]).toEqual([30, 0, 0]);
    expect(pts.at(-1)).toEqual([34, 4, 0]);
    expect(colorOf(lw)).toBe(0x00ff00);
  });

  it('draws an ELLIPSE on its axes', () => {
    const pts = worldPoints(child(root, 'Walls', 4));
    for (const [x, y] of pts) expect(((x - 40) / 4) ** 2 + (y / 2) ** 2).toBeCloseTo(1);
    expect(Math.max(...pts.map(([x]) => x))).toBeCloseTo(44);
    expect(Math.max(...pts.map(([, y]) => y))).toBeCloseTo(2);
  });

  it('evaluates a SPLINE from its knots, not through its control points', () => {
    const pts = worldPoints(child(root, 'Walls', 5));
    expect(pts[0]).toEqual([50, 0, 0]);
    expect(pts.at(-1)).toEqual([54, 0, 0]);
    // A clamped cubic with one span is a Bezier: B(0.5) = (52, 1.5), and it never reaches y = 2.
    const mid = pts[(pts.length - 1) / 2];
    expect(mid?.[0]).toBeCloseTo(52);
    expect(mid?.[1]).toBeCloseTo(1.5);
    expect(Math.max(...pts.map(([, y]) => y))).toBeCloseTo(1.5);
  });

  it('fills a SOLID in AutoCAD\'s corner order, not as a bow tie', () => {
    const solid = child(root, 'Walls', 6);
    expect(solid).toBeInstanceOf(THREE.Mesh);
    const pts = worldPoints(solid).map(([x, y]) => new THREE.Vector2(x, y));
    const index = Array.from(asDrawable(solid).geometry.getIndex()?.array ?? []);
    expect(index).toHaveLength(6);
    let area = 0;
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => pts[index[i + k] ?? -1] ?? new THREE.Vector2(NaN, NaN));
      if (!a || !b || !c) throw new Error('bad triangle');
      area += Math.abs(b.clone().sub(a).cross(c.clone().sub(a))) / 2;
    }
    // The unit square (60, 0)-(61, 1), with the two triangles not overlapping.
    expect(area).toBeCloseTo(1);
  });

  it('draws a 3DFACE\'s visible edges only', () => {
    const face = child(root, 'Walls', 7);
    expect(face).toBeInstanceOf(THREE.LineSegments);
    // Flag 4 hides edge 3, from (71, 1) to (70, 1).
    expect(worldPoints(face)).toEqual([
      [70, 0, 0], [71, 0, 0],
      [71, 0, 0], [71, 1, 0],
      [70, 1, 0], [70, 0, 0],
    ]);
  });

  it('draws a POINT', () => {
    const point = child(root, 'Notes', 0);
    expect(point).toBeInstanceOf(THREE.Points);
    expect(worldPoints(point)).toEqual([[7, 8, 0]]);
    expect(colorOf(point)).toBe(0x0000ff);
  });

  it('labels TEXT and MTEXT, without their control and format codes', () => {
    const text = child(root, 'Notes', 1);
    expect(text.userData).toMatchObject({ isCadText: true, text: 'Hello °', colorHex: '#0000ff', layer: 'Notes' });
    expect(text.position.toArray()).toEqual([1, 1, 0]);
    expect(text.rotation.z).toBeCloseTo(Math.PI / 6);
    // Left-baseline: the label's box starts at the insertion point and rises from it.
    const textBox = new THREE.Box3().setFromBufferAttribute(positionsOf(text));
    expect(textBox.min.x).toBeCloseTo(0);
    expect(textBox.min.y).toBeCloseTo(0);

    const mtext = child(root, 'Notes', 2);
    expect(mtext.userData).toMatchObject({ isCadText: true, text: 'Multi\nline' });
    expect(mtext.position.toArray()).toEqual([1, 20, 0]);
    // Attachment point 1 is top left: the box hangs below and to the right of the point.
    const box = new THREE.Box3().setFromBufferAttribute(positionsOf(mtext));
    expect(box.min.x).toBeCloseTo(0);
    expect(box.max.y).toBeCloseTo(0);
    expect(box.min.y).toBeLessThan(-2);
  });

  it('places nested INSERTs through each block\'s base point, scale, rotation and position', () => {
    const doors = child(root, 'Doors', 1);
    const inners = drawables(doors).filter((node) => node instanceof THREE.Line);
    expect(inners).toHaveLength(1);
    const [inner] = inners;
    if (!inner) throw new Error('no INNER line');
    // INNER's (1,1)-(2,1) less its base point is (0,0)-(1,0); at (3,0) in OUTER, (3,0)-(4,0);
    // scaled 2 by 3, (6,0)-(8,0); turned 90°, (0,6)-(0,8); placed at (10,0), (10,6)-(10,8).
    expect(worldPoints(inner)).toEqual([[10, 6, 0], [10, 8, 0]]);
    // Layer 0 inside a block takes the INSERT's layer, and BYBLOCK twice over takes OUTER's magenta.
    expect(inner.userData.layer).toBe('Doors');
    expect(colorOf(inner)).toBe(0xff00ff);
  });

  it('labels an INSERT\'s ATTRIB where it stands, and not its block\'s ATTDEF', () => {
    const labels = drawables(child(root, 'Doors', 1)).filter((node) => (node.userData as { isCadText?: boolean }).isCadText);
    expect(labels.map((label) => (label.userData as { text: string }).text)).toEqual(['Value1']);
    const attrib = labels[0] as THREE.Object3D;
    attrib.updateWorldMatrix(true, false);
    expect(new THREE.Vector3().setFromMatrixPosition(attrib.matrixWorld).toArray()).toEqual([10, 0, 0]);
    expect((attrib.userData as { colorHex: string }).colorHex).toBe('#00ff00');
  });

  it('stops an INSERT cycle after drawing each block once', () => {
    const loop = child(root, '0', 0);
    expect(drawables(loop).map(worldPoints)).toEqual([
      [[0, -10, 0], [0, -9, 0]],
      [[1, -10, 0], [1, -8, 0]],
    ]);
  });
});

/** A binary DXF (tests/fixtures/README.md): the same drawing as entities.dxf, so it must come out the same. */
describe('load2DCADFromBuffer on the binary DXF fixture', () => {
  const summary = (root: THREE.Object3D): unknown =>
    root.children.map((group) => [group.name, drawables(group).map((node) => [node.type, (node.userData as { layer?: string }).layer, worldPoints(node)])]);

  it('starts with the binary DXF sentinel', () => {
    expect(new TextDecoder('latin1').decode(fixture('entities-binary.dxf').subarray(0, 18))).toBe('AutoCAD Binary DXF');
    expect(fixture('entities-binary.dxf').byteLength).toBeLessThan(2 * 1024 * 1024);
  });

  it('draws the same layers, entities and colours as the ASCII DXF it was made from', async () => {
    const ascii = await load2DCADFromBuffer(fixture('entities.dxf'), 'entities.dxf');
    const binary = await load2DCADFromBuffer(fixture('entities-binary.dxf'), 'C:\\drawings\\entities-binary.dxf');
    expect(drawables(binary).length).toBeGreaterThan(15);
    expect(summary(binary)).toEqual(summary(ascii));
    expect(drawables(binary).map(colorOfOrNull)).toEqual(drawables(ascii).map(colorOfOrNull));
    expect(binary.getObjectByName('Title')?.children[0]?.userData).toMatchObject({ text: 'TITLE', layer: 'Title' });
  });
});

const colorOfOrNull = (obj: THREE.Object3D): number | null => {
  const material = (obj as Drawable).material;
  return !Array.isArray(material) && 'color' in material && material.color instanceof THREE.Color ? material.color.getHex() : null;
};

const labelText = (node: THREE.Object3D): string | undefined => (node.userData as { text?: string }).text;

/** The label from entities.ts with the real recolorText, which needs a canvas to paint on. */
describe('a label\'s recolorText', () => {
  const fills: string[] = [];

  /** A canvas whose 2D context records the fill colour each fillText was drawn in. */
  function stubCanvas(): void {
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({
          font: '',
          fillStyle: '',
          measureText: () => ({ width: 100 }),
          fillText(this: { fillStyle: string }) { fills.push(this.fillStyle); },
        }),
      }),
    });
  }

  it('paints the text again in the new colour and frees the old texture', async () => {
    fills.length = 0;
    stubCanvas();
    const root = await load2DCADFromBuffer(fixture('entities.dxf'), 'entities.dxf');
    const label = root.getObjectByName('Title')?.children[0];
    if (!(label instanceof THREE.Mesh)) throw new Error('No Title label');
    const data = label.userData as { colorHex: string; recolorText: (hex: string) => void };
    const material = label.material as THREE.MeshBasicMaterial;
    const first = material.map;
    if (!first) throw new Error('The label wasn\'t painted');
    expect(data.colorHex).toBe('#ffffff');
    // Every label was painted once on load; count only what recolorText paints.
    fills.length = 0;
    const disposed = vi.spyOn(first, 'dispose');
    const version = material.version;

    data.recolorText('#000000');

    expect(data.colorHex).toBe('#000000');
    expect(fills).toEqual(['#000000']);
    expect(disposed).toHaveBeenCalledTimes(1);
    expect(material.map).toBeInstanceOf(THREE.CanvasTexture);
    expect(material.map).not.toBe(first);
    expect(material.version).toBeGreaterThan(version);
  });

  it('leaves the label as it was when there is no canvas to paint on', async () => {
    const root = await load2DCADFromBuffer(fixture('entities.dxf'), 'entities.dxf');
    const label = root.getObjectByName('Title')?.children[0];
    if (!(label instanceof THREE.Mesh)) throw new Error('No Title label');
    const data = label.userData as { colorHex: string; recolorText: (hex: string) => void };
    data.recolorText('#000000');
    expect(data.colorHex).toBe('#ffffff');
    expect((label.material as THREE.MeshBasicMaterial).map).toBeNull();
  });
});

/** example_2000.dwg, from LibreDWG's test data (tests/fixtures/README.md): an AutoCAD 2000 (AC1015) drawing. */
describe('load2DCADFromBuffer on the DWG fixture', () => {
  let root: THREE.Group;
  beforeAll(async () => {
    root = await load2DCADFromBuffer(fixture('example_2000.dwg'), '/home/me/example_2000.dwg');
  });

  it('draws model space by layer, skipping the 21 entities of types Prysmix doesn\'t draw', () => {
    // Model space holds 64 entities. XLINE, RAY, HATCH, 2 WIPEOUTs, 3DSOLID, 9 DIMENSIONs, TOLERANCE,
    // ACAD_TABLE, MULTILEADER, MLINE and 2 ATTDEFs are skipped; the two paper space VIEWPORTs aren't
    // model space; and no entity is on Defpoints or ADSK_SYSTEM_LIGHTS.
    expect(root.children.map((group) => [group.name, group.children.length])).toEqual([
      ['Tavolo 3', 35],
      ['Tavolo 2', 6],
      ['0', 2],
    ]);
  });

  it('draws LINEs where the file puts them, in their layers\' colours', () => {
    const lines = drawables(root).filter((node) => node.type === 'Line');
    const first = lines.find((line) => worldPoints(line)[0]?.[0] === 370.858612);
    if (!first) throw new Error('no line from (370.86, 730.63)');
    const [start, end] = worldPoints(first);
    expect(start?.[1]).toBeCloseTo(730.63, 2);
    expect(end?.[0]).toBeCloseTo(450.04, 2);
    expect(end?.[1]).toBeCloseTo(619.22, 2);
    // Both layers are by layer: Tavolo 3 is colour 4 (cyan), Tavolo 2 colour 2 (yellow).
    expect(colorOf(first)).toBe(0x00ffff);
    for (const line of root.getObjectByName('Tavolo 2')?.children ?? []) expect(colorOf(line)).toBe(0xffff00);
  });

  it('draws an LWPOLYLINE through each of its vertices', () => {
    const polyline = root.getObjectByName('Tavolo 2')?.children.find((node) => worldPoints(node)[0]?.[0] === 571.681274);
    if (!polyline) throw new Error('no LWPOLYLINE from (571.68, 1289.73)');
    const pts = worldPoints(polyline).map(([x, y]) => [Math.round(x), Math.round(y)]);
    expect(pts).toEqual([[572, 1290], [950, 1017], [797, 942], [600, 989], [478, 1142], [919, 1130], [572, 1290]]);
  });

  it('places each CIRKLO_PUNKTOJ INSERT at its insertion point', () => {
    const inserts = root.getObjectByName('Tavolo 3')?.children.filter((node) => node instanceof THREE.Group) ?? [];
    const grid = inserts.filter((insert) => insert.position.x > 8000);
    expect(grid).toHaveLength(8);
    // Each is a circle and 12 points, and two inserts 201.63 apart draw the same block 201.63 apart.
    const [a, b] = grid;
    if (!a || !b) throw new Error('no grid inserts');
    expect(drawables(a).map((node) => node.type)).toEqual(['LineLoop', ...Array<string>(12).fill('Points')]);
    const dy = b.position.y - a.position.y;
    expect(dy).toBeCloseTo(-201.63, 2);
    const pa = drawables(a).flatMap(worldPoints);
    const pb = drawables(b).flatMap(worldPoints);
    pa.forEach(([x, y], i) => {
      expect(pb[i]?.[0]).toBeCloseTo(x, 3);
      expect(pb[i]?.[1]).toBeCloseTo(y + dy, 3);
    });
  });

  it('labels its TEXT and multi-line MTEXT', () => {
    const labels = (root.getObjectByName('Tavolo 3')?.children ?? []).map(labelText).filter((text) => text !== undefined);
    expect(labels.sort()).toEqual(['Teksto granda nur por testi.\nAlia linio.\nAlia pli.', 'teksto simpla', 'xx'].sort());
  });
});

describe('load2DCADFromBuffer and LibreDWG\'s memory', () => {
  it.each(['entities.dxf', 'example_2000.dwg'])('frees LibreDWG\'s data right after converting %s', async (name) => {
    const convert = vi.spyOn(LibreDwg.prototype, 'convert');
    const free = vi.spyOn(LibreDwg.prototype, 'dwg_free');
    await load2DCADFromBuffer(fixture(name), name);
    expect(convert).toHaveBeenCalledTimes(1);
    expect(free).toHaveBeenCalledTimes(1);
    expect(free).toHaveBeenCalledWith(convert.mock.calls[0]?.[0]);
    expect(free.mock.invocationCallOrder[0]).toBeGreaterThan(convert.mock.invocationCallOrder[0] ?? Infinity);
  });

  it('frees it when the conversion throws, and rejects as damaged', async () => {
    vi.spyOn(LibreDwg.prototype, 'convert').mockImplementation(() => {
      throw new Error('converter crashed');
    });
    const free = vi.spyOn(LibreDwg.prototype, 'dwg_free');
    const loading = load2DCADFromBuffer(fixture('entities.dxf'), 'entities.dxf');
    await expect(loading).rejects.toBeInstanceOf(ViewerError);
    await expect(loading).rejects.toMatchObject({ reason: 'damaged' });
    expect(free).toHaveBeenCalledTimes(1);
    expect(free.mock.calls[0]?.[0]).toBeGreaterThan(0);
  });

  it('skips an entity with a missing point and still draws the rest', async () => {
    vi.spyOn(LibreDwg.prototype, 'convert').mockReturnValue({
      tables: { LAYER: { entries: [] }, BLOCK_RECORD: { entries: [] } },
      entities: [
        { type: 'LINE', layer: 'Walls', startPoint: { x: 0, y: 0, z: 0 } },
        { type: 'LINE', layer: 'Walls', startPoint: { x: 0, y: 0, z: 0 }, endPoint: { x: 3, y: 4, z: 0 } },
      ],
    } as unknown as ReturnType<LibreDwg['convert']>);
    const root = await load2DCADFromBuffer(fixture('entities.dxf'), 'entities.dxf');
    expect(drawables(root).map(worldPoints)).toEqual([[[0, 0, 0], [3, 4, 0]]]);
  });

  it('rejects a converted database it can\'t build from as damaged, not with a TypeError', async () => {
    vi.spyOn(LibreDwg.prototype, 'convert').mockReturnValue({ entities: [] } as unknown as ReturnType<LibreDwg['convert']>);
    const free = vi.spyOn(LibreDwg.prototype, 'dwg_free');
    const loading = load2DCADFromBuffer(fixture('entities.dxf'), 'entities.dxf');
    await expect(loading).rejects.toBeInstanceOf(ViewerError);
    await expect(loading).rejects.toMatchObject({ reason: 'damaged' });
    expect(free).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['not-a-drawing.dwg', 'AC1032 this is not really a DWG file at all'],
    ['not-a-drawing.dxf', 'hello, I am not a DXF file'],
  ])('rejects %s, which LibreDWG can\'t read, as damaged and still frees it', async (name, text) => {
    const convert = vi.spyOn(LibreDwg.prototype, 'convert');
    const free = vi.spyOn(LibreDwg.prototype, 'dwg_free');
    const loading = load2DCADFromBuffer(new TextEncoder().encode(text), name);
    await expect(loading).rejects.toMatchObject({ name: 'ViewerError', reason: 'damaged' });
    expect(convert).not.toHaveBeenCalled();
    expect(free).toHaveBeenCalledTimes(1);
  });
});
