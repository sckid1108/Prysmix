import { dirname, joinPath } from './paths';

/** What a model's reference means: a file to read, or a `data:` URI to use in place. */
export type SiblingRef = { kind: 'file'; path: string } | { kind: 'inline' };

const DATA_URI = /^\s*data:/i;
/** Control characters, `:` (a scheme, drive or stream) and what Windows forbids in a name. */
// eslint-disable-next-line no-control-regex
const BAD_NAME_CHAR = /[\u0000-\u001f:*?"<>|]/;
/** Only dots and spaces: `..`, and what Windows trims to it (`.. `, `...`). */
const DOTS_AND_SPACES = /^[. ]+$/;

/**
 * Where to read a file a model refers to (an `.obj`'s `mtllib` or texture name, a
 * `.gltf`'s buffer or image `uri`), per "Files beside a model" in
 * spec/requirements/models-3d. The result is:
 *
 * - `{ kind: 'file', path }`: the full path to read, strictly in the model's own
 *   folder or below it. `ref` is read as a URL path, so `%20` is a space, `%2e%2e`
 *   is `..`, and `/` and `\` both separate names (models written on Windows use
 *   either). `.` and `..` are resolved, so `a/../b` is `b`, and the result keeps the
 *   model's own separator.
 * - `{ kind: 'inline' }`: a `data:` URI. It's not a path: the loader uses it as it is.
 * - `null`: skip it. That's a `..` that leaves the folder (`a/../../x`), an absolute
 *   path (`/x`, `\x`, `\\server\share`), a drive (`C:\x`), `http:`, `https:` or any other
 *   scheme, a bad `%` escape, a reference to the folder itself, and any name with a
 *   `:`, a control character, or a character Windows forbids in a name.
 *
 * Nothing is looked up on disk, so a link inside the folder that leads out is not caught.
 */
export function resolveSibling(modelPath: string, ref: string): SiblingRef | null {
  if (DATA_URI.test(ref)) return { kind: 'inline' };
  let decoded: string;
  try {
    decoded = decodeURIComponent(ref);
  } catch {
    return null;
  }
  if (decoded.startsWith('/') || decoded.startsWith('\\')) return null;
  const names: string[] = [];
  for (const name of decoded.split(/[\\/]/)) {
    if (name === '' || name === '.') continue;
    if (name === '..') {
      // Above the model's folder.
      if (!names.pop()) return null;
      continue;
    }
    if (DOTS_AND_SPACES.test(name) || BAD_NAME_CHAR.test(name)) return null;
    names.push(name);
  }
  if (!names.length) return null;
  return { kind: 'file', path: names.reduce((dir, name) => joinPath(dir, name), dirname(modelPath)) };
}
