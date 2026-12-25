import { writeFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { fixture, loaded, serveFileBytes, watchOffOrigin } from './media-helpers';
import { expectSteadyHeap, heapReader, MEMORY_TEST_TIMEOUT_MS } from './memory';
import { zip } from '../unit/zip-build';
import { installTinyMock, openApp, readTinyCalls } from './tiny-mock';

const BOOK_LOAD_TIMEOUT_MS = 30_000;

const book = (name: string): string => fixture(`books/${name}`);
const frame = (page: Page) => page.frameLocator('#stage iframe[title="Book"]');
const tools = (page: Page) => page.getByRole('group', { name: 'Book tools' });
const counter = (page: Page) => tools(page).locator('output[aria-label="Section"]');
const contents = (page: Page) => page.getByRole('navigation', { name: 'Contents' });
const scrollTop = (page: Page): Promise<number> => frame(page).locator('html').evaluate((el) => el.scrollTop);
const PROTECTED = "This file is password-protected or copy-protected, and Prysmix doesn't open protected files.";

async function open(page: Page, ...paths: string[]): Promise<void> {
  await serveFileBytes(page);
  await installTinyMock(page, { launchFiles: [paths[0] ?? ''], siblings: paths });
  await openApp(page);
  await loaded(page, BOOK_LOAD_TIMEOUT_MS);
}

/** Writes an EPUB of these chapters (name and body) and files to `path`. Its contents are `nav`, as name#place and label. */
async function writeEpub(path: string, chapters: readonly [string, string][], nav: readonly [string, string][], files: Parameters<typeof zip>[0] = []): Promise<void> {
  const xhtml = (body: string): string => `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:epub="http://www.idpf.org/2007/ops"><head><title/></head><body>${body}</body></html>`;
  await writeFile(path, zip([
    { name: 'META-INF/container.xml', data: '<container><rootfiles><rootfile full-path="b.opf"/></rootfiles></container>' },
    { name: 'b.opf', data: `<package><metadata/><manifest><item id="nav" href="nav.xhtml" properties="nav"/>${chapters.map(([name]) => `<item id="${name}" href="${name}.xhtml"/>`).join('')}</manifest><spine>${chapters.map(([name]) => `<itemref idref="${name}"/>`).join('')}</spine></package>` },
    { name: 'nav.xhtml', data: xhtml(`<nav epub:type="toc"><ol>${nav.map(([to, label]) => `<li><a href="${to.replace(/(#|$)/, '.xhtml$1')}">${label}</a></li>`).join('')}</ol></nav>`) },
    ...chapters.map(([name, body]) => ({ name: `${name}.xhtml`, data: xhtml(body) })), ...files,
  ]));
}

test.describe('e-books', () => {
  let offsite: string[];
  test.beforeEach(({ page }) => { offsite = watchOffOrigin(page); });
  // Nothing in a book is ever fetched from beyond the app, and nothing in it runs.
  test.afterEach(() => { expect(offsite).toEqual([]); });

  for (const [name, first, count] of [['sample.epub', 'img', 4], ['sample.azw3', 'img', 5], ['sample.mobi', 'img', 6], ['sample.fb2', 'img', 4], ['sample.fbz', 'img', 4]] as const) {
    test(`${name} opens at its cover, and its contents lead to its chapters`, async ({ page }) => {
      await open(page, book(name));
      await expect(page).toHaveTitle(`Prysmix — ${name}`);
      await expect(counter(page)).toHaveText(`1 / ${String(count)}`);
      await expect(frame(page).locator(first).first()).toBeVisible();
      expect(await frame(page).locator('img').first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(200);
      await tools(page).getByRole('button', { name: 'Contents' }).click();
      await expect(contents(page).getByRole('heading')).toHaveText('The Bench Notebook');
      await contents(page).getByRole('button', { name: 'Averaging' }).click();
      await expect(contents(page)).toBeHidden();
      // To the place itself, not the top of its chapter. It is short after it, so it may not reach the very top.
      await expect(frame(page).getByText('Averaging', { exact: true })).toBeInViewport();
      await expect(frame(page).getByText('Sixteen readings halve the noise twice.')).toHaveCount(name.startsWith('sample.fb') ? 0 : 1);
    });
  }

  test('the contents mark the chapter at its top, and each place in it as it is reached', async ({ page }, info) => {
    const path = info.outputPath('places.epub');
    const lines = (count: number): string => '<p>Line.</p>'.repeat(count);
    await writeEpub(path, [
      ['one', `<h1 id="top">One</h1>${lines(60)}<h2 id="mid">Middle</h2>${lines(60)}<h2 id="end">End</h2><p>Last.</p>`],
      ['two', `<p>Still one.</p>${lines(60)}<h1 id="late">Two</h1>`], ['three', '<h1>Three</h1>'],
    ], [['one#top', 'One'], ['one#mid', 'Middle'], ['one#end', 'End'], ['two#late', 'Two'], ['three', 'Three']]);
    await open(page, path);
    const current = contents(page).locator('[aria-current="true"]');
    await tools(page).getByRole('button', { name: 'Contents' }).click();
    await expect(current).toHaveText('One');
    await expect(current).toBeFocused();
    const scroll = (to: string): Promise<void> => frame(page).locator(to).evaluate((el) => { el.scrollIntoView(); });
    await scroll('h2 >> nth=0');
    await expect(current).toHaveText('Middle');
    await scroll('h1');
    await expect(current).toHaveText('One');
    // A place too near the end to reach the top is marked when it is gone to, until the page moves on.
    await contents(page).getByRole('button', { name: 'End' }).click();
    await tools(page).getByRole('button', { name: 'Contents' }).click();
    await expect(current).toHaveText('End');
    await scroll('h1');
    await expect(current).toHaveText('One');
    await tools(page).getByRole('button', { name: 'Next section' }).click();
    await expect(current).toHaveText('End');
    await scroll('h1');
    await expect(current).toHaveText('End');
    await tools(page).getByRole('button', { name: 'Next section' }).click();
    await expect(current).toHaveText('Three');
  });

  test('a page drawn with two pictures, words and shapes shows them all where they belong', async ({ page }, info) => {
    const path = info.outputPath('plate.epub');
    // Two flat pictures, each half the plate, with a bar and a letter over them.
    const flat = (colour: string): string => `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="${colour}"/></svg>`;
    await writeEpub(path, [['plate', '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200" viewBox="0 0 400 200"><image width="200" height="200" xlink:href="red.svg"/><image x="200" width="200" height="200" href="blue.svg"/><image width="9" height="9" href="https://example.com/x.png"/><rect y="150" width="400" height="50" fill="#0f0"/><script>window.top.__pwned = 1</script></svg>']], [['plate', 'Plate']],
      [{ name: 'red.svg', data: flat('#f00') }, { name: 'blue.svg', data: flat('#00f') }]);
    await open(page, path);
    const plate = frame(page).locator('img');
    await expect(plate).toHaveCount(1);
    expect(await plate.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight, img.width, img.height])).toEqual([400, 200, 400, 200]);
    const colours = await plate.evaluate((img: HTMLImageElement) => {
      const canvas = document.createElement('canvas');
      canvas.width = 400;
      canvas.height = 200;
      const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
      ctx.drawImage(img, 0, 0);
      return [[100, 100], [300, 100], [100, 175], [300, 175]].map(([x = 0, y = 0]) => [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)]);
    });
    expect(colours).toEqual([[255, 0, 0], [0, 0, 255], [0, 255, 0], [0, 255, 0]]);
    expect(await page.evaluate(() => (window as { __pwned?: number }).__pwned)).toBeUndefined();
  });

  test('PageDown and PageUp go a screen at a time and on into the next section, and Home and End to the ends', async ({ page }) => {
    await open(page, book('sample.epub'));
    await page.keyboard.press('PageDown');
    await expect(counter(page)).toHaveText('2 / 4');
    await expect(frame(page).getByRole('heading', { name: '1. Power on' })).toBeInViewport();
    await page.keyboard.press('PageDown');
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(200);
    await expect(counter(page)).toHaveText('2 / 4');
    for (let i = 0; i < 30 && (await counter(page).textContent()) === '2 / 4'; i++) await page.keyboard.press('PageDown');
    await expect(counter(page)).toHaveText('3 / 4');
    await expect.poll(() => scrollTop(page)).toBe(0);
    await page.keyboard.press('PageUp');
    // Back to the end of the section before, not its start.
    await expect(counter(page)).toHaveText('2 / 4');
    await expect(frame(page).getByText('Entry 30.')).toBeInViewport();
    await page.keyboard.press('End');
    await expect(counter(page)).toHaveText('4 / 4');
    await page.keyboard.press('Home');
    await expect(counter(page)).toHaveText('1 / 4');
  });

  test('a link inside the book is followed in it, and a web link opens in the browser', async ({ page }) => {
    await open(page, book('sample.epub'));
    await tools(page).getByRole('button', { name: 'Next section' }).click();
    await frame(page).getByRole('link', { name: 'on the web' }).click();
    await expect.poll(async () => (await readTinyCalls(page)).opened).toEqual(['https://example.com/method']);
    await frame(page).getByRole('link', { name: 'later on' }).click();
    await expect(counter(page)).toHaveText('3 / 4');
    await expect(frame(page).getByRole('heading', { name: 'Averaging' })).toBeInViewport();
  });

  test('the text grows and shrinks, and keeps its size from section to section', async ({ page }) => {
    await open(page, book('sample.epub'));
    await tools(page).getByRole('button', { name: 'Next section' }).click();
    const height = () => frame(page).getByRole('heading', { name: '1. Power on' }).evaluate((el) => el.getBoundingClientRect().height);
    const before = await height();
    await tools(page).getByRole('button', { name: 'Larger text' }).click();
    await tools(page).getByRole('button', { name: 'Larger text' }).click();
    expect((await height()) / before).toBeCloseTo(1.25, 1);
    await tools(page).getByRole('button', { name: 'Next section' }).click();
    await expect(frame(page).locator('html')).toHaveCSS('zoom', '1.25');
    for (let i = 0; i < 12; i++) await tools(page).getByRole('button', { name: 'Smaller text' }).click({ force: true });
    await expect(tools(page).getByRole('button', { name: 'Smaller text' })).toBeDisabled();
  });

  test('the arrow keys step from file to file, from inside the book too', async ({ page }) => {
    await open(page, book('sample.epub'), book('sample.fb2'));
    await frame(page).locator('body').click();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle('Prysmix — sample.fb2');
    await expect(counter(page)).toHaveText('1 / 4');
  });

  test('the frame lets nothing run and nothing out', async ({ page }) => {
    await open(page, book('sample.epub'));
    await expect(page.locator('#stage iframe')).toHaveAttribute('sandbox', 'allow-same-origin');
    await tools(page).getByRole('button', { name: 'Next section' }).click();
    await expect(frame(page).locator('script')).toHaveCount(0);
    await expect(page).toHaveTitle('Prysmix — sample.epub');
  });

  test('Snip is off, and says to copy the text', async ({ page }) => {
    await open(page, book('sample.epub'));
    await expect(page.locator('#btn-snip')).toBeDisabled();
    await expect(page.locator('#btn-snip')).toHaveAttribute('title', 'Select text and press Ctrl+C to copy it');
  });

  test('looks as designed: a chapter with the contents open over it', async ({ page }) => {
    await open(page, book('sample.epub'));
    await tools(page).getByRole('button', { name: 'Next section' }).click();
    await expect(frame(page).locator('img')).toBeVisible();
    await tools(page).getByRole('button', { name: 'Contents' }).click();
    await expect(contents(page).getByRole('button', { name: '1. Power on' })).toHaveAttribute('aria-current', 'true');
    await expect(page).toHaveScreenshot('book.png');
  });

  for (const name of ['protected.epub', 'protected.azw']) {
    test(`${name} gets the "protected" card`, async ({ page }) => {
      await open(page, book(name));
      await expect(page.locator('#error-card p')).toHaveText(PROTECTED);
    });
  }

  for (const [width, height] of [[1024, 768], [640, 480]] as const) {
    test(`the tools, the contents and the page keep clear of each other's controls at ${String(width)}x${String(height)}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, book('sample.epub'));
      const box = async (selector: string) => {
        const found = await page.locator(selector).boundingBox();
        if (!found) throw new Error(`No ${selector}`);
        return found;
      };
      const sheet = await box('.book .frame-paper');
      const bar = await box('.book .cad-toolbar');
      const hud = await box('[aria-label="Viewer tools"]');
      expect(bar.x).toBeGreaterThanOrEqual(0);
      expect(bar.y + bar.height).toBeLessThanOrEqual(sheet.y);
      expect(sheet.y + sheet.height).toBeLessThanOrEqual(hud.y);
      await tools(page).getByRole('button', { name: 'Contents' }).click();
      const drawer = await box('.book-contents');
      expect(drawer.x).toBeGreaterThanOrEqual(0);
      expect(drawer.y + drawer.height).toBeLessThanOrEqual(hud.y);
      expect(drawer.x + drawer.width).toBeLessThanOrEqual((await box('.chev.next')).x);
    });
  }

  test('memory stays steady over 60 books', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium reports the JS heap.');
    test.setTimeout(MEMORY_TEST_TIMEOUT_MS);
    await open(page, book('sample.epub'), book('sample.azw3'));
    const heap = await heapReader(page);
    let atTenth = 0;
    for (let i = 1; i <= 60; i++) {
      await page.keyboard.press('ArrowRight');
      await expect(page).toHaveTitle(`Prysmix — ${i % 2 ? 'sample.azw3' : 'sample.epub'}`);
      await expect(counter(page)).toHaveText(i % 2 ? '1 / 5' : '1 / 4');
      await expect(frame(page).locator('img').first()).toBeVisible();
      if (i === 10) atTenth = await heap();
    }
    expectSteadyHeap(atTenth, await heap(), 'JS heap from the 10th book to the 60th');
  });
});
