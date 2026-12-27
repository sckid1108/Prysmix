import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { KEY_GROUPS, KEY_ROWS, MOUSE_WORDS, shellAction, type KeyGroup } from '../../src/frontend/help/keys';
import { CURRENT_RELEASE, RELEASES, type Release } from '../../src/shared/formats';

const ROOT = new URL('../../', import.meta.url);
const FRONTEND = new URL('src/frontend/', ROOT);

/**
 * A Key cell's ways to press it, as `pressTokens` writes them: each `code` span or bare
 * word (a mouse gesture, capitalised) is a way, and a "+" between two joins them into one.
 * "`←` `→`" is two ways, "`Ctrl` + wheel" is "Ctrl+Wheel".
 */
function waysIn(keyCell: string): string[] {
  const ways: string[] = [];
  let join = false;
  for (const m of keyCell.matchAll(/`([^`]+)`|(\+)|(\w+)/g)) {
    if (m[2]) {
      join = true;
      continue;
    }
    const part = m[1] ?? (m[3] ?? '').replace(/^./, (c) => c.toUpperCase());
    const last = ways.pop();
    if (join && last !== undefined) ways.push(`${last}+${part}`);
    else ways.push(...(last === undefined ? [] : [last]), part);
    join = false;
  }
  return ways;
}

/**
 * Whether a "Does" cell is for `release` or an earlier one. The spec tags what a later
 * release adds as "v1.3" inside the cell's brackets; a row with no tag is v1's. A row
 * with several tags counts from the earliest (an untagged clause doesn't make it
 * earlier), and a tag that isn't a known release is a future one.
 */
function isInRelease(does: string, release: Release): boolean {
  const tags = [...does.matchAll(/\bv\d+(?:\.\d+)?\b/g)].map((m) => RELEASES.indexOf(m[0] as Release));
  if (tags.length === 0) return true;
  return Math.min(...tags.map((index) => (index < 0 ? Infinity : index))) <= RELEASES.indexOf(release);
}

/**
 * The Keyboard table of a spec/requirements/opening-files text, keeping only the rows
 * of `release` and earlier: each row's ways to press it and its "Does" text.
 */
function keyboardRows(spec: string, release: Release): { keys: string[]; does: string }[] {
  const section = spec.slice(spec.indexOf('## Keyboard'));
  return section
    .split('\n')
    .filter((line) => line.startsWith('| `'))
    .map((line) => {
      const [, keyCell = '', does = ''] = line.split('|').map((cell) => cell.trim());
      return { keys: waysIn(keyCell), does };
    })
    .filter((row) => isInRelease(row.does, release));
}

/** The Keyboard table in spec/requirements/opening-files, as far as CURRENT_RELEASE. */
function specKeyboard(): { keys: string[]; does: string }[] {
  const spec = readFileSync(new URL('agentos/spec/requirements/opening-files.md', ROOT), 'utf8');
  return keyboardRows(spec, CURRENT_RELEASE);
}

/** A row's ways to press it, as the spec writes them: parts joined with '+'. */
function pressTokens(group?: KeyGroup): string[] {
  return KEY_ROWS.filter((row) => !group || row.group === group).flatMap((row) => row.press.map((parts) => parts.join('+')));
}

/** The 3D mouse controls: the spec lists them under the table, not in it. */
function isBelowTheTable(row: (typeof KEY_ROWS)[number]): boolean {
  return row.group === '3D' && row.press.some((parts) => parts.some((part) => MOUSE_WORDS.has(part)));
}

/** Which popup group each scope the spec names in brackets belongs to. */
const SCOPE_GROUPS: Record<string, KeyGroup> = {
  images: 'Images',
  '2D CAD': 'Drawings',
  '3D': '3D',
  'audio and video': 'Audio and video',
  PDF: 'Documents',
  'PDF page width': 'Documents',
  text: 'Documents',
  Markdown: 'Documents',
  HTML: 'Documents',
  tables: 'Documents',
  comics: 'Documents',
};

/** Every .ts file under src/frontend, as paths relative to it. */
function frontendSources(): string[] {
  return readdirSync(FRONTEND, { recursive: true, encoding: 'utf8' }).filter((path) => path.endsWith('.ts'));
}

describe('the Keys list', () => {
  it('has exactly the keys in the Keyboard table of spec/requirements/opening-files', () => {
    const spec = specKeyboard();
    expect(spec.length).toBeGreaterThan(5);
    const fromSpec = new Set(spec.flatMap((row) => row.keys));
    const fromTable = new Set(KEY_ROWS.filter((row) => !isBelowTheTable(row)).flatMap((row) => row.press.map((parts) => parts.join('+'))));
    expect([...fromTable].sort()).toEqual([...fromSpec].sort());
  });

  it('reads the spec\'s key cells as ways to press', () => {
    expect(waysIn('`←` `→`')).toEqual(['←', '→']);
    expect(waysIn('`Ctrl` + wheel')).toEqual(['Ctrl+Wheel']);
    expect(waysIn('`Ctrl+O`')).toEqual(['Ctrl+O']);
    expect(specKeyboard().flatMap((row) => row.keys)).toEqual(expect.arrayContaining(['Ctrl+Wheel', 'PageUp', 'PageDown', 'Ctrl+C']));
  });

  it('keeps only the Keyboard rows of the release asked for and earlier', () => {
    const spec = [
      '## Keyboard',
      '| Key | Does |',
      '|:--|:--|',
      '| `Ctrl+O` | Open… |',
      '| `F1` | Show the Keys popup (v1.2) |',
      '| `B` | Dark / light sheet (2D CAD); background white, grey or black (3D, v1.3) |',
      '| `Q` | Something new (v1.4) |',
    ].join('\n');
    const keys = (release: Release) => keyboardRows(spec, release).flatMap((row) => row.keys);
    expect(keys('v1.1')).toEqual(['Ctrl+O']);
    expect(keys('v1.2')).toEqual(['Ctrl+O', 'F1']);
    expect(keys('v1.3')).toEqual(['Ctrl+O', 'F1', 'B']);
    // Of the release this build is: its own and earlier tags are required, a later one is ignored.
    const current = keys(CURRENT_RELEASE);
    expect(current).toContain('B');
    expect(current).not.toContain('Q');
  });

  it('lists each key in every group the spec says it works in', () => {
    for (const { keys, does } of specKeyboard()) {
      const scopes = [...does.matchAll(/\(([^)]*)\)/g)].flatMap((m) => (m[1] ?? '').split(',').map((s) => s.trim()));
      for (const scope of scopes) {
        const group = SCOPE_GROUPS[scope];
        if (!group) continue;
        for (const key of keys) expect(pressTokens(group), `${key} under ${group}`).toContain(key);
      }
      if (/snip/i.test(does)) {
        for (const key of keys) expect(pressTokens('Snip'), `${key} under Snip`).toContain(key);
      }
    }
  });

  it('lists the 3D mouse controls: left-drag orbits, right-drag or Shift + drag pans, the wheel zooms', () => {
    const mouse = KEY_ROWS.filter(isBelowTheTable)
      .flatMap((row) => row.press.map((parts) => [parts.join('+'), row.action]));
    expect(mouse).toEqual([['Left-drag', 'orbit'], ['Right-drag', 'pan'], ['Shift+drag', 'pan'], ['Wheel', 'zoom']]);
  });

  it('puts every row in one of the popup\'s groups, and every group has rows', () => {
    for (const group of KEY_GROUPS) expect(KEY_ROWS.some((row) => row.group === group), group).toBe(true);
  });
});

describe('the key handlers agree with the table', () => {
  it('the shell dispatches its rows through shellAction', () => {
    const press = (key: string, ctrlKey = false) => shellAction({ key, ctrlKey, altKey: false, metaKey: false });
    expect(press('o', true)).toBeNull(); // The native menu's accelerator.
    expect(press('ArrowLeft')).toBe('step');
    expect(press('ArrowRight')).toBe('step');
    expect(press('F1')).toBe('keys');
    expect(press('Escape')).toBe('close');
    expect(press('F')).toBe('fit');
    expect(press('f')).toBe('fit');
    expect(press('1')).toBe('actual-size');
    expect(press('S')).toBe('snip');
    // The viewers' own keys aren't the shell's.
    for (const key of ['r', 'b', 'l', ' ', 'w', 'g', 'Home', 'End', 'PageUp', 'PageDown']) expect(press(key)).toBeNull();
    expect(press('c', true)).toBeNull(); // Copy is the browser's.
    expect(press('x')).toBeNull();
    expect(press('s', true)).toBeNull();
  });

  it('the 3D view handles W, G, B and Home itself, and B in drawings stays the sheet switch', () => {
    const handled = (group: KeyGroup) => KEY_ROWS.filter((row) => row.group === group && row.handlers).map((row) => [row.keys, row.action, row.handlers]);
    expect(handled('3D')).toEqual([
      [['w'], 'wireframe', ['viewers/model3d.ts']],
      [['g'], 'grid', ['viewers/model3d.ts']],
      [['b'], 'background', ['viewers/model3d.ts']],
      [['Home'], 'reset-view', ['viewers/model3d.ts']],
    ]);
    expect(handled('Drawings')).toContainEqual([['b'], 'sheet', ['viewers/cad2d.ts']]);
  });

  it('the PDF, comic and e-book viewers handle PageUp, PageDown, Home and End themselves, and Home in 3D stays reset view', () => {
    const paged = ['viewers/pdf.ts', 'viewers/comic.ts', 'viewers/book.ts', 'viewers/slides.ts'];
    const handled = KEY_ROWS.filter((row) => row.group === 'Documents' && row.handlers).map((row) => [row.keys, row.action, row.handlers]);
    expect(handled).toEqual([
      [['PageUp', 'PageDown'], 'page', paged],
      [['Home'], 'first-page', paged],
      [['End'], 'last-page', paged],
    ]);
    expect(KEY_ROWS.find((row) => row.group === '3D' && row.keys.includes('Home'))?.action).toBe('reset-view');
    // F stays the shell's, which calls the PDF viewer's fit to the page width.
    expect(KEY_ROWS.find((row) => row.group === 'Documents' && row.keys.includes('f'))?.handlers).toBeUndefined();
  });

  it('each viewer key the shell leaves alone is handled in the file the table names', () => {
    const shellKeys = new Set(KEY_ROWS.filter((row) => !row.handlers).flatMap((row) => row.keys));
    for (const row of KEY_ROWS) {
      for (const handler of row.handlers ?? []) {
        const source = readFileSync(new URL(handler, FRONTEND), 'utf8');
        for (const key of row.keys.filter((k) => !shellKeys.has(k))) {
          expect(source, `${handler} handles ${JSON.stringify(key)}`).toMatch(new RegExp(`key\\s*[!=]==\\s*'${key}'`));
        }
      }
    }
  });

  it('no handler in src/frontend reacts to a key the table leaves out', () => {
    const tableKeys = new Set(KEY_ROWS.flatMap((row) => row.keys.map((k) => (k.length === 1 ? k.toLowerCase() : k))));
    const found: string[] = [];
    for (const file of frontendSources()) {
      const source = readFileSync(join(fileURLToPath(FRONTEND), file), 'utf8');
      for (const m of source.matchAll(/\bkey\s*[!=]==\s*'([^']*)'/g)) {
        const key = m[1] ?? '';
        if (!tableKeys.has(key.length === 1 ? key.toLowerCase() : key)) found.push(`${file}: '${key}'`);
      }
    }
    expect(found).toEqual([]);
  });
});
