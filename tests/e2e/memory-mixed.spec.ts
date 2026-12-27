import { expect, test } from '@playwright/test';
import { classifyFile, viewableKinds } from '../../src/shared/formats';
import {
  CAD2D_LOAD_TIMEOUT_MS, fixture, loaded, MAGICK_LOAD_TIMEOUT_MS, openMedia, serveFileBytes, THREE_D_LOAD_TIMEOUT_MS,
} from './media-helpers';
import { expectSteadyHeap, heapReader, memoryName, memoryPaths } from './memory';

/** One fixture of each format family, in tests/fixtures. The folder listing takes them in turn. */
const FIXTURES = [
  'images/webview/sample.png',
  'images/magick/sample.tif',
  'video/sample.mp4',
  'audio/sample.mp3',
  'cad2d/entities.dxf',
  'model3d/vessel.stl',
  'splats/cloud.splat',
  'cad3d/bracket.step',
  'documents/multipage.pdf',
  'documents/inspection_notes.md',
  'documents/bulletin.html',
  'documents/sample.txt',
  'documents/sample.json',
  'documents/sample.py',
  'documents/inspection_register.csv',
  'books/sample.cbr',
  'books/sample.epub',
  'office/sample.docx',
  'office/sample.xlsx',
  'office/sample.pptx',
];

/**
 * The file (from 0) after which the heap is first read: the 40th, when every family has been
 * shown twice and the same fixture as the 100th (sample.pptx), so the two readings hold like for
 * like. Read after the 10th, five families' viewers are still to load for the first time, which alone grows
 * the heap by about 1.8 MB: that is code arriving, not files left behind.
 */
const FIRST_READING_INDEX = 39;

/**
 * How long any one file may take to show. The slowest are the 3D views drawn on SwiftShader, and the
 * ImageMagick and LibreDWG engines each started afresh for their first file, all of which slow down a
 * lot when a full run has many browsers at once.
 */
const FILE_LOAD_TIMEOUT_MS = Math.max(THREE_D_LOAD_TIMEOUT_MS, MAGICK_LOAD_TIMEOUT_MS, CAD2D_LOAD_TIMEOUT_MS);

/**
 * The whole test's budget: 100 files, about 20 of them 3D views drawn in software and 20 more read by a WASM
 * engine (ImageMagick, LibreDWG, pdf.js), each waited for in turn under a full run.
 */
const MIXED_TEST_TIMEOUT_MS = 360_000;

// The 3D views draw on SwiftShader, as in the 3D specs' project (playwright.config.ts), so they draw
// the same on every machine, with or without a graphics card.
test.use(process.platform === 'win32' ? { launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } } : {});

test('memory stays steady over 100 files of every format family', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium reports the JS heap.');
  test.setTimeout(MIXED_TEST_TIMEOUT_MS);
  // A family a new release adds must get a fixture here too.
  expect(new Set(FIXTURES.map(classifyFile))).toEqual(viewableKinds());

  const paths = memoryPaths(FIXTURES.map((file) => file.slice(file.lastIndexOf('/') + 1)), 100);
  // Each file comes from its fixture, whatever number leads its name. The pictures and style sheet
  // beside a Markdown or HTML file are asked for by their own names, and come from beside its fixture.
  const onDisk = (path: string): string => {
    const name = memoryName(path);
    const file = FIXTURES.find((f) => f.endsWith(`/${name}`));
    return fixture(file ?? `documents/${path.replace(/\\/g, '/').replace(/^.*\/Memory\//, '')}`);
  };
  await serveFileBytes(page, onDisk);
  await openMedia(page, paths, onDisk);
  const heap = await heapReader(page);

  let atFirst = 0;
  for (const [i, path] of paths.entries()) {
    if (i > 0) await page.keyboard.press('ArrowRight');
    await expect(page).toHaveTitle(`Prysmix — ${path.slice(path.lastIndexOf('\\') + 1)}`);
    await loaded(page, FILE_LOAD_TIMEOUT_MS);
    // Every fixture here is shown: an error card would make this a test of fewer families.
    await expect(page.locator('#viewport'), path).toHaveAttribute('data-state', 'viewer');
    if (i === FIRST_READING_INDEX) atFirst = await heap();
  }
  const atLast = await heap();
  test.info().annotations.push({ type: 'JS heap', description: `after the 40th: ${String(atFirst)} B, after the 100th: ${String(atLast)} B` });
  expectSteadyHeap(atFirst, atLast, 'JS heap from the 40th to the 100th');
});
