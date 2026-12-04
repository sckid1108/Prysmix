/** What the shell does with the shown file when its folder's list changes (spec/requirements/opening-files, When the folder changes). */
export type FolderChange =
  /** The shown file stays on screen, untouched. */
  | { action: 'keep' }
  /** The shown file went: show this one in its place. */
  | { action: 'open'; path: string }
  /** The shown file went, and no supported file is left in the folder. */
  | { action: 'not-found' };

/**
 * Decides what a new folder list means for the shown file. `oldList` is the list
 * stepping used until now, and `newList` the folder's list after the change, both
 * in the backend's natural order.
 *
 * - The shown file is still listed, or the old list never had it (a type the
 *   listing leaves out, or a file already gone): keep it.
 * - It went and nothing is left: not-found.
 * - It was the only file to go, and exactly one appeared: that's a rename, so open the new name.
 * - Otherwise open the next file after it in the old order that's still there,
 *   wrapping round to the first, or the new list's first if none of the old is left.
 */
export function folderChange(oldList: readonly string[], newList: readonly string[], shownPath: string): FolderChange {
  const now = new Set(newList);
  const index = oldList.indexOf(shownPath);
  if (now.has(shownPath) || index < 0) return { action: 'keep' };
  const [first] = newList;
  if (first === undefined) return { action: 'not-found' };

  const before = new Set(oldList);
  const gone = oldList.filter((p) => !now.has(p));
  const appeared = newList.filter((p) => !before.has(p));
  const [renamed] = appeared;
  if (gone.length === 1 && appeared.length === 1 && renamed !== undefined) return { action: 'open', path: renamed };

  for (let i = 1; i < oldList.length; i += 1) {
    const candidate = oldList[(index + i) % oldList.length];
    if (candidate !== undefined && now.has(candidate)) return { action: 'open', path: candidate };
  }
  return { action: 'open', path: first };
}
