import { expect, type Page, test } from '@playwright/test';
import { clips, pngSize, recordClipboard } from './clipboard';
import {
  countWorkers, fixture, nextFrame, openMedia, serveFileBytes, steady, STILL_FOR_MS, THREE_D_LOAD_TIMEOUT_MS, THREE_D_TEST_TIMEOUT_MS,
  watchOffOrigin, workers,
} from './media-helpers';
import { expectSteadyHeap, heapReader } from './memory';

/** The canvas colour the part sits on (styles.css --canvas). */
const CANVAS: [number, number, number] = [0xf0, 0xf3, 0xf4];

/** The colours each fixture's faces must show (tests/fixtures/cad3d/make_cad3d.mjs), and those it mustn't. */
const PARTS: Record<string, { shows: Shade[]; not: Shade[] }> = {
  'bracket.step': { shows: ['clay', 'steel', 'gold'], not: ['green', 'grey'] },
  'bracket.stp': { shows: ['green'], not: ['clay', 'steel', 'gold'] },
  'bracket.iges': { shows: ['clay', 'steel', 'gold'], not: ['green', 'grey'] },
  'bracket.igs': { shows: ['grey'], not: ['clay', 'steel', 'gold', 'green'] },
  'bracket.brep': { shows: ['grey'], not: ['clay', 'steel', 'gold', 'green'] },
  'bracket.brp': { shows: ['grey'], not: ['clay', 'steel', 'gold', 'green'] },
};

type Shade = 'clay' | 'steel' | 'gold' | 'green' | 'grey' | 'ink';

const view = (page: Page) => page.locator('#stage .model-viewport canvas');

async function open(page: Page, name: string): Promise<void> {
  await serveFileBytes(page);
  await openMedia(page, [fixture(`cad3d/${name}`)]);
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
  /** How many pixels are of each shade: a face colour by its hue, grey faces, or the edges' dark ink. */
  shades: Record<Shade, number>;
  /** A digest of every pixel, to tell two frames apart. */
  digest: number;
}

/** Reads the view's pixels back after its next frame (preserveDrawingBuffer keeps them), measures the part and sorts its pixels by shade. */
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
    const shades = { clay: 0, steel: 0, gold: 0, green: 0, grey: 0, ink: 0 };
    const out = { width: canvas.width, height: canvas.height, inked: null as Survey['inked'], count: 0, shades, digest: 0 };
    for (let i = 0; i < data.length; i += 4) {
      const [r = 0, g = 0, b = 0] = [data[i], data[i + 1], data[i + 2]];
      out.digest = (out.digest * 31 + r * 7 + g * 3 + b) % 1_000_000_007;
      if (Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]) < 18) continue;
      out.count += 1;
      const x = (i / 4) % canvas.width;
      const y = Math.floor(i / 4 / canvas.width);
      const box = out.inked ?? { left: x, top: y, right: x, bottom: y };
      out.inked = { left: Math.min(box.left, x), top: Math.min(box.top, y), right: Math.max(box.right, x), bottom: Math.max(box.bottom, y) };
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      // The edges are one pixel wide, so smoothing blends them with the faces' colour: they're told by being dark, as no face is.
      if (max < 100) {
        shades.ink += 1;
        continue;
      }
      const saturation = (max - min) / max;
      if (saturation < 0.18) {
        shades.grey += 1;
        continue;
      }
      if (saturation < 0.35) continue;
      const hue = max === r ? ((g - b) / (max - min) + 6) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
      const degrees = hue * 60;
      if (degrees < 25 || degrees >= 340) shades.clay += 1;
      else if (degrees < 60) shades.gold += 1;
      else if (degrees >= 100 && degrees < 170) shades.green += 1;
      else if (degrees >= 195 && degrees < 250) shades.steel += 1;
    }
    return out;
  }, CANVAS);
}

/** Waits until the part is drawn, then until two readings a moment apart match: the view has stopped moving. */
async function settled(page: Page): Promise<Survey> {
  await expect.poll(async () => (await survey(page)).count, { timeout: THREE_D_LOAD_TIMEOUT_MS }).toBeGreaterThan(500);
  return steady(() => survey(page), 150);
}

function expectFramed(s: Survey, name: string): void {
  if (!s.inked) throw new Error(`${name}: nothing was drawn`);
  const across = (s.inked.right - s.inked.left) / s.width;
  const down = (s.inked.bottom - s.inked.top) / s.height;
  expect(Math.max(across, down), `${name} fills the window`).toBeGreaterThan(0.6);
  expect(Math.max(across, down), `${name} keeps a margin`).toBeLessThan(0.98);
  expect(Math.abs((s.inked.left + s.inked.right) / 2 / s.width - 0.5), `${name} centred across`).toBeLessThan(0.08);
  expect(Math.abs((s.inked.top + s.inked.bottom) / 2 / s.height - 0.5), `${name} centred down`).toBeLessThan(0.08);
}

test.describe('3D CAD parts', () => {
  test.describe.configure({ timeout: THREE_D_TEST_TIMEOUT_MS });
  /** Every request the page makes beyond the app's own server: there must be none (OpenCascade's worker and WASM are bundled). */
  let offsite: string[];
  test.beforeEach(({ page }) => {
    offsite = watchOffOrigin(page);
  });
  test.afterEach(() => {
    expect(offsite, 'requests to anywhere but the app').toEqual([]);
  });

  for (const [name, { shows, not }] of Object.entries(PARTS)) {
    test(`${name} shows centred and framed, its faces in their colours, with its edges drawn`, async ({ page }) => {
      await open(page, name);
      const s = await settled(page);
      expectFramed(s, name);
      for (const shade of shows) expect(s.shades[shade], `${name} shows ${shade} faces`).toBeGreaterThan(4000);
      // A face fills thousands of pixels; the smoothed rim where the part meets the canvas leaves about a thousand light grey ones.
      for (const shade of not) expect(s.shades[shade], `${name} has no ${shade} faces`).toBeLessThan(1500);
      expect(s.shades.ink, `${name} has its edges drawn in ink`).toBeGreaterThan(300);
    });
  }

  test('a damaged file gets the damaged card', async ({ page }) => {
    await serveFileBytes(page);
    await openMedia(page, [fixture('cad3d/damaged.step')]);
    await expect(page.locator('#error-card p')).toHaveText("This file looks damaged, or it's in a version of the format Prysmix can't read.", { timeout: THREE_D_LOAD_TIMEOUT_MS });
  });

  test('while a part loads, the pill shows an estimated percent, and the next file\'s pill starts plain', async ({ page }) => {
    // OpenCascade's worker never answers, so each part stays loading.
    await page.addInitScript(() => {
      window.Worker = class {
        addEventListener = (): void => undefined;
        postMessage = (): void => undefined;
        terminate = (): void => undefined;
      } as unknown as typeof Worker;
    });
    const start = new Date('2026-12-13T09:00:00');
    await page.clock.install({ time: start });
    await serveFileBytes(page);
    await openMedia(page, [fixture('cad3d/bracket.step'), fixture('cad3d/bracket.brep')]);
    const pill = page.getByRole('status');
    await expect(pill).toHaveText(/^Loading… \d+%$/, { timeout: THREE_D_LOAD_TIMEOUT_MS });
    // Kept from screen readers, which would read the pill out again at every change.
    await expect(page.locator('#loading-percent')).toHaveAttribute('aria-hidden', 'true');

    // Time stops, so the next part can't reach its first percent: its pill can only be plain.
    await page.clock.pauseAt(start.getTime() + 60 * 60 * 1000);
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle(/bracket\.brep/);
    await expect(pill).toHaveText('Loading…');
    await page.clock.resume();
    await expect(pill).toHaveText(/^Loading… \d+%$/, { timeout: THREE_D_LOAD_TIMEOUT_MS });
  });

  test('OpenCascade starts on its worker only when the first part opens, and that one worker reads the next part too', async ({ page }) => {
    await countWorkers(page);
    await serveFileBytes(page);
    await openMedia(page, [fixture('model3d/vessel.stl'), fixture('cad3d/bracket.step'), fixture('cad3d/damaged.step'), fixture('cad3d/bracket.brep')]);
    await expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer', { timeout: THREE_D_LOAD_TIMEOUT_MS });
    expect((await workers(page)).started, 'no worker for a mesh').toBe(0);
    await page.keyboard.press('ArrowRight');
    await settled(page);
    expect(await workers(page)).toEqual({ started: 1, alive: 1 });
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#error-card p')).toBeVisible({ timeout: THREE_D_LOAD_TIMEOUT_MS });
    await page.keyboard.press('ArrowRight');
    await settled(page);
    expect(await workers(page), 'the damaged file left the worker as it was').toEqual({ started: 1, alive: 1 });
  });

  test('left-drag orbits and stops when released; F frames the part again from the new angle', async ({ page }) => {
    await open(page, 'bracket.step');
    const fitted = await settled(page);
    const box = await view(page).boundingBox();
    if (!box) throw new Error('The view has no box');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 220, box.y + box.height / 2 + 60, { steps: 8 });
    await page.mouse.up();
    const orbited = await settled(page);
    expect(orbited.digest).not.toBe(fitted.digest);
    await page.waitForTimeout(STILL_FOR_MS);
    expect((await survey(page)).digest).toBe(orbited.digest);
    // Pushed off to one side, F brings it back, centred and framed, still seen from the orbited angle.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(box.x + box.width / 2 + 150, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up({ button: 'right' });
    await settled(page);
    await page.keyboard.press('f');
    const refitted = await settled(page);
    expectFramed(refitted, 'bracket.step');
    expect(refitted.digest).not.toBe(fitted.digest);
  });

  test('Snip copies the part with the Fit toolbar out of the way', async ({ page }) => {
    await recordClipboard(page);
    await open(page, 'bracket.step');
    await settled(page);
    const toolbar = await page.locator('.model-toolbar').boundingBox();
    if (!toolbar) throw new Error('No toolbar');
    // Over the part and the toolbar both.
    const region = { x: 400, y: Math.round(toolbar.y), width: Math.round(toolbar.x + toolbar.width) - 400, height: 400 };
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
      let part = 0;
      let underTool = 0;
      for (let y = 0; y < canvas.height; y += 1) {
        for (let x = 0; x < canvas.width; x += 1) {
          const i = (y * canvas.width + x) * 4;
          const off = Math.abs((data[i] ?? 0) - bg[0]) + Math.abs((data[i + 1] ?? 0) - bg[1]) + Math.abs((data[i + 2] ?? 0) - bg[2]);
          if (off >= 18) part += 1;
          if (off >= 18 && x >= tool.left && x < tool.right && y < tool.bottom) underTool += 1;
        }
      }
      return { part, underTool };
    }, { src: png, bg: CANVAS, tool: { left: toolbar.x - region.x, right: toolbar.x + toolbar.width - region.x, bottom: toolbar.height } });
    expect(result.part, 'the snip has the part in it').toBeGreaterThan(500);
    expect(result.underTool, 'no toolbar in the snip').toBe(0);
  });

  test('the layout holds at 640 × 480', async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 480 });
    await open(page, 'bracket.step');
    expectFramed(await settled(page), 'bracket.step at 640 × 480');
    const boxes = await Promise.all(['.model-toolbar', '.hud:not(.model-toolbar)', '#btn-prev', '#btn-next'].map(async (sel) => {
      const box = await page.locator(sel).first().boundingBox();
      if (!box) throw new Error(`${sel} has no box`);
      return { sel, ...box };
    }));
    for (const box of boxes) {
      expect(box.x, box.sel).toBeGreaterThanOrEqual(0);
      expect(box.y, box.sel).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, box.sel).toBeLessThanOrEqual(640);
      expect(box.y + box.height, box.sel).toBeLessThanOrEqual(480);
    }
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart, `${a.sel} and ${b.sel}`).toBe(true);
      }
    }
    await expect(page).toHaveScreenshot('cad-640x480.png');
  });

  test('screenshot at 1024 × 768: a STEP part in its colours, with its edges', async ({ page }) => {
    await open(page, 'bracket.step');
    await settled(page);
    await expect(page).toHaveScreenshot('cad-1024x768.png');
  });

  test('memory stays steady over 32 files, mixing CAD parts with meshes: JS, graphics card and workers', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium reports the JS heap.');
    test.setTimeout(300_000);
    const names = ['bracket.step', 'vessel.stl', 'bracket.iges', 'bracket.brep', 'vessel.glb', 'bracket.stp', 'bracket.igs', 'damaged.step', 'bracket.brp', 'textured.gltf'];
    const paths = Array.from({ length: 32 }, (_, i) => `C:\\Memory\\${String(i + 1).padStart(3, '0')}-${names[i % names.length] ?? ''}`);
    // Each file and the files beside it come from the fixtures, whatever number leads the name.
    await serveFileBytes(page, (path) => {
      const name = path.slice(path.lastIndexOf('\\') + 1).replace(/^\d+-/, '');
      return fixture(`${/^(bracket|damaged)\./.test(name) ? 'cad3d' : 'model3d'}/${name}`);
    });
    await countWorkers(page);
    // Counts the WebGL buffers and textures alive, as the graphics driver would hold them.
    await page.addInitScript(() => {
      const live = { buffers: 0, textures: 0 };
      Object.assign(window, { __gl: live });
      const proto = WebGL2RenderingContext.prototype as unknown as Record<string, (this: WebGL2RenderingContext, ...args: unknown[]) => unknown>;
      const wrap = (name: 'createBuffer' | 'deleteBuffer' | 'createTexture' | 'deleteTexture', key: keyof typeof live, step: number): void => {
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
    });
    await openMedia(page, paths);
    const heap = await heapReader(page);
    const measure = async (): Promise<{ heap: number; buffers: number; textures: number; workers: number }> => {
      const used = await heap();
      const gl = await page.evaluate(() => (window as unknown as { __gl: { buffers: number; textures: number } }).__gl);
      return { heap: used, ...gl, workers: (await workers(page)).alive };
    };

    // The 11th and the 31st are the same part (bracket.step), so the two readings hold like for like.
    const nothing = { heap: 0, buffers: 0, textures: 0, workers: 0 };
    let atEleventh = nothing;
    let atLast = nothing;
    for (const [i, path] of paths.entries()) {
      if (i > 0) await page.keyboard.press('ArrowRight');
      if (path.includes('damaged')) {
        await expect(page.locator('#error-card p'), path).toBeVisible({ timeout: THREE_D_LOAD_TIMEOUT_MS });
      } else {
        await expect(page.locator('#viewport'), path).toHaveAttribute('data-state', 'viewer', { timeout: THREE_D_LOAD_TIMEOUT_MS });
        await expect(view(page), path).toBeVisible();
      }
      if (i === 10) atEleventh = await measure();
      if (i === 30) atLast = await measure();
    }
    test.info().annotations.push({ type: 'Memory', description: `after the 11th: ${JSON.stringify(atEleventh)}, after the 31st: ${JSON.stringify(atLast)}` });
    expectSteadyHeap(atEleventh.heap, atLast.heap, 'JS heap from the 11th to the 31st');
    expect(atLast.buffers, 'WebGL buffers').toBeLessThanOrEqual(atEleventh.buffers);
    expect(atLast.textures, 'WebGL textures').toBeLessThanOrEqual(atEleventh.textures);
    expect(atLast.workers, 'the one CAD worker, kept for the session').toBe(1);
  });
});
