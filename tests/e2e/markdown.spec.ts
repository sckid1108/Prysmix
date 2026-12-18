import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { MAX_TEXT_BYTES } from '../../src/shared/text';
import { fixture, loaded, serveFileBytes, watchOffOrigin } from './media-helpers';
import { expectSteadyHeap, heapReader, MEMORY_LOAD_TIMEOUT_MS } from './memory';
import { installTinyMock, openApp, readTinyCalls } from './tiny-mock';

const COPY_HINT = 'Select text and press Ctrl+C to copy it';
const NOTES = fixture('documents/inspection_notes.md');
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="#00685f"/></svg>';

const paper = (page: Page) => page.locator('#stage .paper');
const region = (page: Page) => page.locator('#stage .document');
const viewing = (page: Page) => expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer');
/** The files the page asked the backend for: the document itself, and the files it refers to (each looked for, then read). */
const readFiles = async (page: Page): Promise<string[]> =>
  [...new Set((await readTinyCalls(page)).backend
    .flatMap((c) => /^(readFileBytes|siblingSize|readSiblingBytes) (.*)$/s.exec(c)?.[2] ?? []))];

/** Opens `path` as a launch file, serving the bytes of the real file. */
async function open(page: Page, path: string, sizes?: Record<string, number>): Promise<void> {
  await serveFileBytes(page);
  await installTinyMock(page, { launchFiles: [path], siblings: [path], sizes });
  await openApp(page);
}

/** Runs `use` with a temporary folder holding the files (names may have folders), which is removed afterwards. */
async function withFiles(files: Record<string, string | Buffer>, use: (path: (name: string) => string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'prysmix-markdown-'));
  try {
    for (const [name, content] of Object.entries(files)) {
      await mkdir(join(dir, name, '..'), { recursive: true });
      await writeFile(join(dir, name), content);
    }
    await use((name) => join(dir, name));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test.describe('Markdown', () => {
  test('renders headings, a list, a table and the text, as the design shows', async ({ page }) => {
    await open(page, NOTES);
    await viewing(page);
    await expect(paper(page).locator('h1')).toHaveText('Inspection notes');
    await expect(paper(page).locator('h2')).toHaveText('Surface inspection');
    await expect(paper(page).locator('li')).toHaveText(['Inspect the rim for burrs.', 'Wipe the seating face with a clean cloth.']);
    await expect(paper(page).locator('th')).toHaveText(['Part', 'Result']);
    await expect(paper(page).locator('td')).toHaveText(['BC-104', 'Passed']);
    // Rendered only: none of the file's own markup characters are shown.
    await expect(paper(page)).not.toContainText('# Inspection');
    await expect(paper(page)).not.toContainText('![');
    await expect(page.locator('#stage .document')).toHaveAttribute('aria-label', 'Document');
    await expect(paper(page)).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(page).toHaveTitle('Prysmix — inspection_notes.md');
  });

  test('shows the picture in its own folder, and a placeholder for the web picture and the one outside the folder', async ({ page }) => {
    const offsite = watchOffOrigin(page);
    await open(page, NOTES);
    await viewing(page);
    // The file has three pictures: one is shown, and the other two are placeholders in place of their img elements.
    const pictures = paper(page).locator('img');
    await expect(pictures).toHaveCount(1);
    await expect(pictures).toHaveAttribute('alt', 'Bearing cover');
    await expect(pictures).toHaveAttribute('src', /^blob:/);
    await expect.poll(() => pictures.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(320);
    const skipped = paper(page).locator('figure.skipped');
    await expect(skipped).toHaveCount(2);
    await expect(skipped.nth(0).locator('strong')).toHaveText('Seating face detail');
    await expect(skipped.nth(0).locator('small')).toHaveText('Web picture skipped');
    await expect(skipped.nth(1).locator('strong')).toHaveText('Outside the folder');
    await expect(skipped.nth(1).locator('small')).toHaveText('Picture skipped');
    // The skipped ones are not images any more: nothing is left to load.
    expect(await paper(page).evaluate((el) => el.querySelectorAll('figure.skipped img').length)).toBe(0);
    // The design's dashed placeholder.
    await expect(skipped.first()).toHaveCSS('border-top-style', 'dashed');
    // The file and its one picture were read, and the picture outside the folder, which exists, was not.
    expect(await readFiles(page)).toEqual([NOTES, join(NOTES, '..', 'pictures', 'bearing-cover.svg')]);
    expect(offsite).toEqual([]);
  });

  test('turns every picture a document refers to away from the web and the rest of the disk into a placeholder, with no request off the app', async ({ page }) => {
    const refs = [
      'https://example.invalid/a.png', 'http://example.invalid/b.png', '//example.invalid/c.png', '../outside.png',
      '..\\outside.png', 'sub/../../outside.png', '/etc/passwd.png', 'C:\\Secret\\d.png', 'file:///C:/Secret/e.png', '%2e%2e/f.png',
      'missing.png',
    ];
    const markdown = [
      ...refs.map((ref, i) => `![ref ${String(i)}](<${ref}>)`),
      // Pictures written as HTML take the same road, whatever their handlers say.
      `<img src="https://example.invalid/x.png" alt="html web" onerror="window.__pwned = 1" onload="window.__pwned = 1">`,
      `<img src="https://example.invalid/s.png" srcset="https://example.invalid/s2.png 2x" alt="html srcset">`,
      `<picture><source srcset="https://example.invalid/p.png"><img src="https://example.invalid/q.png" alt="html picture"></picture>`,
      '![inside](ok.svg)',
    ].join('\n\n');
    await withFiles({ 'doc.md': markdown, 'ok.svg': SVG }, async (path) => {
      const offsite = watchOffOrigin(page);
      await open(page, path('doc.md'));
      await viewing(page);
      await expect(paper(page).locator('figure.skipped')).toHaveCount(refs.length + 3);
      await expect(paper(page).locator('img')).toHaveCount(1);
      await expect(paper(page).locator('img')).toHaveAttribute('alt', 'inside');
      await expect.poll(() => paper(page).locator('img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(40);
      expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
      // Only the document, the one picture that is shown and the file `missing.png` (which is in the folder, but isn't there) were asked for.
      expect((await readFiles(page)).sort()).toEqual([path('doc.md'), path('missing.png'), path('ok.svg')].sort());
      expect(offsite).toEqual([]);
    });
  });

  test('picture type and folder rules: a picture below the folder shows, a non-picture file does not', async ({ page }) => {
    await withFiles({
      'doc.md': '![deep](img/a/b.svg)\n\n![escaped](img/a%20b.svg)\n\n![text](notes.txt)\n\n![data](data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMCIgaGVpZ2h0PSIxMCI+PC9zdmc+)',
      'img/a/b.svg': SVG,
      'img/a b.svg': SVG,
      'notes.txt': 'not a picture',
    }, async (path) => {
      const offsite = watchOffOrigin(page);
      await open(page, path('doc.md'));
      await viewing(page);
      await expect(paper(page).locator('img')).toHaveCount(3);
      await expect(paper(page).locator('figure.skipped strong')).toHaveText(['text']);
      await expect(paper(page).locator('img').nth(2)).toHaveAttribute('src', /^data:image\/svg\+xml/);
      expect(await readFiles(page)).toEqual([path('doc.md'), path('img/a/b.svg'), path('img/a b.svg')]);
      expect(offsite).toEqual([]);
    });
  });

  test('cleans the document: no scripts, handlers, javascript: links, frames, objects, forms or styles survive, and nothing runs', async ({ page }) => {
    const hostile = [
      '# Title', '',
      '<script>window.__pwned = 1</script>', '',
      '<p onclick="window.__pwned = 1" onmouseover="window.__pwned = 1">Hover and click me</p>', '',
      '[bad link](javascript:window.__pwned=1) <a href="JaVaScRiPt:window.__pwned=1">bad html link</a>', '',
      '<iframe src="https://example.invalid/frame"></iframe>', '',
      '<object data="https://example.invalid/x.swf"></object><embed src="https://example.invalid/x.swf">', '',
      '<form action="https://example.invalid/post" method="post"><input name="a"><button>Send</button></form>', '',
      '<style>body { background: url(https://example.invalid/bg.png) }</style>', '',
      '<div style="background: url(https://example.invalid/bg2.png)">styled</div>', '',
      '<video src="https://example.invalid/v.mp4" autoplay></video><audio src="https://example.invalid/a.mp3" autoplay></audio>', '',
      '<svg onload="window.__pwned = 1"><image href="https://example.invalid/i.png"/></svg>', '',
      '<meta http-equiv="refresh" content="0;url=https://example.invalid/"><link rel="stylesheet" href="https://example.invalid/s.css">', '',
      'The end.',
    ].join('\n');
    await withFiles({ 'hostile.md': hostile }, async (path) => {
      const offsite = watchOffOrigin(page);
      await open(page, path('hostile.md'));
      await viewing(page);
      await expect(paper(page).locator('h1')).toHaveText('Title');
      await expect(paper(page)).toContainText('The end.');
      expect(await paper(page).evaluate((el) => el.querySelectorAll('script, iframe, frame, object, embed, form, input, button, style, video, audio, svg, link, meta').length)).toBe(0);
      // No handler or style attribute, and no javascript: URL, anywhere in what is shown.
      expect(await paper(page).evaluate((el) => [...el.querySelectorAll('*')].flatMap((e) => e.getAttributeNames()).filter((n) => n.startsWith('on') || n === 'style'))).toEqual([]);
      expect(await paper(page).evaluate((el) => [...el.querySelectorAll('[href]')].map((a) => a.getAttribute('href')))).toEqual([]);
      await paper(page).getByText('Hover and click me').click();
      expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
      expect(offsite).toEqual([]);
      // The page itself is not touched: the same shell, with no frame or script added.
      expect(await page.evaluate(() => document.querySelectorAll('iframe, form').length)).toBe(0);
    });
  });

  test('a link to a web page opens in the default browser on click, and any other link does nothing', async ({ page }) => {
    await open(page, NOTES);
    await viewing(page);
    const url = page.url();
    await paper(page).getByRole('link', { name: 'inspection checklist' }).click();
    expect((await readTinyCalls(page)).opened).toEqual(['https://example.com/checklist']);
    expect(page.url()).toBe(url);
    // A relative link has no address left to follow: clicking it opens nothing and goes nowhere.
    await paper(page).getByText('the other notes').click();
    expect((await readTinyCalls(page)).opened).toEqual(['https://example.com/checklist']);
    expect(page.url()).toBe(url);
    await expect(paper(page).locator('a')).toHaveCount(2);
    await expect(paper(page).locator('a[href]')).toHaveCount(1);
    await expect(paper(page).locator('a[href]')).toHaveAttribute('rel', 'noopener noreferrer');
  });

  test('other schemes, anchors and a middle click open nothing', async ({ page }) => {
    const markdown = [
      '[mail](mailto:a@example.com) [tel](tel:123) [file](file:///C:/Secret/x.txt) [ftp](ftp://example.invalid/x) [top](#top) [web](http://example.com/a)',
      '', '<a href="https://example.com/b" target="_blank">targeted</a>',
    ].join('\n');
    await withFiles({ 'links.md': markdown }, async (path) => {
      await open(page, path('links.md'));
      await viewing(page);
      for (const name of ['mail', 'tel', 'file', 'ftp', 'top']) await paper(page).getByText(name, { exact: true }).click();
      expect((await readTinyCalls(page)).opened).toEqual([]);
      await expect(paper(page).locator('a[href]')).toHaveCount(2);
      await paper(page).getByText('web', { exact: true }).click({ button: 'middle' });
      expect((await readTinyCalls(page)).opened).toEqual([]);
      await paper(page).getByText('web', { exact: true }).click();
      await paper(page).getByText('targeted').click();
      expect((await readTinyCalls(page)).opened).toEqual(['http://example.com/a', 'https://example.com/b']);
      expect(page.context().pages()).toHaveLength(1);
    });
  });

  test('a link reached with the keyboard opens in the browser on Enter', async ({ page }) => {
    await open(page, NOTES);
    await viewing(page);
    await paper(page).getByRole('link', { name: 'inspection checklist' }).focus();
    await page.keyboard.press('Enter');
    expect((await readTinyCalls(page)).opened).toEqual(['https://example.com/checklist']);
  });

  test('markup written inside a code block stays text', async ({ page }) => {
    await withFiles({ 'code.md': 'Use `<script>alert(1)</script>` or\n\n```html\n<img src="https://example.invalid/x.png" onerror="alert(1)">\n```\n' }, async (path) => {
      const offsite = watchOffOrigin(page);
      await open(page, path('code.md'));
      await viewing(page);
      await expect(paper(page).locator('p code')).toHaveText('<script>alert(1)</script>');
      await expect(paper(page).locator('pre code')).toHaveText('<img src="https://example.invalid/x.png" onerror="alert(1)">');
      await expect(paper(page).locator('img')).toHaveCount(0);
      expect(offsite).toEqual([]);
    });
  });

  test('an empty file shows an empty sheet, not an error', async ({ page }) => {
    await withFiles({ 'empty.md': '' }, async (path) => {
      await open(page, path('empty.md'));
      await viewing(page);
      await expect(paper(page)).toBeVisible();
      await expect(paper(page).locator('*')).toHaveCount(0);
    });
  });

  test('a binary file gets the damaged card', async ({ page }) => {
    await withFiles({ 'bad.md': Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x08, 0x00]) }, async (path) => {
      await open(page, path('bad.md'));
      await expect(page.locator('#error-card p')).toHaveText("This file looks damaged, or it's in a version of the format Prysmix can't read.");
      await expect(page.locator('#stage .paper')).toHaveCount(0);
    });
  });

  test('a file over 50 MB gets the too-large card, and its bytes are never read', async ({ page }) => {
    const big = 'C:\\Notes\\huge.md';
    await open(page, big, { [big]: MAX_TEXT_BYTES + 1 });
    await expect(page.locator('#error-card p')).toHaveText('This file is too large for Prysmix to show.');
    await expect(page.locator('#error-card .eyebrow')).toHaveText('huge.md');
    expect(await readFiles(page)).toEqual([]);
  });
});

test.describe('reading', () => {
  test('Snip is disabled, with the tooltip that says to select and copy', async ({ page }) => {
    await open(page, NOTES);
    await viewing(page);
    const snip = page.locator('#btn-snip');
    await expect(snip).toBeDisabled();
    await expect(snip).toHaveAttribute('title', COPY_HINT);
    await page.keyboard.press('s');
    await expect(page.locator('.snip')).toHaveCount(0);
  });

  test('text can be selected, and Ctrl+C copies it', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page, NOTES);
    await viewing(page);
    await paper(page).locator('h1').click({ clickCount: 3 });
    await page.keyboard.press('Control+C');
    expect((await page.evaluate(() => navigator.clipboard.readText())).trim()).toBe('Inspection notes');
  });

  test('PageDown and PageUp scroll the sheet with no click first', async ({ page }) => {
    await withFiles({ 'long.md': Array.from({ length: 120 }, (_, i) => `Paragraph ${String(i + 1)}.`).join('\n\n') }, async (path) => {
      await open(page, path('long.md'));
      await viewing(page);
      await expect(region(page)).toBeFocused();
      const top = (): Promise<number> => region(page).evaluate((el) => el.scrollTop);
      expect(await top()).toBe(0);
      await page.keyboard.press('PageDown');
      await expect.poll(top).toBeGreaterThan(100);
      const afterOne = await top();
      await page.keyboard.press('PageDown');
      await expect.poll(top).toBeGreaterThan(afterOne);
      await page.keyboard.press('PageUp');
      await page.keyboard.press('PageUp');
      await expect.poll(top).toBe(0);
    });
  });

  test('the arrows still step through the folder, one document at a time', async ({ page }) => {
    await serveFileBytes(page);
    await installTinyMock(page, { launchFiles: [NOTES], siblings: [NOTES, fixture('documents/inspection_register.csv')] });
    await openApp(page);
    await viewing(page);
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle('Prysmix — inspection_register.csv');
    await expect(paper(page)).toHaveCount(0);
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveTitle('Prysmix — inspection_notes.md');
    await expect(paper(page)).toHaveCount(1);
    await expect(region(page)).toHaveCount(1);
  });
});

test.describe('layout', () => {
  for (const [width, height] of [[1024, 768], [640, 480]] as const) {
    test(`holds at ${String(width)}x${String(height)}: the sheet clear of the chevrons and the tools, and looks as designed`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, NOTES);
      await viewing(page);
      await expect.poll(() => paper(page).locator('img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(320);
      const [area, prev, next, tools] = await Promise.all(
        [region(page), page.locator('#btn-prev'), page.locator('#btn-next'), page.locator('.hud')].map((l) => l.boundingBox())
      );
      if (!area || !prev || !next || !tools) throw new Error('A box is missing.');
      expect(area.x).toBeGreaterThanOrEqual(prev.x + prev.width);
      expect(area.x + area.width).toBeLessThanOrEqual(next.x);
      expect(area.y + area.height).toBeLessThanOrEqual(tools.y);
      // The picture never spills out of the sheet.
      const [sheet, picture] = await Promise.all([paper(page).boundingBox(), paper(page).locator('img').boundingBox()]);
      if (!sheet || !picture) throw new Error('A box is missing.');
      expect(picture.x + picture.width).toBeLessThanOrEqual(sheet.x + sheet.width);
      // Away from the controls, so nothing is hovered.
      await page.mouse.move(width / 2, height - 4);
      await expect(page).toHaveScreenshot(`markdown-${String(width)}x${String(height)}.png`);
    });
  }

  test('a wide table and a long unbroken line stay inside the sheet', async ({ page }) => {
    const wide = `| ${Array.from({ length: 12 }, (_, c) => `Column number ${String(c + 1)}`).join(' | ')} |\n| ${Array.from({ length: 12 }, () => '---').join(' | ')} |\n`;
    await withFiles({ 'wide.md': `${wide}\n\n${'x'.repeat(400)}\n` }, async (path) => {
      await page.setViewportSize({ width: 640, height: 480 });
      await open(page, path('wide.md'));
      await viewing(page);
      // The unbroken line wraps rather than widening the sheet.
      expect(await paper(page).locator('p').evaluate((p) => p.scrollWidth <= p.clientWidth)).toBe(true);
      // The twelve columns don't fit, so the table scrolls inside the sheet instead of running past its edge.
      const table = paper(page).locator('table');
      const edges = await table.evaluate((el) => ({
        table: el.getBoundingClientRect().right,
        sheet: (el.closest('.paper') as HTMLElement).getBoundingClientRect().right,
        overflows: el.scrollWidth > el.clientWidth,
      }));
      expect(edges.overflows).toBe(true);
      expect(edges.table).toBeLessThanOrEqual(edges.sheet);
    });
  });
});

test('memory stays steady over 100 Markdown files, each with a picture', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium reports the JS heap.');
  test.setTimeout(240_000);
  const paths = Array.from({ length: 100 }, (_, i) => `C:\\Memory\\${String(i + 1).padStart(3, '0')}-inspection_notes.md`);
  // Every one is the real fixture, and the picture beside each is the real picture.
  await serveFileBytes(page, (path) => (path.endsWith('.md') ? NOTES : join(NOTES, '..', 'pictures', 'bearing-cover.svg')));
  await installTinyMock(page, { launchFiles: [paths[0] ?? ''], siblings: paths });
  await openApp(page);
  const heap = await heapReader(page);

  let atTenth = 0;
  for (const [i, path] of paths.entries()) {
    if (i > 0) await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle(`Prysmix — ${path.slice(path.lastIndexOf('\\') + 1)}`);
    await loaded(page, MEMORY_LOAD_TIMEOUT_MS);
    await expect(paper(page).locator('h1')).toBeVisible();
    await expect(paper(page).locator('img')).toHaveCount(1);
    await expect(region(page)).toHaveCount(1);
    if (i === 9) atTenth = await heap();
  }
  const atLast = await heap();
  test.info().annotations.push({ type: 'JS heap', description: `after the 10th: ${String(atTenth)} B, after the 100th: ${String(atLast)} B` });
  expectSteadyHeap(atTenth, atLast, 'JS heap from the 10th to the 100th');
});
