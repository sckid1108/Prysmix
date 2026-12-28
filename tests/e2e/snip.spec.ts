import { expect, type Page, test } from '@playwright/test';
import { clips, pngSize, recordClipboard } from './clipboard';
import { currentTime, fixture, isPaused, openMedia, player, serveFileBytes } from './media-helpers';
import { chooseMenu, finishLoad, installFakeViewers, installTinyMock, openApp } from './tiny-mock';

const HINT = 'Drag to copy a region · Esc to cancel';
const snipButton = (page: Page) => page.locator('#btn-snip');
const overlay = (page: Page) => page.locator('.snip');
const hud = (page: Page) => page.locator('.hud');

interface Box { x: number; y: number; width: number; height: number }

/** Opens a fixture in the real viewers, with the clipboard recorded, and waits until it's shown. */
async function openFixture(page: Page, name: string): Promise<void> {
  await recordClipboard(page);
  await openMedia(page, [fixture(name)]);
  await expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer');
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
}

/** Each PNG's RGBA pixels inside `area` (in the PNGs' own pixels), decoded by the page. */
function pixels(page: Page, pngs: string[], area: Box): Promise<number[][]> {
  return page.evaluate(async ({ list, at }) => Promise.all(list.map(async (png) => {
    const img = new Image();
    img.src = `data:image/png;base64,${png}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2D canvas');
    ctx.drawImage(img, 0, 0);
    return [...ctx.getImageData(at.x, at.y, at.width, at.height).data];
  })), { list: pngs, at: area });
}

/** The mean difference of two pixel lists' colour channels, 0 to 255. */
function meanDiff(a: number[], b: number[]): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < a.length; i += 4) {
    for (let c = 0; c < 3; c += 1) {
      sum += Math.abs((a[i + c] ?? 0) - (b[i + c] ?? 0));
      count += 1;
    }
  }
  return sum / count;
}

/** The screen inside `box`, as base64 PNG. */
async function screen(page: Page, box: Box): Promise<string> {
  return (await page.screenshot({ clip: box })).toString('base64');
}

async function boxOf(page: Page, selector: string): Promise<Box> {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} has no box`);
  return box;
}

test.describe('snipping a region', () => {
  test('a snip of an image sends a PNG of the selected size through the bridge, without the HUD', async ({ page }) => {
    await openFixture(page, 'images/webview/sample.png');
    // Zoomed in, so the picture reaches under the HUD.
    await page.mouse.move(512, 600);
    await page.mouse.wheel(0, -1000);
    await expect.poll(async () => {
      const box = await boxOf(page, '#stage img');
      return box.y + box.height;
    }).toBeGreaterThan(700);
    const picture = await boxOf(page, '#stage img');
    const tools = await boxOf(page, '.hud');
    // A region of the picture with the HUD over part of it.
    const region = {
      x: Math.ceil(Math.max(picture.x, tools.x - 40)),
      y: Math.ceil(Math.max(picture.y, tools.y - 60)),
      width: 0,
      height: 0,
    };
    region.width = Math.floor(Math.min(picture.x + picture.width, tools.x + tools.width + 40)) - region.x;
    region.height = Math.floor(Math.min(picture.y + picture.height, tools.y + tools.height)) - region.y;
    const underHud = { x: Math.ceil(tools.x) - region.x, y: Math.ceil(tools.y) - region.y, width: 0, height: 0 };
    underHud.width = Math.floor(tools.width);
    underHud.height = region.height - underHud.y;
    expect(underHud.height, 'the region reaches under the HUD').toBeGreaterThan(10);

    await snipButton(page).click();
    await expect(page.getByText(HINT)).toBeVisible();
    await expect(hud(page)).toBeHidden();
    await expect(page.locator('#btn-prev')).toBeHidden();
    await drag(page, region, { x: region.x + region.width, y: region.y + region.height });

    await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toBeVisible();
    await expect(overlay(page)).toHaveCount(0);
    await expect(hud(page)).toBeVisible();
    const [png] = await clips(page);
    if (png === undefined) throw new Error('Nothing was copied');
    expect(await clips(page)).toHaveLength(1);
    expect(pngSize(png)).toEqual({ width: region.width, height: region.height });

    // What the screen shows there with the HUD hidden, and with it shown.
    await page.addStyleTag({ content: '.hud { visibility: hidden !important; }' });
    const withoutHud = await screen(page, region);
    await page.addStyleTag({ content: '.hud { visibility: visible !important; }' });
    const withHud = await screen(page, region);
    const [copied = [], bare = [], covered = []] = await pixels(page, [png, withoutHud, withHud], underHud);
    expect(meanDiff(copied, bare), 'the copy matches the picture on screen').toBeLessThan(8);
    expect(meanDiff(copied, covered), 'the HUD is not in the copy').toBeGreaterThan(30);
  });

  test('a snip of a video frame sends a PNG of the selected size, without the HUD', async ({ page }) => {
    await openFixture(page, 'video/sample.mp4');
    // A still frame, and no player controls over it, so the screen can be compared with the copy.
    await player(page).evaluate((el: HTMLVideoElement) => { el.pause(); el.controls = false; });
    const video = await boxOf(page, '#stage video');
    const tools = await boxOf(page, '.hud');
    const region = { x: Math.ceil(tools.x), y: Math.ceil(video.y + video.height - 100), width: Math.floor(tools.width), height: 0 };
    region.height = Math.floor(tools.y + tools.height) - region.y;
    const inVideo = { x: 0, y: 0, width: region.width, height: Math.floor(video.y + video.height) - region.y - 1 };
    const underHud = { x: 0, y: Math.ceil(tools.y) - region.y, width: region.width, height: region.height - (Math.ceil(tools.y) - region.y) };

    await page.keyboard.press('s');
    await expect(page.getByText(HINT)).toBeVisible();
    await drag(page, region, { x: region.x + region.width, y: region.y + region.height });
    await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toBeVisible();

    const [png] = await clips(page);
    if (png === undefined) throw new Error('Nothing was copied');
    expect(pngSize(png)).toEqual({ width: region.width, height: region.height });
    const shot = await screen(page, region);
    const [copiedFrame = [], shownFrame = []] = await pixels(page, [png, shot], inVideo);
    // The compositor and a canvas convert a video's colours a little differently, so the bar is looser than an image's.
    expect(meanDiff(copiedFrame, shownFrame), 'the copy matches the frame on screen').toBeLessThan(20);
    const [copiedHudArea = []] = await pixels(page, [png], underHud);
    expect(Math.max(...copiedHudArea.filter((_, i) => i % 4 === 3)), 'nothing of the HUD is in the copy').toBe(0);
  });

  test('Space during Snip over a video leaves playback alone, and toggles it once Snip is over', async ({ page }) => {
    await openFixture(page, 'video/sample.mp4');
    // Playing, though perhaps muted: the headless WebView may refuse sound without a gesture.
    await expect.poll(() => currentTime(page)).toBeGreaterThan(0.1);
    expect(await isPaused(page)).toBe(false);
    await page.keyboard.press('s');
    await expect(overlay(page)).toBeVisible();
    await page.keyboard.press(' ');
    expect(await isPaused(page), 'Space did not pause the video').toBe(false);
    await page.keyboard.press('Escape');
    await expect(overlay(page)).toHaveCount(0);
    await page.keyboard.press(' ');
    await expect.poll(() => isPaused(page)).toBe(true);
  });

  test('Space during Snip with the video focused does not toggle playback', async ({ page }) => {
    await openFixture(page, 'video/sample.mp4');
    await expect.poll(() => currentTime(page)).toBeGreaterThan(0.1);
    await player(page).focus();
    await page.keyboard.press('s');
    await expect(overlay(page)).toBeVisible();
    await page.keyboard.press(' ');
    expect(await isPaused(page), 'Space paused the focused video').toBe(false);
  });

  test('the resize grip does not take clicks while snipping', async ({ page }) => {
    await openFixture(page, 'images/webview/sample.png');
    await expect(page.locator('#grip')).toHaveCSS('pointer-events', 'auto');
    await snipButton(page).click();
    await expect(overlay(page)).toBeVisible();
    await expect(page.locator('#grip')).toHaveCSS('pointer-events', 'none');
  });

  test.describe('on a high-DPI screen', () => {
    test.use({ deviceScaleFactor: 2 });

    test('the PNG is at screen resolution', async ({ page }) => {
      await openFixture(page, 'images/webview/sample.png');
      const picture = await boxOf(page, '#stage img');
      const from = { x: Math.ceil(picture.x) + 20, y: Math.ceil(picture.y) + 20 };
      await page.keyboard.press('S');
      await drag(page, from, { x: from.x + 100, y: from.y + 60 });
      await expect.poll(async () => (await clips(page)).length).toBe(1);
      const [png = ''] = await clips(page);
      expect(pngSize(png)).toEqual({ width: 200, height: 120 });
    });
  });
});

test.describe('on a document', () => {
  test.use({ deviceScaleFactor: 1 });

  /** Opens a document with the browser's own screenshot as the backend's picture of the page. */
  async function openDocument(page: Page, name: string): Promise<void> {
    await page.exposeFunction('__screenshot', async () => (await page.screenshot()).toString('base64'));
    await serveFileBytes(page);
    await openFixture(page, name);
  }

  for (const [name, inFrame] of [['office/sample.docx', true], ['documents/inspection_register.csv', false]] as const) {
    test(`a snip of ${name} is what the screen shows, without the HUD, chevrons or tools`, async ({ page }) => {
      await openDocument(page, name);
      await expect(snipButton(page)).toHaveAttribute('title', 'Snip a region (S). Select text and press Ctrl+C to copy it');
      if (inFrame) await page.frameLocator('#stage iframe').locator('body').click({ position: { x: 300, y: 60 } });
      const viewport = page.viewportSize() ?? { width: 0, height: 0 };
      await page.keyboard.press('s');
      await expect(overlay(page)).toBeVisible();
      await drag(page, { x: 0, y: 0 }, { x: viewport.width - 1, y: viewport.height - 1 });
      await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toBeVisible();
      await expect(hud(page).last()).toBeVisible();

      const [png = ''] = await clips(page);
      const size = { width: viewport.width - 1, height: viewport.height - 1 };
      expect(pngSize(png)).toEqual(size);
      await page.addStyleTag({ content: '.hud, .chev, .cad-tools, .grip, .snip-hint { visibility: hidden !important; }' });
      const bare = await screen(page, { x: 0, y: 0, ...size });
      // Compared in the page: all of a window's pixels take long to send.
      const differing = await page.evaluate(async (pngs) => {
        const [a, b] = await Promise.all(pngs.map(async (each) => {
          const img = new Image();
          img.src = `data:image/png;base64,${each}`;
          await img.decode();
          const ctx = new OffscreenCanvas(img.naturalWidth, img.naturalHeight).getContext('2d');
          ctx?.drawImage(img, 0, 0);
          return ctx?.getImageData(0, 0, img.naturalWidth, img.naturalHeight).data ?? new Uint8ClampedArray();
        }));
        let count = 0;
        for (let i = 0; i < (a?.length ?? 0); i++) if (Math.abs((a?.[i] ?? 0) - (b?.[i] ?? 0)) > 8) count++;
        return count;
      }, [png, bare]);
      expect(differing).toBe(0);
    });
  }

  test('Esc cancels with the keys in the document\'s frame, which gets them back', async ({ page }) => {
    await openDocument(page, 'office/sample.docx');
    await page.frameLocator('#stage iframe').locator('body').click({ position: { x: 300, y: 60 } });
    await page.keyboard.press('s');
    await expect(overlay(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(overlay(page)).toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('IFRAME');
    expect(await clips(page)).toEqual([]);
  });

  test.describe('on a high-DPI screen', () => {
    test.use({ deviceScaleFactor: 1.5 });
    test('the PNG is at screen resolution', async ({ page }) => {
      await openDocument(page, 'documents/inspection_register.csv');
      await page.keyboard.press('s');
      await drag(page, { x: 200, y: 100 }, { x: 300, y: 160 });
      await expect.poll(async () => (await clips(page)).length).toBe(1);
      expect(pngSize((await clips(page))[0] ?? '')).toEqual({ width: 150, height: 90 });
    });
  });
});

test.describe('cancelling', () => {
  test.beforeEach(async ({ page }) => {
    await openFixture(page, 'images/webview/sample.png');
    await snipButton(page).click();
    await expect(overlay(page)).toBeVisible();
  });

  async function expectCancelled(page: Page): Promise<void> {
    await expect(overlay(page)).toHaveCount(0);
    await expect(hud(page)).toBeVisible();
    await expect(page.getByText('Copied')).toHaveCount(0);
    expect(await clips(page)).toEqual([]);
  }

  test('Esc cancels mid-drag, and a drag after it copies nothing', async ({ page }) => {
    await page.mouse.move(300, 300);
    await page.mouse.down();
    await page.mouse.move(400, 400, { steps: 3 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expectCancelled(page);
    await drag(page, { x: 300, y: 300 }, { x: 500, y: 450 });
    await expectCancelled(page);
  });

  /** Records whether each contextmenu event was stopped, as seen once it has finished its trip. */
  async function watchContextMenus(page: Page): Promise<() => Promise<boolean[]>> {
    await page.evaluate(() => {
      const seen: boolean[] = [];
      Object.assign(window, { __menus: seen });
      document.addEventListener('contextmenu', (e) => { setTimeout(() => { seen.push(e.defaultPrevented); }); });
    });
    return () => page.evaluate(() => (window as unknown as { __menus: boolean[] }).__menus);
  }

  test('a right-click cancels, and the WebView\'s own menu stays shut', async ({ page }) => {
    const menus = await watchContextMenus(page);
    await page.mouse.click(400, 300, { button: 'right' });
    await expectCancelled(page);
    await expect.poll(menus).toEqual([true]);
  });

  test('a right-click during a drag cancels, and letting go of the left button copies nothing', async ({ page }) => {
    const menus = await watchContextMenus(page);
    await page.mouse.move(300, 300);
    await page.mouse.down();
    await page.mouse.move(450, 420, { steps: 3 });
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(460, 430);
    // The left button first, while the right is still down: before the fix, this copied.
    await page.mouse.up();
    await page.mouse.up({ button: 'right' });
    await expectCancelled(page);
    await expect.poll(menus).toEqual([true]);
  });

  test('a drag under 4 x 4 pixels cancels', async ({ page }) => {
    await drag(page, { x: 300, y: 300 }, { x: 303, y: 400 });
    await expectCancelled(page);
  });
});

test.describe('where Snip is disabled', () => {
  async function expectDisabled(page: Page, why: string): Promise<void> {
    await expect(snipButton(page)).toBeDisabled();
    await expect(snipButton(page)).toHaveAttribute('title', why);
    await page.keyboard.press('s');
    await expect(overlay(page)).toHaveCount(0);
  }

  test('on the splash', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    await expectDisabled(page, 'Open a file to snip a region');
  });

  test('while loading, and enabled once the file is shown', async ({ page }) => {
    await installFakeViewers(page);
    await installTinyMock(page, { pickFile: 'C:\\Prints\\slow print.png' });
    await openApp(page);
    await chooseMenu(page, 'file-open');
    await expect(page.locator('#loading')).toBeVisible();
    await expectDisabled(page, 'You can snip once the file has loaded');
    await finishLoad(page, 'slow print.png');
    await expect(snipButton(page)).toBeEnabled();
    await expect(snipButton(page)).toHaveAttribute('title', 'Snip a region (S)');
  });

  test('on the error card', async ({ page }) => {
    await installFakeViewers(page);
    await installTinyMock(page, { launchFiles: ['C:\\Prints\\damaged.png'] });
    await openApp(page);
    await expect(page.locator('#error-card')).toBeVisible();
    await expectDisabled(page, "Nothing to snip: the file couldn't be shown");
  });

  test('on a document where the page has no picture to give: on Linux and macOS', async ({ page }) => {
    await installTinyMock(page, { launchFiles: [fixture('documents/inspection_notes.md')], os: 'linux' });
    await openApp(page);
    await expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer');
    await expectDisabled(page, 'Select text and press Ctrl+C to copy it');
  });

  test('on audio', async ({ page }) => {
    await openFixture(page, 'audio/sample.mp3');
    await expectDisabled(page, 'Nothing to snip: audio has no picture');
  });
});

test.describe('screenshots', () => {
  test('Snip in progress: the viewport dimmed, with the selection and no HUD', async ({ page }) => {
    await openFixture(page, 'images/webview/sample.png');
    expect(page.viewportSize()).toEqual({ width: 1024, height: 768 });
    await snipButton(page).click();
    await expect(page.getByText(HINT)).toBeVisible();
    await page.mouse.move(400, 300);
    await page.mouse.down();
    await page.mouse.move(620, 460, { steps: 5 });
    await expect(page.locator('.snip-selection')).toBeVisible();
    await expect(page).toHaveScreenshot('snip-in-progress.png');
    await page.mouse.up();
  });

  test('the Copied note after a snip', async ({ page }) => {
    // The note times out after 1.5 s: a held clock keeps it up for the screenshot.
    await page.clock.install();
    await openFixture(page, 'images/webview/sample.png');
    await snipButton(page).click();
    await drag(page, { x: 400, y: 300 }, { x: 620, y: 460 });
    await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toBeVisible();
    expect(await clips(page)).toHaveLength(1);
    await expect(page).toHaveScreenshot('snip-copied.png');
  });
});
