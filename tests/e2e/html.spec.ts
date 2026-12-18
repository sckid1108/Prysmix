import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, type FrameLocator, type Page, test } from '@playwright/test';
import { MAX_TEXT_BYTES } from '../../src/shared/text';
import { fixture, loaded, serveFileBytes, watchOffOrigin } from './media-helpers';
import { expectSteadyHeap, heapReader, MEMORY_LOAD_TIMEOUT_MS } from './memory';
import { installTinyMock, openApp, readTinyCalls } from './tiny-mock';

const COPY_HINT = 'Select text and press Ctrl+C to copy it';
const BULLETIN = fixture('documents/bulletin.html');
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="#00685f"/></svg>';

/** The preview's frame, and the page inside it. */
const frameElement = (page: Page) => page.locator('#stage iframe');
const preview = (page: Page): FrameLocator => page.frameLocator('#stage iframe');
const viewing = (page: Page) => expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer');
/** The files the page asked the backend for: the document itself, and the files it refers to (each looked for, then read). */
const readFiles = async (page: Page): Promise<string[]> =>
  [...new Set((await readTinyCalls(page)).backend
    .flatMap((c) => /^(readFileBytes|siblingSize|readSiblingBytes) (.*)$/s.exec(c)?.[2] ?? []))];
/** What the page's script, had it run, would have left behind: in the app's page and in the frame's. */
const pwned = async (page: Page): Promise<unknown[]> => [
  await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned),
  await preview(page).locator('body').evaluate(() => (window as unknown as { __pwned?: number }).__pwned),
];

/** Opens `path` as a launch file, serving the bytes of the real file. */
async function open(page: Page, path: string, sizes?: Record<string, number>): Promise<void> {
  await serveFileBytes(page);
  await installTinyMock(page, { launchFiles: [path], siblings: [path], sizes });
  await openApp(page);
}

/** Runs `use` with a temporary folder holding the files (names may have folders), which is removed afterwards. */
async function withFiles(files: Record<string, string | Buffer>, use: (path: (name: string) => string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'prysmix-html-'));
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

test.describe('HTML', () => {
  test('shows the page in a sandboxed frame, as the design shows it, with its own folder\'s style applied', async ({ page }) => {
    await open(page, BULLETIN);
    await viewing(page);
    const frame = preview(page);
    await expect(frame.locator('h1')).toHaveText('Inspection bench');
    await expect(frame.locator('h2')).toHaveText('Available gauges');
    await expect(frame.locator('li')).toHaveText(['Depth micrometer', 'Dial indicator', 'Bore gauge']);
    await expect(frame.locator('article > small')).toHaveText('Workshop bulletin · Issue 04');
    // The frame: titled, and sandboxed so that no script in it ever runs.
    await expect(frameElement(page)).toHaveAttribute('title', 'HTML safe preview');
    expect(await frameElement(page).getAttribute('sandbox')).toBe('allow-same-origin');
    await expect(page.locator('#stage .frame-paper')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    // The style sheet from the page's folder (h1) and the CSS written in the page (h2) are both in force.
    await expect(frame.locator('h1')).toHaveCSS('color', 'rgb(0, 104, 95)');
    await expect(frame.locator('h2')).toHaveCSS('color', 'rgb(77, 94, 99)');
    await expect(page).toHaveTitle('Prysmix — bulletin.html');
  });

  test('a script that would replace the page, and a handler that would set a flag, change nothing', async ({ page }) => {
    await open(page, BULLETIN);
    await viewing(page);
    await expect(preview(page).locator('h1')).toBeVisible();
    // The page's script would have replaced the whole body with this paragraph.
    await expect(preview(page).getByText('Changed by the page')).toHaveCount(0);
    await expect(preview(page).locator('article')).toHaveCount(1);
    await preview(page).getByText('Click me').click();
    expect(await pwned(page)).toEqual([undefined, undefined]);
    // Nothing that runs or fetches is left in what the frame shows.
    expect(await preview(page).locator('html').evaluate((el) => el.querySelectorAll('script, iframe, frame, object, embed, form, input, base, meta[http-equiv=refresh]').length)).toBe(0);
    // Not on the page's <html> or <body> either: the <body onload> that would have replaced the page is gone too.
    expect(await preview(page).locator('html').evaluate((el) => [el, ...el.querySelectorAll('*')].flatMap((e) => e.getAttributeNames()).filter((n) => n.startsWith('on')))).toEqual([]);
    // The picture's own load handler is gone too, though the picture is shown.
    await expect(preview(page).locator('img')).toHaveAttribute('src', /^blob:/);
  });

  test('shows the picture in its own folder, and a placeholder for the web picture and the one outside the folder', async ({ page }) => {
    const offsite = watchOffOrigin(page);
    await open(page, BULLETIN);
    await viewing(page);
    const frame = preview(page);
    const pictures = frame.locator('img');
    await expect(pictures).toHaveCount(1);
    await expect(pictures).toHaveAttribute('alt', 'Bearing cover');
    await expect(pictures).toHaveAttribute('src', /^blob:/);
    await expect.poll(() => pictures.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(320);
    const skipped = frame.locator('figure.skipped');
    await expect(skipped).toHaveCount(2);
    await expect(skipped.nth(0).locator('strong')).toHaveText('Bench photo');
    await expect(skipped.nth(0).locator('small')).toHaveText('Web picture skipped');
    await expect(skipped.nth(1).locator('strong')).toHaveText('Outside the folder');
    await expect(skipped.nth(1).locator('small')).toHaveText('Picture skipped');
    await expect(skipped.first()).toHaveCSS('border-top-style', 'dashed');
    expect(await frame.locator('figure.skipped img').count()).toBe(0);
    // The page, its style sheet and its one picture were read. The web style sheet, and the sheet and the
    // picture outside the folder (which exists), were not.
    expect((await readFiles(page)).sort()).toEqual([BULLETIN, join(BULLETIN, '..', 'bulletin.css'), join(BULLETIN, '..', 'pictures', 'bearing-cover.svg')].sort());
    expect(offsite).toEqual([]);
  });

  test('turns every reference to the web and the rest of the disk away, whatever carries it, with no request off the app', async ({ page }) => {
    const refs = ['https://example.invalid/a.png', '//example.invalid/c.png', '../outside.png', '/etc/passwd.png', 'C:\\Secret\\d.png', 'file:///C:/Secret/e.png', 'missing.png'];
    const html = [
      '<!doctype html><html><head>',
      '<link rel="stylesheet" href="https://example.invalid/a.css"><link rel="stylesheet" href="//example.invalid/b.css"><link rel="stylesheet" href="../outside.css"><link rel="stylesheet" href="file:///C:/Secret/c.css">',
      '<base href="https://example.invalid/"><meta http-equiv="refresh" content="0;url=https://example.invalid/">',
      '</head><body><h1>Title</h1>',
      ...refs.map((ref, i) => `<img src="${ref}" alt="ref ${String(i)}">`),
      '<img src="https://example.invalid/s.png" srcset="https://example.invalid/s2.png 2x" alt="srcset">',
      '<picture><source srcset="https://example.invalid/p.png"><img src="https://example.invalid/q.png" alt="picture"></picture>',
      '<img src="ok.svg" alt="inside">',
      '<div style="background: url(https://example.invalid/inline.png)">styled</div>',
      '<video src="https://example.invalid/v.mp4" autoplay></video><audio src="https://example.invalid/a.mp3" autoplay></audio>',
      '<iframe src="https://example.invalid/frame"></iframe><object data="https://example.invalid/x.swf"></object><embed src="https://example.invalid/x.swf">',
      '<form action="https://example.invalid/post"><button>Send</button></form>',
      '</body></html>',
    ].join('\n');
    // The page is in a folder below the files it must not reach, which exist: the picture and the sheet it names with `../`.
    await withFiles({ 'site/doc.html': html, 'site/ok.svg': SVG, 'outside.png': SVG, 'outside.css': 'h1 { color: red }' }, async (path) => {
      const offsite = watchOffOrigin(page);
      await open(page, path('site/doc.html'));
      await viewing(page);
      const frame = preview(page);
      await expect(frame.locator('h1')).toHaveText('Title');
      await expect(frame.locator('figure.skipped')).toHaveCount(refs.length + 2);
      await expect(frame.locator('img')).toHaveCount(1);
      await expect(frame.locator('img')).toHaveAttribute('alt', 'inside');
      await expect.poll(() => frame.locator('img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(40);
      // Only the page, its one picture and the file `missing.png` (in the folder, but not there) were asked for.
      expect((await readFiles(page)).sort()).toEqual([path('site/doc.html'), path('site/missing.png'), path('site/ok.svg')].sort());
      // The sheet outside the folder, which exists, did not change the page's colours.
      await expect(frame.locator('h1')).not.toHaveCSS('color', 'rgb(255, 0, 0)');
      expect(offsite).toEqual([]);
    });
  });

  test('every url() and @import in the page\'s CSS is made local or dropped, so none is even asked for, and a picture of the folder is shown as a background', async ({ page }) => {
    const sheet = 'p { background: url(../img/a.svg) no-repeat } h2 { background: url(../../outside.svg) } h3 { background: url(//example.invalid/s.png) }';
    const inline = '@import url(https://example.invalid/i.css); h1 { background-image: url("https://example.invalid/a.png"); list-style: url(\'http://example.invalid/l.png\') }';
    const html = `<link rel="stylesheet" href="css/site.css"><style>${inline}</style><h1>T</h1><h2>U</h2><h3>V</h3><p>W</p>`;
    await withFiles({ 'site/doc.html': html, 'site/css/site.css': sheet, 'site/img/a.svg': SVG, 'outside.svg': SVG }, async (path) => {
      const asked: string[] = [];
      page.on('request', (request) => { if (new URL(request.url()).hostname === 'example.invalid') asked.push(request.url()); });
      const offsite = watchOffOrigin(page);
      await open(page, path('site/doc.html'));
      await viewing(page);
      const frame = preview(page);
      // The sheet's own folder is where its url() starts: ../img/a.svg is the picture beside it.
      await expect(frame.locator('p')).toHaveCSS('background-image', /^url\("blob:/);
      for (const tag of ['h1', 'h2', 'h3']) await expect(frame.locator(tag)).not.toHaveCSS('background-image', /blob:|example\.invalid/);
      expect((await readFiles(page)).sort()).toEqual([path('site/doc.html'), path('site/css/site.css'), path('site/img/a.svg')].sort());
      expect(asked).toEqual([]);
      expect(offsite).toEqual([]);
    });
  });

  test('keeps style attributes, shows a sheet\'s background picture, an imported sheet and an in-folder font, and refuses every other reference without a request', async ({ page }) => {
    const sheet = '@import url(more.css); @import url(https://example.invalid/i.css); @import url(../../outside.css);\n'
      + '@font-face { font-family: "Bench"; src: url(fonts/bench.ttf) format("truetype"), url(https://example.invalid/bench.woff2) format("woff2") }\n'
      + 'h1 { font-family: "Bench", monospace; background: url(../img/a.svg) no-repeat }';
    const html = [
      '<link rel="stylesheet" href="css/site.css"><body style="background-image: url(img/a.svg)">',
      '<h1>T</h1><h2 style="color: rgb(1, 2, 3); background: url(https://example.invalid/attr.png)">U</h2>',
      '<h3 style="background: url(../outside.svg)">V</h3><h4 class="more">W</h4><p style="background: url(img/a.svg)">X</p></body>',
    ].join('');
    const font = await readFile(resolve('node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf'));
    await withFiles({
      'site/doc.html': html,
      'site/css/site.css': sheet,
      'site/css/more.css': '.more { color: rgb(4, 5, 6) } h4 { background: url(../img/a.svg) }',
      'site/css/fonts/bench.ttf': font,
      'site/img/a.svg': SVG,
      'outside.css': 'h4 { color: red }',
      'outside.svg': SVG,
    }, async (path) => {
      const asked: string[] = [];
      page.on('request', (request) => { if (new URL(request.url()).hostname === 'example.invalid') asked.push(request.url()); });
      const offsite = watchOffOrigin(page);
      await open(page, path('site/doc.html'));
      await viewing(page);
      const frame = preview(page);
      // The sheet's own picture, the sheet's own folder as the base of its references, and an @imported sheet (its colour and its own url()).
      await expect(frame.locator('h1')).toHaveCSS('background-image', /^url\("blob:/);
      await expect(frame.locator('h4')).toHaveCSS('color', 'rgb(4, 5, 6)');
      await expect(frame.locator('h4')).toHaveCSS('background-image', /^url\("blob:/);
      // Style attributes are kept, on elements and on <body>, with their url() made local or emptied.
      await expect(frame.locator('h2')).toHaveCSS('color', 'rgb(1, 2, 3)');
      await expect(frame.locator('h2')).not.toHaveCSS('background-image', /example\.invalid|blob:/);
      await expect(frame.locator('h3')).not.toHaveCSS('background-image', /blob:|\.svg/);
      await expect(frame.locator('p')).toHaveCSS('background-image', /^url\("blob:/);
      await expect(frame.locator('body')).toHaveCSS('background-image', /^url\("blob:/);
      // The font came from the folder as an in-memory copy, and was loaded and used.
      await expect.poll(() => frame.locator('h1').evaluate(() => [...document.fonts].map((f) => `${f.family.replaceAll('"', '')} ${f.status}`))).toEqual(['Bench loaded']);
      expect(await frame.locator('h1').evaluate(() => [...document.styleSheets].flatMap((s) => [...s.cssRules]).map((r) => r.cssText).join(' '))).toMatch(/src: url\("blob:[^"]+"\) format\("truetype"\), url\(""\) format\("woff2"\)/);
      // Only these files were read: the web and the files outside the folder, which exist, were not.
      expect((await readFiles(page)).sort()).toEqual(['doc.html', 'css/site.css', 'css/more.css', 'css/fonts/bench.ttf', 'img/a.svg'].map((name) => path(`site/${name}`)).sort());
      expect(asked).toEqual([]);
      expect(offsite).toEqual([]);
      expect(await pwned(page)).toEqual([undefined, undefined]);
    });
  });

  test('stepping quickly through pages does not leave one stuck loading', async ({ page }) => {
    const paths = Array.from({ length: 6 }, (_, i) => `C:\\Pages\\${String(i + 1)}-bulletin.html`);
    await serveFileBytes(page, () => BULLETIN);
    await installTinyMock(page, { launchFiles: [paths[0] ?? ''], siblings: paths });
    await openApp(page);
    await viewing(page);
    for (let i = 1; i < paths.length; i++) await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle('Prysmix — 6-bulletin.html');
    await viewing(page);
    await expect(preview(page).locator('h1')).toHaveText('Inspection bench');
    await expect(frameElement(page)).toHaveCount(1);
  });

  test('the frame\'s own policy stops CSS the cleaning missed from fetching anything: every attempt is blocked, none leaves the computer', async ({ page }) => {
    // The same CSS written with escapes (`u\72l` is `url`, `\69mport` is `import`), which the cleaning does not recognise.
    const style = String.raw`@\69mport u\72l(https://example.invalid/import.css); body { background: u\72l(https://example.invalid/bg.png) } h1 { background-image: u\72l("//example.invalid/h1.png"); list-style: u\72l(https://example.invalid/l.png) }`;
    await withFiles({ 'css.html': `<style>${style}</style><h1>Styled</h1>` }, async (path) => {
      // A request the policy blocks never reaches the network: it is listed as asked for, and fails as blocked.
      const asked: string[] = [];
      const failures = new Map<string, string | undefined>();
      page.on('request', (request) => { if (new URL(request.url()).hostname === 'example.invalid') asked.push(request.url()); });
      page.on('requestfailed', (request) => { failures.set(request.url(), request.failure()?.errorText); });
      await open(page, path('css.html'));
      await viewing(page);
      await expect(preview(page).locator('h1')).toHaveText('Styled');
      await expect(preview(page).locator('h1')).toHaveCSS('background-image', /example\.invalid/);
      await expect.poll(() => failures.size).toBeGreaterThanOrEqual(4);
      expect(asked.sort()).toEqual(['http://example.invalid/h1.png', 'https://example.invalid/bg.png', 'https://example.invalid/import.css', 'https://example.invalid/l.png']);
      // (Edge says "csp", other engines say it in words; any other failure, such as an unreachable host, would not match.)
      expect(asked.filter((url) => /csp|content security policy/i.test(failures.get(url) ?? '')).sort()).toEqual(asked.sort());
      expect(await frameElement(page).evaluate((el: HTMLIFrameElement) => el.contentDocument?.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content'))).toBe(
        "default-src 'none'; img-src blob: data:; font-src data: blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"
      );
    });
  });

  test('a link to a web page opens in the default browser on click, and any other link does nothing', async ({ page }) => {
    await open(page, BULLETIN);
    await viewing(page);
    const frame = preview(page);
    const url = page.url();
    await frame.getByRole('link', { name: 'bench schedule' }).click();
    expect((await readTinyCalls(page)).opened).toEqual(['https://example.com/schedule']);
    expect(page.url()).toBe(url);
    // The relative link has no address left to follow: clicking it opens nothing and goes nowhere.
    await frame.getByText('the archive').click();
    expect((await readTinyCalls(page)).opened).toEqual(['https://example.com/schedule']);
    expect(page.url()).toBe(url);
    await expect(frame.locator('a')).toHaveCount(2);
    await expect(frame.locator('a[href]')).toHaveCount(1);
    await expect(frame.locator('a[href]')).toHaveAttribute('rel', 'noopener noreferrer');
    // Still the same page in the frame: nothing navigated it.
    await expect(frame.locator('h1')).toHaveText('Inspection bench');
    expect(page.frames().map((f) => f.url())).toEqual([url, 'about:srcdoc']);
  });

  test('other schemes, anchors, forms and a middle click open nothing, and the frame never leaves its page', async ({ page }) => {
    const html = [
      '<a href="mailto:a@example.com">mail</a> <a href="tel:123">tel</a> <a href="file:///C:/Secret/x.txt">file</a> <a href="ftp://example.invalid/x">ftp</a> <a href="#top">top</a>',
      '<a href="javascript:window.__pwned=1">script</a> <a href="http://example.com/a">web</a> <a href="https://example.com/b" target="_blank">targeted</a>',
    ].join('\n');
    await withFiles({ 'links.html': html }, async (path) => {
      await open(page, path('links.html'));
      await viewing(page);
      const frame = preview(page);
      for (const name of ['mail', 'tel', 'file', 'ftp', 'top', 'script']) await frame.getByText(name, { exact: true }).click();
      expect((await readTinyCalls(page)).opened).toEqual([]);
      await expect(frame.locator('a[href]')).toHaveCount(2);
      await frame.getByText('web', { exact: true }).click({ button: 'middle' });
      expect((await readTinyCalls(page)).opened).toEqual([]);
      await frame.getByText('web', { exact: true }).click();
      await frame.getByText('targeted').click();
      expect((await readTinyCalls(page)).opened).toEqual(['http://example.com/a', 'https://example.com/b']);
      expect(page.context().pages()).toHaveLength(1);
      expect(page.frames().map((f) => f.url())).toEqual([page.url(), 'about:srcdoc']);
      expect(await pwned(page)).toEqual([undefined, undefined]);
    });
  });

  test('a link reached with the keyboard opens in the browser on Enter', async ({ page }) => {
    await open(page, BULLETIN);
    await viewing(page);
    await preview(page).getByRole('link', { name: 'bench schedule' }).focus();
    await page.keyboard.press('Enter');
    expect((await readTinyCalls(page)).opened).toEqual(['https://example.com/schedule']);
  });

  test('a .htm file opens too, and a page with no body, head or style shows its text', async ({ page }) => {
    await withFiles({ 'bare.htm': '<h1>Bare</h1><p>Just text.</p>' }, async (path) => {
      await open(page, path('bare.htm'));
      await viewing(page);
      await expect(preview(page).locator('h1')).toHaveText('Bare');
      await expect(preview(page).locator('p')).toHaveText('Just text.');
    });
  });

  test('markup written as text stays text', async ({ page }) => {
    await withFiles({ 'text.html': '<pre>&lt;script&gt;window.__pwned = 1&lt;/script&gt;</pre><code>&lt;img src=&quot;https://example.invalid/x.png&quot;&gt;</code>' }, async (path) => {
      const offsite = watchOffOrigin(page);
      await open(page, path('text.html'));
      await viewing(page);
      await expect(preview(page).locator('pre')).toHaveText('<script>window.__pwned = 1</script>');
      await expect(preview(page).locator('code')).toHaveText('<img src="https://example.invalid/x.png">');
      await expect(preview(page).locator('img')).toHaveCount(0);
      expect(offsite).toEqual([]);
    });
  });

  test('an empty file shows an empty sheet, not an error', async ({ page }) => {
    await withFiles({ 'empty.html': '' }, async (path) => {
      await open(page, path('empty.html'));
      await viewing(page);
      await expect(frameElement(page)).toBeVisible();
      await expect(preview(page).locator('body > *')).toHaveCount(0);
    });
  });

  test('a binary file gets the damaged card', async ({ page }) => {
    await withFiles({ 'bad.html': Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x08, 0x00]) }, async (path) => {
      await open(page, path('bad.html'));
      await expect(page.locator('#error-card p')).toHaveText("This file looks damaged, or it's in a version of the format Prysmix can't read.");
      await expect(frameElement(page)).toHaveCount(0);
    });
  });

  test('a file over 50 MB gets the too-large card, and its bytes are never read', async ({ page }) => {
    const big = 'C:\\Pages\\huge.html';
    await open(page, big, { [big]: MAX_TEXT_BYTES + 1 });
    await expect(page.locator('#error-card p')).toHaveText('This file is too large for Prysmix to show.');
    await expect(page.locator('#error-card .eyebrow')).toHaveText('huge.html');
    expect(await readFiles(page)).toEqual([]);
  });
});

test.describe('reading', () => {
  test('Snip is disabled, with the tooltip that says to select and copy', async ({ page }) => {
    await open(page, BULLETIN);
    await viewing(page);
    const snip = page.locator('#btn-snip');
    await expect(snip).toBeDisabled();
    await expect(snip).toHaveAttribute('title', COPY_HINT);
    await page.keyboard.press('s');
    await expect(page.locator('.snip')).toHaveCount(0);
  });

  test('text can be selected, and Ctrl+C copies it', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page, BULLETIN);
    await viewing(page);
    await preview(page).locator('h1').click({ clickCount: 3 });
    await page.keyboard.press('Control+C');
    expect((await page.evaluate(() => navigator.clipboard.readText())).trim()).toBe('Inspection bench');
  });

  test('PageDown and PageUp scroll the page with no click first', async ({ page }) => {
    await withFiles({ 'long.html': `<html><body>${Array.from({ length: 120 }, (_, i) => `<p>Paragraph ${String(i + 1)}.</p>`).join('')}</body></html>` }, async (path) => {
      await open(page, path('long.html'));
      await viewing(page);
      await expect(preview(page).locator('p').first()).toBeVisible();
      const top = (): Promise<number> => preview(page).locator('html').evaluate((el) => el.scrollTop);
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

  test('the arrows still step through the folder, one document at a time, with the page focused', async ({ page }) => {
    await serveFileBytes(page);
    await installTinyMock(page, { launchFiles: [BULLETIN], siblings: [BULLETIN, fixture('documents/inspection_register.csv')] });
    await openApp(page);
    await viewing(page);
    await expect(preview(page).locator('h1')).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle('Prysmix — inspection_register.csv');
    await expect(frameElement(page)).toHaveCount(0);
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveTitle('Prysmix — bulletin.html');
    await expect(frameElement(page)).toHaveCount(1);
    await expect(preview(page).locator('h1')).toBeVisible();
  });
});

test.describe('layout', () => {
  for (const [width, height] of [[1024, 768], [640, 480]] as const) {
    test(`holds at ${String(width)}x${String(height)}: the frame clear of the chevrons and the tools, and looks as designed`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, BULLETIN);
      await viewing(page);
      await expect.poll(() => preview(page).locator('img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(320);
      const [sheet, prev, next, tools, inner] = await Promise.all(
        [page.locator('#stage .frame-paper'), page.locator('#btn-prev'), page.locator('#btn-next'), page.locator('.hud'), frameElement(page)].map((l) => l.boundingBox())
      );
      if (!sheet || !prev || !next || !tools || !inner) throw new Error('A box is missing.');
      expect(sheet.x).toBeGreaterThanOrEqual(prev.x + prev.width);
      expect(sheet.x + sheet.width).toBeLessThanOrEqual(next.x);
      expect(sheet.y + sheet.height).toBeLessThanOrEqual(tools.y);
      // The frame sits inside the sheet's padding.
      expect(inner.x).toBeGreaterThan(sheet.x);
      expect(inner.x + inner.width).toBeLessThan(sheet.x + sheet.width);
      expect(inner.y + inner.height).toBeLessThan(sheet.y + sheet.height);
      // The picture never spills out of the frame.
      const picture = await preview(page).locator('img').boundingBox();
      if (!picture) throw new Error('The picture has no box.');
      expect(picture.x + picture.width).toBeLessThanOrEqual(inner.x + inner.width);
      // Away from the controls, so nothing is hovered.
      await page.mouse.move(width / 2, height - 4);
      await expect(page).toHaveScreenshot(`html-${String(width)}x${String(height)}.png`);
    });
  }
});

test('memory stays steady over 100 HTML files, each with a style sheet and a picture', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium reports the JS heap.');
  test.setTimeout(240_000);
  const paths = Array.from({ length: 100 }, (_, i) => `C:\\Memory\\${String(i + 1).padStart(3, '0')}-bulletin.html`);
  // Every one is the real fixture, and the style sheet and picture beside each are the real ones.
  await serveFileBytes(page, (path) => (path.endsWith('.html') ? BULLETIN : join(BULLETIN, '..', path.endsWith('.css') ? 'bulletin.css' : join('pictures', 'bearing-cover.svg'))));
  await installTinyMock(page, { launchFiles: [paths[0] ?? ''], siblings: paths });
  await openApp(page);
  const heap = await heapReader(page);

  let atTenth = 0;
  for (const [i, path] of paths.entries()) {
    if (i > 0) await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle(`Prysmix — ${path.slice(path.lastIndexOf('\\') + 1)}`);
    await loaded(page, MEMORY_LOAD_TIMEOUT_MS);
    await expect(preview(page).locator('h1')).toBeVisible();
    await expect(preview(page).locator('img')).toHaveCount(1);
    await expect(frameElement(page)).toHaveCount(1);
    if (i === 9) atTenth = await heap();
  }
  const atLast = await heap();
  test.info().annotations.push({ type: 'JS heap', description: `after the 10th: ${String(atTenth)} B, after the 100th: ${String(atLast)} B` });
  expectSteadyHeap(atTenth, atLast, 'JS heap from the 10th to the 100th');
});
