import { copyFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { CONVERT_LOAD_TIMEOUT_MS, countWorkers, currentTime, expectPlaying, fixture, isPaused, loaded, openMedia, player, serveFileBytes, watchOffOrigin, workers } from './media-helpers';
import { expectSteadyHeap, heapReader, MEMORY_LOAD_TIMEOUT_MS, MEMORY_TEST_TIMEOUT_MS, memoryName, memoryPaths } from './memory';
import { fileUrl, installTinyMock, openApp, readTinyCalls } from './tiny-mock';

/** The fixtures Edge (WebView2's engine) plays. */
const PLAYABLE_VIDEO = ['mp4', 'm4v', 'mov', 'webm', 'mkv'];
const PLAYABLE_AUDIO = ['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg', 'opus'];
/** The fixtures it can't, which are converted as they play (media/convert.ts). */
const CONVERTED = [...['avi', 'wmv', 'flv', 'mpg', 'mpeg', 'ogv', 'vob', '3gp', 'asf', 'divx', 'm2v'].map((ext) => `video/sample.${ext}`), 'audio/sample.aiff', 'audio/sample.wma'];
/** The MPEG transport streams it plays once mpegts.js has demuxed them: sample.ts with AAC sound, sample.mts (M2TS) with AC-3. */
const DEMUXED = ['ts', 'mts'];

// These run as a WebView that lets a page play with sound unprompted.
// media-gesture.spec.ts runs with Edge's own policy, which wants a gesture first.
test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } });

const viewing = (page: Parameters<typeof player>[0]) => expect(page.locator('#viewport')).toHaveAttribute('data-state', 'viewer');

test.describe('video', () => {
  for (const ext of PLAYABLE_VIDEO) {
    test(`sample.${ext} plays by its file URL, with sound and controls`, async ({ page }) => {
      const path = fixture(`video/sample.${ext}`);
      const asked = await openMedia(page, [path]);
      await viewing(page);
      await expect(page.locator('#stage video')).toBeVisible();
      await expectPlaying(page);
      // Its picture too: with the sound's codec alone, a WebView plays on under a blank one.
      expect(await player(page).evaluate((el: HTMLVideoElement) => el.videoWidth)).toBe(192);
      expect(asked).toEqual([fileUrl(path)]);
      expect((await readTinyCalls(page)).backend.filter((c) => c.startsWith('readFileBytes'))).toEqual([]);
    });
  }

  for (const ext of DEMUXED) {
    test(`sample.${ext} plays through mpegts.js from its bytes, with controls, fetching nothing from the web`, async ({ page }) => {
      const path = fixture(`video/sample.${ext}`);
      const offsite = watchOffOrigin(page);
      await serveFileBytes(page);
      const asked = await openMedia(page, [path]);
      await viewing(page);
      await expect(page.locator('#stage video')).toBeVisible();
      await expectPlaying(page);
      const played = await player(page).evaluate((el: HTMLVideoElement & { webkitAudioDecodedByteCount: number }) => ({
        src: el.src.slice(0, 'blob:'.length),
        future: el.readyState >= el.HAVE_FUTURE_DATA,
        width: el.videoWidth,
        sound: el.webkitAudioDecodedByteCount > 0,
      }));
      expect(played).toEqual({ src: 'blob:', future: true, width: 192, sound: true });
      // Never by its file URL, which the WebView can't play: its bytes come over the bridge.
      expect(asked).toEqual([]);
      expect((await readTinyCalls(page)).backend).toContain(`readFileBytes ${path}`);
      expect(offsite).toEqual([]);
    });
  }

  test('a transport stream whose sound the WebView can\'t play plays its video alone', async ({ page }) => {
    // A WebView without an AC-3 decoder: Media Source Extensions refuse every audio track.
    await page.addInitScript(() => {
      const add = MediaSource.prototype.addSourceBuffer; // eslint-disable-line @typescript-eslint/unbound-method -- called below with the MediaSource as `this`
      MediaSource.prototype.addSourceBuffer = function (type: string) {
        if (type.startsWith('audio/')) throw new DOMException(`The type provided ('${type}') is unsupported.`, 'NotSupportedError');
        return add.call(this, type);
      };
    });
    await serveFileBytes(page);
    await openMedia(page, [fixture('video/sample.mts')]);
    await viewing(page);
    await expectPlaying(page);
    const sound = await player(page).evaluate((el: HTMLVideoElement & { webkitAudioDecodedByteCount: number }) => el.webkitAudioDecodedByteCount);
    expect(sound).toBe(0);
  });
});

test.describe('audio', () => {
  for (const ext of PLAYABLE_AUDIO) {
    test(`sample.${ext} plays in the centred card under its name`, async ({ page }) => {
      await openMedia(page, [fixture(`audio/sample.${ext}`)]);
      await viewing(page);
      await expect(page.locator('#stage .card h1')).toHaveText(`sample.${ext}`);
      await expect(page.locator('#stage .card audio')).toBeVisible();
      await expectPlaying(page);
      const card = await page.locator('#stage .card').boundingBox();
      expect(card && Math.round(card.x + card.width / 2)).toBe(512);
      expect(card && Math.round(card.y + card.height / 2)).toBe(384);
    });
  }
});

test.describe('converted', () => {
  for (const name of CONVERTED) {
    test(`${name} plays converted, with sound and controls, fetching nothing from the web`, async ({ page }) => {
      const offsite = watchOffOrigin(page);
      await countWorkers(page);
      await serveFileBytes(page);
      await openMedia(page, [fixture(name)]);
      await loaded(page, CONVERT_LOAD_TIMEOUT_MS);
      await viewing(page);
      await expectPlaying(page);
      const played = await player(page).evaluate((el: HTMLVideoElement & { webkitAudioDecodedByteCount: number }) => ({
        src: el.src.slice(0, 'blob:'.length),
        width: el.videoWidth,
        sound: el.webkitAudioDecodedByteCount > 0,
      }));
      // The .3gp is as narrow as the others, but the pixels of its codec, H.263, are 12:11.
      expect(played).toEqual({ src: 'blob:', width: name.startsWith('video/') ? (/sample\.(?:vob|asf|divx|m2v)$/.test(name) ? 176 : 192) : undefined, sound: !name.endsWith('.m2v') });
      expect((await workers(page)).alive).toBe(1);
      expect(offsite).toEqual([]);
    });
  }
});

/** An AIFF of silence, `seconds` long: 8 kHz, 16-bit, mono. */
function aiff(seconds: number): Buffer {
  const frames = seconds * 8000;
  const head = Buffer.alloc(54);
  head.write('FORM', 0);
  head.writeUInt32BE(46 + frames * 2, 4);
  head.write('AIFFCOMM', 8);
  head.writeUInt32BE(18, 16);
  head.writeUInt16BE(1, 20);
  head.writeUInt32BE(frames, 22);
  head.writeUInt16BE(16, 26);
  // 8,000 as an 80-bit float.
  head.set([0x40, 0x0b, 0xfa], 28);
  head.write('SSND', 38);
  head.writeUInt32BE(8 + frames * 2, 42);
  return Buffer.concat([head, Buffer.alloc(frames * 2)]);
}

test.describe('converting', () => {
  const open = async (page: Page, path: string): Promise<void> => {
    await countWorkers(page);
    await serveFileBytes(page);
    await openMedia(page, [path]);
    await loaded(page, CONVERT_LOAD_TIMEOUT_MS);
  };
  /** Moves the player to `time`, and waits until it is playing there. */
  const seek = (page: Page, time: number): Promise<number> => player(page).evaluate(async (el: HTMLMediaElement, to) => {
    const played = new Promise((resolve) => { el.addEventListener('playing', resolve, { once: true }); });
    el.currentTime = to;
    await played;
    return el.currentTime;
  }, time);

  test('a video whose picture alone the WebView can\'t play shows it, not a blank with sound', async ({ page }) => {
    // Its file URL opens, with MPEG-4 ASP (Xvid) for a picture: the WebView would play the AAC sound alone.
    await open(page, fixture('video/xvid.mp4'));
    await viewing(page);
    await expectPlaying(page);
    expect(await player(page).evaluate((el: HTMLVideoElement) => ({ src: el.src.slice(0, 5), width: el.videoWidth }))).toEqual({ src: 'blob:', width: 192 });
  });

  test('a video with no picture in it plays its sound by its file URL', async ({ page }) => {
    const dir = await mkdtemp(join(tmpdir(), 'prysmix-sound-'));
    try {
      const path = join(dir, 'sound.mp4');
      await copyFile(fixture('audio/sample.m4a'), path);
      await open(page, path);
      await viewing(page);
      await expectPlaying(page);
      expect(await player(page).evaluate((el: HTMLVideoElement) => el.src.startsWith('blob:'))).toBe(false);
      expect((await workers(page)).alive).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test('a Windows Media file with only sound in it plays that', async ({ page }) => {
    await open(page, fixture('video/sound-only.asf'));
    await viewing(page);
    await expectPlaying(page);
  });

  test('a video in a codec that can\'t be converted either gets the codec card', async ({ page }) => {
    await open(page, fixture('video/snow.avi'));
    await expect(page.locator('#error-card p')).toHaveText("This video (or audio) uses a format your computer can't play.");
    await expect(page.locator('#error-card .eyebrow')).toHaveText('snow.avi');
    await expect(player(page)).toHaveCount(0);
    expect((await workers(page)).alive).toBe(0);
  });

  test('it seeks, and starts again at the end', async ({ page }) => {
    await open(page, fixture('video/sample.avi'));
    expect(await player(page).evaluate((el: HTMLMediaElement) => Math.round(el.duration))).toBe(2);
    expect(await seek(page, 1.5)).toBeGreaterThanOrEqual(1.5);
    // Round again, by itself.
    await expect.poll(() => currentTime(page)).toBeLessThan(1);
    await expectPlaying(page);
  });

  test('a seek past the end of a file that was cut short starts it again', async ({ page }) => {
    const dir = await mkdtemp(join(tmpdir(), 'prysmix-cut-'));
    try {
      const path = join(dir, 'cut.aiff');
      // 60 s by its header, and only 30 s in it: more than is converted ahead, so the end isn't known yet.
      await writeFile(path, aiff(60).subarray(0, 30 * 8000 * 2));
      await open(page, path);
      expect(await player(page).evaluate((el: HTMLMediaElement) => el.duration)).toBe(60);
      await player(page).evaluate((el: HTMLMediaElement) => { el.currentTime = 50; });
      await expect.poll(() => currentTime(page)).toBeLessThan(5);
      await expectPlaying(page);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test('a transport stream too large to hand to mpegts.js in one piece is converted', async ({ page }) => {
    const path = fixture('video/sample.ts');
    // Its first 73 KB are the fixture, and there is nothing in the rest: only the size it gives counts.
    await serveFileBytes(page);
    await installTinyMock(page, { launchFiles: [path], siblings: [path], atEnd: 'repeat', sizes: { [path]: 200 * 1024 * 1024 + 1 } });
    await openApp(page);
    await loaded(page, CONVERT_LOAD_TIMEOUT_MS);
    await viewing(page);
    await expectPlaying(page);
    expect((await readTinyCalls(page)).backend).not.toContain(`readFileBytes ${path}`);
  });

  test('closing it stops its worker, even while it is still opening', async ({ page }) => {
    await countWorkers(page);
    await serveFileBytes(page);
    await openMedia(page, [fixture('video/sample.avi'), fixture('video/sample.mp4')]);
    await expect.poll(async () => (await workers(page)).started).toBeGreaterThan(0);
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#stage video')).toHaveAttribute('aria-label', 'sample.mp4');
    await viewing(page);
    await expect.poll(async () => (await workers(page)).alive).toBe(0);
  });
});

test.describe('a .ts file', () => {
  test('that reads as text is TypeScript, not a video: it goes to the code viewer, not the player', async ({ page }) => {
    const dir = await mkdtemp(join(tmpdir(), 'prysmix-ts-'));
    try {
      const script = join(dir, 'app.ts');
      await writeFile(script, 'export const answer: number = 42;\n');
      await serveFileBytes(page);
      await openMedia(page, [script]);
      // The text viewer shows it, as code; the player never starts.
      await viewing(page);
      await expect(page.locator('#stage .source')).toContainText('export const answer: number = 42;');
      await expect(page.locator('#stage .source .hljs-keyword').first()).toHaveText('export');
      await expect(player(page)).toHaveCount(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

test.describe('unreachable', () => {
  const CASES = [
    { what: 'gone', option: 'missing', sentence: "This file can't be found. It may have been moved or deleted." },
    { what: 'unreadable', option: 'unreadable', sentence: "Prysmix doesn't have permission to open this file." },
  ] as const;
  for (const { what, option, sentence } of CASES) {
    for (const name of ['clip.mp4', 'song.mp3']) {
      test(`a ${what} ${name} gets its own card, not the codec card`, async ({ page }) => {
        // Made-up paths, so the WebView's media error is all it reports.
        const path = `C:\\Media\\${name}`;
        await installTinyMock(page, { launchFiles: [path], [option]: [path] });
        await openApp(page);
        await expect(page.locator('#error-card p')).toHaveText(sentence);
        await expect(player(page)).toHaveCount(0);
        expect((await readTinyCalls(page)).backend).toContain(`fileStatus ${path}`);
      });
    }
  }
});

test.describe('screenshots', () => {
  /**
   * Holds the player still on its first frame, so the screen is the same each run. The test route
   * serves files without byte ranges, so the start is the one place a seek reliably lands.
   */
  async function holdAtStart(page: Parameters<typeof player>[0]): Promise<void> {
    await player(page).evaluate(async (el: HTMLMediaElement) => {
      el.pause();
      const seeked = new Promise((resolve) => { el.addEventListener('seeked', resolve, { once: true }); });
      // And, for a video, until that frame is the one on screen.
      const painted = el instanceof HTMLVideoElement
        ? new Promise((resolve) => { el.requestVideoFrameCallback(resolve); })
        : Promise.resolve();
      el.currentTime = 0;
      await Promise.all([seeked, painted]);
    });
    // Away from the player, so its controls aren't hovered.
    await page.mouse.move(1000, 20);
  }

  test('a video, fitted in the 1024 x 768 window above the HUD', async ({ page }) => {
    await openMedia(page, [fixture('video/sample.mp4')]);
    await expectPlaying(page);
    await holdAtStart(page);
    expect(page.viewportSize()).toEqual({ width: 1024, height: 768 });
    await expect(page).toHaveScreenshot('video.png');
  });

  test('an audio file, in its centred card', async ({ page }) => {
    await openMedia(page, [fixture('audio/sample.mp3')]);
    await expectPlaying(page);
    await holdAtStart(page);
    await expect(page).toHaveScreenshot('audio.png');
  });
});

test.describe('at the end', () => {
  const same = (path: string): string => path;
  const repeat = (page: Page) => page.getByRole('switch', { name: 'Repeat' });
  const playNext = (page: Page) => page.getByRole('switch', { name: 'Play next' });
  const ended = (page: Page): Promise<boolean> => player(page).evaluate((el: HTMLMediaElement) => el.ended);

  test('both switches start off, and a file stops at its end', async ({ page }) => {
    await openMedia(page, [fixture('video/sample.mp4'), fixture('audio/sample.mp3')], same, 'stop');
    await viewing(page);
    await expect(repeat(page)).toHaveAttribute('aria-checked', 'false');
    await expect(playNext(page)).toHaveAttribute('aria-checked', 'false');
    await expect.poll(() => ended(page)).toBe(true);
    await expect(page).toHaveTitle('Prysmix — sample.mp4');
  });

  test('one switch turns the other off, takes effect on what is playing, and is remembered at the next start', async ({ page }) => {
    await openMedia(page, [fixture('video/sample.mp4')], same, 'next');
    await viewing(page);
    await expect(playNext(page)).toHaveAttribute('aria-checked', 'true');
    await repeat(page).click();
    await expect(playNext(page)).toHaveAttribute('aria-checked', 'false');
    expect(await player(page).evaluate((el: HTMLMediaElement) => el.loop)).toBe(true);
    await page.reload();
    await viewing(page);
    await expect(repeat(page)).toHaveAttribute('aria-checked', 'true');
    expect(await player(page).evaluate((el: HTMLMediaElement) => el.loop)).toBe(true);
  });

  test('Play next goes on to the next video or song, converted ones too, past a picture, and stops after the last', async ({ page }) => {
    await serveFileBytes(page);
    await openMedia(page, [fixture('video/sample.avi'), fixture('images/webview/sample.png'), fixture('audio/sample.mp3')], same, 'next');
    await expect(page).toHaveTitle('Prysmix — sample.mp3', { timeout: CONVERT_LOAD_TIMEOUT_MS });
    await expect.poll(() => ended(page)).toBe(true);
    await expect(page).toHaveTitle('Prysmix — sample.mp3');
    await expect(playNext(page)).toHaveAttribute('aria-checked', 'true');
  });
});

test.describe('level display', () => {
  /** How many of the display's pixels have the colour a band's lit segments have. */
  const lit = (page: Page, colour: [number, number, number]): Promise<number> => page.locator('canvas.levels').evaluate((el: HTMLCanvasElement, [r, g, b]) => {
    const { data } = el.getContext('2d')?.getImageData(0, 0, el.width, el.height) ?? { data: [] };
    let count = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] === r && data[i + 1] === g && data[i + 2] === b) count += 1;
    return count;
  }, colour);
  const HZ_500: [number, number, number] = [0x3f, 0xae, 0x8a];
  const HZ_64: [number, number, number] = [0x2b, 0xbd, 0xd3];

  test('a 440 Hz tone lights the 500 Hz band, which falls at the end and lights again when it is played again', async ({ page }) => {
    await openMedia(page, [fixture('audio/sample.mp3')], (path) => path, 'stop');
    await viewing(page);
    await expect.poll(() => lit(page, HZ_500)).toBeGreaterThan(2000);
    expect(await lit(page, HZ_500)).toBeGreaterThan(3 * await lit(page, HZ_64));
    await expect.poll(() => lit(page, HZ_500), { timeout: 10_000 }).toBe(0);
    await page.keyboard.press(' ');
    await expect.poll(() => lit(page, HZ_500)).toBeGreaterThan(2000);
  });

  test('the card and the five tools fit the smallest window', async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 480 });
    await openMedia(page, [fixture('audio/sample.mp3'), fixture('video/sample.mp4')]);
    await viewing(page);
    const [card, hud, prev] = await Promise.all(['#stage .card', '.hud', '#btn-prev'].map((what) => page.locator(what).boundingBox()));
    if (!card || !hud || !prev) throw new Error('not on screen');
    expect(card.y).toBeGreaterThanOrEqual(0);
    expect(card.y + card.height).toBeLessThanOrEqual(hud.y);
    expect(card.x).toBeGreaterThanOrEqual(prev.x + prev.width);
    expect(hud.x).toBeGreaterThanOrEqual(0);
    expect(hud.x + hud.width).toBeLessThanOrEqual(640);
  });

  test('it is not on a video', async ({ page }) => {
    await openMedia(page, [fixture('video/sample.mp4')]);
    await viewing(page);
    await expect(page.locator('canvas.levels')).toHaveCount(0);
  });
});

test.describe('playing', () => {
  test('the video is fitted to the window, keeping its proportions, above the HUD', async ({ page }) => {
    await openMedia(page, [fixture('video/sample.mp4')]);
    await expectPlaying(page);
    const fit = await page.locator('#stage video').evaluate((el: HTMLVideoElement) => {
      const box = el.getBoundingClientRect();
      return { width: box.width, bottom: box.bottom, objectFit: getComputedStyle(el).objectFit, ratio: el.videoWidth / el.videoHeight };
    });
    const hudTop = await page.locator('.hud').evaluate((el) => el.getBoundingClientRect().top);
    expect(fit.width).toBe(1024);
    expect(fit.objectFit).toBe('contain');
    expect(fit.ratio).toBeCloseTo(192 / 144);
    expect(fit.bottom).toBeLessThanOrEqual(hudTop);
  });

  test('a video taller than the window still fits above the HUD, controls and all', async ({ page }) => {
    // 1024 px wide, sample.mp4 (4:3) would be 768 px tall at full width: far taller than this window.
    await page.setViewportSize({ width: 1024, height: 400 });
    await openMedia(page, [fixture('video/sample.mp4')]);
    await expectPlaying(page);
    const box = await page.locator('#stage video').evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, height: r.height, bottom: r.bottom };
    });
    const hudTop = await page.locator('.hud').evaluate((el) => el.getBoundingClientRect().top);
    expect(box.top).toBe(0);
    // The window less the HUD band (control 40 px + 2 x edge 20 px).
    expect(box.height).toBe(400 - 80);
    expect(box.bottom).toBeLessThanOrEqual(hudTop);
  });

  test('Space pauses and plays again', async ({ page }) => {
    await openMedia(page, [fixture('video/sample.webm')]);
    await expectPlaying(page);
    await page.keyboard.press(' ');
    await expect.poll(() => isPaused(page)).toBe(true);
    const at = await currentTime(page);
    await page.waitForTimeout(300);
    expect(await currentTime(page)).toBe(at);
    await page.keyboard.press(' ');
    await expect.poll(() => currentTime(page)).toBeGreaterThan(at);
  });

  test('Space toggles audio only once while its player has focus', async ({ page }) => {
    await openMedia(page, [fixture('audio/sample.ogg')]);
    await expectPlaying(page);
    await player(page).focus();
    await page.keyboard.press(' ');
    await page.waitForTimeout(200);
    expect(await isPaused(page)).toBe(true);
  });

  test('stepping away stops playback, releases the file and removes the player', async ({ page }) => {
    await openMedia(page, [fixture('video/sample.mp4'), fixture('audio/sample.mp3')]);
    await expectPlaying(page);
    await page.evaluate(() => {
      (window as unknown as { __left: Element | null }).__left = document.querySelector('#stage video');
    });
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle('Prysmix — sample.mp3');
    const left = () => page.evaluate(() => {
      const el = (window as unknown as { __left: HTMLVideoElement }).__left;
      return { paused: el.paused, src: el.getAttribute('src'), connected: el.isConnected, empty: el.networkState === el.NETWORK_EMPTY };
    });
    // Paused, unsourced and detached at once, as dispose() runs before the title changes.
    expect(await left()).toMatchObject({ paused: true, src: null, connected: false });
    // load() with no source only sets NETWORK_NO_SOURCE at once: the resource selection algorithm
    // that empties it runs in a later task (HTML spec, "await a stable state"), so this is polled.
    await expect.poll(left).toEqual({ paused: true, src: null, connected: false, empty: true });
    await expect(page.locator('#stage video')).toHaveCount(0);
    await expectPlaying(page);
  });
});

test('memory stays steady over 100 videos and audio files, played from file URLs and through mpegts.js', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium reports the JS heap.');
  test.setTimeout(MEMORY_TEST_TIMEOUT_MS);
  const files = [...[...PLAYABLE_VIDEO, ...DEMUXED].map((ext) => `video/sample.${ext}`), ...PLAYABLE_AUDIO.map((ext) => `audio/sample.${ext}`)];
  const paths = memoryPaths(files.map((file) => file.slice(file.indexOf('/') + 1)), 100);
  const onDisk = (path: string): string => fixture(files.find((file) => file.endsWith(`/${memoryName(path)}`)) ?? memoryName(path));
  // The demuxed streams' bytes come over the bridge; the rest play from their file URLs.
  await serveFileBytes(page, onDisk);
  await openMedia(page, paths, onDisk);
  const heap = await heapReader(page);

  // The 10th and the 100th are both the same file (15 names in turn), so the two readings hold like for like.
  let atTenth = 0;
  for (const [i, path] of paths.entries()) {
    if (i > 0) await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle(`Prysmix — ${path.slice(path.lastIndexOf('\\') + 1)}`);
    await loaded(page, MEMORY_LOAD_TIMEOUT_MS);
    await viewing(page);
    await expect(player(page), path).toHaveCount(1);
    if (i === 9) atTenth = await heap();
  }
  const atLast = await heap();
  test.info().annotations.push({ type: 'JS heap', description: `after the 10th: ${String(atTenth)} B, after the 100th: ${String(atLast)} B` });
  expectSteadyHeap(atTenth, atLast, 'JS heap from the 10th to the 100th');
});
