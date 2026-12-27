import { describe, expect, it } from 'vitest';
import {
  ALL_EXTENSIONS,
  classifyFile,
  CURRENT_RELEASE,
  type FileKind,
  fileRelease,
  getExtension,
  isSupportedFile,
  isTransportStream,
  isViewableFile,
  kindOfTsBytes,
  type Release,
  VIEWABLE_EXTENSIONS,
  viewableKinds,
} from '../../src/shared/formats';

/** Written out from spec/requirements (media, images, cad-2d, models-3d), not from formats.ts. */
const SPEC: Record<FileKind, { release: Release; extensions: string[] }> = {
  'native-image': {
    release: 'v1',
    extensions: ['png', 'jpg', 'jpeg', 'jfif', 'jpe', 'pjpeg', 'pjp', 'gif', 'apng', 'webp', 'svg', 'svgz', 'bmp', 'ico', 'avif'],
  },
  'magick-image': {
    release: 'v1',
    extensions: [
      'tif', 'tiff', 'psd', 'psb', 'xcf', 'tga', 'dds', 'exr', 'hdr', 'heic', 'heif', 'jxl', 'jp2', 'qoi',
      'pcx', 'ppm', 'pgm', 'pbm', 'pnm', 'pam', 'pfm', 'cur', 'mng', 'jng', 'pct', 'pict', 'pcd', 'sgi', 'ras',
      'xbm', 'xpm', 'wbmp', 'dpx', 'cin',
      'dng', 'cr2', 'cr3', 'nef', 'arw', 'orf', 'raf', 'rw2', 'pef', 'crw', 'nrw', 'srw', 'rwl', 'srf', 'erf',
      '3fr', 'fff', 'iiq', 'kdc', 'mef', 'mos', 'mrw', 'x3f',
    ],
  },
  video: { release: 'v1', extensions: ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi', 'ogv', 'wmv', 'flv', 'ts', 'mts', 'm2ts', 'mpg', 'mpeg', 'vob', '3gp', 'asf', 'm2v', 'divx'] },
  audio: { release: 'v1', extensions: ['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg', 'opus', 'aiff', 'wma'] },
  'cad-2d': { release: 'v1.1', extensions: ['dxf', 'dwg'] },
  'mesh-3d': { release: 'v1.2', extensions: ['glb', 'gltf', 'obj', 'fbx', 'stl', 'ply', '3mf', 'dae', '3ds', 'usdz'] },
  'splat-3d': { release: 'v1.2', extensions: ['splat', 'ksplat', 'spz'] },
  'cad-3d': { release: 'v1.2', extensions: ['step', 'stp', 'iges', 'igs', 'brep', 'brp'] },
  // Written out from spec/requirements/documents.
  pdf: { release: 'v1.3', extensions: ['pdf'] },
  markdown: { release: 'v1.3', extensions: ['md', 'markdown'] },
  html: { release: 'v1.3', extensions: ['html', 'htm'] },
  text: { release: 'v1.3', extensions: ['txt', 'log', 'cir', 'sp', 'ld', 'srt', 'vtt'] },
  data: { release: 'v1.3', extensions: ['json', 'xml', 'yaml', 'yml', 'ini', 'toml'] },
  code: {
    release: 'v1.3',
    extensions: [
      'js', 'jsx', 'tsx', 'py', 'c', 'h', 'cc', 'cpp', 'hpp', 'cs', 'java', 'kt', 'swift', 'go', 'rs', 'rb', 'php',
      'lua', 'sh', 'ps1', 'bat', 'css', 'sql', 'v', 'vh', 'sv', 'svh', 'vhd', 'vhdl',
      'tcl', 'xdc', 'sdc', 'asm', 's', 'diff', 'patch', 'tex',
    ],
  },
  table: { release: 'v1.3', extensions: ['csv', 'tsv'] },
  // Written out from spec/requirements/books.
  comic: { release: 'v1.7', extensions: ['cbz', 'cbr', 'cb7', 'cbt'] },
  ebook: { release: 'v1.7', extensions: ['epub', 'mobi', 'azw', 'azw3', 'fb2', 'fbz'] },
  // Written out from spec/requirements/documents.
  office: { release: 'v1.9', extensions: ['docx', 'docm', 'dotx', 'dotm', 'rtf', 'odt'] },
  spreadsheet: { release: 'v1.9', extensions: ['xlsx', 'xls', 'ods'] },
  slides: { release: 'v1.9', extensions: ['pptx'] },
};

const ROWS = (Object.keys(SPEC) as FileKind[]).flatMap((kind) =>
  SPEC[kind].extensions.map((ext) => [ext, kind, SPEC[kind].release] as const)
);
/** What this build shows: every kind of every release up to v1.9. */
const SHOWN = ROWS.map(([ext]) => ext);

describe('getExtension', () => {
  it('returns the lower-case extension without the dot', () => {
    expect(getExtension('C:\\Photos\\Holiday.JPG')).toBe('jpg');
    expect(getExtension('/home/ana/model.tar.glb')).toBe('glb');
  });

  it('returns an empty string when the file name has no extension', () => {
    expect(getExtension('/home/ana/README')).toBe('');
  });

  it('ignores dots in folder names', () => {
    expect(getExtension('C:\\work.v2\\README')).toBe('');
    expect(getExtension('/srv/site.d/notes')).toBe('');
  });

  it('gives a dot-file no extension', () => {
    expect(getExtension('/home/ana/.png')).toBe('');
    expect(getExtension('C:\\Users\\ana\\.MP4')).toBe('');
    expect(isSupportedFile('/home/ana/.png')).toBe(false);
  });

  it('still reads the extension of a hidden file that has one', () => {
    expect(getExtension('/home/ana/.holiday.png')).toBe('png');
  });
});

describe('each extension in the spec', () => {
  it.each(ROWS)('.%s is %s, shown from %s', (ext, kind, release) => {
    expect(classifyFile(`/x/file.${ext}`)).toBe(kind);
    expect(fileRelease(`C:\\x\\FILE.${ext.toUpperCase()}`)).toBe(release);
    expect(isSupportedFile(`file.${ext}`)).toBe(true);
    expect(isViewableFile(`file.${ext}`)).toBe(true);
  });

  it('are all the extensions Prysmix knows, with nothing extra', () => {
    expect([...ALL_EXTENSIONS].sort()).toEqual(ROWS.map(([ext]) => ext).sort());
  });

  it('leave .mtl, .mid and the office formats Prysmix has no viewer for unknown', () => {
    const notSupported = ['doc', 'dot', 'ppt', 'pps', 'odp', 'vsdx', 'one'].map((ext) => `a.${ext}`);
    for (const path of ['a.mtl', 'a.mid', 'a.midi', 'a.raw', ...notSupported, 'noextension']) {
      expect(classifyFile(path), path).toBeNull();
      expect(fileRelease(path), path).toBeNull();
      expect(isSupportedFile(path), path).toBe(false);
    }
  });

  it('read a document extension in any case, from a Windows or a Linux path', () => {
    expect(classifyFile('C:\\Docs\\Report.PDF')).toBe('pdf');
    expect(classifyFile('/home/ana/NOTES.Markdown')).toBe('markdown');
    expect(classifyFile('/src/Top.VHDL')).toBe('code');
  });
});

describe('the running release', () => {
  it('is v1.9', () => {
    expect(CURRENT_RELEASE).toBe('v1.9');
  });

  it('shows images, video, audio, 2D CAD, 3D meshes, splats, 3D CAD, PDF, text, data and code, tables, Markdown, HTML, comics, e-books and office files', () => {
    expect([...viewableKinds()].sort()).toEqual([
      'audio', 'cad-2d', 'cad-3d', 'code', 'comic', 'data', 'ebook', 'html', 'magick-image', 'markdown', 'mesh-3d', 'native-image', 'office', 'pdf', 'slides', 'splat-3d', 'spreadsheet', 'table', 'text', 'video',
    ]);
  });

  it('can show every text, data, code, table, Markdown and HTML extension, and .ts only as video (the .ts check hands text on)', () => {
    for (const ext of ['txt', 'log', 'json', 'xml', 'yaml', 'yml', 'ini', 'toml', 'js', 'py', 'v', 'sv', 'vhd', 'vhdl', 'csv', 'tsv', 'md', 'markdown', 'html', 'htm']) {
      expect(VIEWABLE_EXTENSIONS.has(ext), ext).toBe(true);
    }
    expect(classifyFile('/p/app.ts')).toBe('video');
  });

  it('can show exactly those kinds\' extensions', () => {
    expect([...VIEWABLE_EXTENSIONS].sort()).toEqual([...SHOWN].sort());
    for (const ext of ['splat', 'ksplat', 'spz']) expect(VIEWABLE_EXTENSIONS.has(ext), ext).toBe(true);
    for (const ext of ['step', 'stp', 'iges', 'igs', 'brep', 'brp']) expect(VIEWABLE_EXTENSIONS.has(ext), ext).toBe(true);
  });

  it('has a viewer for every kind it knows, so none is left to come', () => {
    expect([...viewableKinds('v1.9')].sort()).toEqual(Object.keys(SPEC).sort());
  });

  it('adds comics and e-books in v1.7', () => {
    expect(viewableKinds('v1.3').has('comic')).toBe(false);
    expect(viewableKinds('v1.3').has('ebook')).toBe(false);
    expect(viewableKinds('v1.7').has('comic')).toBe(true);
    expect(viewableKinds('v1.7').has('ebook')).toBe(true);
  });

  it('adds office files in v1.9', () => {
    for (const kind of ['office', 'spreadsheet', 'slides'] as const) {
      expect(viewableKinds('v1.7').has(kind)).toBe(false);
      expect(viewableKinds('v1.9').has(kind)).toBe(true);
    }
  });

  it('showed only images, video and audio in v1', () => {
    expect([...viewableKinds('v1')].sort()).toEqual(['audio', 'magick-image', 'native-image', 'video']);
  });

  it('adds 2D CAD in v1.1, and 3D meshes and 3D CAD in v1.2', () => {
    expect(viewableKinds('v1.1').has('cad-2d')).toBe(true);
    expect(viewableKinds('v1.1').has('mesh-3d')).toBe(false);
    expect(viewableKinds('v1.1').has('cad-3d')).toBe(false);
    expect(viewableKinds('v1.2').has('mesh-3d')).toBe(true);
    expect(viewableKinds('v1.2').has('cad-3d')).toBe(true);
  });
});

describe('isSupportedFile and isViewableFile', () => {
  it('ignore the case of the extension', () => {
    expect(isSupportedFile('C:\\Pics\\file.PNG')).toBe(true);
    expect(isViewableFile('/home/ana/file.PSD')).toBe(true);
    expect(isViewableFile('/home/ana/Clip.Mp4')).toBe(true);
  });

  it('reject files with no extension', () => {
    expect(isSupportedFile('noextension')).toBe(false);
    expect(isSupportedFile('/home/ana/png')).toBe(false);
    expect(isViewableFile('C:\\work.png\\README')).toBe(false);
  });

  it('tell a known type apart from an unknown one', () => {
    expect([isSupportedFile('a.step'), isViewableFile('a.step')]).toEqual([true, true]);
    expect([isSupportedFile('a.doc'), isViewableFile('a.doc')]).toEqual([false, false]);
  });

  it('say the documents can be shown', () => {
    for (const name of ['a.html', 'a.htm', 'a.pdf']) expect([isSupportedFile(name), isViewableFile(name)], name).toEqual([true, true]);
  });
});

/** `packets` transport-stream packets: the sync byte, then filler that is not 0x47. */
function transportStream(packets: number, tail = 0): Uint8Array {
  const bytes = new Uint8Array(packets * 188 + tail).fill(1);
  for (let i = 0; i < packets; i++) bytes[i * 188] = 0x47;
  return bytes;
}

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

describe('the .ts check', () => {
  it('sorts a .ts file as video until its bytes say otherwise', () => {
    expect(classifyFile('/clips/match.ts')).toBe('video');
    expect(isViewableFile('/clips/match.ts')).toBe(true);
  });

  it('takes the sync byte 0x47 every 188 bytes from the start for a transport stream', () => {
    expect(isTransportStream(transportStream(100, 50))).toBe(true);
    expect(kindOfTsBytes(transportStream(100))).toBe('video');
  });

  it('takes the sync byte on at least 5 packets for a transport stream', () => {
    expect(isTransportStream(transportStream(5))).toBe(true);
    // No NUL among the filler, so these also read as text: the sync bytes still make them video.
    expect(kindOfTsBytes(transportStream(5))).toBe('video');
    for (const packets of [2, 3, 4]) {
      expect(isTransportStream(transportStream(packets)), `${String(packets)} packets`).toBe(false);
    }
  });

  it('counts whole packets only: a partial packet at the end is not one', () => {
    // 4 packets and a lone 0x47: the old rounding up made this a fifth packet.
    const fourAndAG = transportStream(4, 1);
    fourAndAG[4 * 188] = 0x47;
    expect(isTransportStream(fourAndAG)).toBe(false);
    expect(kindOfTsBytes(fourAndAG)).toBe('code');
    // 5 whole packets and a partial tail are a stream.
    expect(isTransportStream(transportStream(5, 100))).toBe(true);
    expect(isTransportStream(transportStream(5, 187))).toBe(true);
    // 4 whole packets and nearly a fifth are not.
    expect(isTransportStream(transportStream(4, 187))).toBe(false);
  });

  it('wants the sync byte at every packet, from the first', () => {
    const late = transportStream(10);
    late[188 * 3] = 0x20;
    expect(isTransportStream(late)).toBe(false);
    const shifted = transportStream(10);
    shifted[0] = 0x20;
    expect(isTransportStream(shifted)).toBe(false);
  });

  it('does not take a short file that merely starts with a G for a transport stream', () => {
    expect(isTransportStream(utf8('Go'))).toBe(false);
    expect(isTransportStream(new Uint8Array())).toBe(false);
    expect(kindOfTsBytes(utf8('Go'))).toBe('code');
  });

  it('calls a .ts file TypeScript when it is no transport stream and reads as text', () => {
    expect(kindOfTsBytes(utf8('export const answer: number = 42;\n'))).toBe('code');
    expect(kindOfTsBytes(utf8('Go home, this is text\n'.repeat(100)))).toBe('code');
    expect(kindOfTsBytes(Uint8Array.of(0xef, 0xbb, 0xbf, ...utf8('let x = 1;')))).toBe('code');
  });

  it('calls a .ts file TypeScript when its text is UTF-16 with a byte-order mark', () => {
    const text = 'let x = 1;';
    const le = new Uint8Array(2 + text.length * 2);
    const be = new Uint8Array(2 + text.length * 2);
    le.set([0xff, 0xfe]);
    be.set([0xfe, 0xff]);
    for (let i = 0; i < text.length; i++) {
      le[2 + i * 2] = text.charCodeAt(i);
      be[3 + i * 2] = text.charCodeAt(i);
    }
    expect(kindOfTsBytes(le)).toBe('code');
    expect(kindOfTsBytes(be)).toBe('code');
  });

  it('calls a .ts file TypeScript when its text is Windows-1252', () => {
    expect(kindOfTsBytes(Uint8Array.of(...utf8('const price = "caf'), 0xe9, ...utf8(' '), 0xa3, ...utf8('5";')))).toBe('code');
  });

  it('calls a .ts file that is neither a transport stream nor text video', () => {
    expect(kindOfTsBytes(Uint8Array.of(0x00, 0x00, 0x01, 0xba, 0x00, 0x01))).toBe('video');
    expect(kindOfTsBytes(Uint8Array.of(0xff, 0xfe, 0xfd))).toBe('video');
  });
});
