import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { MAX_TEXT_BYTES } from '../../src/shared/text';
import { fixture, loaded, serveFileBytes, watchOffOrigin } from './media-helpers';
import { expectSteadyHeap, heapReader, MEMORY_LOAD_TIMEOUT_MS } from './memory';
import { installTinyMock, openApp, readTinyCalls } from './tiny-mock';

const COPY_HINT = 'Select text and press Ctrl+C to copy it';
const ROW_HEIGHT = 46;

const doc = (name: string): string => fixture(`documents/${name}`);
const region = (page: Page) => page.locator('#stage .document');
const headers = (page: Page) => page.locator('#stage thead th');
/** The rows that are drawn, not the spacers standing in for the rest. */
const drawn = (page: Page) => page.locator('#stage tbody tr:not(.spacer)');
const viewing = (page: Page) => expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer');

/** Opens `path` as a launch file, serving the bytes of the real file. */
async function open(page: Page, path: string, sizes?: Record<string, number>): Promise<void> {
  await serveFileBytes(page);
  await installTinyMock(page, { launchFiles: [path], siblings: [path], sizes });
  await openApp(page);
}

/** Runs `use` with a temporary folder holding the files, which is removed afterwards. */
async function withFiles(files: Record<string, string | Buffer>, use: (path: (name: string) => string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'prysmix-table-'));
  try {
    for (const [name, content] of Object.entries(files)) await writeFile(join(dir, name), content);
    await use((name) => join(dir, name));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** A CSV of `count` rows below its header, each row `n,row n,n*2`. */
const bigCsv = (count: number): string =>
  ['n,label,double', ...Array.from({ length: count }, (_, i) => `${String(i + 1)},row ${String(i + 1)},${String((i + 1) * 2)}`)].join('\n') + '\n';

const REGISTER_HEADER = ['Part ID', 'Description', 'Quantity', 'Inspection'];
const REGISTER_FIRST = ['BC-104', 'Bearing cover', '4', 'Passed'];

test.describe('CSV and TSV', () => {
  for (const name of ['inspection_register.csv', 'inspection_register.tsv']) {
    test(`${name} shows a header row and six rows of cells`, async ({ page }) => {
      await open(page, doc(name));
      await viewing(page);
      await expect(headers(page)).toHaveText(REGISTER_HEADER);
      await expect(drawn(page)).toHaveCount(6);
      await expect(drawn(page).first().locator('td')).toHaveText(REGISTER_FIRST);
      await expect(drawn(page).nth(3).locator('td')).toHaveText(['SH-032', 'Drive shaft', '2', 'Passed']);
      await expect(page.locator('#stage table')).toHaveAttribute('aria-label', 'inspection_register');
      // The header is the design's title-bar colour, and each header cell heads its column.
      await expect(headers(page).first()).toHaveAttribute('scope', 'col');
      await expect(headers(page).first()).toHaveCSS('background-color', 'rgb(229, 235, 237)');
    });
  }

  test('a comma inside a CSV cell is a cell of its own only when quoted, and a TSV keeps commas in its cells', async ({ page }) => {
    await open(page, doc('inspection_register.tsv'));
    await viewing(page);
    await expect(drawn(page).nth(2).locator('td').nth(1)).toHaveText('Spacer, inner');
  });

  test('quoted fields keep their commas, quotes and line breaks, and a short row is padded', async ({ page }) => {
    await open(page, doc('quoted.csv'));
    await viewing(page);
    await expect(headers(page)).toHaveText(['Part', 'Note', 'Qty']);
    await expect(drawn(page)).toHaveCount(4);
    const cells = await drawn(page).evaluateAll((rows) => rows.map((row) => [...row.querySelectorAll('td')].map((td) => td.textContent)));
    expect(cells).toEqual([
      ['BC-104', 'Cover, seated', '4'],
      ['BR-050', 'Ring "B" worn', '8'],
      ['SP-018', 'Two lines\nin one cell', '2'],
      ['SH-032', 'short', ''],
    ]);
    // Every row has a cell for every column, and each row is one row high, line break or not.
    for (const row of await drawn(page).all()) {
      await expect(row.locator('td')).toHaveCount(3);
      expect((await row.boundingBox())?.height).toBeCloseTo(ROW_HEIGHT, 0);
    }
  });

  test('a long cell is cut short by its column and carries its whole text as a tooltip', async ({ page }) => {
    const note = 'A very long inspection note that no column of this table is wide enough to show whole. '.repeat(3);
    await withFiles({ 'long.csv': `Part,Note\nBC-104,"${note}"\n` }, async (path) => {
      await open(page, path('long.csv'));
      await viewing(page);
      const cell = drawn(page).first().locator('td').nth(1);
      await expect(cell).toHaveAttribute('title', note);
      expect(await cell.evaluate((td) => td.scrollWidth > td.clientWidth)).toBe(true);
      await expect(cell).toHaveText(note);
    });
  });

  test('a long header carries its whole text as a tooltip, and a short one has none', async ({ page }) => {
    const label = 'Inspection note recorded by the shift supervisor';
    await withFiles({ 'wide-header.csv': `Part,${label}\nBC-104,ok\n` }, async (path) => {
      await open(page, path('wide-header.csv'));
      await viewing(page);
      await expect(headers(page)).toHaveText(['Part', label]);
      await expect(headers(page).nth(1)).toHaveAttribute('title', label);
      await expect(headers(page).first()).not.toHaveAttribute('title', /.*/);
    });
  });

  test('markup in a cell stays text: nothing is parsed, nothing runs, nothing leaves the computer', async ({ page }) => {
    const markup = '<img src="https:' + '//example.invalid/x.png" onerror="window.__pwned = 1"><script>window.__pwned = 1</script>';
    await withFiles({ 'page.csv': `Name,Note\nx,"${markup.replaceAll('"', '""')}"\n` }, async (path) => {
      const offsite = watchOffOrigin(page);
      await open(page, path('page.csv'));
      await viewing(page);
      await expect(drawn(page).first().locator('td').nth(1)).toHaveText(markup);
      expect(await page.locator('#stage tbody').evaluate((tbody) => tbody.querySelectorAll('img, script, a').length)).toBe(0);
      expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
      expect(offsite).toEqual([]);
    });
  });

  test('a header with no rows shows its header only', async ({ page }) => {
    await withFiles({ 'head.csv': 'a,b,c\n' }, async (path) => {
      await open(page, path('head.csv'));
      await viewing(page);
      await expect(headers(page)).toHaveText(['a', 'b', 'c']);
      await expect(drawn(page)).toHaveCount(0);
    });
  });

  test('an empty file shows an empty sheet, not an error', async ({ page }) => {
    await withFiles({ 'empty.csv': '' }, async (path) => {
      await open(page, path('empty.csv'));
      await viewing(page);
      await expect(page.locator('#stage table')).toBeVisible();
      await expect(headers(page)).toHaveCount(0);
      await expect(drawn(page)).toHaveCount(0);
    });
  });

  test('a binary file gets the damaged card', async ({ page }) => {
    await withFiles({ 'bad.csv': Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x08, 0x00]) }, async (path) => {
      await open(page, path('bad.csv'));
      await expect(page.locator('#error-card p')).toHaveText("This file looks damaged, or it's in a version of the format Prysmix can't read.");
      await expect(page.locator('#error-card .eyebrow')).toHaveText('bad.csv');
      await expect(page.locator('#stage table')).toHaveCount(0);
    });
  });

  test('a file over 50 MB gets the too-large card, and its bytes are never read', async ({ page }) => {
    const big = 'C:\\Data\\huge.csv';
    await open(page, big, { [big]: MAX_TEXT_BYTES + 1 });
    await expect(page.locator('#error-card p')).toHaveText('This file is too large for Prysmix to show.');
    await expect(page.locator('#error-card .eyebrow')).toHaveText('huge.csv');
    expect((await readTinyCalls(page)).backend.filter((c) => c.startsWith('readFileBytes'))).toEqual([]);
  });
});

test.describe('a table of 100,000 rows', () => {
  const ROWS = 100_000;

  test('draws only the rows in view, and scrolls to any row', async ({ page }) => {
    await withFiles({ 'big.csv': bigCsv(ROWS) }, async (path) => {
      await open(page, path('big.csv'));
      await viewing(page);
      await expect(headers(page)).toHaveText(['n', 'label', 'double']);
      // The first rows, and a few more than the screen shows: nothing like 100,000.
      await expect(drawn(page).first().locator('td').first()).toHaveText('1');
      const count = await drawn(page).count();
      expect(count).toBeGreaterThan(5);
      expect(count).toBeLessThan(80);
      expect(await page.locator('#stage td').count()).toBeLessThan(400);
      await expect(page.locator('#stage table')).toHaveAttribute('aria-rowcount', String(ROWS + 1));

      // A row is its number times the row height, so any scroll position shows the row it should.
      const scrollTo = (top: number): Promise<void> => region(page).evaluate((el, y) => { el.scrollTop = y; }, top);
      await scrollTo(50_000 * ROW_HEIGHT);
      await expect(drawn(page).first().locator('td').first()).not.toHaveText('1');
      const firstShown = Number(await drawn(page).first().locator('td').first().textContent());
      expect(firstShown).toBeGreaterThan(49_980);
      expect(firstShown).toBeLessThanOrEqual(50_000);
      expect(await drawn(page).count()).toBeLessThan(80);
      const sample = drawn(page).filter({ hasText: 'row 50005' });
      await expect(sample.locator('td')).toHaveText(['50005', 'row 50005', '100010']);
      // It sits where the number says: its top is its number times the height, under the header.
      const [rowBox, areaBox, headBox] = await Promise.all([sample.boundingBox(), region(page).boundingBox(), headers(page).first().boundingBox()]);
      if (!rowBox || !areaBox || !headBox) throw new Error('A box is missing.');
      const scrolled = await region(page).evaluate((el) => el.scrollTop);
      expect(rowBox.y - areaBox.y - 1).toBeCloseTo(headBox.height + 50_004 * ROW_HEIGHT - scrolled, 0);

      // The header stays in view as the rows scroll under it.
      expect(headBox.y).toBeCloseTo(areaBox.y, 0);

      // The end of the file, and the last row is the last one.
      await scrollTo(ROWS * ROW_HEIGHT + 10_000);
      await expect(drawn(page).last().locator('td')).toHaveText([String(ROWS), `row ${String(ROWS)}`, String(ROWS * 2)]);
      expect(await drawn(page).count()).toBeLessThan(80);

      // And back to the top.
      await scrollTo(0);
      await expect(drawn(page).first().locator('td').first()).toHaveText('1');
    });
  });

  test('scrolls smoothly: the wheel moves the table, and few rows are rebuilt as it goes', async ({ page }) => {
    await withFiles({ 'big.csv': bigCsv(ROWS) }, async (path) => {
      await open(page, path('big.csv'));
      await viewing(page);
      const area = await region(page).boundingBox();
      if (!area) throw new Error('The table has no box.');
      await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
      // Count the rows added to the table, to see that a scroll makes the few it needs and not a new set each time.
      await page.locator('#stage tbody').evaluate((tbody) => {
        const w = window as unknown as { __added: number };
        w.__added = 0;
        new MutationObserver((records) => {
          for (const r of records) w.__added += [...r.addedNodes].filter((n) => (n as Element).tagName === 'TR').length;
        }).observe(tbody, { childList: true });
      });
      for (let i = 0; i < 20; i++) await page.mouse.wheel(0, ROW_HEIGHT * 3);
      await expect.poll(() => region(page).evaluate((el) => el.scrollTop)).toBe(20 * ROW_HEIGHT * 3);
      await expect.poll(() => drawn(page).first().locator('td').first().textContent().then(Number)).toBeGreaterThan(40);
      // 60 rows scrolled past: a rebuild of the whole window every frame would add far more than that.
      const added = await page.evaluate(() => (window as unknown as { __added: number }).__added);
      expect(added).toBeLessThan(120);
    });
  });
});

test.describe('reading', () => {
  test('Snip is disabled, with the tooltip that says to select and copy', async ({ page }) => {
    await open(page, doc('inspection_register.csv'));
    await viewing(page);
    const snip = page.locator('#btn-snip');
    await expect(snip).toBeDisabled();
    await expect(snip).toHaveAttribute('title', COPY_HINT);
    await page.keyboard.press('s');
    await expect(page.locator('.snip')).toHaveCount(0);
  });

  test('cell text can be selected, and Ctrl+C copies it', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page, doc('inspection_register.csv'));
    await viewing(page);
    // Drag from the first cell of the first row to the last cell of the second.
    const [from, to] = await Promise.all([
      drawn(page).nth(0).locator('td').first().boundingBox(),
      drawn(page).nth(1).locator('td').last().boundingBox(),
    ]);
    if (!from || !to) throw new Error('A cell is missing.');
    await page.mouse.move(from.x + 4, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width - 4, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();
    await page.keyboard.press('Control+C');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('BC-104');
    expect(copied).toContain('Bearing cover');
    expect(copied).toContain('BR-050');
    expect(copied).not.toContain('SP-018');
  });

  test('PageDown and PageUp scroll the table with no click first', async ({ page }) => {
    await withFiles({ 'long.csv': bigCsv(300) }, async (path) => {
      await open(page, path('long.csv'));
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

  test('the arrows still step through the folder, one table at a time', async ({ page }) => {
    await serveFileBytes(page);
    await installTinyMock(page, {
      launchFiles: [doc('inspection_register.csv')],
      siblings: [doc('inspection_register.csv'), doc('quoted.csv')],
    });
    await openApp(page);
    await viewing(page);
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle('Prysmix — quoted.csv');
    await expect(headers(page)).toHaveText(['Part', 'Note', 'Qty']);
    await expect(region(page)).toHaveCount(1);
    await expect(page.locator('#btn-snip')).toHaveAttribute('title', COPY_HINT);
  });
});

test.describe('layout', () => {
  for (const [width, height] of [[1024, 768], [640, 480]] as const) {
    test(`holds at ${String(width)}x${String(height)}: the sheet clear of the chevrons and the tools, and looks as designed`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, doc('inspection_register.csv'));
      await viewing(page);
      const [area, prev, next, tools] = await Promise.all(
        [region(page), page.locator('#btn-prev'), page.locator('#btn-next'), page.locator('.hud')].map((l) => l.boundingBox())
      );
      if (!area || !prev || !next || !tools) throw new Error('A box is missing.');
      expect(area.x).toBeGreaterThanOrEqual(prev.x + prev.width);
      expect(area.x + area.width).toBeLessThanOrEqual(next.x);
      expect(area.y + area.height).toBeLessThanOrEqual(tools.y);
      // Away from the controls, so nothing is hovered.
      await page.mouse.move(width / 2, height - 4);
      await expect(page).toHaveScreenshot(`table-${String(width)}x${String(height)}.png`);
    });
  }

  test('a table wider than the window scrolls sideways, with its header over its columns', async ({ page }) => {
    const wide = `${Array.from({ length: 30 }, (_, c) => `Column ${String(c + 1)}`).join(',')}\n${Array.from({ length: 30 }, (_, c) => `value ${String(c + 1)}`).join(',')}\n`;
    await withFiles({ 'wide.csv': wide }, async (path) => {
      await open(page, path('wide.csv'));
      await viewing(page);
      const sizes = await region(page).evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
      expect(sizes.scroll).toBeGreaterThan(sizes.client);
      await region(page).evaluate((el) => { el.scrollLeft = el.scrollWidth; });
      const [head, cell] = await Promise.all([headers(page).last().boundingBox(), drawn(page).first().locator('td').last().boundingBox()]);
      expect(head?.x).toBeCloseTo(cell?.x ?? -1, 0);
    });
  });
});

/** How many times the memory test repeats each fixture's rows. */
const MEMORY_REPEATS = 500;

/**
 * A table fixture with its rows below the header repeated, so the table is a few thousand rows. One
 * left behind is then hundreds of KB, and 90 of them far over the memory rule's 1 MB: the fixtures as
 * they are, of 4 to 6 rows, could all leak and stay under it.
 */
async function enlarged(name: string): Promise<string> {
  const text = await readFile(doc(name), 'utf8');
  const cut = text.indexOf('\n') + 1;
  const rows = text.slice(cut);
  return text.slice(0, cut) + (rows.endsWith('\n') ? rows : `${rows}\n`).repeat(MEMORY_REPEATS);
}

test('memory stays steady over 100 tables', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium reports the JS heap.');
  test.setTimeout(240_000);
  const names = ['inspection_register.csv', 'inspection_register.tsv', 'quoted.csv'];
  const paths = Array.from({ length: 100 }, (_, i) => `C:\\Memory\\${String(i + 1).padStart(3, '0')}-${names[i % names.length] ?? ''}`);
  const files = Object.fromEntries(await Promise.all(names.map(async (name) => [name, await enlarged(name)] as const)));
  await withFiles(files, async (onDisk) => {
    await serveFileBytes(page, (path) => onDisk(path.slice(path.indexOf('-') + 1)));
    await installTinyMock(page, { launchFiles: [paths[0] ?? ''], siblings: paths });
    await openApp(page);
    const heap = await heapReader(page);

    // The 10th and the 100th are both inspection_register.csv, so the two readings hold like for like.
    let atTenth = 0;
    for (const [i, path] of paths.entries()) {
      if (i > 0) await page.keyboard.press('ArrowRight');
      await expect(page).toHaveTitle(`Prysmix — ${path.slice(path.lastIndexOf('\\') + 1)}`);
      await loaded(page, MEMORY_LOAD_TIMEOUT_MS);
      await expect(headers(page).first()).toBeVisible();
      await expect(region(page)).toHaveCount(1);
      if (i === 9) atTenth = await heap();
    }
    const atLast = await heap();
    test.info().annotations.push({ type: 'JS heap', description: `after the 10th: ${String(atTenth)} B, after the 100th: ${String(atLast)} B` });
    expectSteadyHeap(atTenth, atLast, 'JS heap from the 10th to the 100th');
  });
});
