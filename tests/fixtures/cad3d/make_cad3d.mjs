// Writes the 3D CAD fixtures in this folder: one L-shaped bracket, a planar B-rep solid, in
// every CAD format Prysmix shows (spec/requirements/models-3d), plus a damaged STEP file.
// Run from the repository root: node tests/fixtures/cad3d/make_cad3d.mjs
// Every file is written here as text from code, so they're Prysmix's own (GPLv3). Each is read
// back with occt-import-js from node_modules, and the script fails if one doesn't read as it should.
import { createRequire } from 'node:module';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const out = (name, text) => {
  writeFileSync(join(here, name), text);
  const size = statSync(join(here, name)).size;
  if (size > 2 * 1024 * 1024) throw new Error(`${name} is over 2 MB`);
  console.log(`${name}\t${size} B`);
};

// --- The bracket: an L profile in XY, extruded 20 mm along Z ---
const PROFILE = [[0, 0], [40, 0], [40, 10], [10, 10], [10, 30], [0, 30]];
const DEPTH = 20;
const N = PROFILE.length;
const VERTICES = [...PROFILE.map(([x, y]) => [x, y, 0]), ...PROFILE.map(([x, y]) => [x, y, DEPTH])];
/** Each face's vertices, anticlockwise seen from outside: the foot, the top, then the sides. */
const FACES = [
  PROFILE.map((_, i) => N - 1 - i),
  PROFILE.map((_, i) => N + i),
  ...PROFILE.map((_, i) => [i, (i + 1) % N, N + ((i + 1) % N), N + i]),
];

const CLAY = [0.8, 0.32, 0.22];
const STEEL = [0.22, 0.46, 0.74];
const GOLD = [0.93, 0.72, 0.16];
const GREEN = [0.2, 0.62, 0.36];
/** Each face's colour: clay red ends, steel blue sides, and the two faces of the inside corner in gold. */
const FACE_COLOURS = FACES.map((_, f) => (f < 2 ? CLAY : f === 4 || f === 5 ? GOLD : STEEL));

/** The solid's edges, each once, running from its first vertex to its second. */
const EDGES = [];
const edgeIndex = new Map();
for (const face of FACES) {
  face.forEach((a, i) => {
    const b = face[(i + 1) % face.length];
    const key = `${Math.min(a, b)}-${Math.max(a, b)}`;
    if (!edgeIndex.has(key)) {
      edgeIndex.set(key, EDGES.length);
      EDGES.push([a, b]);
    }
  });
}
/** The face's edges in order, each with whether the face runs along it (true) or against it. */
const faceEdges = (face) => face.map((a, i) => {
  const b = face[(i + 1) % face.length];
  const e = edgeIndex.get(`${Math.min(a, b)}-${Math.max(a, b)}`);
  return { e, along: EDGES[e][0] === a };
});

const sub = (a, b) => a.map((v, i) => v - b[i]);
const unit = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); };
/** The face's outward normal (Newell's method). */
const normalOf = (face) => {
  const n = [0, 0, 0];
  face.forEach((a, i) => {
    const p = VERTICES[a];
    const q = VERTICES[face[(i + 1) % face.length]];
    n[0] += (p[1] - q[1]) * (p[2] + q[2]);
    n[1] += (p[2] - q[2]) * (p[0] + q[0]);
    n[2] += (p[0] - q[0]) * (p[1] + q[1]);
  });
  return unit(n);
};

// --- STEP (ISO 10303-21, AP214), with colours given per face, for the whole solid, or not at all ---
const stepReal = (n) => (Number.isInteger(n) ? `${n}.` : String(Number(n.toFixed(6))));
const stepVec = (v) => `(${v.map(stepReal).join(',')})`;

function step(name, colouring) {
  const lines = [];
  let next = 1;
  const add = (text) => { lines.push(`#${next}=${text};`); next += 1; return `#${next - 1}`; };
  const app = add("APPLICATION_CONTEXT('automotive design')");
  add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${app})`);
  const productContext = add(`PRODUCT_CONTEXT('',${app},'mechanical')`);
  const product = add(`PRODUCT('bracket','bracket','',(${productContext}))`);
  const formation = add(`PRODUCT_DEFINITION_FORMATION('','',${product})`);
  const definitionContext = add(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`);
  const definition = add(`PRODUCT_DEFINITION('design','',${formation},${definitionContext})`);
  const shape = add(`PRODUCT_DEFINITION_SHAPE('','',${definition})`);
  const mm = add('(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))');
  const rad = add('(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))');
  const sr = add('(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())');
  const accuracy = add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),${mm},'distance_accuracy_value','')`);
  const context = add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${accuracy}))GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${rad},${sr}))REPRESENTATION_CONTEXT('',''))`);

  const point = (p) => add(`CARTESIAN_POINT('',${stepVec(p)})`);
  const direction = (d) => add(`DIRECTION('',${stepVec(d)})`);
  const origin = add(`AXIS2_PLACEMENT_3D('',${point([0, 0, 0])},${direction([0, 0, 1])},${direction([1, 0, 0])})`);
  const vertices = VERTICES.map((p) => add(`VERTEX_POINT('',${point(p)})`));
  const edges = EDGES.map(([a, b]) => {
    const along = sub(VERTICES[b], VERTICES[a]);
    const line = add(`LINE('',${point(VERTICES[a])},${add(`VECTOR('',${direction(unit(along))},${stepReal(Math.hypot(...along))})`)})`);
    return add(`EDGE_CURVE('',${vertices[a]},${vertices[b]},${line},.T.)`);
  });
  const faces = FACES.map((face) => {
    const oriented = faceEdges(face).map(({ e, along }) => add(`ORIENTED_EDGE('',*,*,${edges[e]},${along ? '.T.' : '.F.'})`));
    const bound = add(`FACE_OUTER_BOUND('',${add(`EDGE_LOOP('',(${oriented.join(',')}))`)},.T.)`);
    const axis = add(`AXIS2_PLACEMENT_3D('',${point(VERTICES[face[0]])},${direction(normalOf(face))},${direction(unit(sub(VERTICES[face[1]], VERTICES[face[0]])))})`);
    return add(`ADVANCED_FACE('',(${bound}),${add(`PLANE('',${axis})`)},.T.)`);
  });
  const solid = add(`MANIFOLD_SOLID_BREP('bracket',${add(`CLOSED_SHELL('',(${faces.join(',')}))`)})`);
  const representation = add(`ADVANCED_BREP_SHAPE_REPRESENTATION('bracket',(${origin},${solid}),${context})`);
  add(`SHAPE_DEFINITION_REPRESENTATION(${shape},${representation})`);

  const styled = (colour, item) => {
    const fill = add(`FILL_AREA_STYLE('',(${add(`FILL_AREA_STYLE_COLOUR('',${add(`COLOUR_RGB('',${colour.map(stepReal).join(',')})`)})`)}))`);
    const side = add(`SURFACE_SIDE_STYLE('',(${add(`SURFACE_STYLE_FILL_AREA(${fill})`)}))`);
    const usage = add(`SURFACE_STYLE_USAGE(.BOTH.,${side})`);
    return add(`STYLED_ITEM('',(${add(`PRESENTATION_STYLE_ASSIGNMENT((${usage}))`)}),${item})`);
  };
  const styles = colouring === 'faces' ? faces.map((face, f) => styled(FACE_COLOURS[f], face))
    : colouring === 'solid' ? [styled(GREEN, solid)] : [];
  if (styles.length) add(`MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(${styles.join(',')}),${context})`);

  return [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('Prysmix test part: an L-shaped bracket'),'2;1');",
    `FILE_NAME('${name}','2026-12-03T00:00:00',('Prysmix'),('Tenuvah Designs'),'make_cad3d.mjs','make_cad3d.mjs','');`,
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
    'ENDSEC;',
    'DATA;',
    ...lines,
    'ENDSEC;',
    'END-ISO-10303-21;',
    '',
  ].join('\n');
}

// --- IGES 5.3: each face a trimmed plane (144) bounded by a composite curve of lines, coloured or not ---
const igesReal = (n) => (Number.isInteger(n) ? `${n}.0` : String(Number(n.toFixed(6))));
const holl = (s) => `${s.length}H${s}`;

function iges(name, coloured) {
  /** Each entity: its type, form, status, colour (a DE pointer to a 314, or 0) and parameters. */
  const entities = [];
  const add = (type, params, { form = 0, status = '00010000', colour = 0 } = {}) => {
    entities.push({ type, params, form, status, colour });
    return entities.length * 2 - 1;
  };
  const colours = new Map();
  const colourOf = (c) => {
    const key = c.join();
    if (!colours.has(key)) colours.set(key, add(314, c.map((v) => igesReal(Math.round(v * 1000) / 10)), { status: '00000200' }));
    return colours.get(key);
  };
  FACES.forEach((face, f) => {
    const lines = face.map((a, i) => add(110, [...VERTICES[a], ...VERTICES[face[(i + 1) % face.length]]].map(igesReal)));
    const loop = add(102, [lines.length, ...lines]);
    const [nx, ny, nz] = normalOf(face);
    const d = nx * VERTICES[face[0]][0] + ny * VERTICES[face[0]][1] + nz * VERTICES[face[0]][2];
    const plane = add(108, [nx, ny, nz, d, 0, 0, 0, 0, 0].map((v, i) => (i === 4 ? '0' : igesReal(v))));
    const boundary = add(142, [1, plane, 0, loop, 2]);
    add(144, [plane, 1, 0, boundary], { status: '00000000', colour: coloured ? -colourOf(FACE_COLOURS[f]) : 0 });
  });

  const record = (text, section, n) => `${text.padEnd(72)}${section}${String(n).padStart(7)}`;
  const wrap = (fields, width) => {
    const rows = [];
    let row = '';
    for (const field of fields) {
      if (row && row.length + field.length > width) { rows.push(row); row = ''; }
      row += field;
    }
    if (row) rows.push(row);
    return rows;
  };

  const start = [record('Prysmix test part: an L-shaped bracket, written by make_cad3d.mjs.', 'S', 1)];
  const global = [',', ';', holl('bracket'), holl(name), holl('Prysmix'), holl('make_cad3d.mjs'), '32', '38', '6', '308', '15',
    holl('bracket'), '1.0', '2', holl('MM'), '1', '1.0', holl('20261203.000000'), '1.0E-07', '40.0', holl('Prysmix'),
    holl('Tenuvah Designs'), '11', '0', holl('20261203.000000')].map((p, i) => (i < 2 ? holl(p) : p));
  const globalRows = wrap(global.map((p, i, all) => p + (i === all.length - 1 ? ';' : ',')), 72).map((t, i) => record(t, 'G', i + 1));

  const directory = [];
  const parameter = [];
  entities.forEach((ent, i) => {
    const de = i * 2 + 1;
    const fields = [ent.type, ...ent.params].map((p, k, all) => `${p}${k === all.length - 1 ? ';' : ','}`);
    const rows = wrap(fields, 64).map((t) => `${t.padEnd(64)}${String(de).padStart(8)}`);
    const first = parameter.length + 1;
    rows.forEach((t) => { parameter.push(record(t, 'P', parameter.length + 1)); });
    const f8 = (v) => String(v).padStart(8);
    directory.push(record([ent.type, first, 0, 1, 0, 0, 0, 0].map(f8).join('') + ent.status, 'D', de));
    directory.push(record([ent.type, 0, ent.colour, rows.length, ent.form, '', '', '', 0].map(f8).join(''), 'D', de + 1));
  });
  const counts = `S${String(start.length).padStart(7)}G${String(globalRows.length).padStart(7)}D${String(directory.length).padStart(7)}P${String(parameter.length).padStart(7)}`;
  return [...start, ...globalRows, ...directory, ...parameter, record(counts, 'T', 1), ''].join('\n');
}

// --- OpenCascade's own BREP text, which has no colours ---
function brep() {
  const curves = EDGES.map(([a, b]) => `1 ${VERTICES[a].join(' ')} ${unit(sub(VERTICES[b], VERTICES[a])).join(' ')}`);
  const surfaces = FACES.map((face) => {
    const n = normalOf(face);
    const x = unit(sub(VERTICES[face[1]], VERTICES[face[0]]));
    const y = [n[1] * x[2] - n[2] * x[1], n[2] * x[0] - n[0] * x[2], n[0] * x[1] - n[1] * x[0]];
    return `1 ${VERTICES[face[0]].join(' ')} ${n.join(' ')} ${x.join(' ')} ${y.join(' ')}`;
  });
  // A shape refers only to those written before it, each by its number counted from the end of the list.
  const shapes = [];
  const add = (text) => { shapes.push(text); return shapes.length; };
  const vertexIds = VERTICES.map((p) => add(`Ve\n1e-07\n${p.join(' ')}\n0 0\n\n0101101\n*`));
  const edgeIds = EDGES.map(([a, b], e) => {
    const length = Math.hypot(...sub(VERTICES[b], VERTICES[a]));
    return add(`Ed\n 1e-07 1 1 0\n1  ${e + 1} 0 0 ${length}\n0\n\n0101000\n+${vertexIds[a]} 0 -${vertexIds[b]} 0 *`);
  });
  const faceIds = FACES.map((face, f) => {
    const wire = add(`Wi\n\n0101100\n${faceEdges(face).map(({ e, along }) => `${along ? '+' : '-'}${edgeIds[e]} 0`).join(' ')} *`);
    return add(`Fa\n0  1e-07 ${f + 1} 0\n\n0111000\n+${wire} 0 *`);
  });
  const shell = add(`Sh\n\n0111100\n${faceIds.map((id) => `+${id} 0`).join(' ')} *`);
  add(`So\n\n0111100\n+${shell} 0 *`);
  const total = shapes.length;
  const renumber = (text) => text.replace(/([+-])(\d+) 0/g, (_, sign, id) => `${sign}${total + 1 - Number(id)} 0`);
  return [
    'DBRep_DrawableShape',
    '',
    'CASCADE Topology V1, (c) Matra-Datavision',
    'Locations 0',
    'Curve2ds 0',
    `Curves ${curves.length}`,
    ...curves,
    'Polygon3D 0',
    'PolygonOnTriangulations 0',
    `Surfaces ${surfaces.length}`,
    ...surfaces,
    'Triangulations 0',
    '',
    `TShapes ${total}`,
    ...shapes.map(renumber),
    '',
    '+1 0',
    '',
  ].join('\n');
}

const files = {
  'bracket.step': step('bracket.step', 'faces'),
  'bracket.stp': step('bracket.stp', 'solid'),
  'bracket.iges': iges('bracket.iges', true),
  'bracket.igs': iges('bracket.igs', false),
  'bracket.brep': brep(),
  'bracket.brp': brep(),
};
const damaged = files['bracket.step'];
// Cut off part-way through the faces, and the end of the file with them.
files['damaged.step'] = damaged.slice(0, Math.floor(damaged.length * 0.45));
for (const [name, text] of Object.entries(files)) out(name, text);

// --- Read each back as Prysmix will, and check what it gives ---
const occt = await require('occt-import-js')();
const READ = { step: 'ReadStepFile', stp: 'ReadStepFile', iges: 'ReadIgesFile', igs: 'ReadIgesFile', brep: 'ReadBrepFile', brp: 'ReadBrepFile' };
// OpenCascade gives colours in linear RGB, as Three.js takes them: the file's are sRGB.
const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const close = (a, b) => a && b && a.every((v, i) => Math.abs(v - linear(b[i])) < 0.01);
for (const name of Object.keys(files)) {
  const ext = name.slice(name.lastIndexOf('.') + 1);
  const read = occt[READ[ext]](new Uint8Array(readFileSync(join(here, name))), null);
  // A file OpenCascade can't read gives no meshes at all.
  const result = { ...read, meshes: read.meshes ?? [] };
  const triangles = result.meshes.reduce((n, m) => n + m.index.array.length / 3, 0);
  const faces = result.meshes.flatMap((m) => m.brep_faces ?? []);
  const colours = new Set(faces.map((f) => (f.color ?? []).map((v) => v.toFixed(2)).join()).filter(Boolean));
  const meshColours = new Set(result.meshes.map((m) => (m.color ?? []).map((v) => v.toFixed(2)).join()).filter(Boolean));
  console.log(`${name}: success ${result.success}, ${result.meshes.length} meshes, ${faces.length} faces, ${triangles} triangles, face colours [${[...colours].join(' | ')}], mesh colours [${[...meshColours].join(' | ')}]`);
  if (name.startsWith('damaged')) {
    if (result.success && triangles > 0) throw new Error(`${name} reads as a part`);
    continue;
  }
  if (!result.success || faces.length !== FACES.length) throw new Error(`${name} should read as ${FACES.length} faces`);
  if (ext === 'step' || ext === 'iges') {
    for (const c of [CLAY, STEEL, GOLD]) {
      if (!faces.some((f) => close(f.color, c))) throw new Error(`${name} lacks colour ${c.join()}`);
    }
  }
  if (ext === 'stp' && !result.meshes.every((m) => close(m.color, GREEN) || faces.every((f) => close(f.color, GREEN)))) {
    throw new Error(`${name} should be green`);
  }
  if (['igs', 'brep', 'brp'].includes(ext) && (colours.size || meshColours.size)) throw new Error(`${name} should have no colour`);
}
