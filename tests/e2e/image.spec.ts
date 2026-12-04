import { writeFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { fileUrl } from '../../src/shared/paths';
import {
  fixture, loaded, MAGICK_LOAD_TIMEOUT_MS, MAGICK_TEST_TIMEOUT_MS, openMedia,
} from './media-helpers';
import { expectSteadyHeap, heapReader, MEMORY_LOAD_TIMEOUT_MS, MEMORY_TEST_TIMEOUT_MS, memoryName, memoryPaths } from './memory';

/** Every format the WebView shows itself, from tests/fixtures/images/webview. */
const WEBVIEW_FORMATS = ['png', 'jpg', 'jfif', 'gif', 'apng', 'webp', 'svg', 'bmp', 'ico', 'avif'];

const picture = (page: Page) => page.locator('#stage img');
const readout = (page: Page) => page.locator('.hud output');

async function open(page: Page, names: string[]): Promise<string[]> {
  const asked = await openMedia(page, names.map((n) => fixture(n)));
  await expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer');
  return asked;
}

async function box(page: Page): Promise<{ x: number; y: number; width: number; height: number }> {
  const b = await picture(page).boundingBox();
  if (!b) throw new Error('The picture has no box.');
  return b;
}

/** The picture's point (in image pixels) under window point (px, py). */
async function pointUnder(page: Page, px: number, py: number): Promise<{ x: number; y: number }> {
  const b = await box(page);
  const natural = await picture(page).evaluate((el: HTMLImageElement) => el.naturalWidth);
  const scale = b.width / natural;
  return { x: (px - b.x) / scale, y: (py - b.y) / scale };
}

/** The frame the picture shows on screen now, as PNG bytes in base64. */
async function frame(page: Page): Promise<string> {
  return (await picture(page).screenshot({ animations: 'allow' })).toString('base64');
}

test.describe('formats', () => {
  for (const ext of WEBVIEW_FORMATS) {
    test(`sample.${ext} is shown by its file URL`, async ({ page }) => {
      const path = fixture(`images/webview/sample.${ext}`);
      const asked = await open(page, [`images/webview/sample.${ext}`]);
      await expect(picture(page)).toBeVisible();
      expect(await picture(page).evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
      expect(asked).toEqual([fileUrl(path)]);
      await expect(readout(page)).toHaveText(/^\d+%$/);
    });
  }

  test('a phone photo is shown the right way up (EXIF orientation 6)', async ({ page }) => {
    await open(page, ['images/webview/exif-orientation-6.jpg']);
    const b = await box(page);
    // Stored 240x320 on its side; upright it is 320x240.
    expect({ width: b.width, height: b.height }).toEqual({ width: 320, height: 240 });
  });

  for (const ext of ['gif', 'apng', 'webp']) {
    test(`animated sample.${ext} plays`, async ({ page }) => {
      await open(page, [`images/webview/sample.${ext}`]);
      const first = await frame(page);
      await expect.poll(() => frame(page), { timeout: 3000 }).not.toBe(first);
    });
  }

  test('transparent areas show a checkerboard', async ({ page }) => {
    await open(page, ['images/webview/transparent.png']);
    const background = await picture(page).evaluate((el) => getComputedStyle(el).backgroundImage);
    expect(background).toContain('repeating-conic-gradient');
  });

  test('an image over 16,384 px on a side gets the "too large" card', async ({ page }, testInfo) => {
    const path = testInfo.outputPath('wide.svg');
    await writeFile(path, '<svg xmlns="http://www.w3.org/2000/svg" width="16385" height="10"><rect width="100%" height="100%"/></svg>');
    await openMedia(page, [path]);
    await expect(page.locator('#error-card p')).toHaveText('This file is too large for Prysmix to show.');
    await expect(picture(page)).toHaveCount(0);
    await expect(readout(page)).toHaveCount(0);
  });

  test('a file the WebView can\'t decode gets the "damaged" card', async ({ page }, testInfo) => {
    test.setTimeout(MAGICK_TEST_TIMEOUT_MS);
    const path = testInfo.outputPath('not-a-picture.png');
    await writeFile(path, 'This is plain text, not a PNG.');
    await openMedia(page, [path]);
    // The WebView fails on it, then ImageMagick is started to try it too.
    await loaded(page, MAGICK_LOAD_TIMEOUT_MS);
    await expect(page.locator('#error-card p')).toHaveText("This file looks damaged, or it's in a version of the format Prysmix can't read.");
    await expect(picture(page)).toHaveCount(0);
    await expect(readout(page)).toHaveCount(0);
  });

  test('an image with no size gets the "damaged" card', async ({ page }, testInfo) => {
    const path = testInfo.outputPath('empty.svg');
    await writeFile(path, '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"></svg>');
    await openMedia(page, [path]);
    await expect(page.locator('#error-card p')).toHaveText("This file looks damaged, or it's in a version of the format Prysmix can't read.");
    await expect(picture(page)).toHaveCount(0);
    await expect(readout(page)).toHaveCount(0);
  });
});

test.describe('screenshots', () => {
  test('an image smaller than the window, at actual size', async ({ page }) => {
    await open(page, ['images/webview/sample.png']);
    await expect(readout(page)).toHaveText('100%');
    await expect(page).toHaveScreenshot('actual-size.png');
  });

  test('an image larger than the window, fitted', async ({ page }, testInfo) => {
    // Twice the 1024 x 768 window on each side, so it's fitted at the window's own size.
    const path = testInfo.outputPath('large.svg');
    await writeFile(path, [
      '<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="1536">',
      '<rect width="2048" height="1536" fill="#2f6f8f"/>',
      '<circle cx="1024" cy="768" r="600" fill="#f2c14e"/>',
      '<rect x="0" y="0" width="256" height="256" fill="#d1495b"/>',
      '<rect x="1792" y="1280" width="256" height="256" fill="#66a182"/>',
      '</svg>',
    ].join(''));
    await openMedia(page, [path]);
    await expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer');
    expect(page.viewportSize()).toEqual({ width: 1024, height: 768 });
    await expect(readout(page)).toHaveText('50%');
    await expect(page).toHaveScreenshot('fitted.png');
  });

  test('zoomed in, with the zoom readout in the HUD', async ({ page }) => {
    await open(page, ['images/webview/sample.png']);
    await page.mouse.move(512, 384);
    await page.mouse.wheel(0, -500);
    await expect(readout(page)).toHaveText('272%');
    await expect(page).toHaveScreenshot('zoomed.png');
  });

  test('transparent areas on the checkerboard', async ({ page }) => {
    await open(page, ['images/webview/transparent.png']);
    await expect(page).toHaveScreenshot('transparent.png');
  });

  test('a phone photo turned upright from its EXIF orientation', async ({ page }) => {
    await open(page, ['images/webview/exif-orientation-6.jpg']);
    await expect(page).toHaveScreenshot('exif-orientation-6.png');
  });
});

test.describe('fit and actual size', () => {
  test('an image smaller than the window is shown at actual size, centred', async ({ page }) => {
    await open(page, ['images/webview/sample.png']);
    expect(await box(page)).toEqual({ x: (1024 - 320) / 2, y: (768 - 240) / 2, width: 320, height: 240 });
    await expect(readout(page)).toHaveText('100%');
  });

  test('an image larger than the window is scaled down to fit it, centred', async ({ page }) => {
    await page.setViewportSize({ width: 200, height: 300 });
    await open(page, ['images/webview/sample.png']);
    // 200 / 320 = 62.5%: the width limits it.
    expect(await box(page)).toEqual({ x: 0, y: (300 - 150) / 2, width: 200, height: 150 });
    await expect(readout(page)).toHaveText('63%');
  });

  test('1 shows actual size, and F and a double-click fit again', async ({ page }) => {
    await page.setViewportSize({ width: 200, height: 300 });
    await open(page, ['images/webview/sample.png']);
    await page.keyboard.press('1');
    await expect(readout(page)).toHaveText('100%');
    expect((await box(page)).width).toBe(320);
    await page.keyboard.press('f');
    await expect(readout(page)).toHaveText('63%');
    await page.keyboard.press('1');
    await page.mouse.dblclick(100, 150);
    await expect(readout(page)).toHaveText('63%');
    expect((await box(page)).width).toBe(200);
  });
});

test.describe('zoom and pan', () => {
  test('the wheel zooms toward the pointer, and the readout follows', async ({ page }) => {
    await open(page, ['images/webview/sample.png']);
    // Zoomed far enough that the picture outgrows the window, so it isn't simply centred.
    const [px, py] = [560, 400];
    const before = await pointUnder(page, px, py);
    await page.mouse.move(px, py);
    await page.mouse.wheel(0, -1000);
    await expect(readout(page)).not.toHaveText('100%');
    const zoomed = Number((await readout(page).textContent())?.replace('%', ''));
    expect(zoomed).toBeGreaterThan(100);
    const after = await pointUnder(page, px, py);
    expect(after.x).toBeCloseTo(before.x, 0);
    expect(after.y).toBeCloseTo(before.y, 0);
    await page.mouse.wheel(0, 600);
    await expect.poll(async () => Number((await readout(page).textContent())?.replace('%', ''))).toBeLessThan(zoomed);
  });

  test('zoom stops at 5% and 3200%', async ({ page }) => {
    await open(page, ['images/webview/sample.png']);
    await page.mouse.move(512, 384);
    for (let i = 0; i < 10; i += 1) await page.mouse.wheel(0, -1000);
    await expect(readout(page)).toHaveText('3200%');
    for (let i = 0; i < 20; i += 1) await page.mouse.wheel(0, 1000);
    await expect(readout(page)).toHaveText('5%');
  });

  test('dragging pans a picture larger than the window, but not one that fits', async ({ page }) => {
    await open(page, ['images/webview/sample.png']);
    await page.mouse.move(512, 384);
    await page.mouse.down();
    await page.mouse.move(400, 300, { steps: 4 });
    await page.mouse.up();
    expect(await box(page)).toMatchObject({ x: 352, y: 264 });

    // Zoomed in about the centre, so there's room to drag every way.
    await page.mouse.move(512, 384);
    await page.mouse.wheel(0, -1000);
    await expect(readout(page)).not.toHaveText('100%');
    const start = await box(page);
    await page.mouse.down();
    await page.mouse.move(452, 334, { steps: 4 });
    await page.mouse.up();
    const end = await box(page);
    expect(end.x - start.x).toBeCloseTo(-60, 0);
    expect(end.y - start.y).toBeCloseTo(-50, 0);
  });
});

test.describe('resizing', () => {
  test('keeps a fitted image fitted', async ({ page }) => {
    await page.setViewportSize({ width: 200, height: 300 });
    await open(page, ['images/webview/sample.png']);
    await page.setViewportSize({ width: 160, height: 300 });
    await expect(readout(page)).toHaveText('50%');
    expect(await box(page)).toEqual({ x: 0, y: (300 - 120) / 2, width: 160, height: 120 });
  });

  test("keeps a zoomed image's centre where it was", async ({ page }) => {
    await open(page, ['images/webview/sample.png']);
    await page.mouse.move(300, 200);
    await page.mouse.wheel(0, -1000);
    await expect(readout(page)).not.toHaveText('100%');
    const before = await pointUnder(page, 512, 384);
    await page.setViewportSize({ width: 800, height: 600 });
    await expect.poll(async () => (await pointUnder(page, 400, 300)).x).toBeCloseTo(before.x, 0);
    expect((await pointUnder(page, 400, 300)).y).toBeCloseTo(before.y, 0);
  });
});

test('memory stays steady over 100 pictures the WebView shows', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium reports the JS heap.');
  test.setTimeout(MEMORY_TEST_TIMEOUT_MS);
  const paths = memoryPaths(WEBVIEW_FORMATS.map((ext) => `sample.${ext}`), 100);
  await openMedia(page, paths, (path) => fixture(`images/webview/${memoryName(path)}`));
  const heap = await heapReader(page);

  // The 10th and the 100th are both sample.avif, so the two readings hold like for like.
  let atTenth = 0;
  for (const [i, path] of paths.entries()) {
    if (i > 0) await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle(`Prysmix — ${path.slice(path.lastIndexOf('\\') + 1)}`);
    await loaded(page, MEMORY_LOAD_TIMEOUT_MS);
    await expect(page.locator('#viewport'), path).toHaveAttribute('data-state', 'viewer');
    await expect(picture(page)).toHaveCount(1);
    expect(await picture(page).evaluate((el: HTMLImageElement) => el.naturalWidth), path).toBeGreaterThan(0);
    if (i === 9) atTenth = await heap();
  }
  const atLast = await heap();
  test.info().annotations.push({ type: 'JS heap', description: `after the 10th: ${String(atTenth)} B, after the 100th: ${String(atLast)} B` });
  expectSteadyHeap(atTenth, atLast, 'JS heap from the 10th to the 100th');
});

test('the readout leaves the HUD when stepping to a file that isn\'t an image', async ({ page }) => {
  await open(page, ['images/webview/sample.png', 'audio/sample.mp3']);
  await expect(readout(page)).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveTitle('Prysmix — sample.mp3');
  await expect(readout(page)).toHaveCount(0);
  await expect(picture(page)).toHaveCount(0);
});
