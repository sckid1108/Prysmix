import { expect, test } from '@playwright/test';
import { currentTime, expectPlaying, fixture, isPaused, openMedia, player } from './media-helpers';

// Edge's own autoplay policy: no sound, and for audio no playback at all, until the user makes a gesture.

test('video plays muted at once, and the first click brings the sound', async ({ page }) => {
  await openMedia(page, [fixture('video/sample.mp4')]);
  await expect.poll(() => currentTime(page)).toBeGreaterThan(0.1);
  expect(await player(page).evaluate((el: HTMLMediaElement) => el.muted)).toBe(true);
  // Below the picture, beside the HUD: a click on the video itself would pause it, as the player's own controls do.
  await page.mouse.click(10, 740);
  await expectPlaying(page);
});

test('audio, which may not start even muted, starts with sound on the first key', async ({ page }) => {
  await openMedia(page, [fixture('audio/sample.mp3')]);
  await expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer');
  expect(await isPaused(page)).toBe(true);
  await page.keyboard.press('a');
  await expectPlaying(page);
});
