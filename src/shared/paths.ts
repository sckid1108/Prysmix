/** Path helpers that work on both Windows (`C:\a\b`) and Linux (`/a/b`) paths. */

/** The file name at the end of a path. */
export function baseName(path: string): string {
  return path.replace(/\\/g, '/').split('/').pop() || path;
}

const DRIVE = /^[A-Za-z]:$/;

/** The folder a path is in, keeping the path's own separators. A drive root keeps its separator (`C:\`). */
export function dirname(path: string): string {
  const idx = path.replace(/\\/g, '/').lastIndexOf('/');
  if (idx <= 0) return '/';
  const dir = path.slice(0, idx);
  return DRIVE.test(dir) ? path.slice(0, idx + 1) : dir;
}

/** Joins a folder and a file name with the folder's own separator. */
export function joinPath(dir: string, name: string): string {
  if (dir.endsWith('/') || dir.endsWith('\\')) return `${dir}${name}`;
  const sep = dir.includes('\\') ? '\\' : '/';
  return `${dir}${sep}${name}`;
}
