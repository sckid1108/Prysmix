import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'vite';
import { beforeAll, describe, expect, it } from 'vitest';

/** The file's text with LF line endings, whatever the checkout's setting. */
const read = (path: string): string =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const html = read('src/frontend/index.html');
const licences = read('release/THIRD_PARTY_LICENSES.txt');
const pkg = JSON.parse(read('package.json')) as { version: string; dependencies: Record<string, string> };
const tinyjs = JSON.parse(read('tinyjs.json')) as { version: string };

const bar = '='.repeat(78);

/** A section of THIRD_PARTY_LICENSES.txt, from its version line to the next heading. */
const section = (name: string): string => licences.split(`\n${name}\n${bar}\n`)[1]?.split(`\n${bar}\n`)[0] ?? '';

/** The libraries that run the app rather than being bundled into it. */
const RUNTIME = ['tinyjs', 'txiki.js'];

/** Libraries compiled into an npm package's own code or WebAssembly, each with a section of its own. */
const BUILT_INTO: Record<string, string[]> = {
  '@imagemagick/magick-wasm': ['ImageMagick'],
  '@mlightcad/libredwg-web': ['LibreDWG'],
  'occt-import-js': ['OpenCascade'],
  // mpegts.js's dist build, which the media viewer imports.
  'mpegts.js': ['es6-promise', 'events'],
  // All in libarchive.wasm, which names them and their versions (archive_version_details).
  'libarchive-wasm': ['libarchive', 'zlib', 'liblzma', 'bzip2'],
  FFmpeg: ['Emscripten'],
  // Its THIRD_PARTY_NOTICES.md says so.
  '@aiden0z/pptx-renderer': ['mtx-decompressor'],
};

/** Other projects' files copied into src, each with the library it comes from. */
const COPIED_IN: [path: string, library: string][] = [
  ['/src/frontend/books/vendor/foliate-mobi.js', 'foliate-js'],
  // Built by scripts/ffmpeg/build.sh.
  ...['demux.js', 'demux.wasm', 'decode.js', 'decode.wasm'].map((file): [string, string] => [`/src/frontend/media/ffmpeg/${file}`, 'FFmpeg']),
];

/**
 * Folders in npm packages that hold other projects' code or data, each with the library its files come from, by
 * path prefix within the folder. A file there that no prefix matches comes back as its own path, so it can't pass
 * as the package that carries it.
 */
const PARTS: { folder: RegExp; parts: [string, string][] }[] = [
  {
    folder: /^three\/examples\/jsm\/libs\/(.+)$/,
    parts: [
      ['draco/', 'Draco'],
      ['basis/', 'Basis Universal'],
      ['meshopt_decoder.module.js', 'meshoptimizer'],
      ['fflate.module.js', 'fflate'],
      ['ktx-parse.module.js', 'ktx-parse'],
      ['zstddec.module.js', 'zstddec'],
    ],
  },
  {
    // pdf.js's standard fonts, character maps and WebAssembly decoders, which the PDF viewer bundles as files.
    folder: /^pdfjs-dist\/((?:standard_fonts|cmaps|wasm|iccs)\/.+)$/,
    parts: [
      ['standard_fonts/Foxit', 'Foxit fonts'],
      ['standard_fonts/Liberation', 'Liberation fonts'],
      ['cmaps/', 'Adobe CMaps'],
      ['wasm/openjpeg', 'OpenJPEG'],
      ['wasm/jbig2', 'JBIG2 decoder'],
      ['wasm/qcms', 'qcms'],
    ],
  },
];

/**
 * Libraries compiled into another package's built code, each found by the version stamp it leaves in the bundle.
 * core-js, in pdf.js's legacy build, records its version and copyright in a shared store, minified or not.
 */
const STAMPS: [string, RegExp][] = [
  ['core-js', /version:\s*["'`]([\d.]+)["'`],\s*mode:[^,]*,\s*copyright:\s*["'`][^"'`]*Denis Pushkarev/g],
];

/** The library a bundled module comes from, or null for the project's own code and the build tool's helpers. */
function libraryOf(id: string): string | null {
  // Asset names can be relative to the project root, so give every path a leading slash.
  const path = `/${id.replace(/\\/g, '/').replace(/\?.*$/, '')}`;
  const at = path.lastIndexOf('/node_modules/');
  if (at < 0) return COPIED_IN.find(([file]) => path.endsWith(file))?.[1] ?? null;
  const rest = path.slice(at + '/node_modules/'.length);
  for (const { folder, parts } of PARTS) {
    const file = folder.exec(rest)?.[1];
    if (file !== undefined) return parts.find(([prefix]) => file.startsWith(prefix))?.[1] ?? rest;
  }
  const [scope = '', name = ''] = rest.split('/');
  return scope.startsWith('@') ? `${scope}/${name}` : scope;
}

/** What `npm run build` puts into dist-frontend/ and dist-backend/. */
interface Build {
  /** Every module and asset file, by its source path. */
  ids: string[];
  /** The versions of each STAMPS library found in the built code. */
  stamped: Map<string, Set<string>>;
}

async function scanBuild(): Promise<Build> {
  const ids = new Set<string>();
  const stamped = new Map<string, Set<string>>();
  const collect = (): Plugin => ({
    name: 'collect-bundled-modules',
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        // Assets too: a WASM file a package loads with new URL() is only an asset, never a module.
        for (const id of file.type === 'chunk' ? file.moduleIds : file.originalFileNames) ids.add(id);
        // A script can be an asset as well, as pdf.js's worker is.
        if (!/\.m?js$/.test(file.fileName)) continue;
        const code = file.type === 'chunk' ? file.code : typeof file.source === 'string' ? file.source : new TextDecoder().decode(file.source);
        for (const [lib, stamp] of STAMPS) {
          for (const [, version = ''] of code.matchAll(stamp)) stamped.set(lib, (stamped.get(lib) ?? new Set()).add(version));
        }
      }
    },
  });
  const configFile = fileURLToPath(new URL('../../vite.config.ts', import.meta.url));
  for (const mode of ['production', 'backend']) {
    await build({ configFile, mode, logLevel: 'silent', build: { write: false }, plugins: [collect()], worker: { plugins: () => [collect()] } });
  }
  return { ids: [...ids], stamped };
}

/** The About box's credits as [name, licence] pairs. */
function credits(): [string, string][] {
  const section = /<section class="credits">([\s\S]*?)<\/section>/.exec(html)?.[1] ?? '';
  return [...section.matchAll(/<dt>([^<]+)<\/dt>\s*<dd>([^<]+)<\/dd>/g)].map((m): [string, string] => [m[1] ?? '', m[2] ?? '']);
}

/** The names that head each section of THIRD_PARTY_LICENSES.txt. */
function sectionNames(): string[] {
  return [...licences.matchAll(/^={78}\n(.+)\n={78}$/gm)].map((m) => m[1] ?? '');
}

describe('About box credits and THIRD_PARTY_LICENSES.txt', () => {
  it('credits the shipped libraries, with tinyjs as MIT', () => {
    expect(credits()).toEqual([
      ['tinyjs', 'MIT'],
      ['txiki.js', 'MIT'],
      ['@imagemagick/magick-wasm', 'Apache-2.0'],
      ['ImageMagick', 'ImageMagick License'],
      ['three', 'MIT'],
      ['@mlightcad/libredwg-web', 'GPL-3.0'],
      ['LibreDWG', 'GPL-3.0-or-later'],
      ['@mkkellogg/gaussian-splats-3d', 'MIT'],
      ['occt-import-js', 'LGPL-2.1'],
      ['OpenCascade', 'LGPL-2.1'],
      ['Draco', 'Apache-2.0'],
      ['Basis Universal', 'Apache-2.0'],
      ['meshoptimizer', 'MIT'],
      ['fflate', 'MIT'],
      ['ktx-parse', 'MIT'],
      ['zstddec', 'MIT AND BSD-3-Clause'],
      ['highlight.js', 'BSD-3-Clause'],
      ['papaparse', 'MIT'],
      ['pdfjs-dist', 'Apache-2.0'],
      ['Foxit fonts', 'BSD-3-Clause'],
      ['Liberation fonts', 'GPL-2.0 with font exceptions'],
      ['Adobe CMaps', 'BSD-3-Clause'],
      ['OpenJPEG', 'BSD-2-Clause'],
      ['JBIG2 decoder', 'BSD-3-Clause AND Apache-2.0'],
      ['qcms', 'MIT'],
      ['core-js', 'MIT'],
      ['marked', 'MIT'],
      ['dompurify', 'MPL-2.0 OR Apache-2.0'],
      ['mpegts.js', 'Apache-2.0'],
      ['es6-promise', 'MIT'],
      ['events', 'MIT'],
      ['libarchive-wasm', 'MIT'],
      ['libarchive', 'BSD-2-Clause'],
      ['zlib', 'Zlib'],
      ['liblzma', '0BSD'],
      ['bzip2', 'bzip2-1.0.6'],
      ['foliate-js', 'MIT'],
      ['FFmpeg', 'LGPL-2.1-or-later'],
      ['Emscripten', 'MIT'],
      ['docx-preview', 'Apache-2.0'],
      ['jszip', 'MIT'],
      ['odf-kit', 'Apache-2.0'],
      ['@e965/xlsx', 'Apache-2.0'],
      ['@aiden0z/pptx-renderer', 'Apache-2.0'],
      ['mtx-decompressor', 'MPL-2.0'],
      ['echarts', 'Apache-2.0'],
      ['zrender', 'BSD-3-Clause'],
      ['tslib', '0BSD'],
    ]);
  });

  it('credits every npm dependency', () => {
    const names = credits().map(([name]) => name);
    for (const dep of Object.keys(pkg.dependencies)) {
      expect(names, dep).toContain(dep);
    }
  });

  describe('against what npm run build ships', () => {
    let shipped: string[] = [];
    let stamped = new Map<string, Set<string>>();
    beforeAll(async () => {
      const scan = await scanBuild();
      stamped = scan.stamped;
      const libraries = scan.ids.map(libraryOf).filter((lib) => lib !== null);
      shipped = [...new Set([...libraries.flatMap((lib) => [lib, ...(BUILT_INTO[lib] ?? [])]), ...stamped.keys()])];
    }, 300_000);

    it('finds the bundled libraries in the build', () => {
      // A guard on the scan itself: an empty or partial scan would let the next test pass on nothing.
      const libs = ['three', 'occt-import-js', 'OpenCascade', 'Draco', 'zstddec', '@mlightcad/libredwg-web', 'pdfjs-dist', 'mpegts.js', 'es6-promise', 'events', 'libarchive-wasm', 'foliate-js', 'FFmpeg', 'docx-preview', 'jszip', 'odf-kit', '@e965/xlsx', '@aiden0z/pptx-renderer', 'echarts'];
      const pdfjsParts = ['Foxit fonts', 'Liberation fonts', 'Adobe CMaps', 'OpenJPEG', 'JBIG2 decoder', 'qcms', 'core-js'];
      for (const lib of [...libs, ...pdfjsParts]) expect(shipped, lib).toContain(lib);
    });

    it('lists every library the build ships, and none it does not', () => {
      expect([...sectionNames()].sort()).toEqual([...RUNTIME, ...shipped].sort());
    });

    it('gives a library compiled into another the version the build carries', () => {
      for (const [lib, versions] of stamped) {
        expect([...versions], lib).toHaveLength(1);
        const [version = ''] = versions;
        expect(section(lib).split('\n')[0], lib).toMatch(new RegExp(`^Version: ${version.replace(/\./g, '\\.')}(?: |$)`));
      }
    });
  });

  it('maps bundled files to the libraries they come from', () => {
    expect(libraryOf('B:/p/node_modules/three/build/three.module.js')).toBe('three');
    expect(libraryOf('B:\\p\\node_modules\\@mkkellogg\\gaussian-splats-3d\\build\\x.js')).toBe('@mkkellogg/gaussian-splats-3d');
    expect(libraryOf('node_modules/occt-import-js/dist/occt-import-js.wasm')).toBe('occt-import-js');
    expect(libraryOf('/p/node_modules/three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url')).toBe('Draco');
    expect(libraryOf('/p/node_modules/three/examples/jsm/loaders/GLTFLoader.js')).toBe('three');
    // Something new in three's libs folder is a library of its own until it's credited.
    expect(libraryOf('/p/node_modules/three/examples/jsm/libs/lottie_canvas.module.js')).toBe('three/examples/jsm/libs/lottie_canvas.module.js');
    expect(libraryOf('node_modules/pdfjs-dist/standard_fonts/FoxitSerif.pfb')).toBe('Foxit fonts');
    expect(libraryOf('node_modules/pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf')).toBe('Liberation fonts');
    expect(libraryOf('node_modules/pdfjs-dist/cmaps/UniJIS-UCS2-H.bcmap')).toBe('Adobe CMaps');
    expect(libraryOf('node_modules/pdfjs-dist/wasm/openjpeg.wasm')).toBe('OpenJPEG');
    expect(libraryOf('node_modules/pdfjs-dist/wasm/jbig2.wasm')).toBe('JBIG2 decoder');
    expect(libraryOf('node_modules/pdfjs-dist/wasm/qcms_bg.wasm')).toBe('qcms');
    expect(libraryOf('/p/node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).toBe('pdfjs-dist');
    // QuickJS isn't bundled, and isn't credited: if it ever ships, it shows up as a library of its own.
    expect(libraryOf('node_modules/pdfjs-dist/wasm/quickjs-eval.wasm')).toBe('pdfjs-dist/wasm/quickjs-eval.wasm');
    expect(libraryOf('/p/src/frontend/app.ts')).toBeNull();
    expect(libraryOf('B:\\p\\src\\frontend\\books\\vendor\\foliate-mobi.js')).toBe('foliate-js');
    expect(libraryOf('\0vite/preload-helper.js')).toBeNull();
  });

  it('has a licence section for every library the About box names, and no others', () => {
    expect(sectionNames()).toEqual(credits().map(([name]) => name));
  });

  it('states each library its licence name', () => {
    for (const [name, licence] of credits()) {
      const section = licences.split(`\n${name}\n`)[1] ?? '';
      expect(section, name).toContain(`Licence: ${licence}`);
    }
  });

  it('carries the full MIT text for tinyjs and txiki.js and the Apache text for magick-wasm', () => {
    expect(licences).toContain('Copyright (c) 2026 Tarwin Stroh-Spijer');
    for (const name of ['tinyjs', 'txiki.js']) {
      expect(licences.split(`\n${name}\n`)[1]?.split('\n====')[0], name).toContain('Permission is hereby granted, free of charge');
    }
    expect(licences).toContain('Apache License\n                           Version 2.0, January 2004');
    expect(licences).toContain('ImageMagick License');
  });

  it('carries the full MIT text for three and the full GPLv3 text for libredwg-web and LibreDWG', () => {
    expect(section('three')).toContain('Copyright © 2010-2024 three.js authors');
    expect(section('three')).toContain('Permission is hereby granted, free of charge');
    for (const name of ['@mlightcad/libredwg-web', 'LibreDWG']) {
      expect(section(name), name).toContain('GNU GENERAL PUBLIC LICENSE\n                       Version 3, 29 June 2007');
      expect(section(name), name).toContain('END OF TERMS AND CONDITIONS');
    }
    expect(section('LibreDWG')).toContain('Copyright (C) Free Software Foundation, Inc.');
  });

  it('carries the full LGPL-2.1 text for occt-import-js and OpenCascade', () => {
    for (const name of ['occt-import-js', 'OpenCascade']) {
      expect(section(name), name).toContain('GNU LESSER GENERAL PUBLIC LICENSE\n                       Version 2.1, February 1999');
      expect(section(name), name).toContain('END OF TERMS AND CONDITIONS');
    }
    expect(section('OpenCascade')).toMatch(/^Copyright: .*(?:\n {11}.*)*OPEN CASCADE SAS/m);
  });

  it('carries the full Apache-2.0 text for Draco and Basis Universal, and each MIT library its own copyright and text', () => {
    for (const name of ['Draco', 'Basis Universal']) {
      expect(section(name), name).toContain('Apache License\n                           Version 2.0, January 2004');
      expect(section(name), name).toContain('END OF TERMS AND CONDITIONS');
    }
    const mit: [string, string][] = [
      ['@mkkellogg/gaussian-splats-3d', 'Copyright (c) 2023 Mark Kellogg'],
      ['meshoptimizer', 'Arseny Kapoulkine'],
      ['fflate', 'Arjun Barrett'],
      ['ktx-parse', 'Don McCurdy'],
      ['zstddec', 'Don McCurdy'],
    ];
    for (const [name, holder] of mit) {
      expect(section(name), name).toContain(holder);
      expect(section(name), name).toContain('Permission is hereby granted, free of charge');
    }
  });

  it('carries the full MIT text for marked, and the full Apache-2.0 and MPL-2.0 texts that DOMPurify is offered under', () => {
    expect(section('marked')).toContain('Copyright (c) 2018+, MarkedJS');
    expect(section('marked')).toContain('Permission is hereby granted, free of charge');
    expect(section('dompurify')).toContain('Apache License\n                           Version 2.0, January 2004');
    expect(section('dompurify')).toContain('END OF TERMS AND CONDITIONS');
    expect(section('dompurify')).toContain('Mozilla Public License Version 2.0');
    expect(section('dompurify')).toContain('Exhibit B - "Incompatible With Secondary Licenses" Notice');
  });

  it('carries the full Apache-2.0 text for mpegts.js, and the MIT text of each library built into it', () => {
    expect(section('mpegts.js')).toContain('Copyright (C) 2016 Bilibili');
    expect(section('mpegts.js')).toContain('Apache License\n                           Version 2.0, January 2004');
    expect(section('mpegts.js')).toContain('END OF TERMS AND CONDITIONS');
    const mit: [string, string][] = [
      ['es6-promise', 'Yehuda Katz, Tom Dale, Stefan Penner'],
      ['events', 'Copyright Joyent, Inc.'],
    ];
    for (const [name, holder] of mit) {
      expect(section(name), name).toContain(holder);
      expect(section(name), name).toContain('Permission is hereby granted, free of charge');
    }
  });

  it('carries the licence text of each library that unpacks comics and reads Kindle books', () => {
    const parts: [string, string[]][] = [
      ['libarchive-wasm', ['Copyright (c) 2021 ofk', 'Permission is hereby granted, free of charge']],
      ['libarchive', ['Tim Kientzle', 'Redistributions in binary form must reproduce the above copyright']],
      ['zlib', ['Jean-loup Gailly and Mark Adler', 'This notice may not be removed or altered from any source distribution.']],
      ['liblzma', ['Permission to use, copy, modify, and/or distribute this']],
      ['bzip2', ['Julian R Seward', 'The origin of this software must not be misrepresented']],
      ['foliate-js', ['Copyright (c) 2022 John Factotum', 'Permission is hereby granted, free of charge']],
    ];
    for (const [name, texts] of parts) {
      for (const text of texts) expect(section(name), name).toContain(text);
    }
  });

  it('carries the LGPL text for FFmpeg, with the notice of the code it has from libjpeg, and those of what Emscripten adds', () => {
    expect(section('FFmpeg')).toContain('GNU LESSER GENERAL PUBLIC LICENSE\n                       Version 2.1, February 1999');
    expect(section('FFmpeg')).toContain('END OF TERMS AND CONDITIONS');
    expect(section('FFmpeg')).toContain('based in part on the work of the Independent JPEG Group');
    expect(section('FFmpeg')).toContain('This software is copyright (C) 1991, 1992, Thomas G. Lane.');
    for (const text of ['Copyright (c) 2010-2014 Emscripten authors', 'musl as a whole is licensed under the following standard MIT license', 'LLVM Exceptions to the Apache 2.0 License']) {
      expect(section('Emscripten')).toContain(text);
    }
  });

  it('carries the licence text of each library that reads office files', () => {
    for (const name of ['docx-preview', 'odf-kit', '@e965/xlsx', '@aiden0z/pptx-renderer', 'echarts']) {
      expect(section(name), name).toMatch(/Apache License\n\s*Version 2\.0, January 2004/);
    }
    const parts: [string, string[]][] = [
      ['jszip', ['Stuart Knightley', 'Permission is hereby granted, free of charge', 'Vitaly Puzrin', 'Calvin Metcalf', 'Donavon West']],
      ['mtx-decompressor', ['Mozilla Public License Version 2.0', 'Source code for this version: https://github.com/ChristopherVR/mtx-decompressor/archive/refs/tags/v1.4.2.tar.gz']],
      ['echarts', ['This product includes software developed at\nThe Apache Software Foundation', 'Mike Bostock']],
      ['zrender', ['Baidu Inc.', 'Redistributions in binary form must reproduce the above copyright']],
      ['tslib', ['Permission to use, copy, modify, and/or distribute this software']],
    ];
    for (const [name, texts] of parts) for (const text of texts) expect(section(name), name).toContain(text);
  });

  it('gives the versions of FFmpeg and Emscripten that its build script uses, and builds FFmpeg under the LGPL', () => {
    const script = read('scripts/ffmpeg/build.sh');
    const ffmpeg = /^FFMPEG=(\S+)$/m.exec(script)?.[1] ?? 'none';
    expect(section('FFmpeg')).toMatch(new RegExp(`^Version: ${ffmpeg.replace(/\./g, '\\.')},`));
    expect(section('FFmpeg')).toContain(`Source code for this version: https://ffmpeg.org/releases/ffmpeg-${ffmpeg}.tar.xz\n`);
    expect(section('Emscripten')).toMatch(new RegExp(`^Version: ${(/^EMSDK=(\S+)$/m.exec(script)?.[1] ?? 'none').replace(/\./g, '\\.')},`));
    expect(script).not.toMatch(/--enable-(?:gpl|nonfree|version3)/);
  });

  it('carries the full Apache-2.0 text for pdf.js, and each part it bundles its own licence text', () => {
    expect(section('pdfjs-dist')).toContain('Apache License\n                           Version 2.0, January 2004');
    expect(section('pdfjs-dist')).toContain('END OF TERMS AND CONDITIONS');
    const parts: [string, string[]][] = [
      ['Foxit fonts', ['Copyright 2014 PDFium Authors', 'Redistribution and use in source and binary forms']],
      ['Liberation fonts', ['LIBERATION FONT SOFTWARE', 'GNU GENERAL PUBLIC LICENSE\n\t\t       Version 2, June 1991']],
      ['Adobe CMaps', ['Copyright 1990-2009 Adobe Systems Incorporated', 'Redistribution and use in source and binary forms']],
      ['OpenJPEG', ['Universite catholique de Louvain', 'Copyright (c) 2024, Mozilla Foundation']],
      ['JBIG2 decoder', ['Copyright 2014 The PDFium Authors', 'END OF TERMS AND CONDITIONS', 'Copyright 2026 Mozilla Foundation']],
      ['qcms', ['Copyright (C) 1998-2007 Marti Maria', 'Permission is hereby granted, free of charge']],
      ['core-js', ['Copyright (c) 2013–2025 Denis Pushkarev (zloirock.ru)', 'Permission is hereby granted, free of charge']],
    ];
    for (const [name, texts] of parts) {
      for (const text of texts) expect(section(name), name).toContain(text);
    }
  });

  it('takes the versions it prints from what is installed', () => {
    for (const dep of ['@imagemagick/magick-wasm', 'three', '@mlightcad/libredwg-web', '@mkkellogg/gaussian-splats-3d', 'occt-import-js', 'highlight.js', 'papaparse', 'pdfjs-dist', 'marked', 'dompurify', 'mpegts.js', 'libarchive-wasm']) {
      const installed = JSON.parse(read(`node_modules/${dep}/package.json`)) as { version: string };
      expect(pkg.dependencies[dep], dep).toBe(installed.version);
      expect(licences, dep).toContain(`\n${dep}\n${'='.repeat(78)}\nVersion: ${installed.version}\n`);
    }
  });

  it('names the installed version of the package each built-in library comes with', () => {
    // Version lines such as "the openjpeg.wasm build in pdfjs-dist 6.5.438", with any continuation lines.
    const lines = [...licences.matchAll(/^Version: .*(?:\n {9}.*)*/gm)].map((m) => m[0]);
    let named = 0;
    for (const dep of Object.keys(pkg.dependencies)) {
      const installed = (JSON.parse(read(`node_modules/${dep}/package.json`)) as { version: string }).version;
      for (const line of lines) {
        for (const [, version] of line.matchAll(new RegExp(`(?:^|\\s)${dep.replace(/[.]/g, '\\.')} (\\d+\\.\\d+\\.\\d+)`, 'g'))) {
          named += 1;
          expect(version, `${dep} in "${line}"`).toBe(installed);
        }
      }
    }
    // A guard, so the test can't pass on lines it failed to find: three's parts, pdf.js's and the rest.
    expect(named).toBeGreaterThanOrEqual(15);
  });

  it('says where to download the source of each GPL or LGPL library, at its exact version', () => {
    const copyleft: string[] = [];
    for (const m of licences.matchAll(new RegExp(`^${bar}\\n(.+)\\n${bar}\\n([\\s\\S]*?)(?=\\n${bar}\\n|(?![\\s\\S]))`, 'gm'))) {
      const [, name = '', body = ''] = m;
      // The section's own licence, as its Licence: field gives it (with any continuation lines).
      const licence = /^Licence: .*(?:\n {9}.*)*/m.exec(body)?.[0] ?? '';
      if (/\bL?GPL\b/.test(licence)) {
        copyleft.push(name);
        expect(body, name).toMatch(/^Source code for this version: https:\/\/\S+$/m);
      }
      // Libraries built into this one, each a "[ name version ] copyright:" entry of a NOTICE file.
      for (const entry of body.matchAll(/^\[ (\S+) (\S+)(?: \([^)]*\))? \] copyright:\n([\s\S]*?)(?=^\* \* \*|$(?![\s\S]))/gm)) {
        const [, lib = '', version = '', text = ''] = entry;
        if (/GENERAL PUBLIC LICENSE/.test(text)) {
          copyleft.push(`${lib} ${version}`);
          const line = new RegExp(`^Source code for this version of ${lib.replace(/[.+]/g, '\\$&')} ${version.replace(/[.+]/g, '\\$&')}: https://\\S+$`, 'm');
          expect(body, `${name}: ${lib} ${version}`).toMatch(line);
        }
      }
    }
    expect(copyleft).toEqual([
      'de265 1.0.15',
      'glib 2.64.3',
      'heif 1.19.5',
      'lqr 0.4.2',
      'raw 0.22.0-Devel202403',
      '@mlightcad/libredwg-web',
      'LibreDWG',
      'occt-import-js',
      'OpenCascade',
      'Liberation fonts',
      'FFmpeg',
    ]);
  });
});

describe('About box version', () => {
  it('equals package.json, and package.json equals tinyjs.json', () => {
    expect(/<small class="eyebrow">VERSION ([^<]+)<\/small>/.exec(html)?.[1]).toBe(pkg.version);
    expect(tinyjs.version).toBe(pkg.version);
  });
});

describe('LICENSE.txt', () => {
  it('is the full GNU GPL v3 text', () => {
    const text = read('release/LICENSE.txt');
    expect(text.trimStart().startsWith('GNU GENERAL PUBLIC LICENSE\n                       Version 3, 29 June 2007')).toBe(true);
    expect(text).toContain('END OF TERMS AND CONDITIONS');
    expect(text).toContain('How to Apply These Terms to Your New Programs');
    expect(text.length).toBeGreaterThan(34000);
  });
});
