import type { DwgDatabase, DwgEntity, DwgLayerTableEntry } from '@mlightcad/libredwg-web';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bulgeSegmentPoints, databaseToGroup, resolveEntityColor } from '../../src/frontend/cad2d/entities';
import { collectLayers, isNearBlackOrWhite } from '../../src/frontend/cad2d/controls';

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

describe('resolveEntityColor', () => {
  const layers = new Map([['Walls', layer('Walls', { colorIndex: 1 })]]);

  it('prefers the entity\'s true colour', () => {
    expect(resolveEntityColor(entity({ color: 0x12345678, colorIndex: 3 }), layers)).toBe(0x345678);
  });

  it('uses the AutoCAD index, or the layer\'s for BYLAYER', () => {
    expect(resolveEntityColor(entity({ colorIndex: 3 }), layers)).toBe(0x00ff00);
    expect(resolveEntityColor(entity({ colorIndex: 256, layer: 'Walls' }), layers)).toBe(0xff0000);
    expect(resolveEntityColor(entity({ layer: 'Unknown' }), layers)).toBe(0xffffff);
  });

  it('gives extended indices a stable colour', () => {
    const a = resolveEntityColor(entity({ colorIndex: 42 }), layers);
    expect(a).toBe(resolveEntityColor(entity({ colorIndex: 42 }), layers));
    expect(a).not.toBe(resolveEntityColor(entity({ colorIndex: 43 }), layers));
  });
});

describe('bulgeSegmentPoints', () => {
  it('is a straight segment with no bulge', () => {
    expect(bulgeSegmentPoints(p(0, 0), p(2, 0), 0).map((v) => v.toArray())).toEqual([[0, 0, 0], [2, 0, 0]]);
  });

  it('follows a half circle for a bulge of 1', () => {
    const pts = bulgeSegmentPoints(p(0, 0), p(2, 0), 1);
    const first = pts[0];
    const last = pts.at(-1);
    expect(first?.x).toBeCloseTo(0);
    expect(last?.x).toBeCloseTo(2);
    for (const v of pts) expect(Math.hypot(v.x - 1, v.y)).toBeCloseTo(1);
    // A positive bulge turns anticlockwise, so the arc passes below the chord.
    expect(Math.min(...pts.map((v) => v.y))).toBeCloseTo(-1);
  });
});

describe('databaseToGroup', () => {
  it('puts each entity in its layer\'s group and hides layers that are off or frozen', () => {
    const root = databaseToGroup(
      database({
        layers: [layer('Walls'), layer('Hidden', { off: true }), layer('Ice', { frozen: true })],
        entities: [
          entity({ type: 'LINE', layer: 'Walls', startPoint: p(0, 0), endPoint: p(1, 1) }),
          entity({ type: 'CIRCLE', layer: 'Hidden', center: p(0, 0), radius: 2 }),
          entity({ type: 'ARC', layer: 'Ice', center: p(0, 0), radius: 1, startAngle: 0, endAngle: Math.PI }),
          entity({ type: 'MTEXT', layer: 'Walls' }),
        ],
      })
    );

    expect(root.name).toBe('CAD2DRoot');
    expect(root.children.map((g) => [g.name, g.visible, g.children.length])).toEqual([
      ['Walls', true, 1],
      ['Hidden', false, 1],
      ['Ice', false, 1],
    ]);
    expect(root.getObjectByName('Hidden')?.children[0]).toBeInstanceOf(THREE.LineLoop);
  });

  it('draws closed polylines back to their first vertex', () => {
    const root = databaseToGroup(
      database({
        entities: [
          entity({ type: 'LWPOLYLINE', flag: 1, vertices: [{ ...p(0, 0), bulge: 0 }, { ...p(1, 0), bulge: 0 }, { ...p(1, 1), bulge: 0 }] }),
        ],
      })
    );
    const line = root.children[0]?.children[0];
    expect(line).toBeInstanceOf(THREE.Line);
    const positions = ((line as THREE.Line).geometry.getAttribute('position') as THREE.BufferAttribute).array;
    expect(Array.from(positions.slice(-3))).toEqual([0, 0, 0]);
  });

  it('expands block inserts, moving layer-0 block entities onto the insert\'s layer', () => {
    const root = databaseToGroup(
      database({
        layers: [layer('Doors')],
        blocks: [{ name: 'DOOR', entities: [entity({ type: 'LINE', layer: '0', startPoint: p(0, 0), endPoint: p(1, 0) })] }],
        entities: [
          entity({ type: 'INSERT', layer: 'Doors', name: 'DOOR', insertionPoint: p(5, 6), xScale: 2, yScale: 2, zScale: 1, rotation: 0 }),
          entity({ type: 'INSERT', layer: 'Doors', name: 'MISSING', insertionPoint: p(0, 0), xScale: 1, yScale: 1, zScale: 1, rotation: 0 }),
        ],
      })
    );
    const doors = root.getObjectByName('Doors');
    expect(doors?.children).toHaveLength(1);
    const insert = doors?.children[0];
    expect(insert?.position.toArray()).toEqual([5, 6, 0]);
    expect(insert?.scale.toArray()).toEqual([2, 2, 1]);
    expect(insert?.children[0]?.userData.layer).toBe('Doors');
  });
});

describe('controls helpers', () => {
  it('flips only near-black and near-white colours', () => {
    expect(isNearBlackOrWhite(0xffffff)).toBe(true);
    expect(isNearBlackOrWhite(0x050505)).toBe(true);
    expect(isNearBlackOrWhite(0xff0000)).toBe(false);
    // Colour 5, blue: dark to the eye, but a colour of its own, not colour 7.
    expect(isNearBlackOrWhite(0x0000ff)).toBe(false);
    expect(isNearBlackOrWhite(0x808080)).toBe(false);
  });

  it('collects drawables by layer in natural order', () => {
    const root = databaseToGroup(
      database({
        entities: ['L10', 'L2', 'L1'].map((name) => entity({ type: 'LINE', layer: name, startPoint: p(0, 0), endPoint: p(1, 0) })),
      })
    );
    expect([...collectLayers(root).keys()]).toEqual(['L1', 'L2', 'L10']);
  });
});
