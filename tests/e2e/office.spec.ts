import { readFile, writeFile } from 'node:fs/promises';
import { utils, write } from '@e965/xlsx';
import { expect, type Page, test } from '@playwright/test';
import { zip } from '../unit/zip-build';
import { fixture, loaded, serveFileBytes, watchOffOrigin } from './media-helpers';
import { expectSteadyHeap, heapReader, MEMORY_TEST_TIMEOUT_MS } from './memory';
import { installTinyMock, openApp, readTinyCalls } from './tiny-mock';

const LOAD_TIMEOUT_MS = 30_000;
const PROTECTED = "This file is password-protected or copy-protected, and Prysmix doesn't open protected files.";
const DAMAGED = "This file looks damaged, or it's in a version of the format Prysmix can't read.";

const WORD_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
const office = (name: string): string => fixture(`office/${name}`);
const frame = (page: Page) => page.frameLocator('#stage iframe[title="Document"]');
const slides = (page: Page) => page.locator('.slide-pages');
const card = (page: Page) => page.locator('#error-card p');

async function open(page: Page, ...paths: string[]): Promise<void> {
  await serveFileBytes(page);
  await installTinyMock(page, { launchFiles: [paths[0] ?? ''], siblings: paths });
  await openApp(page);
  await loaded(page, LOAD_TIMEOUT_MS);
}
const ran = (page: Page): Promise<unknown> => page.evaluate(() => (window as unknown as { ran?: boolean }).ran);

test.describe('office files', () => {
  let offsite: string[];
  let errors: string[];
  test.beforeEach(({ page }) => {
    offsite = watchOffOrigin(page);
    errors = [];
    page.on('pageerror', (err) => { errors.push(err.message); });
  });
  // Nothing in one is ever fetched from beyond the app, and nothing in it runs.
  test.afterEach(async ({ page }) => {
    expect(offsite).toEqual([]);
    expect(errors).toEqual([]);
    expect(await ran(page)).toBeUndefined();
  });

  for (const ext of ['docx', 'docm', 'dotx', 'dotm', 'rtf', 'odt']) {
    test(`sample.${ext} shows its text, table and picture`, async ({ page }) => {
      await open(page, office(`sample.${ext}`));
      await expect(page).toHaveTitle(`Prysmix — sample.${ext}`);
      await expect(frame(page).getByText('Boost Converter')).toBeVisible();
      await expect(frame(page).getByText('10 µF ±5 Ω — “quoted” 漢字')).toBeVisible();
      await expect(frame(page).locator('td', { hasText: 'r1c1' })).toBeVisible();
      expect(await frame(page).locator('td', { hasText: 'r2c0' }).evaluate((td: HTMLTableCellElement) => td.colSpan)).toBe(2);
      expect(await frame(page).locator('img').first().evaluate(async (img: HTMLImageElement) => { await img.decode(); return img.naturalWidth; })).toBe(200);
      const bold = frame(page).getByText('bold', { exact: true });
      expect(await bold.evaluate((el) => getComputedStyle(el).fontWeight)).toBe('700');
    });
  }

  test('a Word file keeps its headers, formulas and page breaks, and shows a web picture as skipped', async ({ page }) => {
    await open(page, office('sample.docx'));
    await expect(frame(page).locator('section.docx')).toHaveCount(2);
    await expect(frame(page).getByText('Bench report')).toHaveCount(2);
    await expect(frame(page).locator('math mfrac')).toHaveCount(1);
    await expect(frame(page).locator('.skipped')).toHaveCount(1);
  });

  for (const ext of ['docx', 'rtf', 'odt']) {
    test(`a link inside sample.${ext} goes to its place, and a web link opens in the browser`, async ({ page }) => {
      await open(page, office(`sample.${ext}`));
      const results = frame(page).getByText('Results', { exact: true }).first();
      await expect(results).not.toBeInViewport();
      await frame(page).getByText('Jump to the results').click();
      await expect(results).toBeInViewport();
      await frame(page).locator('html').evaluate((el) => { el.scrollTop = 0; });
      await frame(page).getByText('the web', { exact: true }).click();
      expect((await readTinyCalls(page)).opened).toEqual(['https://example.com/boost']);
    });
  }

  test('a document opens fitted to the width, and zooms', async ({ page }) => {
    await open(page, office('sample.docx'));
    const width = (): Promise<number> => frame(page).locator('section.docx').first().evaluate((el) => el.getBoundingClientRect().width);
    const room = await page.locator('#stage iframe').evaluate((el) => el.clientWidth);
    const fitted = await width();
    expect(fitted).toBeGreaterThan(room * 0.9);
    expect(fitted).toBeLessThan(room);
    await page.getByRole('button', { name: 'Zoom in' }).click();
    expect(await width()).toBeGreaterThan(fitted);
    await page.keyboard.press('f');
    expect(await width()).toBeCloseTo(fitted, 0);
  });

  test('text in content controls, fields, moves and phonetic guides shows', async ({ page }, info) => {
    const run = (text: string): string => `<w:r><w:t>${text}</w:t></w:r>`;
    const cell = (text: string): string => `<w:tc><w:p>${run(text)}</w:p></w:tc>`;
    const body = `<w:sdt><w:sdtPr/><w:sdtContent><w:p>${run('Block')}</w:p></w:sdtContent></w:sdt>`
      + `<w:tbl><w:tr>${cell('Plain')}<w:sdt><w:sdtContent>${cell('Controlled cell')}</w:sdtContent></w:sdt></w:tr><w:sdt><w:sdtContent><w:tr>${cell('Controlled row')}</w:tr></w:sdtContent></w:sdt></w:tbl>`
      + `<w:p><w:fldSimple w:instr="FILENAME">${run('field.docx')}</w:fldSimple></w:p>`
      + `<w:p><w:pPr><w:rPr><w:moveTo w:id="1"/></w:rPr></w:pPr><w:moveTo w:id="2">${run('Moved here')}</w:moveTo><w:moveFrom w:id="3">${run('Moved away')}</w:moveFrom><w:del w:id="4"><w:r><w:delText>Deleted</w:delText></w:r></w:del></w:p>`
      + `<w:p><w:r><w:ruby><w:rubyPr/><w:rt>${run('とうきょう')}</w:rt><w:rubyBase>${run('東京')}</w:rubyBase></w:ruby></w:r></w:p>`
      + '<w:p><w:r><w:pict><v:group style="position:absolute;margin-left:72pt;margin-top:36pt;width:200pt;height:100pt" coordorigin="1000,0" coordsize="2000,1000">'
      + `<v:rect style="position:absolute;left:1500;top:500;width:1000;height:300"><v:textbox><w:txbxContent><w:p>${run('In a group')}</w:p></w:txbxContent></v:textbox></v:rect>`
      + `<v:group style="position:absolute;left:1000;top:0;width:1000;height:400" coordsize="10,10"><v:roundrect style="position:absolute;left:0;top:0;width:10;height:10"><v:textbox><w:txbxContent><w:p>${run('Deeper')}</w:p></w:txbxContent></v:textbox></v:roundrect></v:group>`
      + '</v:group></w:pict></w:r></w:p>'
      + `<w:p><w:r><w:pict><v:rect style="position:absolute;margin-left:0;margin-top:0;width:100pt;height:50pt;mso-position-horizontal:right;mso-position-horizontal-relative:margin;mso-position-vertical-relative:page"><v:textbox><w:txbxContent><w:p>${run('At the edge')}</w:p></w:txbxContent></v:textbox></v:rect></w:pict></w:r></w:p>`
      + '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>';
    const path = info.outputPath('wrapped.docx');
    await writeFile(path, zip([
      { name: '[Content_Types].xml', data: '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="' + `${WORD_TYPE}"/></Types>` },
      { name: '_rels/.rels', data: '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
      { name: 'word/document.xml', data: `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:v="urn:schemas-microsoft-com:vml"><w:body>${body}</w:body></w:document>` },
    ]));
    await open(page, path);
    for (const text of ['Block', 'Plain', 'Controlled cell', 'Controlled row', 'field.docx', 'Moved here', '東京', 'In a group', 'Deeper', 'At the edge']) await expect(frame(page).getByText(text, { exact: true })).toBeVisible();
    await expect(frame(page).locator('body')).not.toContainText(/Moved away|Deleted/);
    // The shape lies halfway across the group and halfway down it: 50pt and 50pt from where the group starts, and the nested one at that start.
    const [shape, nested] = await Promise.all(['In a group', 'Deeper'].map((text) => frame(page).locator('svg').filter({ hasText: text }).boundingBox()));
    if (!shape || !nested) throw new Error('The shapes in the group are not drawn');
    const scale = nested.width / 100;
    expect((shape.x - nested.x) / scale).toBeCloseTo(50, 0);
    expect((shape.y - nested.y) / scale).toBeCloseTo(50, 0);
    expect(nested.height / scale).toBeCloseTo(40, 0);
    // The other is at the top of the page, against its right margin: 72pt from the edge.
    const [edge, paper] = await Promise.all([frame(page).locator('svg').filter({ hasText: 'At the edge' }).boundingBox(), frame(page).locator('section').boundingBox()]);
    if (!edge || !paper) throw new Error('The shape placed by the page is not drawn');
    expect((paper.x + paper.width - edge.x - edge.width) / scale).toBeCloseTo(72, 0);
    expect((edge.y - paper.y) / scale).toBeCloseTo(0, 0);
  });

  test('a web page put into a Word file shows its text, and nothing in it runs', async ({ page }) => {
    await open(page, office('altchunk.docx'));
    await expect(frame(page).getByRole('heading', { name: 'From a web page' })).toBeVisible();
    await frame(page).getByText('Its text').click();
    await expect(frame(page).locator('script, iframe, [onclick]')).toHaveCount(0);
  });

  test('a picture written into that web page shows, and one it points to on the web does not', async ({ page }, info) => {
    const png = `data:image/png;base64,${(await readFile(fixture('images/webview/sample.png'))).toString('base64')}`;
    const path = info.outputPath('pictures.docx');
    const parts = 'http://schemas.openxmlformats.org/package/2006';
    const kinds = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    await writeFile(path, zip([
      { name: '[Content_Types].xml', data: `<Types xmlns="${parts}/content-types"><Default Extension="htm" ContentType="text/html"/><Override PartName="/word/document.xml" ContentType="${WORD_TYPE}"/></Types>` },
      { name: '_rels/.rels', data: `<Relationships xmlns="${parts}/relationships"><Relationship Id="r1" Type="${kinds}/officeDocument" Target="word/document.xml"/></Relationships>` },
      { name: 'word/document.xml', data: `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="${kinds}"><w:body><w:altChunk r:id="h"/></w:body></w:document>` },
      { name: 'word/_rels/document.xml.rels', data: `<Relationships xmlns="${parts}/relationships"><Relationship Id="h" Type="${kinds}/aFChunk" Target="page.htm"/></Relationships>` },
      { name: 'word/page.htm', data: `<html><body><p>Card</p><img alt="Mine" src="${png}"><img alt="Theirs" src="https://example.com/x.png"></body></html>` },
    ]));
    await open(page, path);
    const picture = frame(page).locator('img');
    await expect(picture).toHaveCount(1);
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(320);
    await expect(frame(page).locator('.skipped')).toHaveText(/Theirs.*Web picture skipped/);
  });

  for (const ext of ['xlsx', 'xls', 'ods']) {
    test(`sample.${ext} shows its sheets, as their formats have the cells`, async ({ page }) => {
      await open(page, office(`sample.${ext}`));
      const tabs = page.getByRole('tab');
      await expect(tabs).toHaveText(['Budget', 'Readings']);
      const row = (n: number) => page.locator('.sheet-view tbody tr').filter({ has: page.locator(`th:text-is("${String(n)}")`) }).locator('td');
      await expect(page.locator('.sheet-view thead th')).toHaveText(['', 'A', 'B', 'C', 'D']);
      await expect(row(2)).toHaveText(['Inductor', '1,234.50', '70.5%', '2026-01-15']);
      await expect(row(4)).toHaveText(['Board', '-250.00', '-14.3%', '']);
      await expect(row(6)).toHaveText(['Total', '1,750.00', '', '']);
      await expect(row(8).first()).toHaveText('<img src=x onerror="ran = true">');
      await expect(row(2).nth(1)).toHaveCSS('text-align', 'right');
      await tabs.nth(1).click();
      await expect(row(3)).toHaveCount(30);
      await expect(row(3).first()).toHaveText('2');
      await expect(page.locator('.sheet-view thead th').last()).toHaveText('AD');
      await page.locator('.sheet-view .document').evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await expect(row(3001).first()).toHaveText('3000');
    });
  }

  test('a web page saved as an .xls, as some programs do, shows its table', async ({ page }, info) => {
    const path = info.outputPath('report.xls');
    await writeFile(path, '<html><body><table><tr><td>Rail</td><td>3.3</td></tr></table></body></html>');
    await open(page, path);
    await expect(page.locator('.sheet-view tr[aria-rowindex="2"] td')).toHaveText(['Rail', '3.3']);
  });

  test('a cell keeps the spaces around its text, also when it is copied', async ({ page }, info) => {
    const book = utils.book_new();
    utils.book_append_sheet(book, utils.aoa_to_sheet([['  xy  ', 24]]), 'Padded');
    const path = info.outputPath('padded.xlsx');
    await writeFile(path, write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer);
    await open(page, path);
    const cell = page.locator('.sheet-view tbody td:not([colspan])').first();
    expect(await cell.evaluate((td) => { const range = document.createRange(); range.selectNodeContents(td); const chosen = getSelection(); chosen?.removeAllRanges(); chosen?.addRange(range); return chosen?.toString(); })).toBe('  xy  ');
  });

  test('a sheet with nothing in it says that it is empty', async ({ page }, info) => {
    const book = utils.book_new();
    utils.book_append_sheet(book, utils.aoa_to_sheet([['Volts', 24]]), 'Readings');
    utils.book_append_sheet(book, utils.aoa_to_sheet([]), 'Chart');
    const path = info.outputPath('empty.xlsx');
    await writeFile(path, write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer);
    await open(page, path);
    const note = page.getByText('This sheet is empty.');
    await expect(page.getByText('Volts')).toBeVisible();
    await expect(note).toHaveCount(0);
    await page.getByRole('tab', { name: 'Chart' }).click();
    await expect(note).toBeVisible();
    await page.getByRole('tab', { name: 'Readings' }).click();
    await expect(page.getByText('Volts')).toBeVisible();
    await expect(note).toHaveCount(0);
  });

  test('a film in a slide plays there, from the file itself', async ({ page }) => {
    await open(page, office('film.pptx'));
    await expect(slides(page).getByText('A film')).toBeInViewport();
    const film = slides(page).locator('video');
    await expect(film).toHaveAttribute('controls', '');
    await film.evaluate((video: HTMLVideoElement) => { video.muted = true; return video.play(); });
    await expect.poll(() => film.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(0.2);
  });

  test('sample.pptx shows its slides, counts them, and goes from one to the next', async ({ page }) => {
    await open(page, office('sample.pptx'));
    const counter = page.locator('output[aria-label="Slide"]');
    await expect(counter).toHaveText('1 / 4');
    await expect(slides(page).getByText('Power Stage Review')).toBeInViewport();
    await page.keyboard.press('PageDown');
    await expect(counter).toHaveText('2 / 4');
    await expect(slides(page).getByText('Ripple below 20 mV')).toBeInViewport();
    await page.keyboard.press('PageDown');
    await expect(slides(page).getByText('3V3')).toBeInViewport();
    await expect(slides(page).locator('canvas').first()).toBeVisible();
    await page.keyboard.press('End');
    await expect(counter).toHaveText('4 / 4');
    await page.keyboard.press('Home');
    await expect(counter).toHaveText('1 / 4');
    await expect(slides(page).getByText('Power Stage Review')).toBeInViewport();
  });

  test('a presentation\'s web links open in the browser, and its own go to their slide', async ({ page }) => {
    await open(page, office('sample.pptx'));
    const opened: string[] = [];
    page.context().on('page', (other) => { opened.push(other.url()); });
    await page.keyboard.press('PageDown');
    await slides(page).getByText('Data sheet on the web').click();
    await page.keyboard.press('End');
    await slides(page).getByText('Web', { exact: true }).click();
    expect((await readTinyCalls(page)).opened).toEqual(['https://example.com/sheet', 'https://example.com/shape']);
    await slides(page).getByText('First', { exact: true }).click();
    await expect(page.locator('output[aria-label="Slide"]')).toHaveText('1 / 4');
    expect(opened).toEqual([]);
  });

  test('slides zoom, and fit the width again', async ({ page }) => {
    await open(page, office('sample.pptx'));
    const width = (): Promise<number> => slides(page).locator('[data-slide-index="0"] > *').first().evaluate((el) => el.getBoundingClientRect().width);
    const fitted = await width();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect.poll(width).toBeGreaterThan(fitted * 1.05);
    await page.keyboard.press('f');
    await expect.poll(width).toBeCloseTo(fitted, 0);
  });

  for (const name of ['docx', 'xlsx', 'pptx', 'xls', 'odt']) {
    test(`a password-protected .${name} says so`, async ({ page }) => {
      await open(page, office(`protected.${name}`));
      await expect(card(page)).toHaveText(PROTECTED);
    });
  }

  test('files that aren\'t what their name says get the damaged card', async ({ page }, info) => {
    const paths: string[] = [];
    for (const [name, data] of [
      ['zip.docx', zip([{ name: 'a.txt', data: 'x' }])], ['noise.docx', Uint8Array.from({ length: 5000 }, (_, i) => (i * 7919) & 255)], ['empty.rtf', new Uint8Array()],
      ['noise.xls', Uint8Array.from({ length: 5000 }, (_, i) => (i * 7919) & 255)], ['zip.xlsx', zip([{ name: 'a.txt', data: 'x' }])], ['zip.pptx', zip([{ name: 'a.txt', data: 'x' }])],
      ['broken.docx', zip([{ name: '[Content_Types].xml', data: '<Types/>' }, { name: 'word/document.xml', data: '<w:document' }])],
      ['broken.odt', zip([{ name: 'content.xml', data: '<office' }])], ['broken.pptx', zip([{ name: 'ppt/presentation.xml', data: '<p' }])],
      ['cells.odt', await readFile(office('sample.ods'))], ['cells.docx', await readFile(office('sample.xlsx'))], ['words.xlsx', await readFile(office('sample.docx'))], ['words.pptx', await readFile(office('sample.docx'))],
      ['text.xlsx', 'a,b\n1,2'], ['none.xlsx', ''],
    ] as const) {
      const path = info.outputPath(name);
      await writeFile(path, data);
      paths.push(path);
    }
    await open(page, ...paths);
    for (const [i, path] of paths.entries()) {
      if (i > 0) await page.keyboard.press('ArrowRight');
      await expect(page).toHaveTitle(`Prysmix — ${path.split(/[\\/]/).at(-1) ?? ''}`);
      await loaded(page, LOAD_TIMEOUT_MS);
      await expect(card(page), path).toHaveText(DAMAGED);
    }
  });

  test('memory stays steady over 80 office files', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium reports the JS heap.');
    test.setTimeout(MEMORY_TEST_TIMEOUT_MS);
    const names = ['sample.docx', 'sample.xlsx', 'sample.pptx', 'sample.rtf', 'sample.odt'];
    await open(page, ...names.map(office));
    const heap = await heapReader(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    /** The heap, and how many DOM nodes there are, on the page or held on to, once what can go has. */
    const read = async (): Promise<{ used: number; nodes: number }> => {
      const used = await heap();
      return { used, nodes: (await cdp.send('Performance.getMetrics')).metrics.find(({ name }) => name === 'Nodes')?.value ?? 0 };
    };
    // Both readings are of the same file, once its libraries have warmed up.
    let first = { used: 0, nodes: 0 };
    for (let i = 1; i <= 80; i++) {
      await page.keyboard.press('ArrowRight');
      await expect(page).toHaveTitle(`Prysmix — ${names[i % names.length] ?? ''}`);
      await loaded(page, LOAD_TIMEOUT_MS);
      await expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer');
      if (i === 30) first = await read();
    }
    const last = await read();
    expectSteadyHeap(first.used, last.used, 'JS heap from the 30th file to the 80th');
    expect(last.nodes).toBeLessThanOrEqual(first.nodes * 1.1);
  });
});
