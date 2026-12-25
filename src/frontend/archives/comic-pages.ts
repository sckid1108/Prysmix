import { FORMATS, getExtension } from '../../shared/formats';

/** Pictures an archive may hold as pages: what the image viewer shows, but for vector files and camera RAWs. */
const PAGE_TYPES: ReadonlySet<string> = new Set([
  ...FORMATS.filter(({ kind }) => kind === 'native-image').flatMap(({ extensions }) => extensions).filter((ext) => ext !== 'svg' && ext !== 'svgz' && ext !== 'ico'),
  'tif', 'tiff', 'jp2', 'jxl', 'heic', 'heif', 'qoi', 'tga', 'ppm', 'pgm', 'pbm',
]);

/** Whether a file in an archive is a page: a picture, and neither hidden nor one of macOS's copies. */
export function isPage(name: string): boolean {
  const parts = name.split('/');
  return PAGE_TYPES.has(getExtension(name)) && !parts.some((part) => part.startsWith('.') || part === '__MACOSX');
}
