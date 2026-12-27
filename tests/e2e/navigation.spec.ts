import { expect, test, type Page } from '@playwright/test';
import {
  chooseMenu,
  dropFiles,
  finishLoad,
  holdAnswer,
  installFakeViewers,
  installTinyMock,
  openApp,
  openWithApp,
  pushFolderChange,
  readTinyCalls,
  readViewerLog,
  releaseCall,
  releaseRecentFiles,
  settleWrite,
} from './tiny-mock';
import { fixture, openMedia, player } from './media-helpers';

const DIR = 'C:\\Pics\\';
const p = (name: string): string => DIR + name;
const FOLDER = [p('img1.png'), p('img2.png'), p('img10.mp4')];

const card = (page: Page) => page.locator('#error-card');
const shown = (page: Page) => expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer');

async function recent(page: Page): Promise<string[]> {
  const writes = (await readTinyCalls(page)).storeWrites.filter(([key]) => key === 'recentFiles');
  return (writes.at(-1)?.[1] as string[] | undefined) ?? [];
}

// The paths here are made up, so the fake viewers open them.
test.beforeEach(async ({ page }) => { await installFakeViewers(page); });

test.describe('opening', () => {
  test('launch files: the first supported of several is shown', async ({ page }) => {
    await installTinyMock(page, { launchFiles: [p('notes.doc'), p('b.png'), p('c.png')] });
    await openApp(page);
    await expect(page).toHaveTitle('Prysmix — b.png');
    await shown(page);
  });

  test('a failing backend never stops the menus or the window setting up', async ({ page }) => {
    const errors: Error[] = [];
    page.on('pageerror', (err) => errors.push(err));
    await installTinyMock(page, { failingCalls: ['consumeLaunchFiles', 'listSiblingFiles', 'fileStatus', 'watchFolder'], pickFile: p('a.png') });
    await openApp(page);
    const calls = await readTinyCalls(page);
    expect(calls.minSizes).toEqual([[640, 480]]);
    // One string, as tinyjs's log(msg) carries, with the bridge's reason in it.
    expect(calls.logs).toContain('Prysmix: Reading launch files failed: No backend call consumeLaunchFiles');
    await expect(page.locator('#splash')).toBeVisible();
    // Opening still works with no backend: the viewer gets the file.
    await chooseMenu(page, 'file-open');
    await shown(page);
    // A folder that can't be watched is logged, and the file stays shown.
    await expect.poll(async () => (await readTinyCalls(page)).logs).toContain('Prysmix: Watching the folder failed: No backend call watchFolder');
    await shown(page);
    expect(errors).toEqual([]);
  });

  test('files from a second launch: tinyjs\'s own open-files { paths } is ignored, and the queue opens', async ({ page }) => {
    const errors: Error[] = [];
    page.on('pageerror', (err) => errors.push(err));
    await installTinyMock(page);
    await openApp(page);
    await openWithApp(page, [p('readme.doc'), p('sent.png')]);
    await expect(page).toHaveTitle('Prysmix — sent.png');
    expect((await readTinyCalls(page)).backend.filter((c) => c === 'consumeLaunchFiles')).toHaveLength(2);
    expect(await readViewerLog(page)).toEqual(['load sent.png']);
    expect(errors).toEqual([]);
  });

  test('a drop before recent files have loaded waits, and keeps the stored list', async ({ page }) => {
    await installTinyMock(page, { recentFiles: [p('old.png')], holdRecentFiles: true });
    await page.goto('/');
    await dropFiles(page, [p('early.png')]);
    await page.waitForTimeout(100);
    expect((await readTinyCalls(page)).storeWrites.filter(([key]) => key === 'recentFiles')).toEqual([]);
    await releaseRecentFiles(page);
    await expect(page).toHaveTitle('Prysmix — early.png');
    await expect.poll(() => recent(page)).toEqual([p('early.png'), p('old.png')]);
  });

  test('a file dropped while the launch files are fetched wins over them', async ({ page }) => {
    await installTinyMock(page, { launchFiles: [p('launch.png')], heldCalls: ['consumeLaunchFiles'] });
    await openApp(page);
    await dropFiles(page, [p('dropped.png')]);
    await shown(page);
    await releaseCall(page, 'consumeLaunchFiles');
    await page.waitForTimeout(100);
    await expect(page).toHaveTitle('Prysmix — dropped.png');
    expect(await readViewerLog(page)).toEqual(['load dropped.png']);
    expect(await recent(page)).toEqual([p('dropped.png')]);
    expect((await readTinyCalls(page)).backend.filter((c) => c.startsWith('watchFolder'))).toEqual([`watchFolder ${p('dropped.png')}`]);
  });

  test('a file dropped while a reloaded page asks what it showed wins over that', async ({ page }) => {
    await installTinyMock(page, { restore: p('before.png'), heldCalls: ['restoreAfterReload'] });
    await openApp(page);
    await expect.poll(async () => (await readTinyCalls(page)).backend).toContain('restoreAfterReload');
    await dropFiles(page, [p('dropped.png')]);
    await shown(page);
    await releaseCall(page, 'restoreAfterReload');
    await page.waitForTimeout(100);
    await expect(page).toHaveTitle('Prysmix — dropped.png');
    expect(await readViewerLog(page)).toEqual(['load dropped.png']);
  });

  test('a file sent while a reloaded page asks what it showed wins over that, whichever answer comes first', async ({ page }) => {
    await installTinyMock(page, { restore: p('before.png'), heldCalls: ['restoreAfterReload'] });
    await openApp(page);
    await expect.poll(async () => (await readTinyCalls(page)).backend).toContain('restoreAfterReload');
    // The queue is read for the new file, and before that is answered, what the page showed is.
    await holdAnswer(page, 'consumeLaunchFiles');
    await openWithApp(page, [p('sent.png')]);
    await expect.poll(async () => (await readTinyCalls(page)).backend.filter((c) => c === 'consumeLaunchFiles')).toHaveLength(2);
    await releaseCall(page, 'restoreAfterReload');
    await page.waitForTimeout(100);
    expect(await readViewerLog(page)).toEqual([]);
    await releaseCall(page, 'consumeLaunchFiles');
    await expect(page).toHaveTitle('Prysmix — sent.png');
    await shown(page);
    expect(await readViewerLog(page)).toEqual(['load sent.png']);
    expect(await recent(page)).toEqual([p('sent.png')]);
  });

  test('a file sent while the one before it is still being read is the one that opens', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    await holdAnswer(page, 'consumeLaunchFiles');
    await openWithApp(page, [p('one.png')]);
    await expect.poll(async () => (await readTinyCalls(page)).backend.filter((c) => c === 'consumeLaunchFiles')).toHaveLength(2);
    await openWithApp(page, [p('two.png')]);
    await releaseCall(page, 'consumeLaunchFiles');
    await expect(page).toHaveTitle('Prysmix — two.png');
    await shown(page);
    expect(await readViewerLog(page)).toEqual(['load two.png']);
  });

  test('before the window is ready, the last of a launch file, a drop and a file sent wins', async ({ page }) => {
    await installTinyMock(page, { launchFiles: [p('slow launch.png')], holdRecentFiles: true });
    await page.goto('/');
    await dropFiles(page, [p('dropped.png')]);
    await releaseRecentFiles(page);
    await expect(page).toHaveTitle('Prysmix — dropped.png');
    await shown(page);

    await page.reload();
    await dropFiles(page, [p('dropped.png')]);
    await openWithApp(page, [p('sent.png')]);
    await releaseRecentFiles(page);
    // Both launch files are in the queue; the first of them is what a launch opens.
    await expect(page).toHaveTitle('Prysmix — slow launch.png');
  });

  test('a file sent by a second launch wins over a drop still being listed, and two launches open the first file', async ({ page }) => {
    await installTinyMock(page, { folders: { 'C:\\Pics': FOLDER }, heldCalls: ['listFolder'] });
    await openApp(page);
    await dropFiles(page, ['C:\\Pics']);
    await openWithApp(page, [p('sent.png')]);
    await expect(page).toHaveTitle('Prysmix — sent.png');
    await releaseCall(page, 'listFolder');
    await page.evaluate(([one, two]) => {
      const w = window as unknown as { __tinyOpenFiles: (paths: string[]) => void };
      w.__tinyOpenFiles([one ?? '']);
      w.__tinyOpenFiles([two ?? '']);
    }, [p('one.png'), p('two.png')]);
    await expect(page).toHaveTitle('Prysmix — one.png');
  });

  test('a stored recentFiles of null is rewritten as [], and no other key is touched', async ({ page }) => {
    await installTinyMock(page, { recentFiles: null, windowCentred: true });
    await openApp(page);
    await expect.poll(async () => (await readTinyCalls(page)).storeWrites).toEqual([['recentFiles', []]]);
    const stored = await page.evaluate(() => sessionStorage.getItem('__tinyStore'));
    expect(JSON.parse(stored ?? '[]')).toEqual([['recentFiles', []], ['windowCentred', true]]);
  });

  test('a mixed drop shows the file this release can view, not the unknown one dropped before it', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    await dropFiles(page, [p('notes.xyz'), p('photo.png')]);
    await expect(page).toHaveTitle('Prysmix — photo.png');
    await shown(page);
  });

  test('the Open dialog offers only the types this release can view', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    await chooseMenu(page, 'file-open');
    await expect.poll(async () => (await readTinyCalls(page)).dialogTypes.length).toBe(1);
    const [types = []] = (await readTinyCalls(page)).dialogTypes;
    expect(types).toEqual(expect.arrayContaining(['png', 'tif', 'mp4', 'mp3', 'dxf', 'dwg', 'glb', 'stl']));
    expect(types).toEqual(expect.arrayContaining(['splat', 'ksplat', 'spz']));
    expect(types).toEqual(expect.arrayContaining(['step', 'stp', 'iges', 'igs', 'brep', 'brp']));
    // An .obj's material file isn't opened on its own.
    expect(types).not.toContain('mtl');
  });

  test('dropping several files shows the first supported one', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    await dropFiles(page, [p('a.doc'), p('b.webp'), p('c.png')]);
    await expect(page).toHaveTitle('Prysmix — b.webp');
    await shown(page);
  });

  test('dropping a folder shows the first supported file in it', async ({ page }) => {
    await installTinyMock(page, { folders: { 'C:\\Pics': FOLDER }, siblings: FOLDER });
    await openApp(page);
    await dropFiles(page, ['C:\\Pics']);
    await expect(page).toHaveTitle('Prysmix — img1.png');
    expect((await readTinyCalls(page)).backend).toContain('listFolder C:\\Pics');
  });

  test('dropping a folder named like a file opens the first file in it, not the folder as a file', async ({ page }) => {
    const inside = FOLDER.map((f) => f.replace('C:\\Pics', 'C:\\docs.txt'));
    await installTinyMock(page, { folders: { 'C:\\docs.txt': inside }, siblings: inside });
    await openApp(page);
    await dropFiles(page, ['C:\\docs.txt']);
    await expect(page).toHaveTitle('Prysmix — img1.png');
    expect((await readTinyCalls(page)).backend).toContain('listFolder C:\\docs.txt');
  });

  test('dropping only unknown files gives the first the "not supported" card', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    await dropFiles(page, [p('a.xyz'), p('b.doc')]);
    await expect(card(page).locator('.eyebrow')).toHaveText('a.xyz');
    await expect(card(page).locator('p')).toHaveText("This file type isn't supported.");
  });

  test('a dropped file is not checked first: the viewer reports why it can\'t open it', async ({ page }) => {
    await installTinyMock(page, { missing: [p('no-permission.png')] });
    await openApp(page);
    await dropFiles(page, [p('no-permission.png')]);
    await expect(card(page).locator('p')).toHaveText("Prysmix doesn't have permission to open this file.");
    expect((await readTinyCalls(page)).backend.filter((c) => c.startsWith('fileStatus'))).toEqual([]);
    await expect.poll(() => recent(page)).toEqual([p('no-permission.png')]);
  });

  test('a folder drop overtaken while its folder is listed opens nothing', async ({ page }) => {
    await installTinyMock(page, { folders: { 'C:\\Pics': FOLDER } });
    await openApp(page);
    // The second drop lands while the first is still waiting for its folder list.
    await page.evaluate(() => {
      const w = window as unknown as { __tinyDrop: (paths: string[]) => void };
      w.__tinyDrop(['C:\\Pics']);
      w.__tinyDrop(['C:\\Elsewhere\\later.png']);
    });
    await expect(page).toHaveTitle('Prysmix — later.png');
    await page.waitForTimeout(100);
    await expect(page).toHaveTitle('Prysmix — later.png');
  });
  test('Open... and Open Recent show the chosen file', async ({ page }) => {
    await installTinyMock(page, { pickFile: p('picked.webp'), recentFiles: [p('old.gif')] });
    await openApp(page);
    await chooseMenu(page, 'file-open');
    await expect(page).toHaveTitle('Prysmix — picked.webp');
    await expect.poll(() => recent(page)).toEqual([p('picked.webp'), p('old.gif')]);
    await chooseMenu(page, 'recent:1');
    await expect(page).toHaveTitle('Prysmix — old.gif');
    await shown(page);
  });
});

test.describe('viewers', () => {
  test('the old viewer is disposed before the next loads', async ({ page }) => {
    await installTinyMock(page, { siblings: FOLDER, launchFiles: [FOLDER[0] ?? ''] });
    await openApp(page);
    await shown(page);
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle('Prysmix — img2.png');
    await expect.poll(() => readViewerLog(page)).toEqual(['load img1.png', 'dispose img1.png', 'load img2.png']);
  });

  test('a slow load overtaken by a newer file never reaches the screen', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    await dropFiles(page, [p('slow.png')]);
    await expect(page.getByRole('status')).toBeVisible();
    await dropFiles(page, [p('damaged.png')]);
    await expect(card(page).locator('.eyebrow')).toHaveText('damaged.png');

    await finishLoad(page, 'slow.png');
    await page.waitForTimeout(100);
    // Still the newer file's card and title, and the slow one was aborted and freed.
    await expect(card(page)).toBeVisible();
    await expect(page).toHaveTitle('Prysmix — damaged.png');
    expect(await readViewerLog(page)).toEqual(['load slow.png', 'abort slow.png', 'load damaged.png', 'dispose damaged.png', 'dispose slow.png']);
    expect(await recent(page)).toEqual([p('damaged.png')]);
  });

  test('F fits and 1 shows actual size, on the current viewer', async ({ page }) => {
    await installTinyMock(page, { launchFiles: [p('a.png')] });
    await openApp(page);
    await shown(page);
    await page.keyboard.press('f');
    await page.keyboard.press('1');
    await page.keyboard.press('Control+f');
    await expect.poll(() => readViewerLog(page)).toEqual(['load a.png', 'fit a.png', 'actualSize a.png']);
  });

  const CAUSES = [
    ['no-permission.png', "Prysmix doesn't have permission to open this file."],
    ['damaged.png', "This file looks damaged, or it's in a version of the format Prysmix can't read."],
    ['codec.png', "This video (or audio) uses a format your computer can't play."],
    ['too-large.png', 'This file is too large for Prysmix to show.'],
    ['not-found.png', "This file can't be found. It may have been moved or deleted."],
  ] as const;
  for (const [name, sentence] of CAUSES) {
    test(`a viewer's ${name.split('.')[0] ?? ''} error shows its sentence, with Edit enabled`, async ({ page }) => {
      await installTinyMock(page);
      await openApp(page);
      await dropFiles(page, [p(name)]);
      await expect(card(page).locator('.eyebrow')).toHaveText(name);
      await expect(card(page).locator('p')).toHaveText(sentence);
      await expect(page.locator('#btn-edit')).toBeEnabled();
    });
  }
});

test.describe('error cards from the shell', () => {
  test('a type Prysmix doesn\'t know says "not supported"; Edit stays enabled', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    await dropFiles(page, [p('notes.xyz')]);
    await expect(card(page).locator('p')).toHaveText("This file type isn't supported.");
    await expect(page.locator('#btn-edit')).toBeEnabled();
  });

  test('an empty dropped folder gets the "not supported" card, not "can\'t be found"', async ({ page }) => {
    await installTinyMock(page, { folders: { 'C:\\Empty': [] } });
    await openApp(page);
    await dropFiles(page, ['C:\\Empty']);
    await expect(card(page).locator('p')).toHaveText("This file type isn't supported.");
  });

  test('the F and 1 keys do nothing harmful when the viewer has no fit or actual size', async ({ page }) => {
    const errors: Error[] = [];
    page.on('pageerror', (err) => errors.push(err));
    await installTinyMock(page, { launchFiles: [p('nofit.png')] });
    await openApp(page);
    await shown(page);
    await page.keyboard.press('f');
    await page.keyboard.press('1');
    await expect(page).toHaveTitle('Prysmix — nofit.png');
    expect(await readViewerLog(page)).toEqual(['load nofit.png']);
    expect(errors).toEqual([]);
  });
});

test.describe('stepping', () => {
  async function openInFolder(page: Page, file: string, siblings = FOLDER): Promise<void> {
    await installTinyMock(page, { siblings, launchFiles: [file] });
    await openApp(page);
    await expect(page).toHaveTitle(`Prysmix — ${file.slice(DIR.length)}`);
  }

  test('arrows and chevrons step in the backend\'s order and wrap round both ends', async ({ page }) => {
    await openInFolder(page, p('img10.mp4'));
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle('Prysmix — img1.png');
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveTitle('Prysmix — img10.mp4');
    await page.getByRole('button', { name: 'Previous file' }).click();
    await expect(page).toHaveTitle('Prysmix — img2.png');
    await page.getByRole('button', { name: 'Next file' }).click();
    await expect(page).toHaveTitle('Prysmix — img10.mp4');
    // Stepping uses the list made when the file was opened: it isn't listed again.
    expect((await readTinyCalls(page)).backend.filter((c) => c.startsWith('listSiblingFiles'))).toHaveLength(1);
  });

  test('arrows over a focused video step, and the player never gets them to seek', async ({ page }) => {
    const video = fixture('video/sample.webm');
    await openMedia(page, [video, p('next.png')]);
    await shown(page);
    // A listener on the video itself runs after the page's capture-phase handlers and before the player's own.
    await player(page).evaluate((el) => {
      const seen: boolean[] = ((window as unknown as { __arrowPrevented: boolean[] }).__arrowPrevented = []);
      el.addEventListener('keydown', (e) => { seen.push(e.defaultPrevented); });
      el.focus();
    });
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle('Prysmix — next.png');
    expect(await page.evaluate(() => (window as unknown as { __arrowPrevented: boolean[] }).__arrowPrevented)).toEqual([true]);
  });

  for (const modifier of ['Control', 'Alt', 'Shift']) {
    test(`arrows do nothing with ${modifier} held`, async ({ page }) => {
      await openInFolder(page, p('img1.png'));
      await page.keyboard.press(`${modifier}+ArrowRight`);
      await page.keyboard.press(`${modifier}+ArrowLeft`);
      await page.waitForTimeout(100);
      await expect(page).toHaveTitle('Prysmix — img1.png');
    });
  }

  test('the only file in its folder: chevrons dimmed, arrows do nothing', async ({ page }) => {
    await openInFolder(page, p('img1.png'), [p('img1.png')]);
    await expect(page.locator('#btn-prev')).toBeVisible();
    await expect(page.locator('#btn-prev')).toBeDisabled();
    await expect(page.locator('#btn-next')).toBeDisabled();
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(100);
    await expect(page).toHaveTitle('Prysmix — img1.png');
    await expect(page.locator('#btn-next')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  });

  test('a file of a type the folder list leaves out steps from its natural place', async ({ page }) => {
    await openInFolder(page, p('img5.xyz'));
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle('Prysmix — img10.mp4');
  });

  test('opening a file from another folder drops the old folder\'s list', async ({ page }) => {
    await installTinyMock(page, { siblings: { 'C:\\Pics': FOLDER }, launchFiles: [p('img2.png')] });
    await openApp(page);
    await expect(page.locator('#btn-next')).toBeEnabled();
    // D:\Other can't be listed (the mock rejects), and x.xyz is a type Prysmix doesn't know.
    await dropFiles(page, ['D:\\Other\\x.xyz']);
    await expect(card(page).locator('.eyebrow')).toHaveText('x.xyz');
    await expect(page.locator('#btn-prev')).toBeDisabled();
    await expect(page.locator('#btn-next')).toBeDisabled();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(100);
    await expect(page).toHaveTitle('Prysmix — x.xyz');
    expect((await readTinyCalls(page)).backend.filter((c) => c.startsWith('listSiblingFiles'))).toEqual([
      `listSiblingFiles ${p('img2.png')}`,
      'listSiblingFiles D:\\Other\\x.xyz',
    ]);
  });
});

test.describe('live folder', () => {
  const PICS = 'C:\\Pics';

  /** Opens `file` from outside, with `siblings` as its folder's list, and waits until its folder is watched. */
  async function watching(page: Page, file: string, siblings: string[], recentFiles: string[] = []): Promise<void> {
    await installTinyMock(page, { siblings, launchFiles: [file], recentFiles });
    await openApp(page);
    await shown(page);
    await expect.poll(async () => (await readTinyCalls(page)).backend).toContain(`watchFolder ${file}`);
  }

  test('a new file is reached with the right arrow, and the shown file isn\'t loaded again', async ({ page }) => {
    await watching(page, p('a.png'), [p('a.png'), p('c.png')]);
    await pushFolderChange(page, PICS, [p('a.png'), p('b.png'), p('c.png')]);
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle('Prysmix — b.png');
    await shown(page);
    expect(await readViewerLog(page)).toEqual(['load a.png', 'dispose a.png', 'load b.png']);
  });

  test('dimmed chevrons light up when a second file arrives', async ({ page }) => {
    await watching(page, p('a.png'), [p('a.png')]);
    await expect(page.locator('#btn-next')).toBeDisabled();
    await pushFolderChange(page, PICS, [p('a.png'), p('b.png')]);
    await expect(page.locator('#btn-prev')).toBeEnabled();
    await expect(page.locator('#btn-next')).toBeEnabled();
    expect(await readViewerLog(page)).toEqual(['load a.png']);
  });

  test('deleting the shown file shows the next one and removes it from Open Recent', async ({ page }) => {
    await watching(page, p('b.png'), [p('a.png'), p('b.png'), p('c.png')], [p('old.png')]);
    await expect.poll(() => recent(page)).toEqual([p('b.png'), p('old.png')]);
    await pushFolderChange(page, PICS, [p('a.png'), p('c.png')]);
    await expect(page).toHaveTitle('Prysmix — c.png');
    await shown(page);
    await expect.poll(() => recent(page)).toEqual([p('c.png'), p('old.png')]);
    const submenu = (await readTinyCalls(page)).menus.at(-1)?.[0]?.items?.[1]?.submenu;
    expect(submenu?.map((item) => item.label)).toEqual(['c.png', 'old.png', undefined, 'Clear Recent']);
    // Stepping uses the new list: b.png is gone from it.
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveTitle('Prysmix — a.png');
  });

  test('deleting the last file shows the "can\'t be found" card, until a file arrives', async ({ page }) => {
    await watching(page, p('a.png'), [p('a.png')]);
    await pushFolderChange(page, PICS, []);
    await expect(card(page).locator('.eyebrow')).toHaveText('a.png');
    await expect(card(page).locator('p')).toHaveText("This file can't be found. It may have been moved or deleted.");
    await expect(page.locator('#btn-prev')).toBeDisabled();
    await expect(page.locator('#btn-next')).toBeDisabled();
    expect(await readViewerLog(page)).toEqual(['load a.png', 'dispose a.png']);
    await expect.poll(() => recent(page)).toEqual([]);

    await pushFolderChange(page, PICS, [p('b.png')]);
    await expect(page.locator('#btn-next')).toBeEnabled();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle('Prysmix — b.png');
    await shown(page);
  });

  for (const [what, supersede] of [
    ['a step', (page: Page) => page.keyboard.press('ArrowRight')],
    ['Open', (page: Page) => chooseMenu(page, 'file-open')],
    ['Open Recent', (page: Page) => chooseMenu(page, 'recent:1')],
  ] as const) {
    test(`the folder is still followed after ${what} overtakes a slow drop`, async ({ page }) => {
      const files = [p('a.png'), p('b.png')];
      await installTinyMock(page, { siblings: files, launchFiles: [p('a.png')], recentFiles: [p('b.png')], pickFile: p('b.png'), folders: { 'D:\\Slow': ['D:\\Slow\\late.png'] }, heldCalls: ['listFolder'] });
      await openApp(page);
      await shown(page);
      await dropFiles(page, ['D:\\Slow']);
      await expect.poll(async () => (await readTinyCalls(page)).backend).toContain('listFolder D:\\Slow');
      await supersede(page);
      await expect(page).toHaveTitle('Prysmix — b.png');
      await shown(page);
      await releaseCall(page, 'listFolder');
      await page.waitForTimeout(100);
      await expect(page).toHaveTitle('Prysmix — b.png');
      await pushFolderChange(page, PICS, []);
      await expect(card(page).locator('p')).toHaveText("This file can't be found. It may have been moved or deleted.");
      await expect(page.locator('#btn-next')).toBeDisabled();
      await pushFolderChange(page, PICS, files);
      await shown(page);
      await expect(page).toHaveTitle('Prysmix — b.png');
    });
  }

  test('a 500-file batch applies at once, and stepping reaches its files', async ({ page }) => {
    await watching(page, p('a.png'), [p('a.png')]);
    const batch = Array.from({ length: 500 }, (_, i) => p(`shot${i + 1}.png`));
    await pushFolderChange(page, PICS, [p('a.png'), ...batch]);
    await expect(page.locator('#btn-next')).toBeEnabled();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle('Prysmix — shot1.png');
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveTitle('Prysmix — a.png');
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveTitle('Prysmix — shot500.png');
    expect((await readTinyCalls(page)).backend.filter((c) => c.startsWith('listSiblingFiles'))).toHaveLength(1);
  });

  test('an event for another folder, or with no file shown, changes nothing', async ({ page }) => {
    const errors: Error[] = [];
    page.on('pageerror', (err) => errors.push(err));
    await installTinyMock(page, { siblings: [p('a.png')] });
    await openApp(page);
    await pushFolderChange(page, PICS, []);
    await expect(page.locator('#splash')).toBeVisible();

    await dropFiles(page, [p('a.png')]);
    await shown(page);
    await expect.poll(async () => (await readTinyCalls(page)).backend).toContain(`watchFolder ${p('a.png')}`);
    await pushFolderChange(page, 'D:\\Other', ['D:\\Other\\x.png', 'D:\\Other\\y.png']);
    await pushFolderChange(page, `${PICS}\\Sub`, []);
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(100);
    await expect(page).toHaveTitle('Prysmix — a.png');
    await shown(page);
    await expect(page.locator('#btn-next')).toBeDisabled();
    expect(await readViewerLog(page)).toEqual(['load a.png']);
    expect(errors).toEqual([]);
  });
});

test.describe('recent files', () => {
  test('a missing recent file shows its card and leaves the list', async ({ page }) => {
    await installTinyMock(page, { recentFiles: [p('a.png'), p('gone.png')], missing: [p('gone.png')] });
    await openApp(page);
    await chooseMenu(page, 'recent:1');
    await expect(card(page).locator('p')).toHaveText("This file can't be found. It may have been moved or deleted.");
    await expect.poll(() => recent(page)).toEqual([p('a.png')]);
  });

  test('an unreadable recent file shows the "no permission" card and stays in the list', async ({ page }) => {
    await installTinyMock(page, { recentFiles: [p('a.png'), p('locked.png')], unreadable: [p('locked.png')] });
    await openApp(page);
    await chooseMenu(page, 'recent:1');
    await expect(card(page).locator('p')).toHaveText("Prysmix doesn't have permission to open this file.");
    await expect.poll(() => recent(page)).toEqual([p('locked.png'), p('a.png')]);
    expect((await readTinyCalls(page)).backend).toContain(`fileStatus ${p('locked.png')}`);
  });

  test('an error card other than "not found" still joins the list', async ({ page }) => {
    await installTinyMock(page);
    await openApp(page);
    await dropFiles(page, [p('a.xyz')]);
    await expect(card(page)).toBeVisible();
    await expect.poll(() => recent(page)).toEqual([p('a.xyz')]);
  });

  test.describe('when Clear Recent could not be saved', () => {
    const labels = async (page: Page): Promise<(string | undefined)[]> =>
      (await readTinyCalls(page)).menus.at(-1)?.[0]?.items?.[1]?.submenu?.map((item) => item.label) ?? [];
    let alerts: string[];
    test.beforeEach(async ({ page }) => {
      alerts = [];
      page.on('dialog', (dialog) => { alerts.push(dialog.message()); void dialog.dismiss(); });
      await installTinyMock(page, { recentFiles: [p('a.png')], pickFile: p('b.png'), holdRecentWrites: true });
      await openApp(page);
      await chooseMenu(page, 'recent-clear');
      await chooseMenu(page, 'file-open');
      await shown(page);
    });

    test('a file opened since stays listed, and once its list is saved the old one is gone for good', async ({ page }) => {
      await settleWrite(page, 2, false);
      await settleWrite(page, 2, true);
      await page.waitForTimeout(100);
      expect(await labels(page)).toEqual(['b.png', undefined, 'Clear Recent']);
      expect(alerts).toEqual([]);
      await page.reload();
      await expect.poll(() => labels(page)).toEqual(['b.png', undefined, 'Clear Recent']);
    });

    test('and nor could the list after it, the user is told once, and the menu has all of both', async ({ page }) => {
      await settleWrite(page, 2, false);
      expect(alerts).toEqual([]);
      await settleWrite(page, 2, false);
      await expect.poll(() => alerts.length).toBe(1);
      expect(await labels(page)).toEqual(['b.png', 'a.png', undefined, 'Clear Recent']);
    });
  });

  test('no repeats, newest first, at most 10', async ({ page }) => {
    const twelve = Array.from({ length: 12 }, (_, i) => p(`f${i}.png`));
    await installTinyMock(page, { recentFiles: [...twelve, twelve[0]] });
    await openApp(page);
    await dropFiles(page, [p('f3.png')]);
    await shown(page);
    await expect.poll(() => recent(page)).toEqual([p('f3.png'), ...twelve.slice(0, 10).filter((f) => f !== p('f3.png'))]);
  });

  for (const stored of [null, undefined, 'not a list']) {
    test(`a stored value of ${String(stored)} reads as no recent files`, async ({ page }) => {
      await installTinyMock(page, stored === undefined ? {} : { recentFiles: stored });
      await openApp(page);
      const submenu = (await readTinyCalls(page)).menus.at(-1)?.[0]?.items?.[1]?.submenu;
      expect(submenu).toEqual([{ id: 'recent-empty', label: 'No Recent Files', enabled: false }]);
    });
  }
});
