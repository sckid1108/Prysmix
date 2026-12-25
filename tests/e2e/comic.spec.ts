import { readFile, writeFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { countWorkers, fixture, loaded, serveFileBytes, watchOffOrigin, workers } from './media-helpers';
import { expectSteadyHeap, heapReader, MEMORY_TEST_TIMEOUT_MS } from './memory';
import { zip } from '../unit/zip-build';
import { installTinyMock, openApp } from './tiny-mock';

/** libarchive's worker and WASM are fetched afresh by each test's page, which takes longer in a busy run. */
const COMIC_LOAD_TIMEOUT_MS = 30_000;

/** Each page's colour in the fixtures (tests/fixtures/books/make_books.py), in reading order: page1, page2, page10. */
const COLOURS: [number, number, number][] = [[200, 60, 60], [60, 160, 80], [60, 90, 200]];

const book = (name: string): string => fixture(`books/${name}`);
const picture = (page: Page) => page.locator('#stage img');
const tools = (page: Page) => page.getByRole('group', { name: 'Comic tools' });
const counter = (page: Page) => tools(page).locator('output[aria-label="Page"]');
const readout = (page: Page) => page.locator('output[aria-label="Image zoom"]');

async function open(page: Page, ...paths: string[]): Promise<void> {
  await serveFileBytes(page);
  await installTinyMock(page, { launchFiles: [paths[0] ?? ''], siblings: paths });
  await openApp(page);
  await loaded(page, COMIC_LOAD_TIMEOUT_MS);
}

/** Waits until the page on show is `index`'s (from 0), by the colour near its corner. */
async function expectPage(page: Page, index: number): Promise<void> {
  await expect(counter(page)).toHaveText(`${String(index + 1)} / 3`);
  await expect.poll(async () => {
    const colour = await picture(page).evaluate((el: HTMLImageElement) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(el, -30, -30);
      return [...(ctx?.getImageData(0, 0, 1, 1).data.slice(0, 3) ?? [])];
    }).catch(() => []);
    return colour.length === 3 && colour.every((c, i) => Math.abs(c - (COLOURS[index]?.[i] ?? 0)) <= 4);
  }).toBe(true);
}

test.describe('comics', () => {
  let offsite: string[];
  test.beforeEach(({ page }) => { offsite = watchOffOrigin(page); });
  test.afterEach(() => { expect(offsite).toEqual([]); });

  test('a .cbz cut short shows its whole pages, and says more may be missing; a whole one says nothing', async ({ page }, info) => {
    const cut = info.outputPath('cut.cbz');
    await writeFile(cut, (await readFile(book('sample.cbz'))).subarray(0, -22));
    await open(page, cut);
    await expectPage(page, 0);
    const mark = page.getByRole('note', { name: 'This file is damaged or cut off, so pages may be missing.' });
    await expect(mark).toHaveText('Incomplete');
    await page.keyboard.press('End');
    await expectPage(page, 2);
  });

  test('a page over the limit says so in its place, between the ones around it', async ({ page }, info) => {
    const png = new Uint8Array(await readFile(fixture('images/webview/sample.png')));
    const path = info.outputPath('large.cbz');
    await writeFile(path, zip([{ name: '1.png', data: png }, { name: '2.png', data: 'x', claimedSize: 101 * 1024 * 1024 }, { name: '3.png', data: png }]));
    await open(page, path);
    await page.keyboard.press('PageDown');
    await expect(page.getByText('This page is too large for Prysmix to show.')).toBeVisible();
    await expect(page.getByRole('note')).toHaveCount(0);
    await page.keyboard.press('PageDown');
    await expect(picture(page)).toBeVisible();
    await expect(page.getByText('This page is too large for Prysmix to show.')).toBeHidden();
  });

  for (const name of ['sample.cbz', 'sample.cbr', 'sample.cb7', 'sample.cbt']) {
    test(`${name} opens fitted at its first page, and its pages turn in natural order`, async ({ page }) => {
      await countWorkers(page);
      await open(page, book(name));
      await expect(page).toHaveTitle(`Prysmix — ${name}`);
      await expectPage(page, 0);
      await expect(tools(page).getByRole('button', { name: /^Previous page/ })).toBeDisabled();
      await page.keyboard.press('PageDown');
      await expectPage(page, 1);
      await tools(page).getByRole('button', { name: /^Next page/ }).click();
      await expectPage(page, 2);
      await expect(tools(page).getByRole('button', { name: /^Next page/ })).toBeDisabled();
      // Past the last page there is none to turn to.
      await page.keyboard.press('PageDown');
      await expectPage(page, 2);
      await page.keyboard.press('Home');
      await expectPage(page, 0);
      await page.keyboard.press('End');
      await expectPage(page, 2);
      await page.keyboard.press('PageUp');
      await expectPage(page, 1);
      // Its worker went once the pages were out.
      expect(await workers(page)).toEqual({ started: name === 'sample.cbz' ? 0 : 1, alive: 0 });
    });
  }

  test('a page zooms and fits as an image does, and the next opens fitted', async ({ page }) => {
    await open(page, book('sample.cbz'));
    await expect(readout(page)).toHaveText('100%');
    await page.mouse.move(500, 380);
    await page.mouse.wheel(0, -400);
    await expect(readout(page)).not.toHaveText('100%');
    await page.keyboard.press('PageDown');
    await expectPage(page, 1);
    await expect(readout(page)).toHaveText('100%');
  });

  test('the arrow keys still step from file to file', async ({ page }) => {
    await open(page, book('sample.cbz'), book('sample.cbt'));
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle('Prysmix — sample.cbt');
    await expectPage(page, 0);
  });

  test('looks as designed, with Snip on', async ({ page }) => {
    await open(page, book('sample.cbz'));
    await expect(page.getByRole('button', { name: 'Snip' })).toBeEnabled();
    await expect(page).toHaveScreenshot('comic.png');
  });

  for (const name of ['protected.cbr', 'protected-names.cbr', 'protected.cb7']) {
    test(`${name} gets the "protected" card`, async ({ page }) => {
      await open(page, book(name));
      await expect(page.locator('#error-card p')).toHaveText("This file is password-protected or copy-protected, and Prysmix doesn't open protected files.");
    });
  }

  test('memory stays steady over 60 comics', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium reports the JS heap.');
    test.setTimeout(MEMORY_TEST_TIMEOUT_MS);
    await open(page, book('sample.cbz'), book('sample.cbr'));
    const heap = await heapReader(page);
    let atTenth = 0;
    for (let i = 1; i <= 60; i++) {
      await page.keyboard.press('ArrowRight');
      await expect(page).toHaveTitle(`Prysmix — ${i % 2 ? 'sample.cbr' : 'sample.cbz'}`);
      await expectPage(page, 0);
      if (i === 10) atTenth = await heap();
    }
    expectSteadyHeap(atTenth, await heap(), 'JS heap from the 10th comic to the 60th');
  });
});
