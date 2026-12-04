import { expect, type Locator, type Page, test } from '@playwright/test';
import { clips, pngSize, recordClipboard } from './clipboard';
import { countWorkers, fixture, loaded, serveFileBytes, watchOffOrigin, workers } from './media-helpers';
import { expectSteadyHeap, heapReader } from './memory';
import { installTinyMock, openApp, readTinyCalls } from './tiny-mock';

/**
 * How long a PDF may take to show, or to fail with its card. Each test's page fetches pdf.js and starts its
 * worker afresh for the first PDF, which takes far longer when a full run has many browsers at once.
 */
const PDF_LOAD_TIMEOUT_MS = 30_000;

/** Each page's coloured band in multipage.pdf (tests/fixtures/documents/make_pdfs.mjs), as RGB. */
const BANDS: [number, number, number][] = [[217, 51, 51], [51, 153, 77], [51, 102, 217], [242, 191, 26]];

const doc = (name: string): string => fixture(`documents/${name}`);
const column = (page: Page) => page.locator('#stage .pdf-pages');
const pdfPage = (page: Page, n: number) => page.locator(`#stage .pdf-page[data-page="${String(n)}"]`);
const tools = (page: Page) => page.locator('#stage .cad-tools');
const counter = (page: Page) => tools(page).getByRole('group', { name: 'PDF tools' }).locator('output[aria-label="Page"]');
const button = (page: Page, name: string) => tools(page).getByRole('button', { name });
/** The shell's tools along the bottom: Snip, Edit and Support. */
const viewerTools = (page: Page) => page.getByRole('group', { name: 'Viewer tools' });

/** Opens `paths[0]` as a launch file, with `paths` as its folder, serving the real files' bytes. Waits until it has loaded. */
async function open(page: Page, ...paths: string[]): Promise<void> {
  await serveFileBytes(page);
  await installTinyMock(page, { launchFiles: [paths[0] ?? ''], siblings: paths });
  await openApp(page);
  await loaded(page, PDF_LOAD_TIMEOUT_MS);
}

/** Waits until page `n` is drawn: its canvas, and its text layer for selection, each within `timeout` ms (Playwright's default if not given). */
async function drawn(page: Page, n: number, timeout?: number): Promise<void> {
  await expect(pdfPage(page, n).locator('canvas')).toHaveCount(1, { timeout });
  await expect(pdfPage(page, n).locator('.textLayer span').first()).toBeAttached({ timeout });
}

/** The colour of a page's canvas a little below its top edge, in its middle. */
function bandColour(canvas: Locator): Promise<number[]> {
  return canvas.evaluate((el: HTMLCanvasElement) => {
    const ctx = el.getContext('2d');
    if (!ctx) throw new Error('No 2D canvas');
    return [...ctx.getImageData(Math.floor(el.width / 2), 10, 1, 1).data.slice(0, 3)];
  });
}

function expectColour(actual: number[], expected: readonly number[], what: string): void {
  actual.forEach((channel, i) => { expect(Math.abs(channel - (expected[i] ?? 0)), `${what}: ${actual.join(',')}`).toBeLessThan(16); });
}

const scrollTop = (page: Page): Promise<number> => column(page).evaluate((el) => el.scrollTop);
const pageTop = (page: Page, n: number): Promise<number> => pdfPage(page, n).evaluate((el: HTMLElement) => el.offsetTop);
const pageWidth = async (page: Page): Promise<number> => (await pdfPage(page, 1).boundingBox())?.width ?? 0;

test.describe('PDF pages', () => {
  let offsite: string[];
  test.beforeEach(({ page }) => { offsite = watchOffOrigin(page); });
  // pdf.js's worker, fonts and character maps are bundled: nothing is ever fetched from beyond the app.
  test.afterEach(() => { expect(offsite).toEqual([]); });

  test('the multi-page fixture opens fitted to the width at its first page, and shows each page as it scrolls', async ({ page }) => {
    await open(page, doc('multipage.pdf'));
    await expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer');
    await expect(page).toHaveTitle('Prysmix — multipage.pdf');
    await expect(pdfPage(page, 4)).toBeAttached();
    await expect(page.locator('#stage .pdf-page')).toHaveCount(4);
    await expect(counter(page)).toHaveText('1 / 4');
    expect(await scrollTop(page)).toBe(0);
    // Fitted: the page spans the column, less its 20 px margin each side.
    const area = await column(page).evaluate((el) => el.clientWidth);
    expect(Math.abs(await pageWidth(page) - (area - 40))).toBeLessThan(2);

    for (const [i, band] of BANDS.entries()) {
      const n = i + 1;
      await column(page).evaluate((el, top) => { el.scrollTop = top; }, await pageTop(page, n));
      await expect(counter(page)).toHaveText(`${String(n)} / 4`);
      await drawn(page, n);
      expectColour(await bandColour(pdfPage(page, n).locator('canvas')), band, `page ${String(n)}'s band`);
      await expect(pdfPage(page, n).locator('.textLayer')).toContainText(`Page ${String(n)} of 4`);
    }
  });

  test('the link fixture shows its page, its note and its filled-in field, none of which can be edited', async ({ page }) => {
    await open(page, doc('links.pdf'));
    await expect(counter(page)).toHaveText('1 / 1');
    await drawn(page, 1);
    await expect(pdfPage(page, 1).locator('.textLayer')).toContainText('Links and annotations');
    // The web link, and the link within the PDF.
    await expect(pdfPage(page, 1).locator('.annotationLayer .linkAnnotation a')).toHaveCount(2);
    // Forms are drawn on the canvas: there is nothing to type into.
    await expect(page.locator('#stage input, #stage textarea, #stage [contenteditable="true"]')).toHaveCount(0);
  });

  test('a wheel scroll moves the counter on', async ({ page }) => {
    await open(page, doc('multipage.pdf'));
    const box = await column(page).boundingBox();
    if (!box) throw new Error('The column has no box.');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const third = await pageTop(page, 3);
    await page.mouse.wheel(0, third);
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(third - 300);
    await expect(counter(page)).toHaveText('3 / 4');
  });

  test('the toolbar zooms in and out, and Fit fits the page width again', async ({ page }) => {
    await open(page, doc('multipage.pdf'));
    const fitted = await pageWidth(page);
    await button(page, 'Zoom in').click();
    await expect.poll(() => pageWidth(page)).toBeGreaterThan(fitted * 1.02);
    const zoomed = await pageWidth(page);
    await button(page, 'Zoom out').click();
    await button(page, 'Zoom out').click();
    await expect.poll(() => pageWidth(page)).toBeLessThan(zoomed);
    await expect.poll(() => pageWidth(page)).toBeLessThan(fitted);
    await button(page, 'Fit').click();
    await expect.poll(() => pageWidth(page)).toBeCloseTo(fitted, 0);
    await expect(button(page, 'Fit')).toHaveAttribute('title', 'Fit page width (F)');
    // The zoomed page is drawn afresh at its new size, not stretched.
    await drawn(page, 1);
    const canvas = await pdfPage(page, 1).locator('canvas').evaluate((el: HTMLCanvasElement) => el.width);
    expect(Math.abs(canvas - fitted)).toBeLessThan(2);
  });

  test('Ctrl + wheel zooms the pages, not the whole app, and F fits them again', async ({ page }) => {
    await open(page, doc('multipage.pdf'));
    const fitted = await pageWidth(page);
    const hud = await viewerTools(page).boundingBox();
    const box = await column(page).boundingBox();
    if (!box) throw new Error('The column has no box.');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -200);
    await page.keyboard.up('Control');
    await expect.poll(() => pageWidth(page)).toBeGreaterThan(fitted * 1.2);
    // The app around the pages stays its size.
    expect(await viewerTools(page).boundingBox()).toEqual(hud);
    expect(await page.evaluate(() => window.visualViewport?.scale)).toBe(1);
    await page.keyboard.press('f');
    await expect.poll(() => pageWidth(page)).toBeCloseTo(fitted, 0);
  });

  test('PageDown and PageUp go a page on and back, and Home and End to the first and last, with no click first', async ({ page }) => {
    await open(page, doc('multipage.pdf'));
    await page.keyboard.press('PageDown');
    await expect(counter(page)).toHaveText('2 / 4');
    expect(await scrollTop(page)).toBe(await pageTop(page, 2));
    await page.keyboard.press('PageDown');
    await expect(counter(page)).toHaveText('3 / 4');
    expect(await scrollTop(page)).toBe(await pageTop(page, 3));
    await page.keyboard.press('PageUp');
    await expect(counter(page)).toHaveText('2 / 4');
    expect(await scrollTop(page)).toBe(await pageTop(page, 2));
    await page.keyboard.press('End');
    await expect(counter(page)).toHaveText('4 / 4');
    expect(await scrollTop(page)).toBe(await pageTop(page, 4));
    await page.keyboard.press('Home');
    await expect(counter(page)).toHaveText('1 / 4');
    expect(await scrollTop(page)).toBe(0);
  });

  test('the arrows still step to the next file', async ({ page }) => {
    await open(page, doc('multipage.pdf'), doc('links.pdf'));
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle('Prysmix — links.pdf');
    await expect(counter(page)).toHaveText('1 / 1');
    // One viewer at a time: the old pages and toolbar are gone.
    await expect(column(page)).toHaveCount(1);
    await expect(tools(page)).toHaveCount(1);
  });

  test('the text can be selected, and Ctrl+C copies it', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page, doc('multipage.pdf'));
    await drawn(page, 1);
    const line = pdfPage(page, 1).locator('.textLayer span', { hasText: 'Prysmix PDF fixture, page 1.' });
    const box = await line.boundingBox();
    if (!box) throw new Error('The line has no box.');
    // Drag across the line, as a user selects.
    await page.mouse.move(box.x + 1, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    await page.keyboard.press('Control+C');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('Prysmix PDF fixture, page 1');
    expect(copied).not.toContain('Page 1 of 4');
  });

  test('a web link opens in the default browser on a click, and only then', async ({ page }) => {
    await open(page, doc('links.pdf'));
    await drawn(page, 1);
    const link = pdfPage(page, 1).locator('.annotationLayer .linkAnnotation a[href="https://example.com/"]');
    await link.hover();
    expect((await readTinyCalls(page)).opened).toEqual([]);
    const url = page.url();
    await link.click();
    await expect.poll(async () => (await readTinyCalls(page)).opened).toEqual(['https://example.com/']);
    // The page itself goes nowhere.
    expect(page.url()).toBe(url);
  });

  test('a middle click opens no link, neither the web link nor the one within the PDF, and the one within does nothing', async ({ page, context }) => {
    await open(page, doc('links.pdf'));
    await drawn(page, 1);
    const links = pdfPage(page, 1).locator('.annotationLayer .linkAnnotation a');
    await expect(links).toHaveCount(2);
    const url = page.url();
    for (const link of await links.all()) {
      await link.click({ button: 'middle' });
      // Turned down: the WebView opens no window of its own for it.
      const opened = await link.evaluate((el) => el.dispatchEvent(new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true })));
      expect(opened, await link.evaluate((el) => el.outerHTML)).toBe(false);
    }
    // The link within the PDF opens nothing on a click either.
    await links.and(page.locator(':not([href="https://example.com/"])')).click();
    expect((await readTinyCalls(page)).opened).toEqual([]);
    expect(page.url()).toBe(url);
    expect(context.pages()).toEqual([page]);
  });

  test('standard fonts a PDF doesn\'t embed are read from the app\'s own bundle, and drawn', async ({ page }) => {
    const served = servedFiles(page);
    await open(page, doc('fonts.pdf'));
    await drawn(page, 1);
    const text = pdfPage(page, 1).locator('.textLayer');
    for (const line of ['Helvetica, not embedded', 'Times Roman, not embedded']) await expect(text).toContainText(line);
    // pdf.js lays a fixed-width font's words out one by one.
    await expect(text).toContainText(/Courier,\s*not\s*embedded/);
    // Helvetica, Times-Roman and Courier, as pdf.js names its copies of them (make_pdfs.mjs has the lines, 80 pt apart).
    for (const file of [/\/LiberationSans-Regular[^/]*\.ttf$/, /\/FoxitSerif[^/]*\.pfb$/, /\/FoxitFixed[^/]*\.pfb$/]) {
      await expect.poll(() => served.find((u) => file.test(u)), String(file)).toBeTruthy();
    }
    for (const [i, baseline] of [680, 600, 520].entries()) {
      expect(await ink(pdfPage(page, 1).locator('canvas'), baseline), `line ${String(i + 1)}`).toBeGreaterThan(100);
    }
  });

  test('Japanese text is read through a CMap from the app\'s own bundle, and drawn', async ({ page }) => {
    const served = servedFiles(page);
    await open(page, doc('cjk.pdf'));
    await drawn(page, 1);
    await expect(pdfPage(page, 1).locator('.textLayer')).toContainText('日本語のテキスト');
    await expect.poll(() => served.find((u) => /\/UniJIS-UCS2-H[^/]*\.bcmap$/.test(u))).toBeTruthy();
    expect(await ink(pdfPage(page, 1).locator('canvas'), 680)).toBeGreaterThan(100);
  });
});

/**
 * The paths of the files the page fetches from the app's own server and gets, as they come. Only fetches count:
 * the dev server also loads each bundled file's `?url` import as a script, whether pdf.js asks for it or not.
 */
function servedFiles(page: Page): string[] {
  const served: string[] = [];
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (response.request().resourceType() === 'fetch' && url.hostname === 'localhost' && response.status() === 200) served.push(url.pathname);
  });
  return served;
}

/**
 * How many dark pixels a page's canvas has in the 36 pt line of text whose baseline is `baseline` points up a
 * Letter page (792 pt tall): from its baseline to 30 pt above it, across from the 72 pt margin.
 */
function ink(canvas: Locator, baseline: number): Promise<number> {
  return canvas.evaluate((el: HTMLCanvasElement, from: number) => {
    const ctx = el.getContext('2d');
    if (!ctx) throw new Error('No 2D canvas');
    const scale = el.height / 792;
    const top = Math.round((792 - from - 30) * scale);
    const { data } = ctx.getImageData(Math.round(72 * scale), top, Math.round(468 * scale), Math.round(30 * scale));
    let dark = 0;
    for (let i = 0; i < data.length; i += 4) if ((data[i] ?? 255) < 128 && (data[i + 3] ?? 0) > 128) dark++;
    return dark;
  }, baseline);
}

test.describe('PDF cards', () => {
  test('a password-protected PDF gets the password card', async ({ page }) => {
    await open(page, doc('password.pdf'));
    await expect(page.locator('#error-card .eyebrow')).toHaveText('password.pdf');
    await expect(page.locator('#error-card p')).toHaveText("This PDF is password-protected, and Prysmix doesn't open protected files.");
    await expect(column(page)).toHaveCount(0);
    await expect(tools(page)).toHaveCount(0);
  });

  test('a damaged PDF gets the damaged card', async ({ page }) => {
    await open(page, doc('damaged.pdf'));
    await expect(page.locator('#error-card .eyebrow')).toHaveText('damaged.pdf');
    await expect(page.locator('#error-card p')).toHaveText("This file looks damaged, or it's in a version of the format Prysmix can't read.");
    await expect(column(page)).toHaveCount(0);
  });
});

test.describe('snipping a PDF page', () => {
  test('Snip copies the selected part of a page as a PNG, with the toolbar hidden while it\'s drawn', async ({ page }) => {
    await recordClipboard(page);
    await open(page, doc('multipage.pdf'));
    await drawn(page, 1);
    await expect(page.locator('#btn-snip')).toBeEnabled();
    const sheet = await pdfPage(page, 1).boundingBox();
    if (!sheet) throw new Error('Page 1 has no box.');
    await page.keyboard.press('s');
    await expect(page.locator('.snip')).toBeVisible();
    await expect(tools(page)).toBeHidden();
    // A region of page 1's red band.
    const from = { x: Math.round(sheet.x + 40), y: Math.round(sheet.y + 20) };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 200, from.y + 100, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => (await clips(page)).length).toBe(1);
    const [png = ''] = await clips(page);
    expect(pngSize(png)).toEqual({ width: 200, height: 100 });
    const middle = await page.evaluate(async (data) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No 2D canvas');
      ctx.drawImage(img, 0, 0);
      return [...ctx.getImageData(100, 50, 1, 1).data.slice(0, 3)];
    }, png);
    expectColour(middle, BANDS[0] ?? [], 'the snip');
    await expect(tools(page)).toBeVisible();
  });
});

test.describe('PDF layout', () => {
  for (const [width, height] of [[1024, 768], [640, 480]] as const) {
    test(`holds at ${String(width)}x${String(height)}: the toolbar on one row top right, clear of the pages, the chevrons and the tools`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, doc('multipage.pdf'));
      await drawn(page, 1);
      const [bar, area, prev, next, hud] = await Promise.all(
        [tools(page), column(page), page.locator('#btn-prev'), page.locator('#btn-next'), viewerTools(page)].map((l) => l.boundingBox())
      );
      if (!bar || !area || !prev || !next || !hud) throw new Error('A box is missing.');
      expect(bar.x + bar.width).toBeLessThanOrEqual(width - 19);
      expect(bar.y).toBeGreaterThanOrEqual(19);
      expect(bar.y + bar.height).toBeLessThanOrEqual(area.y);
      expect(area.x).toBeGreaterThanOrEqual(prev.x + prev.width);
      expect(area.x + area.width).toBeLessThanOrEqual(next.x);
      expect(area.y + area.height).toBeLessThanOrEqual(hud.y);
      // The counter, zoom out, zoom in and Fit, side by side on one row, left to right.
      const parts = await tools(page).locator('output, button').evaluateAll((els) => els.map((el) => {
        const r = el.getBoundingClientRect();
        return { middle: r.top + r.height / 2, left: r.left, right: r.right };
      }));
      expect(parts).toHaveLength(4);
      const middles = parts.map((p) => p.middle);
      expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(2);
      for (let i = 1; i < parts.length; i++) expect(parts[i]?.left ?? 0).toBeGreaterThanOrEqual(parts[i - 1]?.right ?? Infinity);
      // A page fitted to the width has nothing to scroll sideways.
      const scroll = await column(page).evaluate((el) => ({ w: el.scrollWidth, c: el.clientWidth }));
      expect(scroll.w).toBeLessThanOrEqual(scroll.c);
    });

    test(`looks as designed at ${String(width)}x${String(height)}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, doc('multipage.pdf'));
      await drawn(page, 1);
      // Away from the controls, so nothing is hovered.
      await page.mouse.move(width / 2, height / 3);
      await expect(page).toHaveScreenshot(`pdf-${String(width)}x${String(height)}.png`);
    });
  }
});

test('memory stays steady over 40 PDFs, with every document\'s worker ended', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium reports the JS heap.');
  test.setTimeout(300_000);
  const names = ['multipage.pdf', 'links.pdf', 'password.pdf', 'multipage.pdf', 'damaged.pdf'];
  const paths = Array.from({ length: 40 }, (_, i) => `C:\\Memory\\${String(i + 1).padStart(3, '0')}-${names[i % names.length] ?? ''}`);
  await serveFileBytes(page, (path) => doc(path.slice(path.indexOf('-') + 1)));
  await countWorkers(page);
  await installTinyMock(page, { launchFiles: [paths[0] ?? ''], siblings: paths });
  await openApp(page);
  const heap = await heapReader(page);
  const measure = async (): Promise<{ heap: number; workers: number; canvases: number }> => {
    const used = await heap();
    const canvases = await page.locator('#stage canvas').count();
    return { heap: used, workers: (await workers(page)).alive, canvases };
  };

  // The 11th and the 36th are both multipage.pdf, so the two readings hold like for like.
  const nothing = { heap: 0, workers: 0, canvases: 0 };
  let atEleventh = nothing;
  let atLast = nothing;
  for (const [i, path] of paths.entries()) {
    if (i > 0) await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle(`Prysmix — ${path.slice(path.lastIndexOf('\\') + 1)}`);
    await loaded(page, PDF_LOAD_TIMEOUT_MS);
    if (/password|damaged/.test(path)) {
      await expect(page.locator('#error-card p'), path).toBeVisible();
    } else {
      await drawn(page, 1, PDF_LOAD_TIMEOUT_MS);
      await expect(column(page)).toHaveCount(1);
    }
    if (i === 10) atEleventh = await measure();
    if (i === 35) atLast = await measure();
  }
  test.info().annotations.push({ type: 'Memory', description: `after the 11th: ${JSON.stringify(atEleventh)}, after the 36th: ${JSON.stringify(atLast)}` });
  expectSteadyHeap(atEleventh.heap, atLast.heap, 'JS heap from the 11th to the 36th');
  // Only the shown document's pdf.js worker runs: each one before it was ended.
  expect(atLast.workers, 'pdf.js workers').toBe(1);
  expect(atLast.canvases, 'page canvases').toBeLessThanOrEqual(atEleventh.canvases);
});
