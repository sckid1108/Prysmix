import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { isViewableFile, VIEWABLE_EXTENSIONS } from '../../src/shared/formats';

interface Manifest {
  name: string;
  title: string;
  portable?: unknown;
  icon: string;
  about?: unknown;
  windows: { icon: string };
  linux: { icon: string };
  fileExtensions: string[];
}

const root = new URL('../../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('tinyjs.json', root), 'utf8')) as Manifest;

type Rgba = [number, number, number, number];

interface Png {
  width: number;
  height: number;
  pixel(x: number, y: number): Rgba;
}

/** Decodes an 8-bit, non-interlaced RGBA PNG, the format the icons are saved in. */
function readPng(file: URL): Png {
  const bytes = readFileSync(file);
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  expect([bytes[24], bytes[25], bytes[28]], 'bit depth, colour type (RGBA), interlace').toEqual([8, 6, 0]);

  const idat: Buffer[] = [];
  for (let at = 8; at < bytes.length; ) {
    const length = bytes.readUInt32BE(at);
    if (bytes.toString('latin1', at + 4, at + 8) === 'IDAT') idat.push(bytes.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const raw = inflateSync(Buffer.concat(idat));

  const stride = width * 4;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const value = raw[y * (stride + 1) + 1 + i] ?? 0;
      const left = i >= 4 ? (out[y * stride + i - 4] ?? 0) : 0;
      const up = y > 0 ? (out[(y - 1) * stride + i] ?? 0) : 0;
      const upLeft = i >= 4 && y > 0 ? (out[(y - 1) * stride + i - 4] ?? 0) : 0;
      let predicted = 0;
      if (filter === 1) predicted = left;
      else if (filter === 2) predicted = up;
      else if (filter === 3) predicted = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const [pa, pb, pc] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - upLeft)];
        predicted = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      }
      out[y * stride + i] = (value + predicted) & 0xff;
    }
  }
  return {
    width,
    height,
    pixel: (x, y) => [...out.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)] as Rgba,
  };
}

/** An extension as both files mean it: lower case, without a leading dot. */
const normalizeExtension = (ext: string): string => ext.replace(/^\./, '').toLowerCase();

/**
 * How a registered extension list differs from the supported set: the supported ones
 * it leaves out, those it adds, and those it lists more than once.
 */
function extensionMismatch(registered: readonly string[], supported: Iterable<string>) {
  const listed = registered.map(normalizeExtension);
  const wanted = new Set([...supported].map(normalizeExtension));
  const have = new Set(listed);
  return {
    missing: [...wanted].filter((ext) => !have.has(ext)).sort(),
    extra: [...have].filter((ext) => !wanted.has(ext)).sort(),
    repeated: [...new Set(listed.filter((ext, i) => listed.indexOf(ext) !== i))].sort(),
  };
}

const NO_MISMATCH = { missing: [], extra: [], repeated: [] };

describe('tinyjs.json', () => {
  // tinyjs adds the built app to Open with for exactly these extensions, on Windows, Linux and macOS.
  it('registers exactly the file types the running release can show', () => {
    expect(extensionMismatch(manifest.fileExtensions, VIEWABLE_EXTENSIONS)).toEqual(NO_MISMATCH);
  });

  it('reads the two lists alike whatever their case or leading dot', () => {
    expect(extensionMismatch(['.PNG', 'Jpg'], ['png', '.jpg'])).toEqual(NO_MISMATCH);
  });

  it('catches an extension added to only one of the two lists', () => {
    const supported = [...VIEWABLE_EXTENSIONS];
    expect(extensionMismatch([...manifest.fileExtensions, 'xyz'], supported)).toEqual({ ...NO_MISMATCH, extra: ['xyz'] });
    expect(extensionMismatch(manifest.fileExtensions, [...supported, 'xyz'])).toEqual({ ...NO_MISMATCH, missing: ['xyz'] });
    expect(extensionMismatch([...manifest.fileExtensions, '.MP4'], supported)).toEqual({ ...NO_MISMATCH, repeated: ['mp4'] });
  });

  it('registers no type from a later release, and every 3D type v1.2 shows', () => {
    const later = manifest.fileExtensions.filter((ext) => !isViewableFile(`file.${ext}`));
    expect(later).toEqual([]);
    expect(manifest.fileExtensions).toContain('glb');
    for (const ext of ['splat', 'ksplat', 'spz']) expect(manifest.fileExtensions).toContain(ext);
    for (const ext of ['step', 'stp', 'iges', 'igs', 'brep', 'brp']) expect(manifest.fileExtensions).toContain(ext);
  });

  // With "portable": true, tinyjs v0.83.1 looks for `data` beside the exe on Windows, and for
  // "<title> Data" beside the app's folder on Linux and beside the .app on macOS
  // (docs/tinyjs/runtime/bridge.js portableDataDir, docs/tinyjs/docs/docs/portable-apps.md).
  // On Windows the patched tinyjs (patches/tinyjs) makes `data` itself and never uses %APPDATA%.
  it('runs portable from the folders release/README.txt describes', () => {
    expect(manifest.portable).toBe(true);
    const readme = readFileSync(new URL('release/README.txt', root), 'utf8');
    expect(readme).toContain(`makes a folder called data next to ${manifest.name}.exe`);
    expect(readme).toContain(`a folder called ${manifest.title} Data, next to the Prysmix folder`);
    expect(readme).toContain(`called ${manifest.title} Data next to ${manifest.title}.app`);
  });

  it('uses the Prysmix About box, not the tinyjs one', () => {
    expect(manifest).not.toHaveProperty('about');
    expect(existsSync(new URL('assets/Credits.html', root))).toBe(false);
  });

  // tinyjs reads these from the project root and skips the icon silently when the file is missing.
  it('points its icon fields at icon files that exist from the project root', () => {
    expect(manifest.icon).toBe('assets/icon.png');
    // tinyjs v0.78.0 loads the Windows icon through GDI+ from a PNG (launcher-win.cc embed_icon and
    // icon_from_png), so windows.icon is a PNG, not the .ico.
    expect(manifest.windows.icon).toBe('assets/icon.png');
    expect(manifest.linux.icon).toBe('assets/icon-512.png');
    for (const icon of [manifest.icon, manifest.windows.icon, manifest.linux.icon]) {
      expect(existsSync(new URL(icon, root)), icon).toBe(true);
    }
  });

  it('makes every size in assets/icon.ico exactly square, with the sizes Windows asks for', () => {
    const ico = readFileSync(new URL('assets/icon.ico', root));
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2)], 'reserved, type (icon)').toEqual([0, 1]);
    const count = ico.readUInt16LE(4);
    const sizes = [];
    for (let i = 0; i < count; i++) {
      // A stored 0 means 256. Take the real size from the PNG header the entry holds.
      const [w, h] = [ico[6 + 16 * i] || 256, ico[7 + 16 * i] || 256];
      const at = ico.readUInt32LE(6 + 16 * i + 12);
      expect([ico.readUInt32BE(at + 16), ico.readUInt32BE(at + 20)], `PNG size of entry ${w}x${h}`).toEqual([w, h]);
      expect(w, `entry ${i} is square`).toBe(h);
      sizes.push(w);
    }
    expect(sizes).toEqual(expect.arrayContaining([16, 32, 48, 256]));
    expect(new Set(sizes).size, 'no size twice').toBe(sizes.length);
  });

  // Points are given on a 1024 grid and scaled to each icon's size.
  it.each([
    [manifest.icon, 1024],
    [manifest.linux.icon, 512],
  ])('draws %s from reference/Icon.jpg: the dark rounded tile with transparent corners', (name, size) => {
    const png = readPng(new URL(name, root));
    expect([png.width, png.height]).toEqual([size, size]);
    const at = (x: number, y: number): Rgba => png.pixel(Math.round((x * size) / 1024), Math.round((y * size) / 1024));

    // Outside the rounded tile, the light background of Icon.jpg is cut away.
    for (const [x, y] of [[3, 3], [1020, 3], [3, 1020], [1020, 1020]] as const) {
      expect(at(x, y)[3], `alpha at corner ${x},${y}`).toBe(0);
    }
    // The tile itself is opaque dark navy right across, up to its edges.
    for (const [x, y] of [[512, 40], [40, 512], [984, 512], [512, 984]] as const) {
      const [r, g, b, a] = at(x, y);
      expect({ x, y, a, dark: r < 30 && g < 30 && b < 40 }).toEqual({ x, y, a: 255, dark: true });
    }
    // The orange HTML5 badge in the lower right of the artwork.
    const [r, g, b, a] = at(764, 655);
    expect({ a, orange: r > 200 && g > 90 && g < 160 && b < 80 }).toEqual({ a: 255, orange: true });
  });
});

describe("the Windows release's tinyjs patch", () => {
  const workflow = readFileSync('.github/workflows/release.yml', 'utf8');
  const env = (name: string): string => new RegExp(`^  ${name}: (\\S+)$`, 'm').exec(workflow)?.[1] ?? '';

  it('names every patch in patches/tinyjs, in order, for the release to require', () => {
    const patches = readdirSync('patches/tinyjs').filter((f) => f.endsWith('.patch')).sort();
    expect(patches.length).toBeGreaterThan(0);
    expect(env('TINYJS_PATCHES')).toBe(patches.join(','));
  });

  it('pins the tinyjs source commit the patch is built on, and checks the built files', () => {
    expect(env('TINYJS_SOURCE_COMMIT')).toMatch(/^[0-9a-f]{40}$/);
    expect(workflow).toContain('$env:TINYJS_SOURCE_COMMIT');
    expect(workflow).toContain("'windowsPortableDir'");
    expect(workflow).toContain("'recreating the webviews'");
  });

  it('keeps the patch byte for byte: git never converts its line ends', () => {
    expect(readFileSync('.gitattributes', 'utf8')).toMatch(/^patches\/\*\*\/\*\.patch -text$/m);
  });
});
