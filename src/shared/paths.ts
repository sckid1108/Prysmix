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

/**
 * A `file://` URL the WebView can load straight from disk. Each path segment is
 * encoded on its own, so `#`, `?` and `%` in names stay part of the path.
 */
export function fileUrl(path: string): string {
  const isWindows = /^[A-Za-z]:[\\/]/.test(path) || path.startsWith('\\\\');
  // On Linux a backslash is a valid file-name character, so only Windows paths get converted.
  const normalized = isWindows ? path.replace(/\\/g, '/') : path;
  const encode = (value: string): string =>
    value
      .split('/')
      .map((segment, i) => (i === 0 && DRIVE.test(segment) ? segment : encodeURIComponent(segment)))
      .join('/');
  if (normalized.startsWith('//')) {
    // Network path `\\server\share\a.png` becomes `file://server/share/a.png`.
    return `file://${encode(normalized.slice(2))}`;
  }
  const encoded = encode(normalized);
  return normalized.startsWith('/') ? `file://${encoded}` : `file:///${encoded}`;
}
