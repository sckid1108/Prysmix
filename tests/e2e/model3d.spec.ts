import { expect, type Page, test } from '@playwright/test';
import { clips, pngSize, recordClipboard } from './clipboard';
import {
  fixture, nextFrame, openMedia, serveFileBytes, steady, STILL_FOR_MS, THREE_D_LOAD_TIMEOUT_MS, THREE_D_TEST_TIMEOUT_MS, watchOffOrigin,
} from './media-helpers';
import { expectSteadyHeap, heapReader } from './memory';
import { installTinyMock, openApp, readTinyCalls } from './tiny-mock';

/** Every mesh fixture: the same faceted vessel in each format (tests/fixtures/model3d). */
const MESHES = ['vessel.glb', 'textured.gltf', 'draco.glb', 'vessel.obj', 'vessel.fbx', 'vessel.stl', 'vessel.ply', 'vessel.3mf', 'vessel.dae', 'vessel.3ds', 'vessel.usdz'];
/** The one fixture with an animation: it turns, so it never stands still. */
const ANIMATED = 'vessel.glb';
/** The canvas colour the model sits on (styles.css --canvas). */
const CANVAS: [number, number, number] = [0xf0, 0xf3, 0xf4];
/** The grey background: the design's --model-grey (design/viewer.css). */
const GREY: [number, number, number] = [0x77, 0x77, 0x77];

const model = (page: Page) => page.locator('#stage .model-viewport canvas');
const fitButton = (page: Page) => page.locator('.model-toolbar').getByRole('button', { name: 'Fit' });

async function open(page: Page, name: string): Promise<void> {
  await serveFileBytes(page);
  await openMedia(page, [fixture(`model3d/${name}`)]);
  await expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer', { timeout: THREE_D_LOAD_TIMEOUT_MS });
  await expect(model(page)).toBeVisible();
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

/** Reads the 3D view's pixels back after its next frame (preserveDrawingBuffer keeps them) and measures the model in them. */
async function survey(page: Page): Promise<Survey> {
  await nextFrame(page);
  return model(page).evaluate((gl: HTMLCanvasElement, bg) => {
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

/** Checks the model is centred and fills most of the window on one axis, short of the edges on both. */
function expectFramed(s: Survey, name: string): void {
  if (!s.inked) throw new Error(`${name}: nothing was drawn`);
  const across = (s.inked.right - s.inked.left) / s.width;
  const down = (s.inked.bottom - s.inked.top) / s.height;
  expect(Math.max(across, down), `${name} fills the window`).toBeGreaterThan(0.6);
  expect(Math.max(across, down), `${name} keeps a margin`).toBeLessThan(0.98);
  const midX = (s.inked.left + s.inked.right) / 2 / s.width;
  const midY = (s.inked.top + s.inked.bottom) / 2 / s.height;
  expect(Math.abs(midX - 0.5), `${name} centred across`).toBeLessThan(0.08);
  expect(Math.abs(midY - 0.5), `${name} centred down`).toBeLessThan(0.08);
}

/** The vessel is taller than it is wide: standing, not lying on its side, in every format. */
function expectUpright(s: Survey, name: string): void {
  if (!s.inked) throw new Error(`${name}: nothing was drawn`);
  expect(s.inked.bottom - s.inked.top, `${name} stands upright`).toBeGreaterThan((s.inked.right - s.inked.left) * 1.1);
}

/**
 * How many pixels of the model are redder than the plain clay can be. The vessel's clay (#bf6b4d) has
 * green at 56% of red; lit, it only gets less red. clay.png's two tones (#c86e4b, #8f3f27) both have
 * less green than that once they multiply it, so only the texture gives a pixel with green under half of red.
 */
function redderThanClay(page: Page): Promise<number> {
  return model(page).evaluate((gl: HTMLCanvasElement, bg) => {
    const canvas = document.createElement('canvas');
    canvas.width = gl.width;
    canvas.height = gl.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2D canvas');
    ctx.drawImage(gl, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let redder = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [r = 0, g = 0, b = 0] = [data[i], data[i + 1], data[i + 2]];
      if (Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]) < 18) continue;
      if (r >= 40 && g / r < 0.5) redder += 1;
    }
    return redder;
  }, CANVAS);
}

/** Waits until the model is drawn, then until two readings a moment apart match: the view has stopped moving. */
async function settled(page: Page): Promise<Survey> {
  // The canvas shows before the model is in it: a blank view is still too.
  await expect.poll(async () => (await survey(page)).count, { timeout: THREE_D_LOAD_TIMEOUT_MS }).toBeGreaterThan(500);
  return steady(() => survey(page), 150);
}

/** The colour of the view's top-left pixel, where the background shows. */
function corner(page: Page): Promise<[number, number, number]> {
  return model(page).evaluate((gl: HTMLCanvasElement) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2D canvas');
    ctx.drawImage(gl, 2, 2, 1, 1, 0, 0, 1, 1);
    const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b] as [number, number, number];
  });
}

/** How bright the model is: the mean of r + g + b over the pixels that aren't the canvas colour. */
function lightness(page: Page): Promise<number> {
  return model(page).evaluate((gl: HTMLCanvasElement, bg) => {
    const canvas = document.createElement('canvas');
    canvas.width = gl.width;
    canvas.height = gl.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2D canvas');
    ctx.drawImage(gl, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let sum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [r = 0, g = 0, b = 0] = [data[i], data[i + 1], data[i + 2]];
      if (Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]) < 18) continue;
      sum += r + g + b;
      count += 1;
    }
    return count ? sum / count : 0;
  }, CANVAS);
}

const tools = (page: Page) => page.locator('.model-toolbar');
const control = (page: Page, name: string) => tools(page).getByRole('button', { name, exact: true });
const brightness = (page: Page) => tools(page).getByRole('slider', { name: 'Brightness' });

/** Expects `colour` within a step or two of `expected`, as the canvas reads it back. */
function expectColour(colour: [number, number, number], expected: [number, number, number], what: string): void {
  for (const [i, value] of colour.entries()) expect(Math.abs(value - (expected[i] ?? 0)), `${what}: ${JSON.stringify(colour)}`).toBeLessThanOrEqual(3);
}

async function drag(page: Page, dx: number, dy: number, options: { button?: 'left' | 'right'; shift?: boolean } = {}): Promise<void> {
  const box = await model(page).boundingBox();
  if (!box) throw new Error('The view has no box');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  if (options.shift) await page.keyboard.down('Shift');
  await page.mouse.down({ button: options.button ?? 'left' });
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up({ button: options.button ?? 'left' });
  if (options.shift) await page.keyboard.up('Shift');
}

test.describe('3D meshes', () => {
  test.describe.configure({ timeout: THREE_D_TEST_TIMEOUT_MS });
  /** Every request the page makes beyond the app's own server: there must be none, whatever a model refers to. */
  let offsite: string[];
  test.beforeEach(({ page }) => {
    offsite = watchOffOrigin(page);
  });
  test.afterEach(() => {
    expect(offsite, 'requests to anywhere but the app').toEqual([]);
  });

  for (const name of MESHES) {
    test(`${name} opens upright, centred and framed on the canvas colour`, async ({ page }) => {
      await open(page, name);
      const s = await (name === ANIMATED ? survey(page) : settled(page));
      expectFramed(s, name);
      expectUpright(s, name);
    });
  }

  test(`${ANIMATED} plays its animation in a loop, so its frames keep changing`, async ({ page }) => {
    await open(page, ANIMATED);
    const seen = new Set<number>();
    await expect.poll(async () => seen.add((await survey(page)).digest).size, { intervals: [200] }).toBeGreaterThan(3);
  });

  test('a model whose textures are missing, outside its folder or on the web shows untextured, and nothing outside is read', async ({ page }) => {
    await open(page, 'references.gltf');
    expectFramed(await settled(page), 'references.gltf');
    // The model is there, in its plain clay: no pixel has a texture's colour.
    expect(await redderThanClay(page), 'pixels only a texture gives').toBe(0);
    const reads = (await readTinyCalls(page)).backend.filter((call) => /^(readFileBytes|fileSize|readSiblingBytes|siblingSize) /.test(call));
    // The one reference that's allowed was looked for; of the others, no path was asked for at all.
    const asked = new Set(reads.map((call) => call.slice(call.indexOf(' ') + 1)));
    expect([...asked].sort()).toEqual([fixture('model3d/gone.png'), fixture('model3d/references.gltf')].sort());
  });

  test('a textured model shows its texture from the file beside it', async ({ page }) => {
    await open(page, 'vessel.obj');
    const shown = await settled(page);
    const calls = (await readTinyCalls(page)).backend;
    expect(calls).toContain(`readSiblingBytes ${fixture('model3d/vessel.mtl')}`);
    expect(calls).toContain(`readSiblingBytes ${fixture('model3d/clay.png')}`);
    // And it's on the model: most of it wears clay.png's tones, which the plain clay never gives.
    expect(await redderThanClay(page), 'pixels only the texture gives').toBeGreaterThan(shown.count * 0.5);
  });

  test('left-drag orbits and stops when released; F frames the model again from the new angle', async ({ page }) => {
    await open(page, 'vessel.stl');
    const fitted = await settled(page);
    await drag(page, 220, 60);
    const orbited = await settled(page);
    expect(orbited.digest).not.toBe(fitted.digest);
    // Stopped on release: nothing moves once the mouse is up.
    await page.waitForTimeout(STILL_FOR_MS);
    expect((await survey(page)).digest).toBe(orbited.digest);

    // Pushed off to one side, F brings it back, centred and framed, still seen from the orbited angle.
    await drag(page, 150, 0, { button: 'right' });
    await settled(page);
    await page.keyboard.press('f');
    const refitted = await settled(page);
    expectFramed(refitted, 'vessel.stl');
    expect(refitted.digest).not.toBe(fitted.digest);
  });

  test('left-drag turns the model over the top and underneath, all the way round', async ({ page }) => {
    await open(page, 'vessel.stl');
    const fitted = await settled(page);
    if (!fitted.inked) throw new Error('Nothing was drawn');
    const box = await model(page).boundingBox();
    if (!box) throw new Error('The view has no box');
    // One window height of drag is a full turn, which passes over both poles: a view that stopped
    // at the top, as a fixed up does, would never come back round to where it began.
    for (let quarter = 0; quarter < 4; quarter += 1) {
      await drag(page, 0, box.height / 4);
      if (quarter === 1) expect((await settled(page)).digest, 'upside down, over the top').not.toBe(fitted.digest);
    }
    const round = await settled(page);
    if (!round.inked) throw new Error('Nothing was drawn');
    for (const side of ['left', 'top', 'right', 'bottom'] as const) {
      expect(Math.abs(round.inked[side] - fitted.inked[side]), side).toBeLessThanOrEqual(2);
    }
  });

  test('right-drag and Shift + drag pan; the wheel zooms toward the pointer; Fit frames it again', async ({ page }) => {
    await open(page, 'vessel.stl');
    const fitted = await settled(page);
    if (!fitted.inked) throw new Error('Nothing was drawn');
    const midX = (s: Survey): number => (s.inked ? (s.inked.left + s.inked.right) / 2 : NaN);

    await drag(page, 150, 0, { button: 'right' });
    const panned = await settled(page);
    expect(midX(panned)).toBeGreaterThan(midX(fitted) + 100);

    await page.keyboard.press('f');
    await settled(page);
    await drag(page, -150, 0, { shift: true });
    expect(midX(await settled(page))).toBeLessThan(midX(fitted) - 100);

    // Zoom in on a point left of the model: it grows, and moves away from the pointer.
    await fitButton(page).click();
    await settled(page);
    const box = await model(page).boundingBox();
    if (!box) throw new Error('The view has no box');
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
    await page.mouse.wheel(0, -300);
    const zoomed = await settled(page);
    expect(zoomed.count).toBeGreaterThan(fitted.count * 1.3);
    expect(midX(zoomed)).toBeGreaterThan(midX(fitted));

    await fitButton(page).click();
    expect((await settled(page)).inked).toEqual(fitted.inked);
  });

  test('each control\'s tooltip names its key', async ({ page }) => {
    await open(page, 'vessel.stl');
    await expect(control(page, 'Textures / Wireframe')).toHaveAttribute('title', 'Textures / Wireframe (W)');
    await expect(brightness(page)).toHaveAttribute('title', 'Brightness (arrow keys)');
    await expect(control(page, 'Background')).toHaveAttribute('title', 'Background: white (B)');
    await expect(control(page, 'Grid')).toHaveAttribute('title', 'Grid (G)');
    await expect(control(page, 'Reset view')).toHaveAttribute('title', 'Reset view (Home)');
    await expect(fitButton(page)).toHaveAttribute('title', 'Fit (F)');
  });

  test('Textures / Wireframe and W show the model as wireframe and back', async ({ page }) => {
    await open(page, 'vessel.stl');
    const solid = await settled(page);
    await control(page, 'Textures / Wireframe').click();
    await expect(control(page, 'Textures / Wireframe')).toHaveAttribute('aria-pressed', 'true');
    const wire = await settled(page);
    // The background shows between the edges, in the same frame.
    expect(wire.count).toBeLessThan(solid.count * 0.9);
    expect(wire.inked).not.toBeNull();
    await page.keyboard.press('w');
    await expect(control(page, 'Textures / Wireframe')).toHaveAttribute('aria-pressed', 'false');
    expect((await settled(page)).digest).toBe(solid.digest);
  });

  test('the Brightness slider\'s arrow keys light the model more and less, without stepping to the next file', async ({ page }) => {
    await serveFileBytes(page);
    await openMedia(page, [fixture('model3d/vessel.stl'), fixture('model3d/vessel.ply')]);
    await expect(model(page)).toBeVisible({ timeout: THREE_D_LOAD_TIMEOUT_MS });
    await settled(page);
    const normal = await lightness(page);
    await brightness(page).focus();
    for (let i = 0; i < 60; i += 1) await page.keyboard.press('ArrowRight');
    await expect(brightness(page)).toHaveValue('160');
    await settled(page);
    expect(await lightness(page)).toBeGreaterThan(normal + 15);
    for (let i = 0; i < 120; i += 1) await page.keyboard.press('ArrowLeft');
    await expect(brightness(page)).toHaveValue('40');
    await settled(page);
    expect(await lightness(page)).toBeLessThan(normal - 15);
    expect((await readTinyCalls(page)).backend, 'the next file was never opened').not.toContain(`readFileBytes ${fixture('model3d/vessel.ply')}`);
  });

  test('Background and B step through white, grey, black and back to the canvas colour', async ({ page }) => {
    await open(page, 'vessel.stl');
    await settled(page);
    expectColour(await corner(page), CANVAS, 'canvas');
    await page.keyboard.press('b');
    await expect.poll(() => corner(page)).toEqual([255, 255, 255]);
    await expect(control(page, 'Background')).toHaveAttribute('title', 'Background: grey (B)');
    await control(page, 'Background').click();
    await expect.poll(async () => (await corner(page))[0]).toBeLessThan(200);
    expectColour(await corner(page), GREY, 'grey');
    await page.keyboard.press('B');
    await expect.poll(() => corner(page)).toEqual([0, 0, 0]);
    await page.keyboard.press('b');
    await expect.poll(async () => (await corner(page))[0]).toBeGreaterThan(200);
    expectColour(await corner(page), CANVAS, 'canvas again');
  });

  test('a lone file\'s dimmed chevrons keep their panel over the grey and black backgrounds', async ({ page }) => {
    await open(page, 'vessel.stl');
    await settled(page);
    const prev = page.locator('#btn-prev');
    await expect(prev).toBeDisabled();
    const box = await prev.boundingBox();
    if (!box) throw new Error('The chevron has no box');
    /** The screen's colour inside the chevron, left of its icon. */
    const inside = async (): Promise<[number, number, number]> => {
      const png = (await page.screenshot({ clip: { x: Math.round(box.x + 6), y: Math.round(box.y + box.height / 2), width: 1, height: 1 } })).toString('base64');
      return page.evaluate(async (src) => {
        const img = new Image();
        img.src = `data:image/png;base64,${src}`;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('No 2D canvas');
        ctx.drawImage(img, 0, 0);
        const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
        return [r, g, b] as [number, number, number];
      }, png);
    };
    /** `background` seen through the panel (styles.css --panel, white at 92%). */
    const throughPanel = (background: [number, number, number]): [number, number, number] =>
      background.map((v) => Math.round(255 * 0.92 + v * 0.08)) as [number, number, number];
    await page.keyboard.press('b');
    await page.keyboard.press('b');
    await expect(control(page, 'Background')).toHaveAttribute('title', 'Background: black (B)');
    await expect.poll(async () => (await corner(page))[0]).toBeLessThan(200);
    expectColour(await inside(), throughPanel(GREY), 'the chevron over grey');
    await page.keyboard.press('b');
    await expect.poll(() => corner(page)).toEqual([0, 0, 0]);
    expectColour(await inside(), throughPanel([0, 0, 0]), 'the chevron over black');
  });

  test('Grid and G draw a ground grid under the model and take it away', async ({ page }) => {
    await open(page, 'vessel.stl');
    const bare = await settled(page);
    await page.keyboard.press('g');
    await expect(control(page, 'Grid')).toHaveAttribute('aria-pressed', 'true');
    const gridded = await settled(page);
    expect(gridded.count).toBeGreaterThan(bare.count * 1.05);
    // The grid runs wider than the model.
    expect((gridded.inked?.right ?? 0) - (gridded.inked?.left ?? 0)).toBeGreaterThan((bare.inked?.right ?? 0) - (bare.inked?.left ?? 0));
    await control(page, 'Grid').click();
    await expect(control(page, 'Grid')).toHaveAttribute('aria-pressed', 'false');
    expect((await settled(page)).digest).toBe(bare.digest);
  });

  test('Home and Reset view go back to the opening angle and zoom after orbiting, panning and zooming', async ({ page }) => {
    await open(page, 'vessel.stl');
    const opening = await settled(page);
    const moveAway = async (): Promise<void> => {
      await drag(page, 0, 300);
      await drag(page, 120, 0, { button: 'right' });
      await page.mouse.wheel(0, -200);
      expect((await settled(page)).digest).not.toBe(opening.digest);
    };
    await moveAway();
    await page.keyboard.press('Home');
    expect((await settled(page)).digest).toBe(opening.digest);
    await moveAway();
    await control(page, 'Reset view').click();
    expect((await settled(page)).digest).toBe(opening.digest);
  });

  test('the choices carry over to the next 3D file', async ({ page }) => {
    await serveFileBytes(page);
    await openMedia(page, [fixture('model3d/vessel.stl'), fixture('model3d/vessel.ply')]);
    await expect(model(page)).toBeVisible({ timeout: THREE_D_LOAD_TIMEOUT_MS });
    await settled(page);
    await page.keyboard.press('w');
    await page.keyboard.press('g');
    await page.keyboard.press('b');
    await page.keyboard.press('b');
    await brightness(page).focus();
    for (let i = 0; i < 20; i += 1) await page.keyboard.press('ArrowLeft');
    // Marked, so what's read below is the next file's own toolbar, made afresh.
    await tools(page).evaluate((bar) => { bar.dataset.first = ''; });
    await control(page, 'Grid').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.model-toolbar:not([data-first])')).toBeVisible({ timeout: THREE_D_LOAD_TIMEOUT_MS });
    await expect(page.locator('[data-first]')).toHaveCount(0);
    await settled(page);
    expectColour(await corner(page), GREY, 'grey on the next file');
    await expect(control(page, 'Textures / Wireframe')).toHaveAttribute('aria-pressed', 'true');
    await expect(control(page, 'Grid')).toHaveAttribute('aria-pressed', 'true');
    await expect(brightness(page)).toHaveValue('80');
    await expect(control(page, 'Background')).toHaveAttribute('title', 'Background: black (B)');
  });

  test('Snip copies the view, with the toolbar out of the way', async ({ page }) => {
    await recordClipboard(page);
    await open(page, 'vessel.stl');
    await settled(page);
    const toolbar = await page.locator('.model-toolbar').boundingBox();
    if (!toolbar) throw new Error('No toolbar');
    // Over the model and the toolbar both.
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

    // Pixel for pixel what the view shows there, with no toolbar in it: where the toolbar sits, the canvas colour.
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
      let model = 0;
      let underTool = 0;
      for (let y = 0; y < canvas.height; y += 1) {
        for (let x = 0; x < canvas.width; x += 1) {
          const i = (y * canvas.width + x) * 4;
          const off = Math.abs((data[i] ?? 0) - bg[0]) + Math.abs((data[i + 1] ?? 0) - bg[1]) + Math.abs((data[i + 2] ?? 0) - bg[2]);
          if (off >= 18) model += 1;
          if (off >= 18 && x >= tool.left && x < tool.right && y < tool.bottom) underTool += 1;
        }
      }
      return { model, underTool };
    }, { src: png, bg: CANVAS, tool: { left: toolbar.x - region.x, right: toolbar.x + toolbar.width - region.x, bottom: toolbar.height } });
    expect(result.model, 'the snip has the model in it').toBeGreaterThan(500);
    expect(result.underTool, 'no toolbar in the snip').toBe(0);
  });

  test('a Gaussian splat .ply goes to the splat viewer, which can\'t read this ASCII one: the damaged card, not a point cloud', async ({ page }) => {
    // The splat library reads only binary PLY. A mesh .ply is drawn; this one is the splat viewer's to refuse.
    await serveFileBytes(page);
    await openMedia(page, [fixture('model3d/splat.ply')]);
    await expect(page.locator('#error-card p')).toHaveText("This file looks damaged, or it's in a version of the format Prysmix can't read.", { timeout: THREE_D_LOAD_TIMEOUT_MS });
  });

  test('a file over 200 MB gets the "too large" card without being read', async ({ page }) => {
    const path = fixture('model3d/vessel.stl');
    await installTinyMock(page, { launchFiles: [path], siblings: [path], sizes: { [path]: 200 * 1024 * 1024 + 1 } });
    await openApp(page);
    await expect(page.locator('#error-card p')).toHaveText('This file is too large for Prysmix to show.', { timeout: THREE_D_LOAD_TIMEOUT_MS });
    expect((await readTinyCalls(page)).backend).not.toContain(`readFileBytes ${path}`);
  });

  test('without WebGL 2, a 3D file gets the graphics card', async ({ page }) => {
    await page.addInitScript(() => {
      const proto = HTMLCanvasElement.prototype as unknown as { getContext: (this: HTMLCanvasElement, ...args: unknown[]) => unknown };
      const getContext = proto.getContext;
      proto.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
        return args[0] === 'webgl2' ? null : getContext.apply(this, args);
      };
    });
    await serveFileBytes(page);
    await openMedia(page, [fixture('model3d/vessel.stl')]);
    await expect(page.locator('#error-card p')).toHaveText("This computer's graphics can't show 3D files.", { timeout: THREE_D_LOAD_TIMEOUT_MS });
  });

  test('the controls fit at 640 × 480', async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 480 });
    await open(page, 'vessel.stl');
    expectFramed(await settled(page), 'vessel.stl at 640 × 480');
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
    // No two overlap.
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart, `${a.sel} and ${b.sel}`).toBe(true);
      }
    }
    await expect(page).toHaveScreenshot('mesh-640x480.png');
  });

  test('at 640 × 480 the toolbar keeps every control on one row', async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 480 });
    await open(page, 'vessel.stl');
    const bar = await tools(page).boundingBox();
    if (!bar) throw new Error('No toolbar');
    for (const name of ['Textures / Wireframe', 'Background', 'Grid', 'Reset view', 'Fit']) {
      const box = await control(page, name).boundingBox();
      if (!box) throw new Error(`No ${name}`);
      expect(box.y, name).toBeGreaterThanOrEqual(bar.y);
      expect(box.y + box.height, name).toBeLessThanOrEqual(bar.y + bar.height);
    }
    // One row: no taller than its 40px controls and padding.
    expect(bar.height).toBeLessThan(60);
  });

  test('screenshot at 1024 × 768: a textured model, fitted', async ({ page }) => {
    await open(page, 'textured.gltf');
    await settled(page);
    await expect(page).toHaveScreenshot('mesh-1024x768.png');
  });

  test('memory stays steady over 34 models, in JS and on the graphics card', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium reports the JS heap.');
    test.setTimeout(300_000);
    const names = ['vessel.stl', 'vessel.ply', 'vessel.glb', 'textured.gltf', 'vessel.obj', 'vessel.fbx', 'vessel.dae', 'vessel.3ds', 'vessel.3mf', 'vessel.usdz', 'draco.glb'];
    const paths = Array.from({ length: 34 }, (_, i) => `C:\\Memory\\${String(i + 1).padStart(3, '0')}-${names[i % names.length] ?? ''}`);
    // Each model and the files beside it come from the fixtures, whatever number leads the name.
    await serveFileBytes(page, (path) => fixture(`model3d/${path.slice(path.lastIndexOf('\\') + 1).replace(/^\d+-/, '')}`));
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
    const measure = async (): Promise<{ heap: number; buffers: number; textures: number }> => {
      const used = await heap();
      const gl = await page.evaluate(() => (window as unknown as { __gl: { buffers: number; textures: number } }).__gl);
      return { heap: used, ...gl };
    };

    // The 12th and the 34th are the same model (vessel.stl), so the two readings hold like for like.
    let atTwelfth = { heap: 0, buffers: 0, textures: 0 };
    let atLast = atTwelfth;
    for (const [i, path] of paths.entries()) {
      if (i > 0) await page.keyboard.press('ArrowRight');
      await expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer', { timeout: THREE_D_LOAD_TIMEOUT_MS });
      await expect(page.locator('#stage .model-viewport canvas'), path).toBeVisible();
      if (i === 11) atTwelfth = await measure();
      if (i === 33) atLast = await measure();
    }
    test.info().annotations.push({ type: 'Memory', description: `after the 12th: ${JSON.stringify(atTwelfth)}, after the 34th: ${JSON.stringify(atLast)}` });
    expectSteadyHeap(atTwelfth.heap, atLast.heap, 'JS heap from the 12th to the 34th');
    expect(atLast.buffers, 'WebGL buffers').toBeLessThanOrEqual(atTwelfth.buffers);
    expect(atLast.textures, 'WebGL textures').toBeLessThanOrEqual(atTwelfth.textures);
  });
});
