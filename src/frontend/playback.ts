import { classifyFile } from '../shared/formats';

/** What happens when a video or song ends. One value, so Repeat and Play next can't both be on. */
export type AtEnd = 'stop' | 'repeat' | 'next';

/** The stored choice as Prysmix uses it: anything but a known one, such as nothing stored yet, is `stop`. */
export function normalizeAtEnd(saved: unknown): AtEnd {
  return saved === 'repeat' || saved === 'next' ? saved : 'stop';
}

/** True for a file with a player: a video or a song, by its name. */
function isMedia(path: string): boolean {
  const kind = classifyFile(path);
  return kind === 'video' || kind === 'audio';
}

/** The video or song after `current` in its folder's order, or null after the last: Play next doesn't start the folder again. */
export function nextMedia(files: readonly string[], current: string): string | null {
  const at = files.indexOf(current);
  return at < 0 ? null : files.slice(at + 1).find(isMedia) ?? null;
}
