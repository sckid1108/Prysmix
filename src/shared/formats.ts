import { baseName } from './paths';
import { decodeText } from './text';

/** Prysmix's releases, oldest first. */
export const RELEASES = ['v1', 'v1.1', 'v1.2', 'v1.3', 'v1.7', 'v1.9'] as const;
export type Release = (typeof RELEASES)[number];

/** The release this build is. Kinds from later releases get the "coming soon" card. */
export const CURRENT_RELEASE: Release = 'v1.9';

export type FileKind =
  | 'native-image'
  | 'magick-image'
  | 'video'
  | 'audio'
  | 'cad-2d'
  | 'mesh-3d'
  | 'splat-3d'
  | 'cad-3d'
  | 'pdf'
  | 'markdown'
  | 'html'
  | 'text'
  | 'data'
  | 'code'
  | 'table'
  | 'comic'
  | 'ebook'
  | 'office'
  | 'spreadsheet'
  | 'slides';

export interface FormatFamily {
  kind: FileKind;
  /** The release that first shows this kind. */
  release: Release;
  /**
   * True while the kind has no viewer yet: it shows the "coming soon" card, and stays out of
   * the extensions the build can show (so out of tinyjs.json). Each viewer's task removes it.
   */
  pending?: true;
  extensions: readonly string[];
}

/** Every file type Prysmix knows, from spec/requirements (media, images, cad-2d, models-3d, documents, books). */
export const FORMATS: readonly FormatFamily[] = [
  {
    kind: 'native-image',
    release: 'v1',
    // 'jfif', 'jpe', 'pjpeg' and 'pjp' are JPEG's other extensions: they open like 'jpg'.
    extensions: ['png', 'jpg', 'jpeg', 'jfif', 'jpe', 'pjpeg', 'pjp', 'gif', 'apng', 'webp', 'svg', 'svgz', 'bmp', 'ico', 'avif'],
  },
  {
    kind: 'magick-image',
    release: 'v1',
    extensions: [
      'tif', 'tiff', 'psd', 'psb', 'xcf', 'tga', 'dds', 'exr', 'hdr', 'heic', 'heif', 'jxl', 'jp2', 'qoi',
      'pcx', 'ppm', 'pgm', 'pbm', 'pnm', 'pam', 'pfm', 'cur', 'mng', 'jng', 'pct', 'pict', 'pcd', 'sgi', 'ras',
      'xbm', 'xpm', 'wbmp', 'dpx', 'cin',
      'dng', 'cr2', 'cr3', 'nef', 'arw', 'orf', 'raf', 'rw2', 'pef', 'crw', 'nrw', 'srw', 'rwl', 'srf', 'erf',
      '3fr', 'fff', 'iiq', 'kdc', 'mef', 'mos', 'mrw', 'x3f',
    ],
  },
  { kind: 'video', release: 'v1', extensions: ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi', 'ogv', 'wmv', 'flv', 'ts', 'mts', 'm2ts', 'mpg', 'mpeg', 'vob', '3gp', 'asf', 'm2v', 'divx'] },
  { kind: 'audio', release: 'v1', extensions: ['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg', 'opus', 'aiff', 'wma'] },
  { kind: 'cad-2d', release: 'v1.1', extensions: ['dxf', 'dwg'] },
  { kind: 'mesh-3d', release: 'v1.2', extensions: ['glb', 'gltf', 'obj', 'fbx', 'stl', 'ply', '3mf', 'dae', '3ds', 'usdz'] },
  { kind: 'splat-3d', release: 'v1.2', extensions: ['splat', 'ksplat', 'spz'] },
  { kind: 'cad-3d', release: 'v1.2', extensions: ['step', 'stp', 'iges', 'igs', 'brep', 'brp'] },
  { kind: 'pdf', release: 'v1.3', extensions: ['pdf'] },
  { kind: 'markdown', release: 'v1.3', extensions: ['md', 'markdown'] },
  { kind: 'html', release: 'v1.3', extensions: ['html', 'htm'] },
  { kind: 'text', release: 'v1.3', extensions: ['txt', 'log', 'cir', 'sp', 'ld', 'srt', 'vtt'] },
  { kind: 'data', release: 'v1.3', extensions: ['json', 'xml', 'yaml', 'yml', 'ini', 'toml'] },
  {
    kind: 'code',
    release: 'v1.3',
    // No 'ts': a .ts file is video unless it reads as text (see `kindOfTsBytes`).
    extensions: [
      'js', 'jsx', 'tsx', 'py', 'c', 'h', 'cc', 'cpp', 'hpp', 'cs', 'java', 'kt', 'swift', 'go', 'rs', 'rb', 'php',
      'lua', 'sh', 'ps1', 'bat', 'css', 'sql', 'v', 'vh', 'sv', 'svh', 'vhd', 'vhdl',
      'tcl', 'xdc', 'sdc', 'asm', 's', 'diff', 'patch', 'tex',
    ],
  },
  { kind: 'table', release: 'v1.3', extensions: ['csv', 'tsv'] },
  { kind: 'comic', release: 'v1.7', extensions: ['cbz', 'cbr', 'cb7', 'cbt'] },
  { kind: 'ebook', release: 'v1.7', extensions: ['epub', 'mobi', 'azw', 'azw3', 'fb2', 'fbz'] },
  { kind: 'office', release: 'v1.9', extensions: ['docx', 'docm', 'dotx', 'dotm', 'rtf', 'odt'] },
  { kind: 'spreadsheet', release: 'v1.9', extensions: ['xlsx', 'xls', 'ods'] },
  { kind: 'slides', release: 'v1.9', extensions: ['pptx'] },
];

const FAMILY_BY_EXTENSION: ReadonlyMap<string, FormatFamily> = new Map(
  FORMATS.flatMap((family) => family.extensions.map((ext) => [ext, family] as const))
);

/** Whether `family`'s release is out by `running` and it has a viewer, so it can be shown. */
function isShown(family: FormatFamily, running: Release): boolean {
  return !family.pending && RELEASES.indexOf(family.release) <= RELEASES.indexOf(running);
}

/** The kinds a release can show. */
export function viewableKinds(release: Release = CURRENT_RELEASE): ReadonlySet<FileKind> {
  return new Set(FORMATS.filter((f) => isShown(f, release)).map((f) => f.kind));
}

/** Every extension Prysmix knows, in any release. */
export const ALL_EXTENSIONS: ReadonlySet<string> = new Set(FAMILY_BY_EXTENSION.keys());

/** The extensions the running release can show: what tinyjs.json registers. */
export const VIEWABLE_EXTENSIONS: ReadonlySet<string> = new Set(
  FORMATS.filter((f) => isShown(f, CURRENT_RELEASE)).flatMap((f) => f.extensions)
);

/**
 * The lower-case extension of a path's file name, without the dot, or '' if it
 * has none. A dot-file such as `.png` has no extension.
 */
export function getExtension(filePath: string): string {
  const name = baseName(filePath);
  const idx = name.lastIndexOf('.');
  return idx <= 0 ? '' : name.slice(idx + 1).toLowerCase();
}

/** The file's kind, in whichever release supports it, or null if Prysmix doesn't know it. */
export function classifyFile(filePath: string): FileKind | null {
  return FAMILY_BY_EXTENSION.get(getExtension(filePath))?.kind ?? null;
}

/** The release that supports the file's type, or null if Prysmix doesn't know it. */
export function fileRelease(filePath: string): Release | null {
  return FAMILY_BY_EXTENSION.get(getExtension(filePath))?.release ?? null;
}

/** True if Prysmix knows the file's type, in this release or a later one. */
export function isSupportedFile(filePath: string): boolean {
  return FAMILY_BY_EXTENSION.has(getExtension(filePath));
}

/** True if the running release can show the file. */
export function isViewableFile(filePath: string): boolean {
  return VIEWABLE_EXTENSIONS.has(getExtension(filePath));
}

/** An MPEG transport stream is made of packets this long, each starting with the sync byte. */
const TS_PACKET_BYTES = 188;
const TS_SYNC_BYTE = 0x47;
/** Fewest packets a file must show to be taken for a transport stream (spec/requirements/documents, ".ts"): a lone `G` is not one. */
const TS_MIN_PACKETS = 5;
/** Most packets looked at. */
const TS_MAX_PACKETS = 32;

/**
 * True if the bytes begin as an MPEG transport stream: the sync byte 0x47 every 188 bytes from the
 * start, on at least 5 whole packets. A partial packet at the end does not count.
 */
export function isTransportStream(bytes: Uint8Array): boolean {
  const packets = Math.min(TS_MAX_PACKETS, Math.floor(bytes.length / TS_PACKET_BYTES));
  if (packets < TS_MIN_PACKETS) return false;
  for (let i = 0; i < packets; i++) {
    if (bytes[i * TS_PACKET_BYTES] !== TS_SYNC_BYTE) return false;
  }
  return true;
}

/**
 * What a `.ts` file is, from its bytes: 'video' if it's a transport stream, 'code' (TypeScript)
 * if it isn't but reads as text, else 'video' (which then reports why it can't play).
 */
export function kindOfTsBytes(bytes: Uint8Array): 'video' | 'code' {
  return !isTransportStream(bytes) && decodeText(bytes) !== null ? 'code' : 'video';
}
