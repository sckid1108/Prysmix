import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  FIRST_RUN_VIEWPORT,
  chooseMenu,
  dropFiles,
  installTinyMock,
  openApp,
  finishLoad,
  installFakeViewers,
  readTinyCalls,
} from './tiny-mock';

const { width: START_WIDTH, height: START_HEIGHT } = FIRST_RUN_VIEWPORT;

interface Box { x: number; y: number; width: number; height: number }


test.describe('window size', () => {
  test('opens at the first-run size of 1024 x 768', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    expect(await page.evaluate(() => [window.innerWidth, window.innerHeight])).toEqual([START_WIDTH, START_HEIGHT]);
  });

  test('sets the 640 x 480 minimum, centres the window on the first run and remembers it did', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    const calls = await readTinyCalls(page);
    expect(calls.minSizes).toEqual([[640, 480]]);
    expect(calls.centred).toBe(1);
    expect(calls.storeWrites).toContainEqual(['windowCentred', true]);
  });

  test('a second launch keeps the stored flag and doesn’t centre again', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    expect((await readTinyCalls(page)).centred).toBe(1);

    await page.reload();
    await expect.poll(async () => (await readTinyCalls(page)).menus.length).toBeGreaterThan(0);
    const second = await readTinyCalls(page);
    expect(second.minSizes).toEqual([[640, 480]]);
    expect(second.centred).toBe(0);
  });

  test('leaves the remembered position alone after the first run', async ({ page }) => {
    await installTinyMock(page, { windowCentred: true });
    await openApp(page);
    const calls = await readTinyCalls(page);
    expect(calls.minSizes).toEqual([[640, 480]]);
    expect(calls.centred).toBe(0);
  });
});

test.describe('sizing grip', () => {
  async function gripCentre(page: Page): Promise<{ x: number; y: number }> {
    const box = await page.locator('#grip').boundingBox();
    if (!box) throw new Error('The grip has no box.');
    return { x: box.x + box.width * 0.75, y: box.y + box.height * 0.75 };
  }

  async function drag(page: Page, dx: number, dy: number): Promise<void> {
    const from = await gripCentre(page);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 4 });
    await page.mouse.move(from.x + dx, from.y + dy, { steps: 4 });
    await page.mouse.up();
  }

  test.beforeEach(async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
  });

  test('shows a resize cursor in the lower-right corner', async ({ page }) => {
    const grip = page.locator('#grip');
    await expect(grip).toHaveCSS('cursor', 'nwse-resize');
    const box = await grip.boundingBox();
    expect(box && box.x + box.width).toBeGreaterThan(START_WIDTH - 8);
    expect(box && box.y + box.height).toBeGreaterThan(START_HEIGHT - 8);
  });

  test('dragging it resizes the window through the bridge', async ({ page }) => {
    await drag(page, 120, 60);
    expect((await readTinyCalls(page)).sizes.at(-1)).toEqual([START_WIDTH + 120, START_HEIGHT + 60]);
  });

  test('dragging it smaller stops at 640 x 480', async ({ page }) => {
    await drag(page, -700, -500);
    const { sizes } = await readTinyCalls(page);
    expect(sizes.at(-1)).toEqual([640, 480]);
    for (const [width, height] of sizes) {
      expect(width).toBeGreaterThanOrEqual(640);
      expect(height).toBeGreaterThanOrEqual(480);
    }
  });

  test('a cancelled drag sends its last size, ends the drag and throws nothing', async ({ page }) => {
    const errors: Error[] = [];
    page.on('pageerror', (err) => errors.push(err));
    const from = await gripCentre(page);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 50, from.y + 30, { steps: 4 });

    // The OS takes the pointer away (a touch turned into a gesture, say). By the time
    // pointercancel arrives that pointer is gone, so the grip no longer holds its capture.
    await page.locator('#grip').dispatchEvent('pointercancel', { pointerId: 4242, bubbles: true });
    await expect.poll(async () => (await readTinyCalls(page)).sizes.at(-1)).toEqual([START_WIDTH + 50, START_HEIGHT + 30]);

    const sent = (await readTinyCalls(page)).sizes.length;
    await page.mouse.move(from.x + 150, from.y + 90, { steps: 4 });
    await page.mouse.up();
    expect((await readTinyCalls(page)).sizes).toHaveLength(sent);
    expect(errors).toEqual([]);
  });
});

test.describe('at the 640 x 480 minimum', () => {
  test.use({ viewport: { width: 640, height: 480 } });

  function overlaps(a: Box, b: Box): boolean {
    return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  }

  /** The boxes of the visible controls, each checked to lie wholly inside `within` with its text unclipped. */
  async function controlBoxes(page: Page, selector: string, within: Box): Promise<Map<string, Box>> {
    const boxes = new Map<string, Box>();
    for (const el of await page.locator(selector).all()) {
      if (!(await el.isVisible())) continue;
      const label = await describe(el);
      const box = await el.boundingBox();
      expect(box, label).not.toBeNull();
      if (!box) continue;
      expect(box.x, `${label} left edge`).toBeGreaterThanOrEqual(within.x);
      expect(box.y, `${label} top edge`).toBeGreaterThanOrEqual(within.y);
      expect(box.x + box.width, `${label} right edge`).toBeLessThanOrEqual(within.x + within.width);
      expect(box.y + box.height, `${label} bottom edge`).toBeLessThanOrEqual(within.y + within.height);
      const clipped = await el.evaluate((node) => node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight);
      expect(clipped, `${label} clips its content`).toBe(false);
      boxes.set(label, box);
    }
    return boxes;
  }

  async function describe(el: Locator): Promise<string> {
    return el.evaluate((node) => `${node.tagName.toLowerCase()} ${node.id || node.getAttribute('class') || node.textContent.trim()}`);
  }

  function expectNoOverlaps(boxes: Map<string, Box>): void {
    const entries = [...boxes];
    for (const [i, [nameA, a]] of entries.entries()) {
      for (const [nameB, b] of entries.slice(i + 1)) {
        expect(overlaps(a, b), `${nameA} overlaps ${nameB}`).toBe(false);
      }
    }
  }

  const VIEWPORT: Box = { x: 0, y: 0, width: 640, height: 480 };
  const SCREEN_CONTROLS = '#splash, #loading, #error-card, #btn-prev, #btn-next, .hud button, #grip';

  async function expectTidyScreen(page: Page): Promise<void> {
    expectNoOverlaps(await controlBoxes(page, SCREEN_CONTROLS, VIEWPORT));
    const hud = await page.locator('.hud').boundingBox();
    if (!hud) throw new Error('The HUD has no box.');
    await controlBoxes(page, '.hud button', hud);
  }

  test('splash', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    await expectTidyScreen(page);
  });

  test('loading', async ({ page }) => {
    await installFakeViewers(page);
    await installTinyMock(page, { pickFile: 'C:\\Prints\\slow.png' });
    await openApp(page);
    await chooseMenu(page, 'file-open');
    await expect(page.locator('#loading')).toBeVisible();
    await expectTidyScreen(page);
    await finishLoad(page, 'slow.png');
  });

  test('file open, with the error card and chevrons', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    await dropFiles(page, ['C:\\Models\\a-rather-long-file-name-for-an-assembly-drawing.xyz']);
    await expect(page.locator('#error-card')).toBeVisible();
    await expectTidyScreen(page);
  });

  test('about', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    await chooseMenu(page, 'about');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const [box] = (await controlBoxes(page, '#about-dialog', VIEWPORT)).values();
    if (!box) throw new Error('The About box has no box.');
    expectNoOverlaps(await controlBoxes(page, '.actions > img, .actions button', box));
    expectNoOverlaps(await controlBoxes(page, '#about-dialog, #grip', VIEWPORT));
    // The credits list scrolls inside the box, and its last credit can be scrolled into view within it.
    const list = page.getByRole('region', { name: 'Library credits' });
    expect(await list.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);
    const last = list.locator('dt').last();
    await last.scrollIntoViewIfNeeded();
    const [listBox, lastBox] = [await list.boundingBox(), await last.boundingBox()];
    if (!listBox || !lastBox) throw new Error('The credits list has no box.');
    expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(listBox.y + listBox.height + 1);
    expect(lastBox.y).toBeGreaterThanOrEqual(listBox.y);
  });
});
