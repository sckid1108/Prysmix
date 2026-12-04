// Code review: v1.1 findings 1, 2, 3 and 7: entities.ts and layerVisibility on drawings with
// hidden layers used only in blocks, mirrored labels, missing optional fields and BYBLOCK attributes.
import type { DwgDatabase, DwgEntity, DwgLayerTableEntry } from '@mlightcad/libredwg-web';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { collectLayers, layerVisibility } from '../../src/frontend/cad2d/controls';
import { databaseToGroup } from '../../src/frontend/cad2d/entities';

const layer = (name: string, extra: Partial<DwgLayerTableEntry> = {}): DwgLayerTableEntry =>
  ({ name, colorIndex: 7, off: false, frozen: false, ...extra }) as DwgLayerTableEntry;

const entity = (fields: Record<string, unknown>): DwgEntity => ({ layer: '0', ...fields }) as unknown as DwgEntity;

function database(parts: {
  layers?: DwgLayerTableEntry[];
  blocks?: { name: string; entities: DwgEntity[] }[];
  entities: DwgEntity[];
}): DwgDatabase {
  return {
    tables: { LAYER: { entries: parts.layers ?? [] }, BLOCK_RECORD: { entries: parts.blocks ?? [] } },
    entities: parts.entities,
  } as unknown as DwgDatabase;
}

const p = (x: number, y: number) => ({ x, y, z: 0 });
const line = (fields: Record<string, unknown> = {}): DwgEntity =>
  entity({ type: 'LINE', startPoint: p(0, 0), endPoint: p(1, 0), ...fields });
const insert = (fields: Record<string, unknown>): DwgEntity =>
  entity({ type: 'INSERT', insertionPoint: p(0, 0), xScale: 1, yScale: 1, zScale: 1, rotation: 0, ...fields });

type Drawable = THREE.Line | THREE.Mesh | THREE.Points;

function drawables(root: THREE.Object3D): Drawable[] {
  const out: Drawable[] = [];
  root.traverse((node) => {
    if (node instanceof THREE.Line || node instanceof THREE.Mesh || node instanceof THREE.Points) out.push(node);
  });
  return out;
}

function only(root: THREE.Object3D): Drawable {
  const all = drawables(root);
  expect(all).toHaveLength(1);
  const [found] = all;
  if (!found) throw new Error('nothing drawn');
  return found;
}

function worldPoints(obj: Drawable): number[][] {
  obj.updateWorldMatrix(true, false);
  const position = obj.geometry.getAttribute('position') as THREE.BufferAttribute;
  return Array.from({ length: position.count }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(obj.matrixWorld).toArray().map((n) => Math.round(n * 1e6) / 1e6 + 0)
  );
}

function colorOf(obj: Drawable): number {
  const material = obj.material as THREE.LineBasicMaterial;
  return material.color.getHex();
}

describe('layerVisibility (finding 1)', () => {
  it('starts a layer hidden when it is off or frozen in the file, even if only a block uses it', () => {
    const root = databaseToGroup(
      database({
        layers: [layer('Walls'), layer('Hidden', { off: true }), layer('Ice', { frozen: true })],
        blocks: [{ name: 'B', entities: [line({ layer: 'Hidden' }), line({ layer: 'Ice' }), line({ layer: 'Walls' })] }],
        entities: [insert({ layer: 'Walls', name: 'B' })],
      })
    );
    // Only Walls gets a layer group: Hidden and Ice are drawn through the INSERT.
    expect(root.children.map((group) => group.name)).toEqual(['Walls']);

    const layers = collectLayers(root);
    const shown = layerVisibility(root, layers);
    expect(Object.fromEntries(shown)).toEqual({ Hidden: false, Ice: false, Walls: true });
    expect(layers.get('Hidden')?.map((node) => node.visible)).toEqual([false]);
    expect(layers.get('Ice')?.map((node) => node.visible)).toEqual([false]);
    expect(layers.get('Walls')?.map((node) => node.visible)).toEqual([true]);
  });
});

describe('labels (finding 2)', () => {
  it('draws both faces, so a label in a mirrored INSERT is not culled', () => {
    const root = databaseToGroup(
      database({
        blocks: [{ name: 'TAG', entities: [entity({ type: 'TEXT', text: 'Tag', textHeight: 1, startPoint: p(0, 0) })] }],
        entities: [insert({ name: 'TAG', xScale: -1 })],
      })
    );
    const label = only(root);
    expect(label.userData).toMatchObject({ isCadText: true, text: 'Tag' });
    expect((label.material as THREE.MeshBasicMaterial).side).toBe(THREE.DoubleSide);
  });
});

describe('missing optional fields (finding 3)', () => {
  it('turns an INSERT that has no rotation by nothing, not NaN', () => {
    const root = databaseToGroup(
      database({
        blocks: [{ name: 'B', entities: [line()] }],
        entities: [insert({ name: 'B', insertionPoint: p(5, 2), rotation: undefined })],
      })
    );
    expect(worldPoints(only(root))).toEqual([[5, 2, 0], [6, 2, 0]]);
  });

  it('places justified TEXT with no alignment point at its start point', () => {
    const root = databaseToGroup(
      database({ entities: [entity({ type: 'TEXT', text: 'Centred', textHeight: 1, startPoint: p(2, 3), halign: 1, valign: 0 })] })
    );
    expect(only(root).position.toArray()).toEqual([2, 3, 0]);
  });

  it('turns MTEXT with no direction by its rotation', () => {
    const root = databaseToGroup(
      database({ entities: [entity({ type: 'MTEXT', text: 'Note', textHeight: 1, insertionPoint: p(3, 4), attachmentPoint: 1, rotation: 0.5 })] })
    );
    const label = only(root);
    expect(label.position.toArray()).toEqual([3, 4, 0]);
    expect(label.rotation.z).toBeCloseTo(0.5);
  });

  it('leaves out a SPLINE\'s points where the weight comes to zero, instead of NaN', () => {
    const root = databaseToGroup(
      database({
        entities: [
          entity({ type: 'SPLINE', degree: 1, knots: [0, 0, 1, 1], controlPoints: [p(0, 0), p(4, 0)], weights: [1, 0], fitPoints: [] }),
        ],
      })
    );
    const pts = worldPoints(only(root));
    expect(pts.length).toBeGreaterThan(2);
    for (const coord of pts.flat()) expect(Number.isFinite(coord)).toBe(true);
  });

  it('skips an entity that is missing a point it needs, in model space and in a block, and draws the rest', () => {
    const root = databaseToGroup(
      database({
        blocks: [{ name: 'B', entities: [line({ endPoint: undefined }), line({ startPoint: p(0, 1), endPoint: p(1, 1) })] }],
        entities: [line({ startPoint: undefined }), line({ startPoint: p(0, 2), endPoint: p(1, 2) }), insert({ name: 'B', insertionPoint: p(10, 0) })],
      })
    );
    expect(drawables(root).map(worldPoints)).toEqual([
      [[0, 2, 0], [1, 2, 0]],
      [[10, 1, 0], [11, 1, 0]],
    ]);
  });
});

describe('INSERT layers and BYBLOCK attributes (finding 7)', () => {
  it('puts a block entity with no layer on the INSERT\'s layer, in that layer\'s colour', () => {
    const root = databaseToGroup(
      database({
        layers: [layer('0', { colorIndex: 3 }), layer('Doors', { colorIndex: 1 })],
        blocks: [{ name: 'B', entities: [{ type: 'LINE', colorIndex: 256, startPoint: p(0, 0), endPoint: p(1, 0) } as unknown as DwgEntity] }],
        entities: [insert({ layer: 'Doors', name: 'B' })],
      })
    );
    const drawn = only(root);
    expect(drawn.userData.layer).toBe('Doors');
    expect(colorOf(drawn)).toBe(0xff0000);
  });

  it('gives an ATTRIB that is BYBLOCK the INSERT\'s colour', () => {
    const attrib = entity({
      type: 'ATTRIB',
      colorIndex: 0,
      flags: 0,
      text: { text: 'Value', textHeight: 1, startPoint: p(0, 0), halign: 0, valign: 0 },
    });
    const root = databaseToGroup(
      database({
        blocks: [{ name: 'B', entities: [] }],
        entities: [insert({ name: 'B', colorIndex: 5, attribs: [attrib] })],
      })
    );
    expect(only(root).userData).toMatchObject({ text: 'Value', colorHex: '#0000ff' });
  });
});
