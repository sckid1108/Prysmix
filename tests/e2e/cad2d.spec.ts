import { writeFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { clips, pngSize, recordClipboard } from './clipboard';
import { CAD2D_LOAD_TIMEOUT_MS, CAD2D_TEST_TIMEOUT_MS, fixture, loaded, openMedia, serveFileBytes } from './media-helpers';
import { expectSteadyHeap, heapReader, MEMORY_TEST_TIMEOUT_MS, memoryName, memoryPaths } from './memory';

/** tests/fixtures/cad2d/entities.dxf: layers 0 (colour 7), Doors (green), Notes (blue), Title (colour 7, holding one TEXT) and Walls (red). */
const DXF = fixture('cad2d/entities.dxf');

test.describe.configure({ timeout: CAD2D_TEST_TIMEOUT_MS });

const drawing = (page: Page) => page.locator('#stage .cad-viewport canvas');
const readout = (page: Page) => page.locator('.cad-readout');
const tool = (page: Page, name: string) => page.locator('.cad-toolbar').getByRole('button', { name });
const drawer = (page: Page) => page.locator('.cad-layers');

async function open(page: Page, path = DXF): Promise<void> {
  await serveFileBytes(page);
  await openMedia(page, [path]);
  // LibreDWG's WASM engine starts on the first drawing, which takes a while when every test runs at once.
  await loaded(page, CAD2D_LOAD_TIMEOUT_MS);
  await expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer');
  await expect(drawing(page)).toBeVisible();
}

/** The readout as numbers: the pointer's X and Y (NaN off the drawing) and the zoom in percent. */
async function read(page: Page): Promise<{ x: number; y: number; zoom: number }> {
  const [x = '', y = '', zoom = ''] = await readout(page).locator('span').allTextContents();
  return { x: Number(x.replace('X ', '')), y: Number(y.replace('Y ', '')), zoom: Number(zoom.replace('%', '')) };
}

async function centre(page: Page): Promise<{ x: number; y: number }> {
  const box = await drawing(page).boundingBox();
  if (!box) throw new Error('The drawing has no box');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

interface Survey {
  width: number;
  height: number;
  /** The box around every pixel that isn't the sheet, or null if there are none. */
  inked: { left: number; top: number; right: number; bottom: number } | null;
  /** Pixels in colour 7 on the light sheet (dark), on the dark sheet (light), red ones (layer Walls) and blue ones (layer Notes). */
  dark: number;
  light: number;
  red: number;
  blue: number;
  /** Pixels that are very nearly black, and very nearly white (text's anti-aliased edges are greys between). */
  black: number;
  white: number;
}

/** Reads the drawing's pixels back and sorts them. `sheet` is the background's RGB. */
function survey(page: Page, sheet: [number, number, number]): Promise<Survey> {
  return drawing(page).evaluate((gl: HTMLCanvasElement, bg) => {
    const canvas = document.createElement('canvas');
    canvas.width = gl.width;
    canvas.height = gl.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2D canvas');
    ctx.drawImage(gl, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const out = { width: canvas.width, height: canvas.height, inked: null as Survey['inked'], dark: 0, light: 0, red: 0, blue: 0, black: 0, white: 0 };
    for (let i = 0; i < data.length; i += 4) {
      const [r = 0, g = 0, b = 0] = [data[i], data[i + 1], data[i + 2]];
      if (Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]) < 24) continue;
      const x = (i / 4) % canvas.width;
      const y = Math.floor(i / 4 / canvas.width);
      const box = out.inked ?? { left: x, top: y, right: x, bottom: y };
      out.inked = { left: Math.min(box.left, x), top: Math.min(box.top, y), right: Math.max(box.right, x), bottom: Math.max(box.bottom, y) };
      if (Math.max(r, g, b) < 100) out.dark += 1;
      if (Math.min(r, g, b) > 160) out.light += 1;
      if (r > 160 && g < 90 && b < 90) out.red += 1;
      if (b > 160 && r < 90 && g < 90) out.blue += 1;
      if (Math.max(r, g, b) < 40) out.black += 1;
      if (Math.min(r, g, b) > 215) out.white += 1;
    }
    return out;
  }, sheet);
}

const LIGHT: [number, number, number] = [255, 255, 255];
const DARK: [number, number, number] = [0x20, 0x2c, 0x30];

test.describe('2D CAD drawings', () => {
  test('a DXF opens fitted, with a small margin, at 100%', async ({ page }) => {
    await open(page);
    await expect(readout(page)).toContainText('100%');
    const s = await survey(page, LIGHT);
    if (!s.inked) throw new Error('Nothing was drawn');
    const across = (s.inked.right - s.inked.left) / s.width;
    const down = (s.inked.bottom - s.inked.top) / s.height;
    // Filled on its tighter axis, short of the edges on both.
    expect(Math.max(across, down)).toBeGreaterThan(0.8);
    expect(s.inked.left / s.width).toBeGreaterThan(0.01);
    expect(s.inked.top / s.height).toBeGreaterThan(0.01);
    expect(1 - s.inked.right / s.width).toBeGreaterThan(0.01);
    expect(1 - s.inked.bottom / s.height).toBeGreaterThan(0.01);
  });

  test('a DWG opens and draws', async ({ page }) => {
    await open(page, fixture('cad2d/example_2000.dwg'));
    await expect(readout(page)).toContainText('100%');
    expect((await survey(page, LIGHT)).inked).not.toBeNull();
  });

  test('a file LibreDWG can\'t read gets the "damaged" card', async ({ page }, testInfo) => {
    const path = testInfo.outputPath('broken.dxf');
    await writeFile(path, 'hello, I am not a DXF file');
    await serveFileBytes(page);
    await openMedia(page, [path]);
    // The first LibreDWG WASM start is slow when every worker starts one at once. A real hang still fails: the card must show within the load timeout.
    await loaded(page, CAD2D_LOAD_TIMEOUT_MS);
    await expect(page.locator('#error-card p')).toHaveText("This file looks damaged, or it's in a version of the format Prysmix can't read.");
    await expect(drawing(page)).toHaveCount(0);
  });

  test('the readout shows the pointer in drawing units, Y upward', async ({ page }) => {
    await open(page);
    const c = await centre(page);
    await page.mouse.move(c.x, c.y);
    const here = await read(page);
    await page.mouse.move(c.x + 100, c.y + 100);
    const there = await read(page);
    expect(there.x).toBeGreaterThan(here.x);
    expect(there.y).toBeLessThan(here.y);
    // The same scale on both axes.
    expect(there.x - here.x).toBeCloseTo(here.y - there.y, 1);
    await expect(readout(page)).toHaveAttribute('aria-label', 'Pointer in drawing units and fitted zoom');
  });

  test('the wheel zooms toward the pointer, and dragging pans', async ({ page }) => {
    await open(page);
    const c = await centre(page);
    const at = { x: c.x - 200, y: c.y + 80 };
    await page.mouse.move(at.x, at.y);
    const before = await read(page);
    await page.mouse.wheel(0, -400);
    await expect.poll(async () => (await read(page)).zoom).toBeGreaterThan(150);
    const after = await read(page);
    // The drawing point under the pointer stayed under it.
    expect(Math.abs(after.x - before.x)).toBeLessThan(0.05);
    expect(Math.abs(after.y - before.y)).toBeLessThan(0.05);

    // Drag the point at `at` to the centre: it's under the pointer there.
    await page.mouse.down();
    await page.mouse.move(c.x, c.y, { steps: 5 });
    await page.mouse.up();
    const panned = await read(page);
    expect(Math.abs(panned.x - before.x)).toBeLessThan(0.05);
    expect(Math.abs(panned.y - before.y)).toBeLessThan(0.05);
  });

  test('F, R and Fit each fit the drawing again', async ({ page }) => {
    await open(page);
    const c = await centre(page);
    await page.mouse.move(c.x, c.y);
    const fitted = await read(page);
    const zoomOut = async (): Promise<void> => {
      await page.mouse.move(c.x - 150, c.y - 50);
      await page.mouse.wheel(0, 300);
      await expect.poll(async () => (await read(page)).zoom).toBeLessThan(80);
      await page.mouse.move(c.x, c.y);
    };
    const expectFitted = async (): Promise<void> => {
      const now = await read(page);
      expect(now.zoom).toBe(100);
      expect(now.x).toBeCloseTo(fitted.x, 1);
      expect(now.y).toBeCloseTo(fitted.y, 1);
    };
    for (const key of ['f', 'r']) {
      await zoomOut();
      await page.keyboard.press(key);
      await expectFitted();
    }
    await zoomOut();
    await tool(page, 'Fit').click();
    await page.mouse.move(c.x, c.y);
    await expectFitted();
  });

  test('the sheet starts light; B makes it dark and flips colour 7 to white, keeping red and blue', async ({ page }) => {
    await open(page);
    const light = await survey(page, LIGHT);
    expect(light.dark, 'colour 7 is black on the light sheet').toBeGreaterThan(5);
    expect(light.red).toBeGreaterThan(20);
    expect(light.blue, 'blue (colour 5) text and points stay blue').toBeGreaterThan(20);
    await expect(tool(page, 'Dark / light sheet')).toHaveAttribute('aria-pressed', 'false');

    await page.keyboard.press('b');
    await expect(tool(page, 'Dark / light sheet')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await survey(page, DARK)).light, 'colour 7 is white on the dark sheet').toBeGreaterThan(5);
    const dark = await survey(page, DARK);
    expect(dark.red).toBeGreaterThan(20);
    expect(dark.blue).toBeGreaterThan(20);
    expect(dark.inked).not.toBeNull();

    await tool(page, 'Dark / light sheet').click();
    await expect.poll(async () => (await survey(page, LIGHT)).dark).toBeGreaterThan(5);
  });

  test('a colour 7 text label is black on the light sheet and white on the dark one', async ({ page }) => {
    await open(page);
    await page.keyboard.press('l');
    await expect(drawer(page)).toBeVisible();
    // Show the Title layer's one label alone, so every inked pixel is the label's.
    await drawer(page).getByRole('button', { name: 'None' }).click();
    await drawer(page).getByLabel('Title').check();
    await expect.poll(async () => (await survey(page, LIGHT)).black, 'dark text on the light sheet').toBeGreaterThan(20);
    const onLight = await survey(page, LIGHT);
    expect(onLight.red + onLight.blue).toBe(0);

    await page.keyboard.press('b');
    await expect(tool(page, 'Dark / light sheet')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await survey(page, DARK)).white, 'light text on the dark sheet').toBeGreaterThan(20);
    // Nothing the label is drawn in is left black: the repainted texture replaced the old one.
    expect((await survey(page, DARK)).black).toBe(0);

    await page.keyboard.press('b');
    await expect.poll(async () => (await survey(page, LIGHT)).black, 'dark again on the light sheet').toBeGreaterThan(20);
  });

  test('the Layers drawer hides one layer, then None and All', async ({ page }) => {
    await open(page);
    await expect(drawer(page)).toBeHidden();
    await page.keyboard.press('l');
    await expect(drawer(page)).toBeVisible();
    await expect(tool(page, 'Layers')).toHaveAttribute('aria-expanded', 'true');
    await expect(drawer(page).locator('label')).toHaveText(['0', 'Doors', 'Notes', 'Title', 'Walls']);

    await drawer(page).getByLabel('Walls').uncheck();
    await expect.poll(async () => (await survey(page, LIGHT)).red).toBe(0);
    const rest = await survey(page, LIGHT);
    expect(rest.inked, 'the other layers still show').not.toBeNull();

    await drawer(page).getByRole('button', { name: 'None' }).click();
    await expect.poll(async () => (await survey(page, LIGHT)).inked).toBeNull();
    await expect(drawer(page).getByRole('checkbox', { checked: true })).toHaveCount(0);

    await drawer(page).getByRole('button', { name: 'All' }).click();
    await expect.poll(async () => (await survey(page, LIGHT)).red).toBeGreaterThan(20);
    await expect(drawer(page).getByRole('checkbox', { checked: true })).toHaveCount(5);

    await tool(page, 'Layers').click();
    await expect(drawer(page)).toBeHidden();
  });

  test('every toolbar button\'s tooltip names its key', async ({ page }) => {
    await open(page);
    expect(await page.locator('.cad-toolbar button').evaluateAll((els) => els.map((el) => el.getAttribute('title'))))
      .toEqual(['Fit (F)', 'Dark / light sheet (B)', 'Layers (L)']);
  });

  test('Snip copies the drawing on its sheet', async ({ page }) => {
    await recordClipboard(page);
    await open(page);
    await page.keyboard.press('l');
    await expect(drawer(page)).toBeVisible();
    // The drawer narrows the drawing area: wait for the drawing to settle before measuring it.
    await expect.poll(async () => (await drawing(page).boundingBox())?.width).toBeLessThan(900);
    const box = await drawing(page).boundingBox();
    if (!box) throw new Error('The drawing has no box');
    const region = { x: Math.ceil(box.x + 20), y: Math.ceil(box.y + 20), width: 300, height: 200 };
    await expect(readout(page)).toBeVisible();
    await expect(page.locator('.cad-tools')).toBeVisible();
    await page.locator('#btn-snip').click();
    // The readout, toolbar and open drawer step aside, as the HUD does, keeping the drawing where it is.
    await expect(page.locator('#viewport')).toHaveClass(/snipping/);
    await expect(readout(page)).toBeHidden();
    await expect(page.locator('.cad-tools')).toBeHidden();
    await expect(drawer(page)).toBeHidden();
    expect(await drawing(page).boundingBox()).toEqual(box);
    await page.mouse.move(region.x, region.y);
    await page.mouse.down();
    await page.mouse.move(region.x + region.width, region.y + region.height, { steps: 5 });
    await page.mouse.up();
    await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toBeVisible();
    await expect(readout(page)).toBeVisible();
    await expect(page.locator('.cad-tools')).toBeVisible();
    const [png] = await clips(page);
    if (png === undefined) throw new Error('Nothing was copied');
    expect(pngSize(png)).toEqual({ width: region.width, height: region.height });
    // The same pixels as the drawing shows there.
    const screen = (await page.screenshot({ clip: region })).toString('base64');
    const diff = await page.evaluate(async ({ a, b }) => {
      const decode = async (src: string): Promise<Uint8ClampedArray> => {
        const img = new Image();
        img.src = `data:image/png;base64,${src}`;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('No 2D canvas');
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const [x, y] = [await decode(a), await decode(b)];
      let sum = 0;
      let inked = 0;
      for (let i = 0; i < x.length; i += 4) {
        for (let c = 0; c < 3; c += 1) sum += Math.abs((x[i + c] ?? 0) - (y[i + c] ?? 0));
        if ((x[i] ?? 0) + (x[i + 1] ?? 0) + (x[i + 2] ?? 0) < 700) inked += 1;
      }
      return { mean: sum / (x.length * 0.75), inked };
    }, { a: png, b: screen });
    expect(diff.inked, 'the snip has line work in it').toBeGreaterThan(20);
    expect(diff.mean).toBeLessThan(4);
  });

  test.describe('screenshots at 1024 × 768', () => {
    test('light sheet, fitted', async ({ page }) => {
      await open(page);
      await expect(readout(page)).toContainText('100%');
      await expect(page).toHaveScreenshot('cad-light.png');
    });

    test('dark sheet', async ({ page }) => {
      await open(page);
      await page.keyboard.press('b');
      await expect(tool(page, 'Dark / light sheet')).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(async () => (await survey(page, DARK)).light).toBeGreaterThan(5);
      await expect(page).toHaveScreenshot('cad-dark.png');
    });

    test('Layers open', async ({ page }) => {
      await open(page);
      await page.keyboard.press('l');
      await expect(drawer(page)).toBeVisible();
      await expect(page).toHaveScreenshot('cad-layers.png');
    });
  });
});

test('memory stays steady over 100 drawings, DXF and DWG', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium reports the JS heap.');
  test.setTimeout(MEMORY_TEST_TIMEOUT_MS);
  const paths = memoryPaths(['entities.dxf', 'entities-binary.dxf', 'example_2000.dwg'], 100);
  await serveFileBytes(page, (path) => fixture(`cad2d/${memoryName(path)}`));
  await openMedia(page, paths);
  const heap = await heapReader(page);

  // The 10th and the 100th are both entities.dxf, so the two readings hold like for like.
  let atTenth = 0;
  for (const [i, path] of paths.entries()) {
    if (i > 0) await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle(`Prysmix — ${path.slice(path.lastIndexOf('\\') + 1)}`);
    await loaded(page, CAD2D_LOAD_TIMEOUT_MS);
    await expect(page.locator('#viewport'), path).toHaveAttribute('data-state', 'viewer');
    await expect(drawing(page)).toHaveCount(1);
    if (i === 9) atTenth = await heap();
  }
  const atLast = await heap();
  test.info().annotations.push({ type: 'JS heap', description: `after the 10th: ${String(atTenth)} B, after the 100th: ${String(atLast)} B` });
  expectSteadyHeap(atTenth, atLast, 'JS heap from the 10th to the 100th');
});
