import * as THREE from 'three';
import { Dwg_File_Type, LibreDwg } from '@mlightcad/libredwg-web';

let libredwgInstance = null;

// Standard AutoCAD Color Index (ACI 1-9) + fallback palette
const ACI_COLORS = {
  1: 0xff0000, // Red
  2: 0xffff00, // Yellow
  3: 0x00ff00, // Green
  4: 0x00ffff, // Cyan
  5: 0x0000ff, // Blue
  6: 0xff00ff, // Magenta
  7: 0xffffff, // White / Black (auto-flipped by cad2d-controls.js)
  8: 0x808080, // Dark Grey
  9: 0xc0c0c0, // Light Grey
};

function resolveEntityColor(entity, layerTable) {
  let colorIndex = entity.colorIndex ?? entity.color;

  // 256 = BYLAYER
  if ((colorIndex === 256 || colorIndex === undefined) && entity.layer && layerTable?.has(entity.layer)) {
    const layerRec = layerTable.get(entity.layer);
    colorIndex = layerRec.colorIndex ?? layerRec.color ?? 7;
  }

  if (typeof entity.trueColor === 'number' && entity.trueColor > 0) {
    return entity.trueColor & 0xffffff;
  }

  const idx = Math.abs(Number(colorIndex) || 7);
  if (ACI_COLORS[idx] !== undefined) {
    return ACI_COLORS[idx];
  }

  // Deterministic pastel/bright fallback for extended ACI indices (10-255)
  const hue = ((idx * 137.508) % 360) / 360;
  return new THREE.Color().setHSL(hue, 0.75, 0.6).getHex();
}

function createLineLoopOrStrip(points, closed, colorHex, layerName) {
  if (!points || points.length < 2) return null;
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = new THREE.LineBasicMaterial({ color: colorHex });
  const line = closed ? new THREE.LineLoop(geometry, material) : new THREE.Line(geometry, material);
  line.userData.layer = layerName;
  return line;
}

function sampleArcPoints(cx, cy, cz, radius, startAngle, endAngle, segments = 48) {
  let sweep = endAngle - startAngle;
  if (sweep <= 0) sweep += Math.PI * 2;
  const steps = Math.max(8, Math.ceil((sweep / (Math.PI * 2)) * segments));
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = startAngle + (sweep * i) / steps;
    pts.push(new THREE.Vector3(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, cz));
  }
  return pts;
}

function bulgeSegmentPoints(p1, p2, bulge, segments = 16) {
  if (!bulge || Math.abs(bulge) < 1e-6) {
    return [new THREE.Vector3(p1.x, p1.y, p1.z || 0), new THREE.Vector3(p2.x, p2.y, p2.z || 0)];
  }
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
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = startAngle + (theta * i) / steps;
    pts.push(new THREE.Vector3(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, p1.z || 0));
  }
  return pts;
}

function buildEntityObject(entity, layerTable, blockMap) {
  const layerName = entity.layer || '0';
  const colorHex = resolveEntityColor(entity, layerTable);
  const type = (entity.type || '').toUpperCase();

  switch (type) {
    case 'LINE': {
      const s = entity.startPoint || entity.start;
      const e = entity.endPoint || entity.end;
      if (!s || !e) return null;
      return createLineLoopOrStrip(
        [new THREE.Vector3(s.x, s.y, s.z || 0), new THREE.Vector3(e.x, e.y, e.z || 0)],
        false,
        colorHex,
        layerName
      );
    }

    case 'LWPOLYLINE':
    case 'POLYLINE': {
      const verts = entity.vertices || [];
      if (verts.length < 2) return null;
      const pts = [];
      const closed = Boolean(entity.closed || (entity.flag & 1));
      const count = closed ? verts.length : verts.length - 1;

      for (let i = 0; i < count; i++) {
        const v1 = verts[i];
        const v2 = verts[(i + 1) % verts.length];
        const segPts = bulgeSegmentPoints(v1, v2, v1.bulge || 0);
        if (i > 0 && segPts.length > 0) segPts.shift();
        pts.push(...segPts);
      }
      return createLineLoopOrStrip(pts, false, colorHex, layerName);
    }

    case 'CIRCLE': {
      const c = entity.center;
      const r = entity.radius;
      if (!c || !r) return null;
      const pts = sampleArcPoints(c.x, c.y, c.z || 0, r, 0, Math.PI * 2, 64);
      return createLineLoopOrStrip(pts, true, colorHex, layerName);
    }

    case 'ARC': {
      const c = entity.center;
      const r = entity.radius;
      if (!c || !r) return null;
      const pts = sampleArcPoints(c.x, c.y, c.z || 0, r, entity.startAngle || 0, entity.endAngle || Math.PI, 48);
      return createLineLoopOrStrip(pts, false, colorHex, layerName);
    }

    case 'ELLIPSE': {
      const c = entity.center;
      const major = entity.majorAxisEndPoint || entity.majorAxis;
      if (!c || !major) return null;
      const rx = Math.hypot(major.x, major.y);
      const ry = rx * (entity.axisRatio ?? 1);
      const rot = Math.atan2(major.y, major.x);
      const curve = new THREE.EllipseCurve(
        c.x,
        c.y,
        rx,
        ry,
        entity.startAngle ?? 0,
        entity.endAngle ?? Math.PI * 2,
        false,
        rot
      );
      const pts = curve.getPoints(48).map((p) => new THREE.Vector3(p.x, p.y, c.z || 0));
      return createLineLoopOrStrip(pts, false, colorHex, layerName);
    }

    case 'SPLINE': {
      const ctrl = entity.controlPoints || entity.fitPoints || [];
      if (ctrl.length < 2) return null;
      const vecs = ctrl.map((p) => new THREE.Vector3(p.x, p.y, p.z || 0));
      const curve = new THREE.CatmullRomCurve3(vecs, Boolean(entity.closed));
      const pts = curve.getPoints(Math.max(24, vecs.length * 8));
      return createLineLoopOrStrip(pts, false, colorHex, layerName);
    }

    case 'SOLID':
    case '3DFACE': {
      const corners = [entity.corner1, entity.corner2, entity.corner3, entity.corner4].filter(Boolean);
      if (corners.length < 3) return null;
      const pts = corners.map((p) => new THREE.Vector3(p.x, p.y, p.z || 0));
      return createLineLoopOrStrip(pts, true, colorHex, layerName);
    }

    case 'POINT': {
      const p = entity.position || entity.location;
      if (!p) return null;
      const geom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(p.x, p.y, p.z || 0)]);
      const mat = new THREE.PointsMaterial({ color: colorHex, size: 3, sizeAttenuation: false });
      const ptObj = new THREE.Points(geom, mat);
      ptObj.userData.layer = layerName;
      return ptObj;
    }

    case 'INSERT': {
      const block = blockMap.get(entity.name);
      if (!block || !Array.isArray(block.entities)) return null;
      const insertGroup = new THREE.Group();
      insertGroup.userData.layer = layerName;

      const pos = entity.insertionPoint || entity.position || { x: 0, y: 0, z: 0 };
      const scale = entity.scale || { x: entity.xScale ?? 1, y: entity.yScale ?? 1, z: entity.zScale ?? 1 };
      insertGroup.position.set(pos.x || 0, pos.y || 0, pos.z || 0);
      insertGroup.scale.set(scale.x || 1, scale.y || 1, scale.z || 1);
      insertGroup.rotation.z = entity.rotation || 0;

      for (const childEnt of block.entities) {
        const inherited = childEnt.layer === '0' ? { ...childEnt, layer: layerName } : childEnt;
        const childObj = buildEntityObject(inherited, layerTable, blockMap);
        if (childObj) insertGroup.add(childObj);
      }
      return insertGroup;
    }

    default:
      return null;
  }
}

/**
 * Parses a .dwg or .dxf ArrayBuffer using @mlightcad/libredwg-web,
 * frees the WASM heap immediately, and returns a Three.js Group
 * organized into per-layer subgroups compatible with cad2d-camera.js
 * and cad2d-controls.js.
 *
 * @param {ArrayBuffer | Uint8Array} buffer
 * @param {string} filePath
 * @returns {Promise<THREE.Group>}
 */
export async function load2DCADFromBuffer(buffer, filePath = '') {
  if (!libredwgInstance) {
    libredwgInstance = await LibreDwg.create();
  }

  const ext = filePath.split('.').pop()?.toLowerCase();
  const fileType = ext === 'dxf' ? Dwg_File_Type.DXF : Dwg_File_Type.DWG;
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);

  const dwgDataPtr = libredwgInstance.dwg_read_data(bytes, fileType);
  if (!dwgDataPtr) {
    throw new Error(`LibreDWG failed to parse ${ext?.toUpperCase() || 'CAD'} file.`);
  }

  let db;
  try {
    db = libredwgInstance.convert(dwgDataPtr);
  } finally {
    // Always free linear WASM memory immediately after JS conversion
    libredwgInstance.dwg_free(dwgDataPtr);
  }

  const layerTable = new Map();
  const layersList = db?.tables?.LAYER?.entries || db?.layers || [];
  for (const layer of layersList) {
    if (layer?.name) {
      layerTable.set(layer.name, layer);
    }
  }

  const blockMap = new Map();
  const blocksList = db?.blocks || db?.tables?.BLOCK_RECORD?.entries || [];
  for (const blk of blocksList) {
    if (blk?.name) {
      blockMap.set(blk.name, blk);
    }
  }

  const rootGroup = new THREE.Group();
  rootGroup.name = 'CAD2DRoot';

  const layerGroups = new Map();
  const getOrCreateLayerGroup = (name) => {
    const key = name || '0';
    if (!layerGroups.has(key)) {
      const g = new THREE.Group();
      g.name = key;
      g.userData.layer = key;
      const layerRec = layerTable.get(key);
      if (layerRec && (layerRec.off || layerRec.frozen)) {
        g.visible = false;
      }
      layerGroups.set(key, g);
      rootGroup.add(g);
    }
    return layerGroups.get(key);
  };

  const entities = db?.entities || [];
  for (const entity of entities) {
    const obj = buildEntityObject(entity, layerTable, blockMap);
    if (obj) {
      const targetLayer = getOrCreateLayerGroup(entity.layer || '0');
      targetLayer.add(obj);
    }
  }

  return rootGroup;
}
