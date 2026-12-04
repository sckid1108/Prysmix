// Writes the 3D mesh fixtures in this folder: one faceted, twisted vessel in every
// mesh format Prysmix shows (spec/requirements/models-3d), plus the cases its tests need.
// Run from the repository root: node tests/fixtures/model3d/make_model3d.mjs
// Everything is generated here from code, so the files are Prysmix's own (GPLv3).
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { strToU8, zipSync } from 'three/examples/jsm/libs/fflate.module.js';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const out = (name, data) => {
  writeFileSync(join(here, name), data);
  const size = statSync(join(here, name)).size;
  if (size > 2 * 1024 * 1024) throw new Error(`${name} is over 2 MB`);
  console.log(`${name}\t${size} B`);
};
mkdirSync(here, { recursive: true });

// --- The vessel: 12 sides, 9 rings, each ring turned a little more, closed at the foot ---
const SIDES = 12;
const RINGS = 9;
const HEIGHT = 2;
const positions = [];
const uvs = [];
for (let r = 0; r < RINGS; r += 1) {
  const t = r / (RINGS - 1);
  const radius = 0.38 + 0.42 * Math.sin(Math.PI * (0.15 + 0.8 * t)) - (t > 0.9 ? 0.08 : 0);
  const twist = t * 0.9;
  for (let s = 0; s < SIDES; s += 1) {
    const a = (s / SIDES) * Math.PI * 2 + twist;
    positions.push(radius * Math.cos(a), t * HEIGHT, radius * Math.sin(a));
    uvs.push(s / SIDES, t);
  }
}
const footCentre = positions.length / 3;
positions.push(0, 0, 0);
uvs.push(0.5, 0);
/** Triangles, counter-clockwise seen from outside. */
const triangles = [];
for (let r = 0; r < RINGS - 1; r += 1) {
  for (let s = 0; s < SIDES; s += 1) {
    const a = r * SIDES + s;
    const b = r * SIDES + ((s + 1) % SIDES);
    const c = a + SIDES;
    const d = b + SIDES;
    triangles.push([a, c, b], [b, c, d]);
  }
}
for (let s = 0; s < SIDES; s += 1) triangles.push([footCentre, s, (s + 1) % SIDES]);
const vertexCount = positions.length / 3;
const vertex = (i) => positions.slice(i * 3, i * 3 + 3);
const CLAY = [0.75, 0.42, 0.3];

function faceNormal([a, b, c]) {
  const [ax, ay, az] = vertex(a);
  const [bx, by, bz] = vertex(b);
  const [cx, cy, cz] = vertex(c);
  const u = [bx - ax, by - ay, bz - az];
  const v = [cx - ax, cy - ay, cz - az];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const len = Math.hypot(...n) || 1;
  return n.map((x) => x / len);
}

const fmt = (x) => Number(x.toFixed(6)).toString();

// --- A tiny PNG texture: 8x8 checks in two clay tones ---
function crc32(bytes) {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}
function png(width, height, pixel) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) raw.set(pixel(x, y), y * (width * 3 + 1) + 1 + x * 3);
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
out('clay.png', png(8, 8, (x, y) => ((x + y) % 2 ? [0xc8, 0x6e, 0x4b] : [0x8f, 0x3f, 0x27])));

// --- glTF ---
const f32 = (values) => Buffer.from(new Float32Array(values).buffer);
const u16 = (values) => Buffer.from(new Uint16Array(values).buffer);
const pad4 = (buffer, fill = 0) => Buffer.concat([buffer, Buffer.alloc((4 - (buffer.length % 4)) % 4, fill)]);
const bounds = () => {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vertexCount; i += 1) vertex(i).forEach((x, k) => { min[k] = Math.min(min[k], x); max[k] = Math.max(max[k], x); });
  return { min, max };
};

/** A glTF of the vessel. Options: a texture image URI, more images in other slots, whether the clay stays under the texture, an animation, and what the buffer URI is. */
function gltf({ image, animate = false, bufferUri, extraImages = [], keepTint = false } = {}) {
  const parts = [];
  const views = [];
  const add = (data, target) => {
    const offset = parts.reduce((n, p) => n + p.length, 0);
    const padded = pad4(data);
    parts.push(padded);
    views.push({ buffer: 0, byteOffset: offset, byteLength: data.length, ...(target ? { target } : {}) });
    return views.length - 1;
  };
  const accessors = [
    { bufferView: add(f32(positions), 34962), componentType: 5126, count: vertexCount, type: 'VEC3', ...bounds() },
    { bufferView: add(u16(triangles.flat()), 34963), componentType: 5123, count: triangles.length * 3, type: 'SCALAR' },
  ];
  const attributes = { POSITION: 0 };
  if (image) {
    accessors.push({ bufferView: add(f32(uvs), 34962), componentType: 5126, count: vertexCount, type: 'VEC2' });
    attributes.TEXCOORD_0 = accessors.length - 1;
  }
  const json = {
    asset: { version: '2.0', generator: 'Prysmix make_model3d.mjs' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'vessel', mesh: 0 }],
    meshes: [{ primitives: [{ attributes, indices: 1, material: 0 }] }],
    materials: [{ name: 'clay', pbrMetallicRoughness: { baseColorFactor: [...CLAY, 1], metallicFactor: 0, roughnessFactor: 0.7, ...(image ? { baseColorTexture: { index: 0 } } : {}) } }],
    accessors,
    bufferViews: views,
  };
  if (image) {
    // A texture that shows multiplies the factor, so it's white; a picture that can't load leaves the clay.
    if (!keepTint) json.materials[0].pbrMetallicRoughness.baseColorFactor = [1, 1, 1, 1];
    json.images = [{ uri: image }, ...extraImages.map((uri) => ({ uri }))];
    json.textures = json.images.map((_, source) => ({ source }));
    // Every other image fills another texture slot of the one material the vessel wears, so the loader asks for it.
    // The TEXCOORD_0 the vessel carries is the one these slots read.
    const slots = ['emissiveTexture', 'normalTexture', 'occlusionTexture'];
    if (extraImages.length > slots.length) throw new Error(`Only ${String(slots.length)} extra images have a slot`);
    extraImages.forEach((_, i) => { json.materials[0][slots[i]] = { index: i + 1 }; });
  }
  if (animate) {
    const times = [0, 1, 2, 3, 4];
    const quats = times.flatMap((t) => [0, Math.sin((t * Math.PI) / 4), 0, Math.cos((t * Math.PI) / 4)]);
    accessors.push({ bufferView: add(f32(times)), componentType: 5126, count: times.length, type: 'SCALAR', min: [0], max: [4] });
    accessors.push({ bufferView: add(f32(quats)), componentType: 5126, count: times.length, type: 'VEC4' });
    json.animations = [{ name: 'turn', samplers: [{ input: accessors.length - 2, output: accessors.length - 1, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }] }];
  }
  const bin = Buffer.concat(parts);
  json.buffers = [{ byteLength: bin.length, ...(bufferUri === undefined ? {} : { uri: bufferUri === 'data' ? `data:application/octet-stream;base64,${bin.toString('base64')}` : bufferUri }) }];
  return { json, bin };
}

function glb({ json, bin }) {
  const text = pad4(Buffer.from(JSON.stringify(json)), 0x20);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32LE(data.length, 0);
    head.writeUInt32LE(type, 4);
    return Buffer.concat([head, data]);
  };
  return Buffer.concat([header, chunk(0x4e4f534a, text), chunk(0x004e4942, bin)]);
}

out('vessel.glb', glb(gltf({ animate: true })));
{
  const textured = gltf({ image: 'clay.png', bufferUri: 'textured.bin' });
  out('textured.gltf', JSON.stringify(textured.json, null, 1));
  out('textured.bin', textured.bin);
}
{
  // Its geometry is inline. Its images are a missing file, and three that leave the folder or point to the web.
  // All four are on the one material the vessel wears (base colour, emissive, normal and occlusion), so the
  // loader asks for each, and none of them can load: the vessel stays clay.
  const refs = gltf({ image: 'gone.png', bufferUri: 'data', keepTint: true, extraImages: ['../outside.png', 'https://example.com/clay.png', 'C:\\Windows\\clay.png'] });
  out('references.gltf', JSON.stringify(refs.json, null, 1));
}

// --- Draco: the same vessel, its geometry compressed with KHR_draco_mesh_compression ---
{
  // Wrapped: the module has its own `then`, so resolving with it bare would never settle.
  const { encoderModule } = await new Promise((resolve) => {
    // A plain Emscripten script that defines DracoEncoderModule. Given Node's globals, it starts up as it would under Node.
    const path = require.resolve('three/examples/jsm/libs/draco/draco_encoder.js');
    const run = new Function('require', 'module', '__dirname', '__filename', 'process', `${readFileSync(path, 'utf8')}\nreturn DracoEncoderModule;`);
    const factory = run(require, { exports: {} }, dirname(path), path, process);
    factory({ onModuleLoaded: (loaded) => { resolve({ encoderModule: loaded }); } });
  });
  const encoder = new encoderModule.Encoder();
  const builder = new encoderModule.MeshBuilder();
  const mesh = new encoderModule.Mesh();
  builder.AddFacesToMesh(mesh, triangles.length, new Uint32Array(triangles.flat()));
  const position = builder.AddFloatAttributeToMesh(mesh, encoderModule.POSITION, vertexCount, 3, new Float32Array(positions));
  encoder.SetEncodingMethod(encoderModule.MESH_EDGEBREAKER_ENCODING);
  const array = new encoderModule.DracoInt8Array();
  const length = encoder.EncodeMeshToDracoBuffer(mesh, array);
  if (!length) throw new Error('Draco could not encode the vessel');
  const compressed = Buffer.alloc(length);
  for (let i = 0; i < length; i += 1) compressed[i] = array.GetValue(i);
  for (const made of [array, mesh, builder, encoder]) encoderModule.destroy(made);
  const bin = pad4(compressed);
  const json = {
    asset: { version: '2.0', generator: 'Prysmix make_model3d.mjs' },
    extensionsUsed: ['KHR_draco_mesh_compression'],
    extensionsRequired: ['KHR_draco_mesh_compression'],
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'vessel', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0, extensions: { KHR_draco_mesh_compression: { bufferView: 0, attributes: { POSITION: position } } } }] }],
    materials: [{ name: 'clay', pbrMetallicRoughness: { baseColorFactor: [...CLAY, 1], metallicFactor: 0, roughnessFactor: 0.7 } }],
    accessors: [
      { componentType: 5126, count: vertexCount, type: 'VEC3', ...bounds() },
      { componentType: 5125, count: triangles.length * 3, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: length }],
    buffers: [{ byteLength: bin.length }],
  };
  out('draco.glb', glb({ json, bin }));
}

// --- OBJ, with its .mtl and texture beside it ---
out('vessel.mtl', ['# Prysmix fixture', 'newmtl clay', `Kd ${CLAY.join(' ')}`, 'map_Kd -s 1 1 1 clay.png', ''].join('\n'));
out('vessel.obj', [
  '# Prysmix fixture: a faceted vessel',
  'mtllib vessel.mtl',
  ...Array.from({ length: vertexCount }, (_, i) => `v ${vertex(i).map(fmt).join(' ')}`),
  ...Array.from({ length: vertexCount }, (_, i) => `vt ${fmt(uvs[i * 2])} ${fmt(uvs[i * 2 + 1])}`),
  'usemtl clay',
  ...triangles.map((t) => `f ${t.map((i) => `${String(i + 1)}/${String(i + 1)}`).join(' ')}`),
  '',
].join('\n'));

// --- STL (binary) ---
{
  const stl = Buffer.alloc(84 + triangles.length * 50);
  stl.write('Prysmix fixture: a faceted vessel', 0, 'latin1');
  stl.writeUInt32LE(triangles.length, 80);
  triangles.forEach((t, i) => {
    const at = 84 + i * 50;
    [...faceNormal(t), ...t.flatMap(vertex)].forEach((x, k) => { stl.writeFloatLE(x, at + k * 4); });
  });
  out('vessel.stl', stl);
}

// --- PLY: an ASCII mesh with vertex colours, and a Gaussian splat's header ---
out('vessel.ply', [
  'ply', 'format ascii 1.0', 'comment Prysmix fixture: a faceted vessel',
  `element vertex ${String(vertexCount)}`, 'property float x', 'property float y', 'property float z',
  'property uchar red', 'property uchar green', 'property uchar blue',
  `element face ${String(triangles.length)}`, 'property list uchar int vertex_indices', 'end_header',
  ...Array.from({ length: vertexCount }, (_, i) => {
    const shade = 0.75 + 0.25 * (vertex(i)[1] / HEIGHT);
    return `${vertex(i).map(fmt).join(' ')} ${CLAY.map((c) => String(Math.round(c * shade * 255))).join(' ')}`;
  }),
  ...triangles.map((t) => `3 ${t.join(' ')}`),
  '',
].join('\n'));
{
  const props = ['x', 'y', 'z', 'nx', 'ny', 'nz', 'f_dc_0', 'f_dc_1', 'f_dc_2', 'opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3'];
  const rows = Array.from({ length: 4 }, (_, i) => props.map((_, k) => fmt(k < 3 ? (i - 1.5) * (k + 1) * 0.1 : 0.1)).join(' '));
  out('splat.ply', ['ply', 'format ascii 1.0', 'comment Prysmix fixture: four Gaussian splats', 'element vertex 4', ...props.map((p) => `property float ${p}`), 'end_header', ...rows, ''].join('\n'));
}

// --- FBX (ASCII 7.4) ---
{
  const polygonIndices = triangles.flatMap(([a, b, c]) => [a, b, -c - 1]);
  out('vessel.fbx', [
    '; FBX 7.4.0 project file',
    '; Prysmix fixture: a faceted vessel',
    'FBXHeaderExtension:  {',
    '\tFBXHeaderVersion: 1003',
    '\tFBXVersion: 7400',
    '}',
    'Objects:  {',
    '\tGeometry: 1000, "Geometry::vessel", "Mesh" {',
    `\t\tVertices: *${String(positions.length)} {`,
    `\t\t\ta: ${positions.map(fmt).join(',')}`,
    '\t\t}',
    `\t\tPolygonVertexIndex: *${String(polygonIndices.length)} {`,
    `\t\t\ta: ${polygonIndices.join(',')}`,
    '\t\t}',
    '\t\tGeometryVersion: 124',
    '\t}',
    '\tModel: 2000, "Model::vessel", "Mesh" {',
    '\t\tVersion: 232',
    '\t}',
    '\tMaterial: 3000, "Material::clay", "" {',
    '\t\tShadingModel: "phong"',
    '\t\tProperties70:  {',
    `\t\t\tP: "DiffuseColor", "Color", "", "A",${CLAY.join(',')}`,
    '\t\t}',
    '\t}',
    '}',
    'Connections:  {',
    '\tC: "OO",1000,2000',
    '\tC: "OO",3000,2000',
    '\tC: "OO",2000,0',
    '}',
    '',
  ].join('\n'));
}

// --- Collada ---
out('vessel.dae', `<?xml version="1.0" encoding="utf-8"?>
<!-- Prysmix fixture: a faceted vessel -->
<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">
  <asset><unit name="meter" meter="1"/><up_axis>Y_UP</up_axis></asset>
  <library_effects><effect id="clay-fx"><profile_COMMON><technique sid="common"><lambert><diffuse><color>${CLAY.join(' ')} 1</color></diffuse></lambert></technique></profile_COMMON></effect></library_effects>
  <library_materials><material id="clay" name="clay"><instance_effect url="#clay-fx"/></material></library_materials>
  <library_geometries><geometry id="vessel-mesh" name="vessel"><mesh>
    <source id="vessel-pos"><float_array id="vessel-pos-array" count="${String(positions.length)}">${positions.map(fmt).join(' ')}</float_array>
      <technique_common><accessor source="#vessel-pos-array" count="${String(vertexCount)}" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source>
    <vertices id="vessel-verts"><input semantic="POSITION" source="#vessel-pos"/></vertices>
    <triangles material="clay" count="${String(triangles.length)}"><input semantic="VERTEX" source="#vessel-verts" offset="0"/><p>${triangles.flat().join(' ')}</p></triangles>
  </mesh></geometry></library_geometries>
  <library_visual_scenes><visual_scene id="scene"><node id="vessel" name="vessel"><instance_geometry url="#vessel-mesh"><bind_material><technique_common><instance_material symbol="clay" target="#clay"/></technique_common></bind_material></instance_geometry></node></visual_scene></library_visual_scenes>
  <scene><instance_visual_scene url="#scene"/></scene>
</COLLADA>
`);

// --- 3DS: Z-up, as 3ds Max writes it ---
{
  const chunk = (id, ...body) => {
    const data = Buffer.concat(body);
    const head = Buffer.alloc(6);
    head.writeUInt16LE(id, 0);
    head.writeUInt32LE(6 + data.length, 2);
    return Buffer.concat([head, data]);
  };
  const cstr = (s) => Buffer.from(`${s}\0`, 'latin1');
  const u16le = (...values) => { const b = Buffer.alloc(values.length * 2); values.forEach((v, i) => b.writeUInt16LE(v, i * 2)); return b; };
  const u32le = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; };
  const f32le = (values) => { const b = Buffer.alloc(values.length * 4); values.forEach((v, i) => b.writeFloatLE(v, i * 4)); return b; };
  const zUp = Array.from({ length: vertexCount }, (_, i) => { const [x, y, z] = vertex(i); return [x, -z, y]; }).flat();
  const faces = Buffer.concat(triangles.map((t) => u16le(...t, 0)));
  const file = chunk(0x4d4d,
    chunk(0x0002, u32le(3)),
    chunk(0x3d3d,
      chunk(0x3d3e, u32le(3)),
      chunk(0xafff, chunk(0xa000, cstr('clay')), chunk(0xa020, chunk(0x0011, Buffer.from(CLAY.map((c) => Math.round(c * 255)))))),
      chunk(0x4000, cstr('vessel'),
        chunk(0x4100,
          chunk(0x4110, u16le(vertexCount), f32le(zUp)),
          chunk(0x4120, u16le(triangles.length), faces, chunk(0x4130, cstr('clay'), u16le(triangles.length, ...triangles.map((_, i) => i))))))));
  out('vessel.3ds', file);
}

// --- 3MF: Z-up, in millimetres, as the 3MF core spec has it ---
{
  const verts = Array.from({ length: vertexCount }, (_, i) => { const [x, y, z] = vertex(i).map((v) => v * 50); return `<vertex x="${fmt(x)}" y="${fmt(-z)}" z="${fmt(y)}"/>`; }).join('');
  const tris = triangles.map(([a, b, c]) => `<triangle v1="${String(a)}" v2="${String(b)}" v3="${String(c)}"/>`).join('');
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
 <metadata name="Title">Prysmix fixture: a faceted vessel</metadata>
 <resources>
  <basematerials id="1"><base name="clay" displaycolor="#BF6B4DFF"/></basematerials>
  <object id="2" type="model" pid="1" pindex="0"><mesh><vertices>${verts}</vertices><triangles>${tris}</triangles></mesh></object>
 </resources>
 <build><item objectid="2"/></build>
</model>
`;
  const types = '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
  const rels = '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
  out('vessel.3mf', zipSync({ '[Content_Types].xml': strToU8(types), '_rels/.rels': strToU8(rels), '3D/3dmodel.model': strToU8(model) }, { mtime: new Date('2026-12-03T00:00:00Z') }));
}

// --- USDZ: an uncompressed zip holding one ASCII USD layer ---
{
  const usda = `#usda 1.0
(
    doc = "Prysmix fixture: a faceted vessel"
    metersPerUnit = 1
    upAxis = "Y"
)

def Xform "Root"
{
    def Mesh "vessel"
    {
        int[] faceVertexCounts = [${triangles.map(() => '3').join(', ')}]
        int[] faceVertexIndices = [${triangles.flat().join(', ')}]
        point3f[] points = [${Array.from({ length: vertexCount }, (_, i) => `(${vertex(i).map(fmt).join(', ')})`).join(', ')}]
        rel material:binding = </Root/Materials/clay>
    }

    def "Materials"
    {
        def Material "clay"
        {
            token outputs:surface.connect = </Root/Materials/clay/Surface.outputs:surface>

            def Shader "Surface"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor = (${CLAY.join(', ')})
                float inputs:roughness = 0.7
                token outputs:surface
            }
        }
    }
}
`;
  out('vessel.usdz', zipSync({ 'vessel.usda': [strToU8(usda), { level: 0 }] }, { mtime: new Date('2026-12-03T00:00:00Z') }));
}
