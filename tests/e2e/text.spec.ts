import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { MAX_TEXT_BYTES } from '../../src/shared/text';
import { fixture, loaded, serveFileBytes, watchOffOrigin } from './media-helpers';
import { expectSteadyHeap, heapReader, MEMORY_LOAD_TIMEOUT_MS } from './memory';
import { installTinyMock, openApp, readTinyCalls } from './tiny-mock';

const COPY_HINT = 'Select text and press Ctrl+C to copy it';
const ACCENT = 'rgb(0, 104, 95)';
const MUTED = 'rgb(77, 94, 99)';

const doc = (name: string): string => fixture(`documents/${name}`);
const source = (page: Page) => page.locator('#stage .source');
const region = (page: Page) => page.locator('#stage .document');
const viewing = (page: Page) => expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer');

/** Opens `path` as a launch file, serving the bytes of the real file. */
async function open(page: Page, path: string, sizes?: Record<string, number>): Promise<void> {
  await serveFileBytes(page);
  await installTinyMock(page, { launchFiles: [path], siblings: [path], sizes });
  await openApp(page);
}

/** Runs `use` with a temporary folder holding the files, which is removed afterwards. */
async function withFiles(files: Record<string, string>, use: (path: (name: string) => string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'prysmix-text-'));
  try {
    for (const [name, content] of Object.entries(files)) await writeFile(join(dir, name), content);
    await use((name) => join(dir, name));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const css = (page: Page, selector: string, property: string): Promise<string> =>
  page.locator(selector).first().evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop), property);

test.describe('plain text', () => {
  for (const name of ['sample.txt', 'sample.log']) {
    test(`${name} shows as it is, in a fixed-width font, with no highlighting`, async ({ page }) => {
      await open(page, doc(name));
      await viewing(page);
      await expect(source(page)).toBeVisible();
      await expect(source(page)).toContainText(name === 'sample.txt' ? 'Prysmix text sample' : '09:00:02 WARN  Cover not seated');
      expect(await css(page, '#stage .source', 'font-family')).toMatch(/Consolas|monospace/);
      await expect(source(page).locator('code > *')).toHaveCount(0);
    });
  }

  test('long lines wrap to the sheet, with nothing to scroll sideways', async ({ page }) => {
    await open(page, doc('sample.txt'));
    await viewing(page);
    const unbroken = source(page).getByText('Unbroken: abcdefghij', { exact: false });
    await expect(unbroken).toBeVisible();
    const sizes = await region(page).evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    expect(sizes.scroll).toBeLessThanOrEqual(sizes.client);
    // The unbroken run of 200 letters is wider than the sheet, so it takes more than its one line.
    const lineHeight = await source(page).evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
    expect((await unbroken.boundingBox())?.height ?? 0).toBeGreaterThan(lineHeight * 1.5);
  });

  test('a Windows-1252 file shows its accents, pound and euro signs', async ({ page }) => {
    await open(page, doc('windows-1252.txt'));
    await viewing(page);
    await expect(source(page)).toHaveText('Café £5 €6');
  });

  test('a UTF-16 file with a byte-order mark shows as text, without the mark', async ({ page }) => {
    await open(page, doc('utf16-le.txt'));
    await viewing(page);
    await expect(source(page)).toHaveText('UTF-16 text: café £5');
  });

  test('a binary file gets the damaged card', async ({ page }) => {
    await open(page, doc('binary.log'));
    await expect(page.locator('#error-card p')).toHaveText("This file looks damaged, or it's in a version of the format Prysmix can't read.");
    await expect(page.locator('#error-card .eyebrow')).toHaveText('binary.log');
    await expect(source(page)).toHaveCount(0);
  });

  test('a file over 50 MB gets the too-large card, and its bytes are never read', async ({ page }) => {
    const big = 'C:\\Logs\\huge.log';
    await open(page, big, { [big]: MAX_TEXT_BYTES + 1 });
    await expect(page.locator('#error-card p')).toHaveText('This file is too large for Prysmix to show.');
    await expect(page.locator('#error-card .eyebrow')).toHaveText('huge.log');
    expect((await readTinyCalls(page)).backend.filter((c) => c.startsWith('readFileBytes'))).toEqual([]);
  });

  test('a file that is gone gets the not-found card', async ({ page }) => {
    await serveFileBytes(page);
    await installTinyMock(page, { launchFiles: ['C:\\Logs\\gone.txt'], missing: ['C:\\Logs\\gone.txt'] });
    await openApp(page);
    await expect(page.locator('#error-card p')).toHaveText("This file can't be found. It may have been moved or deleted.");
  });
});

test.describe('JSON', () => {
  test('is laid out neatly, with the numbers and the order of keys as written, and highlighted', async ({ page }) => {
    await open(page, doc('sample.json'));
    await viewing(page);
    await expect(source(page)).toHaveText([
      '{',
      '  "part": "Bearing cover",',
      '  "drawing": "BC-104",',
      '  "revision": 3,',
      '  "dimensions_mm": {',
      '    "bore": 44,',
      '    "flange": 86',
      '  },',
      '  "mounting_holes": 4,',
      '  "notes": [],',
      '  "big": 12345678901234567890',
      '}',
    ].join('\n'));
    // Keys are bold in the accent colour, strings in the print ink.
    const key = source(page).locator('.hljs-attr', { hasText: '"part"' });
    await expect(key).toHaveCSS('color', ACCENT);
    await expect(key).toHaveCSS('font-weight', '700');
    await expect(source(page).locator('.hljs-string', { hasText: '"Bearing cover"' })).toHaveCSS('color', 'rgb(34, 61, 68)');
  });

  test('that is not valid is shown as it is, in plain text', async ({ page }) => {
    await open(page, doc('invalid.json'));
    await viewing(page);
    await expect(source(page)).toHaveText('{"part": "Bearing cover", "revision": 3,}');
    await expect(source(page).locator('code > *')).toHaveCount(0);
  });
});

test.describe('data and code', () => {
  /** A file, the word in it that is a keyword (or key), the class that marks it, and the comment, if any. */
  const CASES = [
    ['sample.ts', 'const', 'hljs-keyword', '// The answer.'],
    ['inspection_gate.v', 'module', 'hljs-keyword', '// Enable inspection when the cover is seated.'],
    ['sample.vhd', 'entity', 'hljs-keyword', '-- Enable inspection when the cover is seated.'],
    ['sample.py', 'def', 'hljs-keyword', '# The answer.'],
    ['sample.xml', 'part', 'hljs-name', '<!-- A bearing cover -->'],
    ['sample.yaml', 'part:', 'hljs-attr', '# A bearing cover'],
    ['sample.toml', 'name', 'hljs-attr', '# A bearing cover'],
  ] as const;

  for (const [name, word, className, comment] of CASES) {
    test(`${name} is highlighted: ${word} bold in the accent colour, the comment muted and italic`, async ({ page }) => {
      await open(page, doc(name));
      await viewing(page);
      const keyword = source(page).locator(`.${className}`, { hasText: new RegExp(`^${word}$`) }).first();
      await expect(keyword).toHaveCSS('color', ACCENT);
      await expect(keyword).toHaveCSS('font-weight', '700');
      const note = source(page).locator('.hljs-comment', { hasText: comment }).first();
      await expect(note).toHaveCSS('color', MUTED);
      await expect(note).toHaveCSS('font-style', 'italic');
    });
  }

  test('a TypeScript .ts file reaches the text viewer through the video kind, and its text is whole', async ({ page }) => {
    await open(page, doc('sample.ts'));
    await viewing(page);
    await expect(source(page)).toHaveText(/^\/\/ The answer\.\nexport const answer: number = 42;\n\nexport function describe/);
    await expect(page.locator('#stage video, #stage audio')).toHaveCount(0);
  });

  /** An image that would fetch from the web, a script and a link: all must stay text. */
  const MARKUP = '<img src="https:' + '//example.invalid/x.png" onerror="window.__pwned = 1"><script>window.__pwned = 1</script><a href="x">link</a>';
  const WITH_MARKUP: Record<string, string> = {
    'page.js': `const html = '${MARKUP}';\n`,
    'page.txt': `${MARKUP}\n`,
    'page.xml': `<note>${MARKUP}</note>\n`,
  };
  for (const [name, content] of Object.entries(WITH_MARKUP)) {
    test(`markup in ${name} stays text: nothing is parsed, nothing runs, nothing leaves the computer`, async ({ page }) => {
      await withFiles({ [name]: content }, async (path) => {
        const offsite = watchOffOrigin(page);
        await open(page, path(name));
        await viewing(page);
        await expect(source(page)).toContainText(MARKUP);
        // Only the viewer's own spans are in the text: no element made from the file's markup.
        const tags = await source(page).locator('code').evaluate((code) => [...code.querySelectorAll('*')].map((el) => el.tagName));
        expect(tags.every((tag) => tag === 'SPAN'), `${name}: ${tags.join(' ')}`).toBe(true);
        expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
        expect(offsite).toEqual([]);
      });
    });
  }
});

test.describe('reading', () => {
  test('Snip is disabled, with the tooltip that says to select and copy', async ({ page }) => {
    await open(page, doc('sample.json'));
    await viewing(page);
    const snip = page.locator('#btn-snip');
    await expect(snip).toBeDisabled();
    await expect(snip).toHaveAttribute('title', COPY_HINT);
    // S doesn't start a snip either.
    await page.keyboard.press('s');
    await expect(page.locator('.snip')).toHaveCount(0);
  });

  test('Snip stays disabled for a .ts file read as code, and when stepping on to a text file', async ({ page }) => {
    await serveFileBytes(page);
    await installTinyMock(page, { launchFiles: [doc('sample.ts'), doc('sample.txt')], siblings: [doc('sample.ts'), doc('sample.txt')] });
    await openApp(page);
    await viewing(page);
    await expect(page.locator('#btn-snip')).toHaveAttribute('title', COPY_HINT);
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle('Prysmix — sample.txt');
    await expect(page.locator('#btn-snip')).toHaveAttribute('title', COPY_HINT);
  });

  test('the text can be selected, and Ctrl+C copies it', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page, doc('sample.log'));
    await viewing(page);
    // Drag across the first two lines, as a user selects.
    const box = await source(page).boundingBox();
    if (!box) throw new Error('The text has no box.');
    // The sheet pads its text by 24 px, and a line is 21 px (14 px at 1.5).
    await page.mouse.move(box.x + 24, box.y + 24 + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 24, box.y + 24 + 21 + 10, { steps: 5 });
    await page.mouse.up();
    await page.keyboard.press('Control+C');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('2026-12-04 09:00:01 INFO  Gauge ready');
    expect(copied).toContain('09:00:02 WARN  Cover not seated');
    expect(copied).not.toContain('Cover seated, inspecting');
  });

  test('PageDown and PageUp scroll the text with no click first', async ({ page }) => {
    const lines = Array.from({ length: 300 }, (_, i) => `line ${String(i + 1)}`).join('\n');
    await withFiles({ 'long.txt': `${lines}\n` }, async (path) => {
      await open(page, path('long.txt'));
      await viewing(page);
      await expect(region(page)).toBeFocused();
      const top = (): Promise<number> => region(page).evaluate((el) => el.scrollTop);
      expect(await top()).toBe(0);
      await page.keyboard.press('PageDown');
      await expect.poll(top).toBeGreaterThan(100);
      const afterOne = await top();
      await page.keyboard.press('PageDown');
      await expect.poll(top).toBeGreaterThan(afterOne);
      await page.keyboard.press('PageUp');
      await page.keyboard.press('PageUp');
      await expect.poll(top).toBe(0);
    });
  });

  test('the arrows still step through the folder', async ({ page }) => {
    await serveFileBytes(page);
    await installTinyMock(page, { launchFiles: [doc('sample.txt')], siblings: [doc('sample.txt'), doc('sample.log')] });
    await openApp(page);
    await viewing(page);
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle('Prysmix — sample.log');
    await expect(source(page)).toContainText('Gauge ready');
    // The old sheet is gone: one at a time.
    await expect(region(page)).toHaveCount(1);
  });
});

test.describe('layout', () => {
  for (const [width, height] of [[1024, 768], [640, 480]] as const) {
    test(`holds at ${String(width)}x${String(height)}: the sheet clear of the chevrons and the tools, wrapped, with no sideways scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, doc('sample.txt'));
      await viewing(page);
      const [area, prev, next, tools] = await Promise.all(
        [region(page), page.locator('#btn-prev'), page.locator('#btn-next'), page.locator('.hud')].map((l) => l.boundingBox())
      );
      if (!area || !prev || !next || !tools) throw new Error('A box is missing.');
      expect(area.x).toBeGreaterThanOrEqual(prev.x + prev.width);
      expect(area.x + area.width).toBeLessThanOrEqual(next.x);
      expect(area.y + area.height).toBeLessThanOrEqual(tools.y);
      expect(area.y).toBeGreaterThanOrEqual(0);
      const scroll = await region(page).evaluate((el) => ({ w: el.scrollWidth, c: el.clientWidth }));
      expect(scroll.w).toBeLessThanOrEqual(scroll.c);
    });
  }

  for (const [name, file] of [['json', 'sample.json'], ['code', 'inspection_gate.v']] as const) {
    for (const [width, height] of [[1024, 768], [640, 480]] as const) {
      test(`${name} looks as designed at ${String(width)}x${String(height)}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await open(page, doc(file));
        await viewing(page);
        // Away from the controls, so nothing is hovered.
        await page.mouse.move(width / 2, height / 3);
        await expect(page).toHaveScreenshot(`${name}-${String(width)}x${String(height)}.png`);
      });
    }
  }
});

test('memory stays steady over 100 text, data and code files', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium reports the JS heap.');
  test.setTimeout(240_000);
  const names = ['sample.txt', 'sample.json', 'sample.ts', 'inspection_gate.v', 'sample.vhd', 'sample.xml', 'sample.log', 'sample.py'];
  const paths = Array.from({ length: 100 }, (_, i) => `C:\\Memory\\${String(i + 1).padStart(3, '0')}-${names[i % names.length] ?? ''}`);
  await serveFileBytes(page, (path) => doc(path.slice(path.indexOf('-') + 1)));
  await installTinyMock(page, { launchFiles: [paths[0] ?? ''], siblings: paths });
  await openApp(page);
  const heap = await heapReader(page);

  let atTenth = 0;
  for (const [i, path] of paths.entries()) {
    if (i > 0) await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle(`Prysmix — ${path.slice(path.lastIndexOf('\\') + 1)}`);
    await loaded(page, MEMORY_LOAD_TIMEOUT_MS);
    await expect(source(page)).toBeVisible();
    await expect(region(page)).toHaveCount(1);
    if (i === 9) atTenth = await heap();
  }
  const atLast = await heap();
  test.info().annotations.push({ type: 'JS heap', description: `after the 10th: ${String(atTenth)} B, after the 100th: ${String(atLast)} B` });
  expectSteadyHeap(atTenth, atLast, 'JS heap from the 10th to the 100th');
});
