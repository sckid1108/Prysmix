import { expect, type Page, test } from '@playwright/test';
import { clips, pngSize, recordClipboard } from './clipboard';
import {
  fixture, nextFrame, openMedia, serveFileBytes, steady, STILL_FOR_MS, THREE_D_LOAD_TIMEOUT_MS, THREE_D_TEST_TIMEOUT_MS, watchOffOrigin,
} from './media-helpers';
import { expectSteadyHeap, heapReader } from './memory';

/** Every splat fixture: the same standing ellipsoid of 1,600 splats in each format (tests/fixtures/splats). */
const SPLATS = ['cloud.splat', 'cloud.ksplat', 'cloud.spz', 'cloud.ply'];
/** The canvas colour the splats sit on (styles.css --canvas). */
const CANVAS: [number, number, number] = [0xf0, 0xf3, 0xf4];

const view = (page: Page) => page.locator('#stage .model-viewport canvas');
const fitButton = (page: Page) => page.locator('.model-toolbar').getByRole('button', { name: 'Fit' });

async function open(page: Page, name: string): Promise<void> {
  await serveFileBytes(page);
  await openMedia(page, [fixture(`splats/${name}`)]);
  await expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer', { timeout: THREE_D_LOAD_TIMEOUT_MS });
  await expect(view(page)).toBeVisible();
}

interface Survey {
  width: number;
  height: number;
  /** The box around every pixel that isn't the canvas colour, or null if there are none. */
  inked: { left: number; top: number; right: number; bottom: number } | null;
  /** How many pixels aren't the canvas colour. */
  count: number;
  /** A digest of every pixel, to tell two frames apart. */
  digest: number;
}

/** Reads the view's pixels back after its next frame (preserveDrawingBuffer keeps them) and measures the splats in them. */
async function survey(page: Page): Promise<Survey> {
  await nextFrame(page);
  return view(page).evaluate((gl: HTMLCanvasElement, bg) => {
    const canvas = document.createElement('canvas');
    canvas.width = gl.width;
    canvas.height = gl.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2D canvas');
    ctx.drawImage(gl, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const out = { width: canvas.width, height: canvas.height, inked: null as Survey['inked'], count: 0, digest: 0 };
    for (let i = 0; i < data.length; i += 4) {
      const [r = 0, g = 0, b = 0] = [data[i], data[i + 1], data[i + 2]];
      out.digest = (out.digest * 31 + r * 7 + g * 3 + b) % 1_000_000_007;
      if (Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]) < 18) continue;
      out.count += 1;
      const x = (i / 4) % canvas.width;
      const y = Math.floor(i / 4 / canvas.width);
      const box = out.inked ?? { left: x, top: y, right: x, bottom: y };
      out.inked = { left: Math.min(box.left, x), top: Math.min(box.top, y), right: Math.max(box.right, x), bottom: Math.max(box.bottom, y) };
    }
    return out;
  }, CANVAS);
}

/** Waits until the splats are on screen, then until two readings a moment apart match: the sort has landed and the view has stopped. */
async function settled(page: Page): Promise<Survey> {
  await expect.poll(async () => (await survey(page)).count, { timeout: THREE_D_LOAD_TIMEOUT_MS }).toBeGreaterThan(500);
  return steady(() => survey(page), 200);
}

async function drag(page: Page, dx: number, dy: number): Promise<void> {
  const box = await view(page).boundingBox();
  if (!box) throw new Error('The view has no box');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

test.describe('Gaussian splats', () => {
  test.describe.configure({ timeout: THREE_D_TEST_TIMEOUT_MS });
  /** Every request the page makes beyond the app's own server: there must be none (the splat library fetches nothing). */
  let offsite: string[];
  test.beforeEach(({ page }) => {
    offsite = watchOffOrigin(page);
  });
  test.afterEach(() => {
    expect(offsite, 'requests to anywhere but the app').toEqual([]);
  });

  for (const name of SPLATS) {
    test(`${name} shows centred and framed on the canvas colour, standing upright`, async ({ page }) => {
      await open(page, name);
      const s = await settled(page);
      if (!s.inked) throw new Error(`${name}: nothing was drawn`);
      const across = (s.inked.right - s.inked.left) / s.width;
      const down = (s.inked.bottom - s.inked.top) / s.height;
      expect(Math.max(across, down), 'fills the window').toBeGreaterThan(0.6);
      expect(Math.max(across, down), 'keeps a margin').toBeLessThan(0.98);
      expect(Math.abs((s.inked.left + s.inked.right) / 2 / s.width - 0.5), 'centred across').toBeLessThan(0.08);
      expect(Math.abs((s.inked.top + s.inked.bottom) / 2 / s.height - 0.5), 'centred down').toBeLessThan(0.08);
      expect(s.inked.bottom - s.inked.top, 'stands upright').toBeGreaterThan((s.inked.right - s.inked.left) * 1.1);
    });
  }

  test('left-drag orbits and the splats re-sort for the new view; F frames them again from the new angle', async ({ page }) => {
    await open(page, 'cloud.splat');
    const fitted = await settled(page);
    await drag(page, 260, 40);
    const orbited = await settled(page);
    expect(orbited.digest).not.toBe(fitted.digest);
    // Stopped on release, with the sort done: nothing moves once the mouse is up.
    await page.waitForTimeout(STILL_FOR_MS);
    expect((await survey(page)).digest).toBe(orbited.digest);

    // Pushed off to one side with Shift + drag, F brings them back, centred, still seen from the orbited angle.
    await page.keyboard.down('Shift');
    await drag(page, 150, 0);
    await page.keyboard.up('Shift');
    await settled(page);
    await page.keyboard.press('f');
    const refitted = await settled(page);
    if (!refitted.inked) throw new Error('Nothing was drawn');
    expect(Math.abs((refitted.inked.left + refitted.inked.right) / 2 / refitted.width - 0.5), 'centred across').toBeLessThan(0.08);
    expect(Math.abs((refitted.inked.top + refitted.inked.bottom) / 2 / refitted.height - 0.5), 'centred down').toBeLessThan(0.08);
    expect(refitted.digest).not.toBe(fitted.digest);
  });

  test('the wheel zooms toward the pointer, and the Fit button frames the splats again', async ({ page }) => {
    await open(page, 'cloud.spz');
    const fitted = await settled(page);
    const box = await view(page).boundingBox();
    if (!box) throw new Error('The view has no box');
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
    await page.mouse.wheel(0, -300);
    expect((await settled(page)).count).toBeGreaterThan(fitted.count * 1.3);
    await fitButton(page).click();
    expect((await settled(page)).inked).toEqual(fitted.inked);
  });

  test('a splat .ply goes to the splat viewer: it sorts on a worker, as a mesh never does', async ({ page }) => {
    const sorter = page.waitForEvent('worker', { timeout: THREE_D_LOAD_TIMEOUT_MS });
    await open(page, 'cloud.ply');
    await sorter;
    await settled(page);
  });

  test('Textures / Wireframe is greyed out and Brightness disabled, W leaves the splats as they are, and Grid still works', async ({ page }) => {
    await open(page, 'cloud.splat');
    const shown = await settled(page);
    const tools = page.locator('.model-toolbar');
    await expect(tools.getByRole('button', { name: 'Textures / Wireframe' })).toBeDisabled();
    await expect(tools.getByRole('slider', { name: 'Brightness' })).toBeDisabled();
    await page.keyboard.press('w');
    await page.waitForTimeout(STILL_FOR_MS);
    expect((await settled(page)).digest).toBe(shown.digest);
    await expect(tools.getByRole('button', { name: 'Textures / Wireframe' })).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('g');
    await expect(tools.getByRole('button', { name: 'Grid', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect((await settled(page)).count).toBeGreaterThan(shown.count);
  });

  test('Snip copies the splats with the toolbar out of the way', async ({ page }) => {
    await recordClipboard(page);
    await open(page, 'cloud.splat');
    await settled(page);
    const toolbar = await page.locator('.model-toolbar').boundingBox();
    if (!toolbar) throw new Error('No toolbar');
    // Over the splats and the toolbar both.
    const region = { x: 600, y: Math.round(toolbar.y), width: Math.round(toolbar.x + toolbar.width) - 600, height: 400 };
    await page.locator('#btn-snip').click();
    await expect(page.locator('#viewport')).toHaveClass(/snipping/);
    await expect(page.locator('.model-toolbar')).toBeHidden();
    await page.mouse.move(region.x, region.y);
    await page.mouse.down();
    await page.mouse.move(region.x + region.width, region.y + region.height, { steps: 5 });
    await page.mouse.up();
    await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toBeVisible();
    await expect(page.locator('.model-toolbar')).toBeVisible();
    const [png] = await clips(page);
    if (png === undefined) throw new Error('Nothing was copied');
    expect(pngSize(png)).toEqual({ width: region.width, height: region.height });

    // What was copied has splats in it, and none where the toolbar sat.
    const result = await page.evaluate(async ({ src, bg, tool }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${src}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No 2D canvas');
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let splats = 0;
      let underTool = 0;
      for (let y = 0; y < canvas.height; y += 1) {
        for (let x = 0; x < canvas.width; x += 1) {
          const i = (y * canvas.width + x) * 4;
          const off = Math.abs((data[i] ?? 0) - bg[0]) + Math.abs((data[i + 1] ?? 0) - bg[1]) + Math.abs((data[i + 2] ?? 0) - bg[2]);
          if (off >= 18) splats += 1;
          if (off >= 18 && x >= tool.left && x < tool.right && y < tool.bottom) underTool += 1;
        }
      }
      return { splats, underTool };
    }, { src: png, bg: CANVAS, tool: { left: toolbar.x - region.x, right: toolbar.x + toolbar.width - region.x, bottom: toolbar.height } });
    expect(result.splats, 'the snip has the splats in it').toBeGreaterThan(500);
    expect(result.underTool, 'no toolbar in the snip').toBe(0);
  });

  test('the controls fit at 640 × 480', async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 480 });
    await open(page, 'cloud.splat');
    expect((await settled(page)).count).toBeGreaterThan(500);
    const viewport = { width: 640, height: 480 };
    const boxes = await Promise.all(['.model-toolbar', '.hud:not(.model-toolbar)', '#btn-prev', '#btn-next'].map(async (sel) => {
      const box = await page.locator(sel).first().boundingBox();
      if (!box) throw new Error(`${sel} has no box`);
      return { sel, ...box };
    }));
    for (const box of boxes) {
      expect(box.x, box.sel).toBeGreaterThanOrEqual(0);
      expect(box.y, box.sel).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, box.sel).toBeLessThanOrEqual(viewport.width);
      expect(box.y + box.height, box.sel).toBeLessThanOrEqual(viewport.height);
    }
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart, `${a.sel} and ${b.sel}`).toBe(true);
      }
    }
  });

  test('a splat between two meshes: each is shown in turn', async ({ page }) => {
    await serveFileBytes(page);
    await openMedia(page, [fixture('model3d/vessel.stl'), fixture('splats/cloud.splat'), fixture('model3d/vessel.ply')]);
    for (const [i, press] of [false, true, true].entries()) {
      if (press) await page.keyboard.press('ArrowRight');
      await expect(page.locator('#viewport'), `file ${String(i + 1)}`).toHaveAttribute('data-state', 'viewer', { timeout: THREE_D_LOAD_TIMEOUT_MS });
      await expect(view(page)).toBeVisible();
      expect((await settled(page)).count, `file ${String(i + 1)} is drawn`).toBeGreaterThan(500);
    }
  });

  test('memory stays steady over 33 files, mixing splats with meshes: JS, graphics card, sort workers and page', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium reports the JS heap.');
    test.setTimeout(300_000);
    const names = ['cloud.splat', 'vessel.stl', 'cloud.ksplat', 'vessel.glb', 'cloud.spz', 'textured.gltf', 'cloud.ply'];
    const paths = Array.from({ length: 33 }, (_, i) => `C:\\Memory\\${String(i + 1).padStart(3, '0')}-${names[i % names.length] ?? ''}`);
    // Each file and the files beside it come from the fixtures, whatever number leads the name.
    await serveFileBytes(page, (path) => {
      const name = path.slice(path.lastIndexOf('\\') + 1).replace(/^\d+-/, '');
      return fixture(`${name.startsWith('cloud.') ? 'splats' : 'model3d'}/${name}`);
    });
    // Counts the WebGL buffers and textures alive, as the graphics driver would hold them, and the sort workers.
    await page.addInitScript(() => {
      const live = { buffers: 0, textures: 0, workers: 0 };
      Object.assign(window, { __live: live });
      const proto = WebGL2RenderingContext.prototype as unknown as Record<string, (this: WebGL2RenderingContext, ...args: unknown[]) => unknown>;
      const wrap = (name: 'createBuffer' | 'deleteBuffer' | 'createTexture' | 'deleteTexture', key: 'buffers' | 'textures', step: number): void => {
        const original = proto[name];
        if (!original) throw new Error(`No ${name}`);
        proto[name] = function (this: WebGL2RenderingContext, ...args: unknown[]) {
          if (step < 0 ? args[0] : true) live[key] += step;
          return original.apply(this, args);
        };
      };
      wrap('createBuffer', 'buffers', 1);
      wrap('deleteBuffer', 'buffers', -1);
      wrap('createTexture', 'textures', 1);
      wrap('deleteTexture', 'textures', -1);
      const NativeWorker = window.Worker;
      window.Worker = class extends NativeWorker {
        constructor(...args: ConstructorParameters<typeof Worker>) {
          super(...args);
          live.workers += 1;
        }
        override terminate(): void {
          live.workers -= 1;
          super.terminate();
        }
      };
    });
    await openMedia(page, paths);
    const heap = await heapReader(page);
    const measure = async (): Promise<{ heap: number; buffers: number; textures: number; workers: number; bodyChildren: number; canvasChildren: number }> => {
      const used = await heap();
      const seen = await page.evaluate(() => ({
        ...(window as unknown as { __live: { buffers: number; textures: number; workers: number } }).__live,
        // The library puts its loading spinner, progress bar and info panel in the page: none of it may outlive the file.
        bodyChildren: document.body.childElementCount,
        canvasChildren: document.querySelector('#stage canvas')?.childElementCount ?? 0,
      }));
      return { heap: used, ...seen };
    };

    // The 12th and the 33rd are the same file (cloud.spz), so the two readings hold like for like.
    const nothing = { heap: 0, buffers: 0, textures: 0, workers: 0, bodyChildren: 0, canvasChildren: 0 };
    let atTwelfth = nothing;
    let atLast = nothing;
    for (const [i, path] of paths.entries()) {
      if (i > 0) await page.keyboard.press('ArrowRight');
      await expect(page.locator('#viewport'), path).toHaveAttribute('data-state', 'viewer', { timeout: THREE_D_LOAD_TIMEOUT_MS });
      await expect(view(page), path).toBeVisible();
      // A splat shows once it has sorted: wait for it before moving on, as the user would.
      if (path.includes('cloud.')) await expect.poll(async () => (await survey(page)).count, { timeout: THREE_D_LOAD_TIMEOUT_MS }).toBeGreaterThan(500);
      if (i === 11) atTwelfth = await measure();
      if (i === 32) atLast = await measure();
    }
    test.info().annotations.push({ type: 'Memory', description: `after the 12th: ${JSON.stringify(atTwelfth)}, after the 33rd: ${JSON.stringify(atLast)}` });
    expectSteadyHeap(atTwelfth.heap, atLast.heap, 'JS heap from the 12th to the 33rd');
    expect(atLast.buffers, 'WebGL buffers').toBeLessThanOrEqual(atTwelfth.buffers);
    expect(atLast.textures, 'WebGL textures').toBeLessThanOrEqual(atTwelfth.textures);
    // The scene on screen has two workers (its sort and its splat tree). Whether the tree's has finished and
    // gone by the time of a reading varies, so the bound is the two: a leak adds two for every file opened.
    expect(atLast.workers, 'workers alive').toBeLessThanOrEqual(2);
    expect(atLast.bodyChildren, 'elements the library left in the page').toBeLessThanOrEqual(atTwelfth.bodyChildren);
    expect(atLast.canvasChildren, 'elements the library left on the canvas').toBeLessThanOrEqual(atTwelfth.canvasChildren);
  });
});
