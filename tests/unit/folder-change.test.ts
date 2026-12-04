import { describe, expect, it } from 'vitest';
import { folderChange } from '../../src/frontend/folder-change';

const p = (name: string): string => `C:\\Pics\\${name}`;
const [A, B, C, D] = [p('a.png'), p('b.png'), p('c.png'), p('d.png')];

describe('folderChange', () => {
  it('keeps the shown file when a file is added', () => {
    expect(folderChange([A, C], [A, B, C], A)).toEqual({ action: 'keep' });
  });

  it('keeps the shown file when another file is deleted', () => {
    expect(folderChange([A, B, C], [A, C], A)).toEqual({ action: 'keep' });
  });

  it('keeps a shown file the old list never had, such as a type the listing leaves out', () => {
    expect(folderChange([A, B], [A], p('notes.xyz'))).toEqual({ action: 'keep' });
  });

  it('moves to the next file when the shown file is deleted', () => {
    expect(folderChange([A, B, C], [A, C], B)).toEqual({ action: 'open', path: C });
  });

  it('wraps to the first file when the deleted shown file was the last', () => {
    expect(folderChange([A, B, C], [A, B], C)).toEqual({ action: 'open', path: A });
  });

  it('gives not-found when no file is left', () => {
    expect(folderChange([A], [], A)).toEqual({ action: 'not-found' });
    expect(folderChange([A, B], [], B)).toEqual({ action: 'not-found' });
  });

  it('follows a rename: the shown file went and exactly one file appeared', () => {
    // The new name sorts elsewhere, so only rename-following picks it over the next survivor, C.
    expect(folderChange([A, B, C], [A, C, D], B)).toEqual({ action: 'open', path: D });
    expect(folderChange([B], [A], B)).toEqual({ action: 'open', path: A });
  });

  it('is not a rename when another file went too: the next survivor shows', () => {
    expect(folderChange([A, B, C, D], [A, D, p('e.png')], B)).toEqual({ action: 'open', path: D });
  });

  it('picks the next survivor when several are deleted, the shown file among them', () => {
    expect(folderChange([A, B, C, D], [A, D], B)).toEqual({ action: 'open', path: D });
    // Wrapping past deleted files at the start of the list too.
    expect(folderChange([A, B, C, D], [B], C)).toEqual({ action: 'open', path: B });
  });

  it('shows the new list\'s first file when none of the old ones is left', () => {
    expect(folderChange([A, B], [C, D], A)).toEqual({ action: 'open', path: C });
  });
});
