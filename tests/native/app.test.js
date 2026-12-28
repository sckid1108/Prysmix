/* global test, tjs, window, document, Image, innerWidth, devicePixelRatio */
// The real window, launcher and backend, through `tinyjs test` (npm run test:native): only what the other
// tests, which stand in for tinyjs, can't show. Each test has a data folder of its own.
import assert from 'tjs:assert';

const fixture = (name) => `${tjs.cwd.replace(/\\/g, '/')}/tests/fixtures/${name}`;
const checked = (win, name) => win.eval((label) => [...document.querySelectorAll('[role=switch]')]
  .find((el) => el.textContent.includes(label))?.getAttribute('aria-checked'), name);

/** Waits up to 10 s for `check` to give something true, and gives that. */
async function until(what, check) {
  for (const end = Date.now() + 10_000; ;) {
    const got = await check();
    if (got) return got;
    if (Date.now() > end) throw new Error(`${what}: not after 10 s`);
    await new Promise((done) => { setTimeout(done, 100); });
  }
}

const titled = (app, name) => until(`the title to name ${name}`, async () => (await app.windows())[0]?.title?.includes(name));

async function assertNoErrors(app) {
  const bad = (await app.log()).map((line) => line.text).filter((text) => /page error|failed:|Uncaught/.test(text));
  assert.eq(bad, []);
}

test('a song plays from the disk, and Play next is kept in the data folder for the next start', { timeout: 90_000 }, async ({ launch }) => {
  const data = await tjs.makeTempDir(`${tjs.tmpDir}/prysmix-native-XXXXXX`);
  try {
    const first = await launch({ data });
    let win = await first.window();
    await first.openFiles(fixture('audio/sample.flac'));
    await titled(first, 'sample.flac');
    await until('the song to play', () => win.eval(() => document.querySelector('audio')?.currentTime > 0));
    await win.click('#btn-play-next');
    await titled(first, 'sample.m4a');
    await assertNoErrors(first);
    await first.quit();
    assert.ok((await tjs.stat(`${data}/store.json`)).isFile, 'the store is in the data folder');

    const second = await launch({ data });
    win = await second.window();
    await second.openFiles(fixture('audio/sample.flac'));
    await titled(second, 'sample.flac');
    assert.eq(await checked(win, 'Play next'), 'true');
    assert.eq(await checked(win, 'Repeat'), 'false');
    await second.quit();
  } finally {
    await tjs.remove(data, { recursive: true }).catch(() => {});
  }
});

test('a picture of a document is taken in memory, at screen resolution, for Snip', { timeout: 60_000 }, async ({ launch }) => {
  const app = await launch();
  const win = await app.window();
  await app.openFiles(fixture('office/sample.docx'));
  await titled(app, 'sample.docx');
  await win.waitFor({ selector: '#btn-snip:enabled' });
  const seen = await until('the text in the picture', () => win.eval(async () => {
    const png = await window.tiny.api.call('pagePicture', {});
    const img = new Image();
    img.src = `data:image/png;base64,${png}`;
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight });
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    // The document's text is drawn by a frame the page itself can't read back.
    const box = document.querySelector('#stage iframe').getBoundingClientRect();
    const scale = img.naturalWidth / innerWidth;
    const { data } = ctx.getImageData(box.x * scale, Math.max(0, box.y) * scale, box.width * scale, 300 * scale);
    let dark = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] < 200) dark++;
    return dark > 100 && { across: img.naturalWidth, expected: Math.round(innerWidth * devicePixelRatio) };
  }));
  assert.eq(seen.across, seen.expected);
  const kept = [];
  for await (const entry of await tjs.readDir(app.data)) kept.push(entry.name);
  assert.eq(kept.filter((name) => /png|snip/i.test(name)), []);
});

test('files of each way of reading show: a picture, a converted film, a Word file and a PDF', { timeout: 90_000 }, async ({ launch }) => {
  const app = await launch();
  const win = await app.window();
  for (const [file, shown] of [
    ['images/webview/sample.png', '#stage img'],
    ['video/sample.avi', '#stage video'],
    ['office/sample.docx', '#stage iframe'],
    ['documents/fonts.pdf', '#stage canvas'],
  ]) {
    await app.openFiles(fixture(file));
    await titled(app, file.split('/').at(-1));
    await win.waitFor({ selector: shown, timeout: 20_000 });
    assert.eq(await win.count('#error-card'), 0, file);
  }
  await assertNoErrors(app);
});
