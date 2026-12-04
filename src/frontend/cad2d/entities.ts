// Turns a LibreDWG database into Three.js line work, one group per CAD layer.
import * as THREE from 'three';
import {
  decodeUnicodeEscapes,
  type Dwg3dFaceEntity,
  type DwgArcEntity,
  type DwgAttribEntity,
  type DwgBlockRecordTableEntry,
  type DwgCircleEntity,
  type DwgDatabase,
  type DwgEllipseEntity,
  type DwgEntity,
  type DwgInsertEntity,
  type DwgLayerTableEntry,
  type DwgLineEntity,
  type DwgLWPolylineEntity,
  type DwgMTextEntity,
  type DwgPoint2D,
  type DwgPointEntity,
  type DwgPolyline2dEntity,
  type DwgPolyline3dEntity,
  type DwgSolidEntity,
  type DwgSplineEntity,
  type DwgTextBase,
  type DwgTextEntity,
} from '@mlightcad/libredwg-web';

type LayerTable = ReadonlyMap<string, DwgLayerTableEntry>;
type BlockMap = ReadonlyMap<string, DwgBlockRecordTableEntry>;
type Point = DwgPoint2D & { z?: number };

const COLOR_BYBLOCK = 0;
const COLOR_BYLAYER = 256;
const COLOR_WHITE = 7;

/** AutoCAD Color Index 1–9. Index 7 (white/black) is flipped to suit the sheet by controls.ts. */
const ACI_COLORS: Readonly<Record<number, number>> = {
  1: 0xff0000,
  2: 0xffff00,
  3: 0x00ff00,
  4: 0x00ffff,
  5: 0x0000ff,
  6: 0xff00ff,
  7: 0xffffff,
  8: 0x808080,
  9: 0xc0c0c0,
};

const vec = (p: Point): THREE.Vector3 => new THREE.Vector3(p.x, p.y, p.z ?? 0);

/**
 * The RGB colour an entity is drawn in: its true colour, its own index, or its layer's.
 * `blockColor` is the colour of the INSERT an entity is drawn through, for BYBLOCK.
 */
export function resolveEntityColor(entity: DwgEntity, layerTable: LayerTable, blockColor?: number): number {
  if (typeof entity.color === 'number' && entity.color > 0) {
    return entity.color & 0xffffff;
  }

  let colorIndex = entity.colorIndex;
  if (colorIndex === COLOR_BYBLOCK && blockColor !== undefined) return blockColor;
  if (colorIndex === undefined || colorIndex === COLOR_BYLAYER) {
    colorIndex = layerTable.get(entity.layer)?.colorIndex ?? COLOR_WHITE;
  }

  // A layer that's off has a negative index: its colour is the absolute value.
  const idx = Math.abs(colorIndex) || COLOR_WHITE;
  const known = ACI_COLORS[idx];
  if (known !== undefined) return known;

  // Deterministic bright colour for the extended indices (10–255).
  const hue = ((idx * 137.508) % 360) / 360;
  return new THREE.Color().setHSL(hue, 0.75, 0.6).getHex();
}

function makeLine(points: THREE.Vector3[], closed: boolean, color: number, layer: string): THREE.Line | null {
  if (points.length < 2) return null;
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = new THREE.LineBasicMaterial({ color });
  const line = closed ? new THREE.LineLoop(geometry, material) : new THREE.Line(geometry, material);
  line.userData.layer = layer;
  return line;
}

export function sampleArcPoints(
  center: Point,
  radius: number,
  startAngle: number,
  endAngle: number,
  segments = 48
): THREE.Vector3[] {
  let sweep = endAngle - startAngle;
  if (sweep <= 0) sweep += Math.PI * 2;
  const steps = Math.max(8, Math.ceil((sweep / (Math.PI * 2)) * segments));
  const z = center.z ?? 0;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = startAngle + (sweep * i) / steps;
    pts.push(new THREE.Vector3(center.x + Math.cos(a) * radius, center.y + Math.sin(a) * radius, z));
  }
  return pts;
}

/** The points along one polyline segment, following its arc when `bulge` isn't zero. */
export function bulgeSegmentPoints(p1: Point, p2: Point, bulge: number, segments = 16): THREE.Vector3[] {
  if (!bulge || Math.abs(bulge) < 1e-6) return [vec(p1), vec(p2)];

  const theta = 4 * Math.atan(bulge);
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const chord = Math.hypot(dx, dy);
  if (chord < 1e-9) return [];

  const radius = chord / (2 * Math.sin(Math.abs(theta) / 2));
  const sagitta = (chord / 2) * Math.abs(bulge);
  const sign = bulge > 0 ? 1 : -1;

  const mx = (p1.x + p2.x) / 2;
  const my = (p1.y + p2.y) / 2;
  const nx = (-dy / chord) * sign;
  const ny = (dx / chord) * sign;

  const distToCenter = radius - sagitta;
  const cx = mx + nx * distToCenter;
  const cy = my + ny * distToCenter;

  const startAngle = Math.atan2(p1.y - cy, p1.x - cx);
  const steps = Math.max(4, Math.ceil((Math.abs(theta) / (Math.PI * 2)) * segments * 2));
  const z = p1.z ?? 0;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = startAngle + (theta * i) / steps;
    pts.push(new THREE.Vector3(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, z));
  }
  return pts;
}

function polylinePoints(vertices: readonly (Point & { bulge?: number })[], closed: boolean): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const count = closed ? vertices.length : vertices.length - 1;
  for (let i = 0; i < count; i++) {
    const v1 = vertices[i];
    const v2 = vertices[(i + 1) % vertices.length];
    if (!v1 || !v2) continue;
    const segment = bulgeSegmentPoints(v1, v2, v1.bulge ?? 0);
    if (i > 0) segment.shift();
    pts.push(...segment);
  }
  return pts;
}

/**
 * Points along a NURBS curve, by de Boor's algorithm. Returns null when the knots
 * don't fit the control points, so the caller can fall back to the fit points.
 */
function splinePoints(
  degree: number,
  knots: readonly number[],
  control: readonly Point[],
  weights: readonly number[] = [],
  samples = Math.max(32, control.length * 8)
): THREE.Vector3[] | null {
  const n = control.length;
  if (degree < 1 || n <= degree || knots.length !== n + degree + 1) return null;

  const knot = (i: number): number => knots[i] ?? 0;
  const lo = knot(degree);
  const hi = knot(n);
  if (!(hi > lo)) return null;

  const pts: THREE.Vector3[] = [];
  for (let s = 0; s <= samples; s++) {
    const t = lo + ((hi - lo) * s) / samples;
    // The span k with knots[k] <= t < knots[k + 1], with t = hi in the last span.
    let k = degree;
    while (k < n - 1 && t >= knot(k + 1)) k++;

    // Homogeneous control points for the span: [x·w, y·w, z·w, w].
    const d = Array.from({ length: degree + 1 }, (_, j) => {
      const p = control[k - degree + j] ?? { x: 0, y: 0 };
      const w = weights[k - degree + j] ?? 1;
      return [p.x * w, p.y * w, (p.z ?? 0) * w, w];
    });
    for (let r = 1; r <= degree; r++) {
      for (let j = degree; j >= r; j--) {
        const i = k - degree + j;
        const left = knot(i);
        const right = knot(i + degree - r + 1);
        const alpha = right > left ? (t - left) / (right - left) : 0;
        const a = d[j - 1] ?? [];
        const b = d[j] ?? [];
        d[j] = [0, 1, 2, 3].map((c) => (1 - alpha) * (a[c] ?? 0) + alpha * (b[c] ?? 0));
      }
    }
    const [x = 0, y = 0, z = 0, h = 1] = d[degree] ?? [];
    // A zero (or bad) weight here has no point on the curve: leave it out, not as NaN.
    if (h > 0) pts.push(new THREE.Vector3(x / h, y / h, z / h));
  }
  return pts;
}

const MTEXT_ESCAPES: Readonly<Record<string, string>> = { '\\': '\\', '{': '{', '}': '}', '~': ' ', P: '\n' };

/** MTEXT without its inline formatting: `\P` becomes a line break, `\S1^2;` becomes 1/2, and fonts, heights and braces go. */
function plainMText(raw: string | undefined): string {
  return decodeUnicodeEscapes(raw ?? '').replace(
    /\\([\\{}~P])|\\S([^;]*?)[#^/]([^;]*);|\\[ACcFfHhQqTtWp][^;]*;|\\[LlOoKkNX]|[{}]/g,
    (_match: string, escaped?: string, over?: string, under?: string) =>
      escaped !== undefined ? (MTEXT_ESCAPES[escaped] ?? '') : over !== undefined ? `${over}/${under ?? ''}` : ''
  );
}

/** TEXT and ATTRIB without AutoCAD's `%%` control codes. */
function plainText(raw: string | undefined): string {
  return decodeUnicodeEscapes(raw ?? '')
    .replace(/%%[dD]/g, '°')
    .replace(/%%[pP]/g, '±')
    .replace(/%%[cC]/g, '⌀')
    .replace(/%%[uUoO]/g, '')
    .replace(/%%%/g, '%');
}

/** Where a label's anchor sits on its text box: 0, 0.5 or 1 across (left to right) and up (bottom to top). */
interface Anchor {
  x: number;
  y: number;
}

/** userData a label carries: controls.ts recolours it with the sheet, so it stays readable. */
interface CadLabelData {
  layer: string;
  isCadText: true;
  text: string;
  colorHex: string;
  recolorText: (hex: string) => void;
}

const LABEL_FONT_PX = 64;
const LABEL_FONT = `${LABEL_FONT_PX}px "Segoe UI", Roboto, "Noto Sans", Ubuntu, Cantarell, sans-serif`;
const LINE_SPACING = 1.25;

/** Paints the label's text onto a canvas, when there's a DOM to make one (not in unit tests). */
function paintLabel(lines: readonly string[], hex: string): { texture: THREE.CanvasTexture; aspect: number } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.font = LABEL_FONT;
  const lineHeight = Math.ceil(LABEL_FONT_PX * LINE_SPACING);
  canvas.width = Math.max(1, ...lines.map((line) => Math.ceil(ctx.measureText(line).width)));
  canvas.height = lineHeight * lines.length;
  // Resizing the canvas resets its context.
  ctx.font = LABEL_FONT;
  ctx.fillStyle = hex;
  lines.forEach((line, i) => { ctx.fillText(line, 0, lineHeight * i + LABEL_FONT_PX); });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { texture, aspect: canvas.width / canvas.height };
}

/**
 * A flat text label lying in the drawing's plane, `height` drawing units per line,
 * with its anchor at `at` and turned by `rotation` radians. Empty text gives null.
 */
function makeLabel(text: string, at: Point, height: number, rotation: number, anchor: Anchor, color: number, layer: string): THREE.Mesh | null {
  if (!text.trim() || !(height > 0)) return null;
  const lines = text.split('\n');

  const hex = `#${color.toString(16).padStart(6, '0')}`;
  const painted = paintLabel(lines, hex);
  const boxHeight = height * LINE_SPACING * lines.length;
  // Without a canvas, size the box from the longest line at about 0.6 em a character.
  const aspect = painted?.aspect ?? (Math.max(...lines.map((line) => line.length)) * 0.6) / (LINE_SPACING * lines.length);
  const boxWidth = boxHeight * aspect;

  const geometry = new THREE.PlaneGeometry(boxWidth, boxHeight);
  geometry.translate(boxWidth * (0.5 - anchor.x), boxHeight * (0.5 - anchor.y), 0);
  // Both sides, so a label in a mirrored INSERT (a negative scale) isn't culled.
  const material = new THREE.MeshBasicMaterial({ map: painted?.texture ?? null, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(vec(at));
  mesh.rotation.z = rotation;

  const data: CadLabelData = {
    layer,
    isCadText: true,
    text,
    colorHex: hex,
    recolorText: (next) => {
      const repainted = paintLabel(lines, next);
      if (!repainted) return;
      material.map?.dispose();
      material.map = repainted.texture;
      material.needsUpdate = true;
      data.colorHex = next;
    },
  };
  mesh.userData = data;
  return mesh;
}

/** TEXT and ATTRIB: left-baseline at the start point, or at the alignment point when justified. */
function textLabel(t: DwgTextBase, color: number, layer: string): THREE.Mesh | null {
  // halign 0 left, 1 centre, 2 right, 3 aligned, 4 middle, 5 fit; valign 0 baseline, 1 bottom, 2 middle, 3 top.
  const h: number = t.halign || 0;
  const v: number = t.valign || 0;
  const x = h === 1 || h === 4 ? 0.5 : h === 2 ? 1 : 0;
  const y = h === 4 || v === 2 ? 0.5 : v === 3 ? 1 : 0;
  // Left-baseline, aligned and fit text all run from the start point.
  const fromStart = h === 3 || h === 5 || (h === 0 && v === 0);
  // Some files leave out the alignment point: fall back to the start point.
  const alignment = t.endPoint as DwgPoint2D | undefined;
  const at = { ...(fromStart || !alignment ? t.startPoint : alignment), z: t.elevation ?? 0 };
  return makeLabel(plainText(t.text), at, t.textHeight, t.rotation || 0, { x, y }, color, layer);
}

function mtextLabel(e: DwgMTextEntity, color: number, layer: string): THREE.Mesh | null {
  const text = plainMText(e.text);
  if (!text.trim()) return null;
  // attachmentPoint 1–9 runs top-left to bottom-right, row by row.
  const point: number = e.attachmentPoint;
  const ap = point >= 1 && point <= 9 ? point - 1 : 0;
  const anchor = { x: (ap % 3) / 2, y: 1 - Math.floor(ap / 3) / 2 };
  const dir = e.direction as DwgPoint2D | undefined;
  const rotation = dir && (dir.x || dir.y) ? Math.atan2(dir.y, dir.x) : e.rotation || 0;
  return makeLabel(text, e.insertionPoint, e.textHeight, rotation, anchor, color, layer);
}

/** A SOLID, filled: AutoCAD draws its corners as triangles 1, 2, 3 and 2, 4, 3. */
function makeSolid(e: DwgSolidEntity, color: number, layer: string): THREE.Mesh {
  const geometry = new THREE.BufferGeometry().setFromPoints([e.corner1, e.corner2, e.corner3, e.corner4 ?? e.corner3].map(vec));
  geometry.setIndex([0, 1, 2, 1, 3, 2]);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
  mesh.userData.layer = layer;
  return mesh;
}

/** A 3DFACE's visible edges: bits 1, 2, 4 and 8 of its flag hide edges 1 to 4. */
function make3dFace(e: Dwg3dFaceEntity, color: number, layer: string): THREE.LineSegments | null {
  const corners = [e.corner1, e.corner2, e.corner3, e.corner4 ?? e.corner3].map(vec);
  const pairs: THREE.Vector3[] = [];
  corners.forEach((corner, i) => {
    const next = corners[(i + 1) % corners.length];
    if (!next || e.flag & (1 << i) || corner.equals(next)) return;
    pairs.push(corner, next);
  });
  if (!pairs.length) return null;
  const segments = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pairs), new THREE.LineBasicMaterial({ color }));
  segments.userData.layer = layer;
  return segments;
}

/** What an entity is drawn with: the layers and blocks it may refer to, and the INSERT it's drawn through. */
interface Context {
  layerTable: LayerTable;
  blockMap: BlockMap;
  /** Blocks on the way down from model space to here, to stop an INSERT cycle. */
  path: ReadonlySet<string>;
  blockColor?: number;
}

function buildEntityObject(entity: DwgEntity, ctx: Context): THREE.Object3D | null {
  const layer = entity.layer || '0';
  const color = resolveEntityColor(entity, ctx.layerTable, ctx.blockColor);

  switch (entity.type.toUpperCase()) {
    case 'LINE': {
      const e = entity as DwgLineEntity;
      return makeLine([vec(e.startPoint), vec(e.endPoint)], false, color, layer);
    }

    case 'LWPOLYLINE': {
      const e = entity as DwgLWPolylineEntity;
      if (e.vertices.length < 2) return null;
      const vertices = e.vertices.map((v) => ({ ...v, z: e.elevation || 0 }));
      return makeLine(polylinePoints(vertices, Boolean(e.flag & 1)), false, color, layer);
    }

    case 'POLYLINE2D':
    case 'POLYLINE3D': {
      const e = entity as DwgPolyline2dEntity | DwgPolyline3dEntity;
      if (e.vertices.length < 2) return null;
      return makeLine(polylinePoints(e.vertices, Boolean(e.flag & 1)), false, color, layer);
    }

    case 'CIRCLE': {
      const e = entity as DwgCircleEntity;
      if (!e.radius) return null;
      return makeLine(sampleArcPoints(e.center, e.radius, 0, Math.PI * 2, 64), true, color, layer);
    }

    case 'ARC': {
      const e = entity as DwgArcEntity;
      if (!e.radius) return null;
      return makeLine(sampleArcPoints(e.center, e.radius, e.startAngle, e.endAngle, 48), false, color, layer);
    }

    case 'ELLIPSE': {
      const e = entity as DwgEllipseEntity;
      const major = e.majorAxisEndPoint;
      const rx = Math.hypot(major.x, major.y);
      const ry = rx * e.axisRatio;
      const rotation = Math.atan2(major.y, major.x);
      const curve = new THREE.EllipseCurve(e.center.x, e.center.y, rx, ry, e.startAngle, e.endAngle, false, rotation);
      const pts = curve.getPoints(64).map((p) => new THREE.Vector3(p.x, p.y, e.center.z));
      return makeLine(pts, false, color, layer);
    }

    case 'SPLINE': {
      const e = entity as DwgSplineEntity;
      const curve = splinePoints(e.degree, e.knots, e.controlPoints, e.weights);
      if (curve) return makeLine(curve, false, color, layer);
      // No usable knots: go smoothly through the fit points, or else join the control points.
      if (e.fitPoints.length >= 2) {
        return makeLine(new THREE.CatmullRomCurve3(e.fitPoints.map(vec)).getPoints(e.fitPoints.length * 8), false, color, layer);
      }
      return makeLine(e.controlPoints.map(vec), false, color, layer);
    }

    case 'SOLID':
      return makeSolid(entity as DwgSolidEntity, color, layer);

    case '3DFACE':
      return make3dFace(entity as Dwg3dFaceEntity, color, layer);

    case 'POINT': {
      const e = entity as DwgPointEntity;
      const geometry = new THREE.BufferGeometry().setFromPoints([vec(e.position)]);
      const material = new THREE.PointsMaterial({ color, size: 3, sizeAttenuation: false });
      const points = new THREE.Points(geometry, material);
      points.userData.layer = layer;
      return points;
    }

    case 'TEXT':
      return textLabel(entity as DwgTextEntity, color, layer);

    case 'MTEXT':
      return mtextLabel(entity as DwgMTextEntity, color, layer);

    case 'ATTRIB': {
      const e = entity as DwgAttribEntity;
      // Flag 1 is an invisible attribute.
      return e.flags & 1 ? null : textLabel(e.text, color, layer);
    }

    case 'INSERT':
      return buildInsert(entity as DwgInsertEntity, layer, color, ctx);

    default:
      // Anything else (dimensions, hatches, xlines, ...) is skipped, and the rest still draws.
      return null;
  }
}

/**
 * buildEntityObject, but an entity whose fields the file left out or garbled is skipped,
 * as an unknown one is, and the rest of the drawing still draws.
 */
function buildOrSkip(entity: DwgEntity, ctx: Context): THREE.Object3D | null {
  try {
    return buildEntityObject(entity, ctx);
  } catch {
    return null;
  }
}

/**
 * A block reference: the block's entities moved by its base point, scaled, turned and placed,
 * with the INSERT's attributes, which are already in drawing coordinates, beside it.
 */
function buildInsert(e: DwgInsertEntity, layer: string, color: number, ctx: Context): THREE.Object3D | null {
  const block = ctx.blockMap.get(e.name);
  // A block that inserts itself, directly or through others, would recurse forever: stop there.
  if (!block || ctx.path.has(e.name)) return null;

  const group = new THREE.Group();
  group.userData.layer = layer;
  group.position.set(e.insertionPoint.x, e.insertionPoint.y, e.insertionPoint.z);
  group.scale.set(e.xScale || 1, e.yScale || 1, e.zScale || 1);
  group.rotation.z = e.rotation || 0;

  const base = block.basePoint as Partial<DwgPoint2D & { z: number }> | undefined;
  let content: THREE.Object3D = group;
  if (base && (base.x || base.y || base.z)) {
    content = new THREE.Group();
    content.position.set(-(base.x ?? 0), -(base.y ?? 0), -(base.z ?? 0));
    group.add(content);
  }

  const inner: Context = { ...ctx, path: new Set([...ctx.path, e.name]), blockColor: color };
  for (const child of block.entities) {
    // ATTDEFs are the block's attribute templates: the INSERT's ATTRIBs carry the values.
    if (child.type === 'ATTDEF') continue;
    // Entities on layer 0 (or on none) inside a block take the layer of the INSERT.
    const inherited = !child.layer || child.layer === '0' ? { ...child, layer } : child;
    const obj = buildOrSkip(inherited, inner);
    if (obj) content.add(obj);
  }

  // ATTRIBs aren't inside the block, but BYBLOCK on one still means the INSERT's colour.
  const attribs = ((e.attribs as DwgAttribEntity[] | undefined) ?? [])
    .map((attrib) => buildOrSkip(attrib, { ...ctx, blockColor: color }))
    .filter((obj) => obj !== null);
  if (!attribs.length) return group;
  const withAttribs = new THREE.Group();
  withAttribs.userData.layer = layer;
  withAttribs.add(group, ...attribs);
  return withAttribs;
}

/** The entities in model space. Paper space layouts, and ATTRIBs (drawn with their INSERT), are left out. */
function modelSpaceEntities(db: DwgDatabase): DwgEntity[] {
  const model = db.tables.BLOCK_RECORD.entries.find((block) => block.name.toLowerCase() === '*model_space');
  return db.entities.filter(
    (entity) =>
      entity.type !== 'ATTRIB' &&
      !entity.isInPaperSpace &&
      (!model?.handle || entity.ownerBlockRecordSoftId === model.handle)
  );
}

/** Builds the drawing's model space as a `CAD2DRoot` group with one child group per layer. */
export function databaseToGroup(db: DwgDatabase): THREE.Group {
  const layerTable = new Map(db.tables.LAYER.entries.map((layer) => [layer.name, layer]));
  const blockMap = new Map(db.tables.BLOCK_RECORD.entries.map((block) => [block.name, block]));
  const ctx: Context = { layerTable, blockMap, path: new Set() };

  const root = new THREE.Group();
  root.name = 'CAD2DRoot';
  // Every layer that's off or frozen in the file, also those used only inside blocks, which get no layer group.
  const hiddenLayers: string[] = db.tables.LAYER.entries.filter((record) => record.off || record.frozen).map((record) => record.name);
  root.userData.hiddenLayers = hiddenLayers;

  const layerGroups = new Map<string, THREE.Group>();
  const layerGroup = (name: string): THREE.Group => {
    let group = layerGroups.get(name);
    if (!group) {
      group = new THREE.Group();
      group.name = name;
      group.userData.layer = name;
      if (hiddenLayers.includes(name)) group.visible = false;
      layerGroups.set(name, group);
      root.add(group);
    }
    return group;
  };

  for (const entity of modelSpaceEntities(db)) {
    const obj = buildOrSkip(entity, ctx);
    if (obj) layerGroup(entity.layer || '0').add(obj);
  }

  return root;
}
