// Writes entities.dxf, the 2D CAD loader's DXF fixture, next to this script:
//   node tests/fixtures/cad2d/make_cad2d.mjs
// An R12 (AC1009) ASCII DXF, the plainest version LibreDWG imports, with one of each entity
// spec/requirements/cad-2d lists, nested and cyclic blocks, a paper space entity and an
// entity Prysmix doesn't draw (XLINE). tests/unit/cad2d-loader.test.ts checks what it draws.
import { writeFileSync } from 'node:fs';

/** Group code / value pairs, one per line, as DXF writes them. */
const g = (...pairs) => pairs.join('\n');

const layer = (name, color) => g(0, 'LAYER', 2, name, 70, 0, 62, color, 6, 'CONTINUOUS');
const block = (name, basePoint, ...entities) =>
  g(0, 'BLOCK', 8, '0', 2, name, 70, 0, 10, basePoint[0], 20, basePoint[1], 30, 0, 3, name, ...entities, 0, 'ENDBLK', 8, '0');
const line = (layerName, [x1, y1], [x2, y2], ...extra) =>
  [0, 'LINE', 8, layerName, ...extra, 10, x1, 20, y1, 30, 0, 11, x2, 21, y2, 31, 0];
const insert = (layerName, name, [x, y], ...extra) => [0, 'INSERT', 8, layerName, 2, name, 10, x, 20, y, 30, 0, ...extra];

const header = g(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 0, 'ENDSEC');

const tables = g(
  0, 'SECTION', 2, 'TABLES',
  0, 'TABLE', 2, 'LAYER', 70, 5,
  layer('0', 7),
  layer('Walls', 1),
  layer('Doors', 3),
  layer('Notes', 5),
  layer('Title', 7),
  0, 'ENDTAB',
  0, 'ENDSEC'
);

const blocks = g(
  0, 'SECTION', 2, 'BLOCKS',
  // INNER's base point is (1, 1), so its line starts at the insertion point. It's coloured BYBLOCK.
  block('INNER', [1, 1], ...line('0', [1, 1], [2, 1], 62, 0)),
  // OUTER nests INNER, also BYBLOCK, and has an attribute definition.
  block('OUTER', [0, 0],
    ...insert('0', 'INNER', [3, 0], 62, 0),
    0, 'ATTDEF', 8, '0', 10, 0, 20, 0, 30, 0, 40, 1, 1, '', 3, 'Tag?', 2, 'TAG', 70, 0),
  // LOOPA and LOOPB insert each other: a cycle the loader has to stop.
  block('LOOPA', [0, 0], ...line('0', [0, 0], [0, 1]), ...insert('0', 'LOOPB', [1, 0])),
  block('LOOPB', [0, 0], ...line('0', [0, 0], [0, 2]), ...insert('0', 'LOOPA', [1, 0])),
  // Paper space: not drawn.
  block('*Paper_Space', [0, 0], ...line('0', [500, 500], [501, 501])),
  0, 'ENDSEC'
);

const entities = g(
  0, 'SECTION', 2, 'ENTITIES',
  // By layer: Walls is red.
  ...line('Walls', [0, 0], [10, 5]),
  // Its own colour, green.
  0, 'CIRCLE', 8, 'Walls', 62, 3, 10, 1, 20, 2, 30, 0, 40, 4,
  0, 'ARC', 8, 'Walls', 10, 20, 20, 0, 30, 0, 40, 2, 50, 0, 51, 90,
  // Closed, with a half circle (bulge 1) from (0, 0) to (2, 0).
  0, 'POLYLINE', 8, 'Walls', 66, 1, 70, 1, 10, 0, 20, 0, 30, 0,
  0, 'VERTEX', 8, 'Walls', 10, 0, 20, 0, 30, 0, 42, 1,
  0, 'VERTEX', 8, 'Walls', 10, 2, 20, 0, 30, 0,
  0, 'VERTEX', 8, 'Walls', 10, 2, 20, 2, 30, 0,
  0, 'SEQEND', 8, 'Walls',
  // Open, with a bulge of 0.5 on its first segment.
  0, 'LWPOLYLINE', 8, 'Doors', 90, 3, 70, 0, 10, 30, 20, 0, 42, 0.5, 10, 34, 20, 0, 10, 34, 20, 4,
  0, 'ELLIPSE', 8, 'Walls', 10, 40, 20, 0, 30, 0, 11, 4, 21, 0, 31, 0, 40, 0.5, 41, 0, 42, 6.283185307179586,
  // A clamped cubic Bezier: from (50, 0) to (54, 0), through (52, 1.5) halfway.
  0, 'SPLINE', 8, 'Walls', 70, 8, 71, 3, 72, 8, 73, 4,
  40, 0, 40, 0, 40, 0, 40, 0, 40, 1, 40, 1, 40, 1, 40, 1,
  10, 50, 20, 0, 30, 0, 10, 51, 20, 2, 30, 0, 10, 53, 20, 2, 30, 0, 10, 54, 20, 0, 30, 0,
  0, 'SOLID', 8, 'Walls', 10, 60, 20, 0, 30, 0, 11, 61, 21, 0, 31, 0, 12, 60, 22, 1, 32, 0, 13, 61, 23, 1, 33, 0,
  // Flag 4 hides the third edge.
  0, '3DFACE', 8, 'Walls', 70, 4, 10, 70, 20, 0, 30, 0, 11, 71, 21, 0, 31, 0, 12, 71, 22, 1, 32, 0, 13, 70, 23, 1, 33, 0,
  0, 'POINT', 8, 'Notes', 10, 7, 20, 8, 30, 0,
  0, 'TEXT', 8, 'Notes', 10, 1, 20, 1, 30, 0, 40, 2.5, 50, 30, 1, 'Hello %%d',
  0, 'MTEXT', 8, 'Notes', 10, 1, 20, 20, 30, 0, 40, 2, 71, 1, 1, 'Multi\\Pline',
  // Colour 7 (by layer) text on a layer of its own: black on the light sheet, white on the dark one.
  0, 'TEXT', 8, 'Title', 10, 20, 20, 12, 30, 0, 40, 3, 1, 'TITLE',
  // OUTER at (10, 0) in magenta, scaled 2 by 3 and turned 90°, with its attribute's value.
  ...insert('Doors', 'OUTER', [10, 0], 62, 6, 66, 1, 41, 2, 42, 3, 43, 1, 50, 90),
  0, 'ATTRIB', 8, 'Doors', 10, 10, 20, 0, 30, 0, 40, 1, 1, 'Value1', 2, 'TAG', 70, 0,
  0, 'SEQEND', 8, 'Doors',
  ...insert('0', 'LOOPA', [0, -10]),
  // Not drawn by Prysmix.
  0, 'XLINE', 8, '0', 10, 0, 20, 0, 30, 0, 11, 1, 21, 0, 31, 0,
  0, 'ENDSEC'
);

const dxf = [header, tables, blocks, entities, g(0, 'EOF'), ''].join('\n');
writeFileSync(new URL('./entities.dxf', import.meta.url), dxf);

// entities-binary.dxf: the same drawing as a binary DXF, which LibreDWG reads by its sentinel.
// Release 12 binary DXF writes each group code as one byte (255, then two bytes, for codes of 255 or
// more) and each value by its code's type: a null-terminated string, a 16-bit or 32-bit signed
// integer or a 64-bit float, all little-endian.
const valueKind = (code) => {
  if (code >= 10 && code <= 59) return 'double';
  if (code >= 210 && code <= 239) return 'double';
  if (code >= 1010 && code <= 1059) return 'double';
  if (code >= 90 && code <= 99) return 'int32';
  if (code >= 60 && code <= 79) return 'int16';
  if (code >= 280 && code <= 289) return 'int16';
  if (code >= 370 && code <= 389) return 'int16';
  if (code >= 1060 && code <= 1070) return 'int16';
  return 'string';
};

const toBinaryDxf = (ascii) => {
  const lines = ascii.split('\n');
  const parts = [Buffer.from('AutoCAD Binary DXF\r\n\x1a\0', 'latin1')];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i]);
    const text = lines[i + 1];
    const head = code < 255 ? Buffer.from([code]) : Buffer.from([255, code & 0xff, code >> 8]);
    let value;
    switch (valueKind(code)) {
      case 'double': value = Buffer.alloc(8); value.writeDoubleLE(Number(text)); break;
      case 'int32': value = Buffer.alloc(4); value.writeInt32LE(Number(text)); break;
      case 'int16': value = Buffer.alloc(2); value.writeInt16LE(Number(text)); break;
      default: value = Buffer.from(`${text}\0`, 'latin1');
    }
    parts.push(head, value);
  }
  return Buffer.concat(parts);
};

writeFileSync(new URL('./entities-binary.dxf', import.meta.url), toBinaryDxf(dxf));
