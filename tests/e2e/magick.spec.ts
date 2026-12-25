import { copyFile, readFile, writeFile } from 'node:fs/promises';
import {
  initializeImageMagick,
  MagickFormat,
  MagickImage,
  Orientation,
} from '@imagemagick/magick-wasm';
import { expect, type Page, test } from '@playwright/test';
import {
  fixture, loaded, MAGICK_LOAD_TIMEOUT_MS, MAGICK_TEST_TIMEOUT_MS, openMedia, serveFileBytes,
} from './media-helpers';
import { expectSteadyHeap, heapReader } from './memory';
import { fileUrl, installTinyMock, openApp, readTinyCalls } from './tiny-mock';

/** Every ImageMagick fixture, from tests/fixtures/images/magick, and its size upright. */
const MAGICK_FIXTURES: Readonly<Record<string, { width: number; height: number }>> = {
  ...Object.fromEntries(
    ['tif', 'tiff', 'psd', 'psb', 'xcf', 'tga', 'dds', 'exr', 'hdr', 'heic', 'heif', 'jxl', 'jp2', 'qoi', 'pcx', 'ppm', 'pgm', 'pbm']
      .map((ext) => [ext, { width: 320, height: 240 }]),
  ),
  ...Object.fromEntries(['pnm', 'pam', 'mng', 'jng', 'pct', 'pict', 'sgi', 'ras', 'xbm', 'wbmp'].map((ext) => [ext, { width: 320, height: 240 }])),
  ...Object.fromEntries(['dng', 'cur', 'xpm', 'pfm', 'dpx', 'cin'].map((ext) => [ext, { width: 160, height: 120 }])),
};

const picture = (page: Page) => page.locator('#stage img');
const readout = (page: Page) => page.locator('.hud output');
const card = (page: Page) => page.locator('#error-card p');
const DAMAGED = "This file looks damaged, or it's in a version of the format Prysmix can't read.";
const NOT_FOUND = "This file can't be found. It may have been moved or deleted.";
const NO_PERMISSION = "Prysmix doesn't have permission to open this file.";

test.describe.configure({ timeout: MAGICK_TEST_TIMEOUT_MS });

/** Opens `paths[0]`, and waits until ImageMagick has shown it or its card is up. Returns the file URLs the page loads. */
async function open(page: Page, paths: string[]): Promise<string[]> {
  await serveFileBytes(page);
  const asked = await openMedia(page, paths);
  await loaded(page, MAGICK_LOAD_TIMEOUT_MS);
  return asked;
}

/** The picture's natural size, and where it came from. */
function shown(page: Page): Promise<{ width: number; height: number; src: string }> {
  return picture(page).evaluate((el: HTMLImageElement) => ({ width: el.naturalWidth, height: el.naturalHeight, src: el.src }));
}

/** The decoded picture's colour at (x, y) in its own pixels, as [r, g, b]. */
function pixel(page: Page, x: number, y: number): Promise<number[]> {
  return picture(page).evaluate((el: HTMLImageElement, [px, py]: [number, number]) => {
    const canvas = document.createElement('canvas');
    canvas.width = el.naturalWidth;
    canvas.height = el.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2D context.');
    ctx.drawImage(el, 0, 0);
    return [...ctx.getImageData(px, py, 1, 1).data.slice(0, 3)];
  }, [x, y] as [number, number]);
}

function expectColour(actual: number[], expected: number[]): void {
  actual.forEach((value, i) => { expect(Math.abs(value - (expected[i] ?? 0)), `channel ${String(i)} of ${String(actual)}`).toBeLessThanOrEqual(6); });
}

test.describe('formats', () => {
  for (const [ext, size] of Object.entries(MAGICK_FIXTURES)) {
    test(`sample.${ext} is decoded by ImageMagick and shown`, async ({ page }) => {
      const path = fixture(`images/magick/sample.${ext}`);
      const asked = await open(page, [path]);
      await expect(picture(page)).toBeVisible();
      const { width, height, src } = await shown(page);
      expect({ width, height }).toEqual(size);
      expect(src).toMatch(/^blob:/);
      // The WebView is never asked for the file itself.
      expect(asked).toEqual([]);
      expect((await readTinyCalls(page)).backend).toContain(`readFileBytes ${path}`);
      await expect(readout(page)).toHaveText('100%');
    });
  }

  test("a camera RAW shows the camera's own preview, turned upright, and ImageMagick never starts", async ({ page }) => {
    const wasm: string[] = [];
    // The dev server also answers `?url` with a module that only names the file.
    page.on('request', (request) => { if (/magick\.wasm(?!\?.*\burl\b)/.test(request.url())) wasm.push(request.url()); });
    await open(page, [fixture('images/magick/preview.nef')]);
    const { width, height } = await shown(page);
    expect({ width, height }).toEqual({ width: 1200, height: 1600 });
    expectColour(await pixel(page, 600, 100), [40, 80, 220]);
    expectColour(await pixel(page, 600, 1500), [220, 40, 40]);
    expect(wasm).toEqual([]);
  });

  test('a multi-page TIFF shows its first page', async ({ page }) => {
    await open(page, [fixture('images/magick/sample.tiff')]);
    await expect(picture(page)).toBeVisible();
    // Page 1's corner is red; page 2's is blue.
    expectColour(await pixel(page, 10, 10), [220, 40, 40]);
  });

  for (const ext of ['psd', 'xcf']) {
    test(`a layered ${ext.toUpperCase()} shows its layers flattened`, async ({ page }) => {
      await open(page, [fixture(`images/magick/sample.${ext}`)]);
      await expect(picture(page)).toBeVisible();
      // The magenta box layer over the background's white centre.
      expectColour(await pixel(page, 150, 120), [255, 95, 255]);
      expectColour(await pixel(page, 10, 10), [220, 40, 40]);
    });
  }

  test("a photo is turned upright from its orientation", async ({ page }, testInfo) => {
    const path = testInfo.outputPath('turned.tif');
    await initializeImageMagick(await readFile('node_modules/@imagemagick/magick-wasm/dist/magick.wasm'));
    const image = MagickImage.create(await readFile(fixture('images/magick/sample.tif')));
    try {
      // Stored 320x240, to be shown turned a quarter clockwise.
      image.orientation = Orientation.RightTop;
      await writeFile(path, image.write(MagickFormat.Tiff, (data) => new Uint8Array(data)));
    } finally {
      image.dispose();
    }
    await open(page, [path]);
    await expect(picture(page)).toBeVisible();
    expect(await shown(page)).toMatchObject({ width: 240, height: 320 });
  });

  test('a file ImageMagick cannot read gets the "damaged" card', async ({ page }, testInfo) => {
    const path = testInfo.outputPath('damaged.tif');
    await writeFile(path, 'This is plain text, not a TIFF.');
    await open(page, [path]);
    await expect(card(page)).toHaveText(DAMAGED);
    await expect(picture(page)).toHaveCount(0);
    await expect(readout(page)).toHaveCount(0);
  });

  test("a camera RAW that isn't one gets the \"damaged\" card", async ({ page }, testInfo) => {
    const path = testInfo.outputPath('damaged.cr2');
    await writeFile(path, new Uint8Array(4096).fill(7));
    await open(page, [path]);
    await expect(card(page)).toHaveText(DAMAGED);
  });

  test('a file that has gone gets the "not found" card', async ({ page }, testInfo) => {
    await open(page, [testInfo.outputPath('gone.tif')]);
    await expect(card(page)).toHaveText(NOT_FOUND);
  });
});

test.describe('bridge read failures, as the plain strings tinyjs rejects with', () => {
  const CASES = [
    { what: 'gone', option: 'missing', sentence: NOT_FOUND },
    { what: 'unreadable', option: 'unreadable', sentence: NO_PERMISSION },
  ] as const;
  for (const { what, option, sentence } of CASES) {
    // A .tif goes to ImageMagick at once; a .png only after the WebView fails on it.
    for (const name of ['a.tif', 'a.png']) {
      test(`a ${what} ${name} gets its card, not "damaged"`, async ({ page }) => {
        const path = `C:\\Locked\\${name}`;
        await installTinyMock(page, { launchFiles: [path], [option]: [path] });
        await openApp(page);
        await expect(card(page)).toHaveText(sentence);
        // The size is asked for before any byte is read, and it is that call which fails.
        expect((await readTinyCalls(page)).backend).toContain(`fileSize ${path}`);
        await expect(picture(page)).toHaveCount(0);
      });
    }
  }
});

test('a picture the WebView cannot decode is tried with ImageMagick', async ({ page }, testInfo) => {
  // A QOI picture with a .png name: the WebView fails on it, ImageMagick reads it.
  const path = testInfo.outputPath('really-a-qoi.png');
  await copyFile(fixture('images/magick/sample.qoi'), path);
  const asked = await open(page, [path]);
  await expect(picture(page)).toBeVisible();
  expect(asked).toEqual([fileUrl(path)]);
  expect(await shown(page)).toMatchObject({ width: 320, height: 240, src: expect.stringMatching(/^blob:/) });
  expect((await readTinyCalls(page)).backend).toContain(`readFileBytes ${path}`);
});

test('a picture the WebView and ImageMagick both fail on gets the "damaged" card', async ({ page }, testInfo) => {
  // A real PNG whose signature is broken, so neither can tell what it is.
  const path = testInfo.outputPath('bad-header.png');
  const bytes = await readFile(fixture('images/webview/sample.png'));
  bytes.fill(0, 0, 8);
  await writeFile(path, bytes);
  const asked = await open(page, [path]);
  await expect(card(page)).toHaveText(DAMAGED);
  expect(asked).toEqual([fileUrl(path)]);
  expect((await readTinyCalls(page)).backend).toContain(`readFileBytes ${path}`);
  await expect(picture(page)).toHaveCount(0);
  await expect(readout(page)).toHaveCount(0);
});

test('a cut-off PNG the WebView can still partly draw is shown as far as it goes', async ({ page }) => {
  const path = fixture('edge/damaged.png');
  const asked = await open(page, [path]);
  await expect(picture(page)).toBeVisible();
  expect(asked).toEqual([fileUrl(path)]);
  expect(await shown(page)).toMatchObject({ width: 320, height: 240, src: expect.not.stringMatching(/^blob:/) });
  await expect(readout(page)).toHaveText('100%');
});

test.describe('zoom', () => {
  test('a large picture opens fitted, and 1, F and the wheel work on it', async ({ page }) => {
    await page.setViewportSize({ width: 200, height: 300 });
    await open(page, [fixture('images/magick/sample.tif')]);
    await expect(readout(page)).toHaveText('63%');
    await page.keyboard.press('1');
    await expect(readout(page)).toHaveText('100%');
    await page.keyboard.press('f');
    await expect(readout(page)).toHaveText('63%');
    await page.mouse.move(100, 150);
    await page.mouse.wheel(0, -500);
    await expect(readout(page)).not.toHaveText('63%');
  });
});

test("moving on frees the picture's blob", async ({ page }) => {
  await page.addInitScript(() => {
    const revoked: string[] = [];
    (window as unknown as { __revoked: string[] }).__revoked = revoked;
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url: string) => { revoked.push(url); revoke(url); };
  });
  await open(page, [fixture('images/magick/sample.tif'), fixture('images/magick/sample.qoi')]);
  await expect(picture(page)).toBeVisible();
  const first = (await shown(page)).src;
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#stage img[alt="sample.qoi"]')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __revoked: string[] }).__revoked)).toEqual([first]);
});

test('memory stays steady over 100 ImageMagick pictures', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium reports the JS heap.');
  test.setTimeout(240_000);
  const exts = Object.keys(MAGICK_FIXTURES);
  const paths = Array.from({ length: 100 }, (_, i) => `C:\\Memory\\${String(i + 1).padStart(3, '0')}-sample.${exts[i % exts.length] ?? ''}`);
  await serveFileBytes(page, (path) => fixture(`images/magick/${path.slice(path.indexOf('-') + 1)}`));
  await openMedia(page, paths);
  await loaded(page, MAGICK_LOAD_TIMEOUT_MS);
  const heap = await heapReader(page);

  let atTenth = 0;
  for (const [i, path] of paths.entries()) {
    if (i > 0) await page.keyboard.press('ArrowRight');
    await expect(page.locator(`#stage img[alt="${path.slice(path.lastIndexOf('\\') + 1)}"]`)).toBeVisible({ timeout: MAGICK_LOAD_TIMEOUT_MS });
    if (i === 9) atTenth = await heap();
  }
  const atLast = await heap();
  test.info().annotations.push({ type: 'JS heap', description: `after the 10th: ${String(atTenth)} B, after the 100th: ${String(atLast)} B` });
  expectSteadyHeap(atTenth, atLast, 'JS heap from the 10th to the 100th');
});
