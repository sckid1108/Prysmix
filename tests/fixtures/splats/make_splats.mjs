// Makes the Gaussian splat fixtures: one upright, standing ellipsoid of 1,600 splats, written in
// every format Prysmix opens. Run `node tests/fixtures/splats/make_splats.mjs` to remake them.
// Nothing is downloaded: .splat, .ply and .spz are written here, and .ksplat by the splat
// library's own writer (the one the viewer reads with, from node_modules).
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { SplatBufferGenerator, SplatParser } from '@mkkellogg/gaussian-splats-3d';

const out = (name) => new URL(name, import.meta.url);
const COUNT = 1600;
const RADII = [0.3, 0.5, 0.3];
/** Every splat is a round dot this wide. */
const SCALE = 0.03;
const ALPHA = 230;
const SH_C0 = 0.28209479177387814;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** Splats on an ellipsoid standing on its long axis (Y up), clay red at the foot, teal at the top. */
const splats = Array.from({ length: COUNT }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / COUNT;
  const ring = Math.sqrt(1 - y * y);
  const turn = GOLDEN * i;
  const t = (y + 1) / 2;
  return {
    position: [Math.cos(turn) * ring * RADII[0], y * RADII[1], Math.sin(turn) * ring * RADII[2]],
    colour: [183 + (60 - 183) * t, 86 + (140 - 86) * t, 60 + (150 - 60) * t].map(Math.round),
  };
});

const bytesOf = (size, write) => {
  const buffer = Buffer.alloc(size);
  write(buffer);
  return buffer;
};

// --- .splat: 32 bytes a splat: position and scale as float32, RGBA and rotation (w, x, y, z) as bytes ---
const splat = bytesOf(COUNT * 32, (b) => {
  splats.forEach(({ position, colour }, i) => {
    const at = i * 32;
    position.forEach((v, k) => b.writeFloatLE(v, at + k * 4));
    for (let k = 0; k < 3; k += 1) b.writeFloatLE(SCALE, at + 12 + k * 4);
    [...colour, ALPHA, 255, 128, 128, 128].forEach((v, k) => b.writeUInt8(v, at + 24 + k));
  });
});
writeFileSync(out('cloud.splat'), splat);

// --- .ply: binary little-endian, as 3D Gaussian Splatting writes it ---
const PROPERTIES = ['x', 'y', 'z', 'nx', 'ny', 'nz', 'f_dc_0', 'f_dc_1', 'f_dc_2', 'opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3'];
const header = ['ply', 'format binary_little_endian 1.0', 'comment Prysmix fixture: 1,600 Gaussian splats', `element vertex ${COUNT}`, ...PROPERTIES.map((p) => `property float ${p}`), 'end_header', ''].join('\n');
const logit = (p) => Math.log(p / (1 - p));
const ply = Buffer.concat([
  Buffer.from(header, 'latin1'),
  bytesOf(COUNT * PROPERTIES.length * 4, (b) => {
    splats.forEach(({ position, colour }, i) => {
      const row = [...position, 0, 0, 0, ...colour.map((c) => (c / 255 - 0.5) / SH_C0), logit(ALPHA / 255), ...Array(3).fill(Math.log(SCALE)), 1, 0, 0, 0];
      row.forEach((v, k) => b.writeFloatLE(v, (i * PROPERTIES.length + k) * 4));
    });
  }),
]);
writeFileSync(out('cloud.ply'), ply);

// --- .spz: gzip of a 16-byte header, then positions, alphas, colours, scales and rotations, each in one run ---
const FRACTIONAL_BITS = 12;
const spz = gzipSync(Buffer.concat([
  bytesOf(16, (b) => {
    b.writeUInt32LE(0x5053474e, 0); // "NGSP"
    b.writeUInt32LE(2, 4);
    b.writeUInt32LE(COUNT, 8);
    b.writeUInt8(0, 12); // no spherical harmonics
    b.writeUInt8(FRACTIONAL_BITS, 13);
  }),
  bytesOf(COUNT * 9, (b) => {
    splats.forEach(({ position }, i) => position.forEach((v, k) => {
      const fixed = Math.round(v * (1 << FRACTIONAL_BITS)) & 0xffffff;
      b.writeUIntLE(fixed, i * 9 + k * 3, 3);
    }));
  }),
  Buffer.alloc(COUNT, ALPHA),
  bytesOf(COUNT * 3, (b) => {
    splats.forEach(({ colour }, i) => colour.forEach((c, k) => {
      b.writeUInt8(Math.round(255 * (((c / 255 - 0.5) / SH_C0) * 0.15 + 0.5)), i * 3 + k);
    }));
  }),
  Buffer.alloc(COUNT * 3, Math.round((Math.log(SCALE) + 10) * 16)),
  Buffer.alloc(COUNT * 3, 128),
]));
writeFileSync(out('cloud.spz'), spz);

// --- .ksplat: the library's own, from the .splat above ---
const array = SplatParser.parseStandardSplatToUncompressedSplatArray(splat.buffer.slice(splat.byteOffset, splat.byteOffset + splat.byteLength));
const ksplat = SplatBufferGenerator.getStandardGenerator(1, 0).generateFromUncompressedSplatArray(array);
writeFileSync(out('cloud.ksplat'), Buffer.from(ksplat.bufferData));
