import { expect, test, type Locator, type Page } from '@playwright/test';
import { KEY_GROUPS, KEY_ROWS } from '../../src/frontend/help/keys';
import { chooseMenu, installFakeViewers, installTinyMock, openApp, readTinyCalls, type TinyMockOptions } from './tiny-mock';

const PRINT = 'C:\\Prints\\Orbit Study.png';
const DEFAULT_APPS_URL = 'ms-settings:defaultapps';

function keysDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Keys' });
}

function makeDefaultDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Make Default' });
}

/** A key table row as the popup should read: key caps joined with " + ", ways with " / ". */
function rowText(row: (typeof KEY_ROWS)[number]): [string, string] {
  return [row.press.map((parts) => parts.join(' + ')).join(' / '), row.does];
}

async function openWithFile(page: Page, os?: TinyMockOptions['os']): Promise<void> {
  await installFakeViewers(page);
  await installTinyMock(page, { pickFile: PRINT, os });
  await openApp(page);
  await chooseMenu(page, 'file-open');
  await expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer');
}

async function expectClosed(page: Page): Promise<void> {
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.locator('#viewport')).toHaveJSProperty('inert', false);
}

/** The two ways every popup closes, and the click that mustn't close it. */
function closesLikeTheAboutBox(open: (page: Page) => Promise<Locator>, inside: (dialog: Locator) => Locator): void {
  test('stays open on a click inside, and on a press inside released over the backdrop', async ({ page }) => {
    const dialog = await open(page);
    await inside(dialog).click();
    await dialog.getByText('Click outside or press Esc to close').click();
    await expect(dialog).toBeVisible();
    const box = await inside(dialog).boundingBox();
    if (!box) throw new Error('The popup\'s content has no box.');
    await page.mouse.move(box.x + 5, box.y + 5);
    await page.mouse.down();
    await page.mouse.move(5, 5);
    await page.mouse.up();
    await expect(dialog).toBeVisible();
    await expect(page.locator('#viewport')).toHaveJSProperty('inert', true);
  });

  test('closes with Esc', async ({ page }) => {
    await open(page);
    await page.keyboard.press('Escape');
    await expectClosed(page);
  });

  test('closes on a click on the backdrop outside the dialog', async ({ page }) => {
    await open(page);
    await page.mouse.click(5, 5);
    await expectClosed(page);
  });

  test('has no Close button', async ({ page }) => {
    const dialog = await open(page);
    await expect(dialog.getByRole('button', { name: /close/i })).toHaveCount(0);
  });
}

test.describe('Keys popup', () => {
  async function openKeys(page: Page): Promise<Locator> {
    await openWithFile(page);
    await chooseMenu(page, 'keys');
    await expect(keysDialog(page)).toBeVisible();
    return keysDialog(page);
  }

  test('Help > Keys lists every key in the key table, grouped as the spec says', async ({ page }) => {
    const dialog = await openKeys(page);
    await expect(page.locator('#viewport')).toHaveJSProperty('inert', true);
    await expect(dialog.getByRole('region', { name: 'Keyboard and mouse controls' })).toBeFocused();
    await expect(dialog.locator('h2')).toHaveText([...KEY_GROUPS]);

    for (const group of KEY_GROUPS) {
      const section = dialog.locator('section', { has: page.locator('h2', { hasText: group }) });
      const rows = await section.locator('dl > div').evaluateAll((items) =>
        items.map((item) => [item.querySelector('dt')?.textContent ?? '', item.querySelector('dd')?.textContent ?? '']));
      expect(rows, group).toEqual(KEY_ROWS.filter((row) => row.group === group).map(rowText));
    }
    // Keys are key caps; the mouse's gestures are plain words.
    // Ctrl is a cap in Ctrl + O, Ctrl + Wheel and Ctrl + C.
    await expect(dialog.locator('kbd', { hasText: /^Ctrl$/ })).toHaveCount(3);
    await expect(dialog.locator('kbd', { hasText: /drag|Wheel/ })).toHaveCount(0);
    await expect(dialog).toContainText('Left-drag');
    await expect(dialog).toContainText('Right-drag / Shift + drag');
    await expect(dialog).toContainText('Ctrl + Wheel');
    await expect(page).toHaveScreenshot('keys.png');
  });

  test('F1 opens it, and F1 again leaves it open', async ({ page }) => {
    await openWithFile(page);
    await page.keyboard.press('F1');
    await expect(keysDialog(page)).toBeVisible();
    await page.keyboard.press('F1');
    await expect(keysDialog(page)).toBeVisible();
    // The keys underneath don't act while it's up.
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('s');
    await expect(page.locator('.snipping')).toHaveCount(0);
  });

  test('opening it from the menu over the About box swaps one for the other', async ({ page }) => {
    await openWithFile(page);
    await chooseMenu(page, 'about');
    await expect(page.getByRole('dialog', { name: 'Prysmix' })).toBeVisible();
    await chooseMenu(page, 'keys');
    await expect(keysDialog(page)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expectClosed(page);
  });

  closesLikeTheAboutBox(openKeys, (dialog) => dialog.locator('section').first());
});

test.describe('Make Default popup', () => {
  async function openMakeDefault(page: Page, os?: TinyMockOptions['os']): Promise<Locator> {
    await openWithFile(page, os);
    await chooseMenu(page, 'make-default');
    await expect(makeDefaultDialog(page)).toBeVisible();
    return makeDefaultDialog(page);
  }

  test('Help > Make Default shows both ways to make Prysmix the default', async ({ page }) => {
    const dialog = await openMakeDefault(page);
    await expect(page.locator('#viewport')).toHaveJSProperty('inert', true);
    await expect(dialog.locator('h2:visible')).toHaveText(['Start from a file', 'Choose by file type']);
    // Prysmix doesn't register itself on Windows: the first time, it is browsed to.
    await expect(dialog).toContainText("Right-click the file and select Open with, then Choose another app. If Prysmix isn't listed, select Choose an app on your PC and browse to prysmix.exe. Then click Always.");
    await expect(dialog).toContainText('Once Prysmix has opened a file that way, in Windows Settings, open Apps, then Default apps. Choose a file type and select Prysmix.');
    await expect(dialog).not.toContainText('file manager', { useInnerText: true });
    const button = dialog.getByRole('button', { name: 'Open Default apps settings' });
    await expect(button).toBeFocused();
    await expect(dialog.getByRole('button')).toHaveCount(1);
    await expect(page).toHaveScreenshot('make-default.png');
  });

  test('on Linux it explains the file manager\'s Open with > Set as default, with no button', async ({ page }) => {
    const dialog = await openMakeDefault(page, 'linux');
    await expect(page.locator('#viewport')).toHaveJSProperty('inert', true);
    await expect(dialog.locator('h2:visible')).toHaveText(['Start from a file']);
    await expect(dialog).toContainText('In your file manager, right-click the file and select Open with, then Set as default. Select Prysmix.');
    await expect(dialog).not.toContainText('Windows', { useInnerText: true });
    await expect(dialog.getByRole('button')).toHaveCount(0);
    await expect(dialog.getByRole('region', { name: 'Make Prysmix the default' })).toBeFocused();
  });

  test('on macOS it explains Finder\'s Get Info > Open with > Change All, with no button', async ({ page }) => {
    const dialog = await openMakeDefault(page, 'macos');
    await expect(page.locator('#viewport')).toHaveJSProperty('inert', true);
    await expect(dialog.locator('h2:visible')).toHaveText(['Start from a file']);
    await expect(dialog).toContainText('In Finder, select a file of that kind and choose File, then Get Info. Under Open with, choose Prysmix, then click Change All.');
    await expect(dialog).not.toContainText('Windows', { useInnerText: true });
    await expect(dialog).not.toContainText('file manager', { useInnerText: true });
    await expect(dialog.getByRole('button')).toHaveCount(0);
    await expect(dialog.getByRole('region', { name: 'Make Prysmix the default' })).toBeFocused();
  });

  test('its button asks the OS to open ms-settings:defaultapps and nothing else', async ({ page }) => {
    const dialog = await openMakeDefault(page);
    const before = await readTinyCalls(page);
    await dialog.getByRole('button', { name: 'Open Default apps settings' }).click();
    const after = await readTinyCalls(page);
    expect(after.opened.slice(before.opened.length)).toEqual([DEFAULT_APPS_URL]);
    // No backend call, store write or anything else that could set a default.
    expect(after.backend).toEqual(before.backend);
    expect(after.storeWrites).toEqual(before.storeWrites);
    expect(after.logs).toEqual(before.logs);
    await expect(dialog).toBeVisible();
  });

  closesLikeTheAboutBox(openMakeDefault, (dialog) => dialog.locator('.credits'));
});

test.describe('the popups at the 640 x 480 minimum', () => {
  test.use({ viewport: { width: 640, height: 480 } });

  const popupsToFit: { id: string; name: string; os?: TinyMockOptions['os'] }[] = [
    { id: 'keys', name: 'Keys' },
    { id: 'make-default', name: 'Make Default' },
    { id: 'make-default', name: 'Make Default', os: 'linux' },
    { id: 'make-default', name: 'Make Default', os: 'macos' },
  ];
  for (const { id, name, os } of popupsToFit) {
    test(`${name}${os ? ` on ${os}` : ''} fits, with nothing cut off or scrolled away`, async ({ page }) => {
      await openWithFile(page, os);
      await chooseMenu(page, id);
      const dialog = page.getByRole('dialog', { name });
      await expect(dialog).toBeVisible();
      const box = await dialog.boundingBox();
      if (!box) throw new Error(`${name} has no box.`);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(640);
      expect(box.y + box.height).toBeLessThanOrEqual(480);
      // Neither the card nor anything in it needs scrolling to be read.
      const scrolled = await dialog.evaluate((el: HTMLElement): string[] => [el, ...el.querySelectorAll<HTMLElement>('*')]
        .filter((node) => node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1)
        .map((node) => node.id || node.tagName));
      expect(scrolled).toEqual([]);
      await expect(dialog.getByText('Click outside or press Esc to close')).toBeInViewport({ ratio: 1 });
    });
  }
});
