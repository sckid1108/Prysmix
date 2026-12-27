import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import {
  chooseMenu,
  dropFiles,
  installTinyMock,
  openApp,
  openWithApp,
  finishLoad,
  installFakeViewers,
  readTinyCalls,
} from './tiny-mock';

const DONATE_URL = 'https://buymeacoffee.com/tenuvahdesigns';
const PRINT = 'C:\\Prints\\Orbit Study.png';
const UNKNOWN = 'C:\\Models\\assembly.xyz';

/** The HUD's buttons, with their tooltips on the splash, where Snip says why it's disabled. */
const HUD_BUTTONS = [
  { name: 'Snip', tooltip: 'Open a file to snip a region' },
  { name: 'Edit', tooltip: 'Open in your default app' },
  { name: 'Support', tooltip: 'Support on Buy Me a Coffee' },
] as const;

/** Every button in the app, with the accessible name and tooltip it must have. */
const SCREEN_BUTTONS = [
  { id: 'btn-prev', name: 'Previous file', tooltip: 'Previous file (Left arrow)' },
  { id: 'btn-next', name: 'Next file', tooltip: 'Next file (Right arrow)' },
  { id: 'btn-snip', name: 'Snip', tooltip: 'Snip a region (S)' },
  { id: 'btn-edit', name: 'Edit', tooltip: 'Open in your default app' },
  { id: 'btn-support', name: 'Support', tooltip: 'Support on Buy Me a Coffee' },
] as const;
const ABOUT_BUTTONS = [
  { id: 'btn-about-coffee', name: 'Buy me a coffee', tooltip: 'Buy me a coffee (opens in your browser)' },
] as const;
const MAKE_DEFAULT_BUTTONS = [
  { id: 'btn-default-apps', name: 'Open Default apps settings', tooltip: 'Open Default apps in Windows Settings' },
] as const;

function hudButton(page: Page, name: string) {
  return page.getByRole('group', { name: 'Viewer tools' }).getByRole('button', { name, exact: true });
}

async function lastTitle(page: Page): Promise<string | undefined> {
  return (await readTinyCalls(page)).titles.at(-1);
}

async function openThroughDialog(page: Page): Promise<void> {
  await chooseMenu(page, 'file-open');
  await expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer');
}

// The paths here are made up, so the fake viewers open them.
test.beforeEach(async ({ page }) => { await installFakeViewers(page); });

test.describe('each state, as in the design reference', () => {
  test('splash: artwork, drop line, disabled Edit, no chevrons', async ({ page }) => {
    const errors: Error[] = [];
    page.on('pageerror', (err) => errors.push(err));
    await installTinyMock(page);
    await openApp(page);

    const splash = page.locator('#splash');
    await expect(splash).toBeVisible();
    await expect(splash).toContainText('Drop a file here or press Ctrl+O to open.');
    await expect(splash).not.toContainText('Cmd');
    const artLoaded = await splash
      .locator('img')
      .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0 && img.src.includes('Splash'));
    expect(artLoaded).toBe(true);

    await expect(hudButton(page, 'Edit')).toBeDisabled();
    await expect(page.locator('#btn-prev')).toBeHidden();
    await expect(page.locator('#btn-next')).toBeHidden();
    await expect(page.locator('#loading')).toBeHidden();
    await expect(page.locator('#error-card')).toBeHidden();
    await expect(page.locator('#grip')).toBeVisible();
    expect(await lastTitle(page)).toBe('Prysmix');

    await expect(page).toHaveScreenshot('splash.png');
    expect(errors).toEqual([]);
  });

  test('loading: the pill shows while the file is being opened', async ({ page }) => {
    // A slow viewer keeps the file loading until the test lets it finish.
    const slow = 'C:\\Prints\\slow print.png';
    await installTinyMock(page, { pickFile: slow, siblings: [slow, PRINT] });
    await openApp(page);
    await chooseMenu(page, 'file-open');

    const pill = page.getByRole('status');
    await expect(pill).toBeVisible();
    await expect(pill).toHaveText('Loading…');
    await expect(page.locator('#splash')).toBeHidden();
    await expect(page.locator('#btn-prev')).toBeVisible();
    await expect(page.locator('#btn-next')).toBeVisible();
    await expect(page).toHaveScreenshot('loading.png');

    await finishLoad(page, 'slow print.png');
    await expect(pill).toBeHidden();
    await expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer');
    await expect(page.locator('#error-card')).toBeHidden();
  });

  test('file open: chevrons, enabled HUD, and the viewer with no card', async ({ page }) => {
    await installTinyMock(page, { pickFile: PRINT, siblings: ['C:\\Prints\\a.png', PRINT] });
    await openApp(page);
    await openThroughDialog(page);

    await expect(page.locator('#error-card')).toBeHidden();
    await expect(page.locator('#splash')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Previous file' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Next file' })).toBeEnabled();
    for (const { name } of HUD_BUTTONS) await expect(hudButton(page, name)).toBeEnabled();
    await expect(page).toHaveScreenshot('file-open.png');
  });

  test('file open, alone in its folder: the chevrons dimmed', async ({ page }) => {
    await installTinyMock(page, { pickFile: PRINT, siblings: [PRINT] });
    await openApp(page);
    await openThroughDialog(page);

    expect(page.viewportSize()).toEqual({ width: 1024, height: 768 });
    await expect.poll(async () => (await readTinyCalls(page)).backend.some((c) => c.startsWith('listSiblingFiles'))).toBe(true);
    // spec/requirements/opening-files: the only file in its folder shows the chevrons dimmed.
    await expect(page.locator('#btn-prev')).toBeDisabled();
    await expect(page.locator('#btn-next')).toBeDisabled();
    await expect(page).toHaveScreenshot('file-open-single.png');
  });

  test('error: a file type Prysmix can’t open gets a plain-language card', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    await dropFiles(page, [UNKNOWN]);

    const card = page.locator('#error-card');
    await expect(card).toBeVisible();
    await expect(card.locator('.eyebrow')).toHaveText('assembly.xyz');
    await expect(card.locator('h1')).toHaveText('Unable to open file');
    await expect(card.locator('p')).toHaveText("This file type isn't supported.");
    await expect(hudButton(page, 'Edit')).toBeEnabled();
    await expect(page.locator('#loading')).toBeHidden();
    await expect(page).toHaveScreenshot('error.png');
  });

  test('about: credits and donation card over the open file', async ({ page }) => {
    await installTinyMock(page, { pickFile: PRINT });
    await openApp(page);
    await openThroughDialog(page);
    await chooseMenu(page, 'about');

    const dialog = page.getByRole('dialog', { name: 'Prysmix' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('VERSION 1.10.0');
    await expect(dialog).toContainText('Built by Tenuvah Designs');
    await expect(dialog.locator('dt:text-is("tinyjs") + dd')).toHaveText('MIT');
    await expect(dialog.locator('dt:text-is("txiki.js") + dd')).toHaveText('MIT');
    await expect(dialog.getByRole('img', { name: 'Scan to support Tenuvah Designs' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Buy me a coffee' })).toBeFocused();
    await expect(dialog).toContainText('Click outside or press Esc to close');
    // The viewer underneath is inert while the About box is up.
    await expect(page.locator('#viewport')).toHaveJSProperty('inert', true);
    await expect(page).toHaveScreenshot('about.png');
  });
});

test.describe('HUD', () => {
  test('every button has an icon, a label, a tooltip and an accessible name', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    for (const { name, tooltip } of HUD_BUTTONS) {
      const button = hudButton(page, name);
      await expect(button).toHaveAccessibleName(name);
      await expect(button).toHaveAttribute('title', tooltip);
      await expect(button).toHaveText(name);
      await expect(button.locator('svg')).toBeVisible();
    }
  });

  test('every button on the screen, the popups\' included, has a tooltip and an accessible name', async ({ page }) => {
    await installTinyMock(page, { pickFile: PRINT });
    await openApp(page);
    // No button can be missing from the lists, so a new one without a tooltip fails here.
    const ids = await page.locator('button').evaluateAll((buttons) => buttons.map((b) => b.id));
    expect(ids.sort()).toEqual([...SCREEN_BUTTONS, ...ABOUT_BUTTONS, ...MAKE_DEFAULT_BUTTONS].map((b) => b.id).sort());

    await openThroughDialog(page);
    for (const { id, name, tooltip } of SCREEN_BUTTONS) {
      const button = page.locator(`#${id}`);
      await expect(button).toBeVisible();
      await expect(button).toHaveAccessibleName(name);
      await expect(button).toHaveAttribute('title', tooltip);
    }

    await chooseMenu(page, 'about');
    for (const { id, name, tooltip } of ABOUT_BUTTONS) {
      const button = page.getByRole('dialog', { name: 'Prysmix' }).locator(`#${id}`);
      await expect(button).toBeVisible();
      await expect(button).toHaveAccessibleName(name);
      await expect(button).toHaveAttribute('title', tooltip);
    }

    await chooseMenu(page, 'make-default');
    for (const { id, name, tooltip } of MAKE_DEFAULT_BUTTONS) {
      const button = page.getByRole('dialog', { name: 'Make Default' }).locator(`#${id}`);
      await expect(button).toBeVisible();
      await expect(button).toHaveAccessibleName(name);
      await expect(button).toHaveAttribute('title', tooltip);
    }
  });

  test('Edit is disabled until a file is open, then opens it in its editor', async ({ page }) => {
    await installTinyMock(page, { pickFile: PRINT });
    await openApp(page);
    const edit = hudButton(page, 'Edit');
    await expect(edit).toBeDisabled();

    await openThroughDialog(page);
    await expect(edit).toBeEnabled();
    await edit.click();
    expect((await readTinyCalls(page)).opened).toEqual([PRINT]);
  });

  test('Support opens the donation page through the bridge', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    await hudButton(page, 'Support').click();
    expect((await readTinyCalls(page)).opened).toEqual([DONATE_URL]);
  });
});

test.describe('About box', () => {
  /** Every request the page makes that isn't to the app's own dev server. */
  let offsite: string[];

  test.beforeEach(async ({ page }) => {
    offsite = [];
    page.on('request', (req) => {
      const url = new URL(req.url());
      if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && url.protocol !== 'data:') offsite.push(req.url());
    });
    await installTinyMock(page);
    await openApp(page);
    await chooseMenu(page, 'about');
    await expect(aboutDialog(page)).toBeVisible();
  });

  async function expectClosed(page: Page): Promise<void> {
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.locator('#viewport')).toHaveJSProperty('inert', false);
  }

  test('credits list the libraries 1.9 ships, and tinyjs is MIT', async ({ page }) => {
    const credits = aboutDialog(page).locator('.credits');
    const rows = await credits.locator('dt').allTextContents();
    expect(rows).toEqual([
      'tinyjs',
      'txiki.js',
      '@imagemagick/magick-wasm',
      'ImageMagick',
      'three',
      '@mlightcad/libredwg-web',
      'LibreDWG',
      '@mkkellogg/gaussian-splats-3d',
      'occt-import-js',
      'OpenCascade',
      'Draco',
      'Basis Universal',
      'meshoptimizer',
      'fflate',
      'ktx-parse',
      'zstddec',
      'highlight.js',
      'papaparse',
      'pdfjs-dist',
      'Foxit fonts',
      'Liberation fonts',
      'Adobe CMaps',
      'OpenJPEG',
      'JBIG2 decoder',
      'qcms',
      'core-js',
      'marked',
      'dompurify',
      'mpegts.js',
      'es6-promise',
      'events',
      'libarchive-wasm',
      'libarchive',
      'zlib',
      'liblzma',
      'bzip2',
      'foliate-js',
      'FFmpeg',
      'Emscripten',
      'docx-preview',
      'jszip',
      'odf-kit',
      '@e965/xlsx',
      '@aiden0z/pptx-renderer',
      'mtx-decompressor',
      'echarts',
      'zrender',
      'tslib',
    ]);
    const licences = await credits.locator('dd').allTextContents();
    expect(licences[rows.indexOf('tinyjs')]).toBe('MIT');
    expect(licences[rows.indexOf('LibreDWG')]).toBe('GPL-3.0-or-later');
    expect(licences[rows.indexOf('OpenCascade')]).toBe('LGPL-2.1');
    expect(licences[rows.indexOf('pdfjs-dist')]).toBe('Apache-2.0');
    expect(licences[rows.indexOf('mpegts.js')]).toBe('Apache-2.0');
    await expect(credits).not.toContainText(/To confirm/i);
  });

  test('the coffee button is the bundled official artwork, 217 x 60, loaded from nowhere else', async ({ page }) => {
    const coffee = aboutDialog(page).getByRole('button', { name: 'Buy me a coffee' });
    await expect(coffee).toBeVisible();
    const img = coffee.getByRole('img', { name: 'Buy me a coffee' });
    await expect(img).toBeVisible();
    const art = await img.evaluate(async (el: HTMLImageElement) => {
      const bytes = await (await fetch(el.src)).arrayBuffer();
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      return {
        loaded: el.complete && el.naturalWidth > 0,
        shown: [el.getBoundingClientRect().width, el.getBoundingClientRect().height],
        path: new URL(el.src).pathname,
        sameOrigin: new URL(el.src).origin === location.origin,
        sha256: [...digest].map((b) => b.toString(16).padStart(2, '0')).join(''),
      };
    });
    // The same bytes as the official artwork kept in the design reference.
    const official = createHash('sha256')
      .update(readFileSync(new URL('../../design/default-yellow.png', import.meta.url)))
      .digest('hex');
    expect(art).toEqual({
      loaded: true,
      shown: [217, 60],
      path: '/assets/default-yellow.png',
      sameOrigin: true,
      sha256: official,
    });
    // It sits beside the QR code, on the same row.
    const qr = await aboutDialog(page).getByRole('img', { name: 'Scan to support Tenuvah Designs' }).boundingBox();
    const button = await coffee.boundingBox();
    if (!qr || !button) throw new Error('The QR code or the coffee button has no box.');
    expect(button.x).toBeGreaterThanOrEqual(qr.x + qr.width);
    expect(button.y + button.height / 2).toBeCloseTo(qr.y + qr.height / 2, 0);
    expect(offsite).toEqual([]);
  });

  test('has no Close button', async ({ page }) => {
    await expect(aboutDialog(page).getByRole('button', { name: /close/i })).toHaveCount(0);
    await expect(aboutDialog(page).getByRole('button')).toHaveCount(1);
  });

  test('closes on a click on the backdrop outside the dialog', async ({ page }) => {
    await page.locator('#about').click({ position: { x: 5, y: 5 } });
    await expectClosed(page);
  });

  test('closes on a click in the bottom-right corner, over the sizing grip', async ({ page }) => {
    const size = page.viewportSize();
    if (!size) throw new Error('No viewport size.');
    await page.mouse.click(size.width - 6, size.height - 6);
    await expectClosed(page);
  });

  test('closes with Esc', async ({ page }) => {
    await page.keyboard.press('Escape');
    await expectClosed(page);
  });

  test('stays open on a click inside the dialog', async ({ page }) => {
    await aboutDialog(page).locator('.credits').click();
    await aboutDialog(page).getByRole('heading', { name: 'Prysmix' }).click();
    await aboutDialog(page).getByText('Click outside or press Esc to close').click();
    await expect(aboutDialog(page)).toBeVisible();
    await expect(page.locator('#viewport')).toHaveJSProperty('inert', true);
  });

  test('stays open when a press inside the dialog is released over the backdrop', async ({ page }) => {
    const credits = await aboutDialog(page).locator('.credits').boundingBox();
    if (!credits) throw new Error('The credits have no box.');
    await page.mouse.move(credits.x + 10, credits.y + 10);
    await page.mouse.down();
    await page.mouse.move(5, 5);
    await page.mouse.up();
    await expect(aboutDialog(page)).toBeVisible();
  });

  test('the coffee button opens the page through the bridge and leaves the box open', async ({ page }) => {
    await aboutDialog(page).getByRole('button', { name: 'Buy me a coffee' }).click();
    expect((await readTinyCalls(page)).opened).toEqual([DONATE_URL]);
    await expect(aboutDialog(page)).toBeVisible();
    expect(offsite).toEqual([]);
  });
});

function aboutDialog(page: Page) {
  return page.getByRole('dialog', { name: 'Prysmix' });
}

test.describe('title and chevrons', () => {
  test('the title names the open file', async ({ page }) => {
    await installTinyMock(page, { pickFile: PRINT });
    await openApp(page);
    expect(await lastTitle(page)).toBe('Prysmix');
    await openThroughDialog(page);
    expect(await lastTitle(page)).toBe('Prysmix — Orbit Study.png');
    await expect(page).toHaveTitle('Prysmix — Orbit Study.png');
  });

  test('chevrons appear with a file and step through its folder', async ({ page }) => {
    const folder = ['C:\\Prints\\a.png', PRINT, 'C:\\Prints\\z.png'];
    await installTinyMock(page, { pickFile: PRINT, siblings: folder });
    await openApp(page);
    await expect(page.locator('#btn-next')).toBeHidden();
    await openThroughDialog(page);

    await page.getByRole('button', { name: 'Next file' }).click();
    await expect(page).toHaveTitle('Prysmix — z.png');
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle('Prysmix — a.png');
    await page.getByRole('button', { name: 'Previous file' }).click();
    await expect(page).toHaveTitle('Prysmix — z.png');
    expect(await lastTitle(page)).toBe('Prysmix — z.png');
  });

  test('files opened with the running app open the first of them', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    await expect(page.locator('#splash')).toBeVisible();
    await openWithApp(page, ['C:\\Prints\\sent-first.png', 'C:\\Prints\\sent-second.png']);

    await expect(page).toHaveTitle('Prysmix — sent-first.png');
    expect(await lastTitle(page)).toBe('Prysmix — sent-first.png');
  });
});

test.describe('styles', () => {
  test('styles.css defines only the design tokens it uses', () => {
    const css = readFileSync(new URL('../../src/frontend/styles.css', import.meta.url), 'utf8');
    const defined = [...css.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((m) => m[1] ?? '');
    expect(defined.length).toBeGreaterThan(0);
    const unused = defined.filter((token) => !css.includes(`var(${token})`));
    expect(unused).toEqual([]);
  });
});

test.describe('menus', () => {
  test('File has Open…, Open Recent (up to 10, then Clear Recent) and Exit; Help has Buy Me A Coffee, Keys, Make Default and About Prysmix, with icons', async ({ page }) => {
    const recent = Array.from({ length: 12 }, (_, i) => `C:\\Pics\\photo-${i}.png`);
    await installTinyMock(page, { recentFiles: recent });
    await openApp(page);

    const menu = (await readTinyCalls(page)).menus.at(-1) ?? [];
    expect(menu.map((m) => m.title ?? m.role)).toEqual(['File', 'help']);
    const [file, help] = menu;
    expect(file?.items?.map((item) => item.label ?? '—')).toEqual(['Open…', 'Open Recent', '—', 'Exit']);
    expect(file?.items?.[0]).toMatchObject({ id: 'file-open', key: 'o' });
    const submenu = file?.items?.[1]?.submenu ?? [];
    expect(submenu.slice(0, 10).map((item) => item.label)).toEqual(recent.slice(0, 10).map((p) => p.slice(8)));
    expect(submenu.slice(10)).toEqual([{ separator: true }, { id: 'recent-clear', label: 'Clear Recent' }]);
    // The icons the design names (design/help-menu.html), as tinyjs emoji menu icons.
    expect(help?.items).toEqual([
      { id: 'coffee', label: 'Buy Me A Coffee', icon: 'emoji:☕' },
      { id: 'keys', label: 'Keys', icon: 'emoji:⌨️' },
      { id: 'make-default', label: 'Make Default', icon: 'emoji:✅' },
      { id: 'about', label: 'About Prysmix', icon: 'emoji:ℹ️' },
    ]);
  });

  test('Help > Buy Me A Coffee opens the page through the bridge', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    await chooseMenu(page, 'coffee');
    expect((await readTinyCalls(page)).opened).toEqual([DONATE_URL]);
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('opening a file puts it first in Open Recent, and Clear Recent empties it', async ({ page }) => {
    await installTinyMock(page, { pickFile: PRINT, recentFiles: ['C:\\Pics\\old.png'] });
    await openApp(page);
    await openThroughDialog(page);

    const recentLabels = async (): Promise<(string | undefined)[]> => {
      const menu = (await readTinyCalls(page)).menus.at(-1);
      return menu?.[0]?.items?.[1]?.submenu?.map((item) => item.label) ?? [];
    };
    await expect.poll(recentLabels).toEqual(['Orbit Study.png', 'old.png', undefined, 'Clear Recent']);

    await chooseMenu(page, 'recent-clear');
    await expect.poll(recentLabels).toEqual(['No Recent Files']);
  });

  test('a Clear Recent that cannot be saved says so, and keeps the list to try again', async ({ page }) => {
    await installTinyMock(page, { recentFiles: ['C:\\Pics\\old.png'], unwritableKeys: ['recentFiles'] });
    await openApp(page);
    const recentLabels = async (): Promise<(string | undefined)[]> => {
      const menu = (await readTinyCalls(page)).menus.at(-1);
      return menu?.[0]?.items?.[1]?.submenu?.map((item) => item.label) ?? [];
    };
    await expect.poll(recentLabels).toEqual(['old.png', undefined, 'Clear Recent']);
    const alerts: string[] = [];
    page.on('dialog', (dialog) => { alerts.push(dialog.message()); void dialog.dismiss(); });
    await chooseMenu(page, 'recent-clear');
    await expect.poll(() => alerts.length).toBe(1);
    expect(alerts[0]).toContain("couldn't save the cleared list");
    await expect.poll(recentLabels).toEqual(['old.png', undefined, 'Clear Recent']);
  });

  test('choosing a file in Open Recent opens that file', async ({ page }) => {
    const recent = ['C:\\Pics\\first.png', 'C:\\Pics\\second.png', 'C:\\Pics\\third.png'];
    await installTinyMock(page, { recentFiles: recent });
    await openApp(page);
    await chooseMenu(page, 'recent:1');

    await expect(page).toHaveTitle('Prysmix — second.png');
    expect(await lastTitle(page)).toBe('Prysmix — second.png');
    await expect.poll(async () => (await readTinyCalls(page)).menus.at(-1)?.[0]?.items?.[1]?.submenu?.slice(0, 3).map((item) => item.label))
      .toEqual(['second.png', 'first.png', 'third.png']);
  });

  test('Exit quits through the bridge', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    await chooseMenu(page, 'file-exit');
    expect((await readTinyCalls(page)).quits).toBe(1);
  });
});
