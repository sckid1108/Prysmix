---
type: Spec Section
title: Testing
status: draft
serves:
- spec/goals/simple-for-anyone
- spec/goals/light-and-steady
- spec/goals/private-and-read-only
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-06T01:41:26Z'
verified:
- by: human:owner
  at: '2026-12-02T20:28:05Z'
- by: human:owner
  at: '2026-12-03T03:00:26Z'
- by: human:owner
  at: '2026-12-03T06:15:23Z'
- by: human:owner
  at: '2026-12-03T16:42:53Z'
- by: human:owner
  at: '2026-12-03T16:59:31Z'
- by: human:owner
  at: '2026-12-03T23:36:25Z'
- by: human:owner
  at: '2026-12-04T00:56:24Z'
- by: human:owner
  at: '2026-12-04T07:19:05Z'
- by: human:owner
  at: '2026-12-04T08:16:21Z'
- by: human:owner
  at: '2026-12-04T11:34:19Z'
- by: human:owner
  at: '2026-12-04T11:38:12Z'
- by: human:owner
  at: '2026-12-04T17:54:38Z'
- by: human:owner
  at: '2026-12-04T18:53:19Z'
- by: human:owner
  at: '2026-12-04T19:57:21Z'
- by: human:owner
  at: '2026-12-04T22:15:42Z'
- by: human:owner
  at: '2026-12-06T01:41:53Z'
---

# Testing

## Commands

`npm ci`, then `npm run typecheck`, `npm run lint`, `npm test` (Vitest), `npm run build` and `npm run test:e2e` (Playwright). Since 2026-12-04 the project's check runs them all in a clean checkout:

- **Each round:** the quick check, `npm ci`, typecheck, lint, `npm test` and build.
- **Once a review passes:** the whole check, which ends with `npm run test:e2e`. Its receipt is the evidence for the whole UI suite, and untracked or `.gitignore`-excluded fixtures fail there rather than on `master`.

While working, a worker runs only the tests its change touches: the unit tests and UI spec files for what it changed, or that use what it changed (such as the test mock). It doesn't run or report the whole UI suite itself. Tests that spawn real subprocesses or initialize WASM/SwiftShader under parallel workers wait on explicit ready signals (and use named, commented timeout constants where a timeout is still required) rather than default short timeouts.

Each checkout's UI tests use their own dev-server port, and never reuse a server started by another checkout, so the check and workers' own runs can go at the same time without testing each other's code.

## Unit tests (Vitest)

- `formats.ts`: every listed extension maps to its viewer and release; upper case; no extension; unsupported.
- Natural sort, hidden-file filtering and wrap-round stepping.
- Recent-files rules: newest first, no repeats, at most 10, missing files removed, `null` and omitted read as `[]`.
- Stored values: each omitted, `null` and empty case in the Interfaces table, and that writing one key leaves the others unchanged.
- Open with: `tinyjs.json`'s `fileExtensions` matches the extensions `src/shared/formats.ts` supports, with no extras and none missing.
- Each viewer's `dispose()` frees what `load()` made (spies on `dispose`, `revokeObjectURL`, WASM frees, Three.js `dispose`, pdf.js `destroy`).
- Bridge byte transfer round-trips binary data unchanged.
- From v1.2: the Keys popup's list matches the Keyboard table for the active `CURRENT_RELEASE` (so approving a future-milestone spec does not break `master`), sibling-file reads outside a model's folder (including percent-encoded traversals) are refused while `data:` URIs and in-folder relative paths work, and damaged meshes (`.obj`, `.stl`, `.ply`) reject with `damaged` rather than rendering empty geometry.
- From v1.3: the `.ts` check (transport stream → video, text → TypeScript, neither → video); text decoding (UTF-8 with and without BOM, UTF-16 LE/BE with BOM, binary → damaged); CSV/TSV parsing (quotes, escaped quotes, separators and line breaks inside quotes, BOM, ragged rows); Markdown and HTML cleaning (scripts, event handlers, `javascript:` links, frames and forms removed; web and out-of-folder pictures skipped; CSS `url()` escaping, comment-wrapped `@import`, and strict CSP); bundled pdf.js offline data loading (standard font, CMap and WASM decoder).
- Live folder, backend (fake timers and a mocked `tjs.watch`): a burst of events gives one listing and one `folder-changed` after 500 ms of quiet; a steady stream still sends one at least every 2 s; sub-folder names are skipped; a new `watchFolder` closes the old watcher; a folder that can't be watched resolves `false`; a gone folder sends `[]`.
- Live folder, frontend rules (the pure function): an added file keeps the shown file; a deleted other file keeps it; the shown file deleted moves to the next, wraps to the first when it was last, and gives "can't be found" when none is left; one gone plus one new follows the rename; several deleted including the shown file picks the next survivor.
- From 1.5.0: the packaging script's platform mapping (Windows x64, Linux x64, macOS arm64, others refused), its expected build output per platform, and that the macOS zip keeps executable modes and stores the `.app`'s symlinks (such as a framework's `Versions/Current`) as links, so unzipping recreates them.
- From 1.5.0: the publish script and the source zip's scrubbing and fail-closed check, through injectable functions and temp folders, and the README and licence hygiene tests (`plan/publishing/publish-script`).

## UI tests (Playwright, mocked bridge)

- Every opening path (launch, second launch, drop of file and folder, Open…, Open Recent) shows the right file and title.
- Stepping order, wrap-round, dimmed chevrons, and that a slow load overtaken by a newer one never reaches the screen.
- Live folder: with the mocked bridge pushing `folder-changed`, a new file is reached with `→` while the shown file stays loaded (no second load); dimmed chevrons light up when a second file arrives; deleting the shown file shows the next file and removes it from Open Recent; deleting the last file shows the "can't be found" card; a 500-file batch applies at once and stepping reaches its files; an event for another folder changes nothing.
- Each error card's sentence for its cause, including damaged inputs across every format family (images, 2D CAD, 3D meshes, splats, 3D CAD, PDF, text and tables).
- Each viewer with real fixture files from `tests/fixtures`: it shows the file, and its controls work (fit, actual size, zoom, pan, play/pause, CAD layers and sheet, 3D rotation and fit, PDF pages and zoom, table scrolling). Textured model tests assert rendered pixels from the texture, not only bridge read calls.
- From v1.3: each 3D view control (360° rotation past the poles, wireframe, brightness, background, grid, reset view) changes the rendered result, and the choices carry over to the next 3D file; PDF fixtures requiring a non-embedded standard font and a CJK CMap render offline; an HTML fixture whose script would change the page shows unchanged; a 100,000-row CSV scrolls without drawing every row.
- Privacy: 3D viewer, Markdown, HTML and PDF tests bind refused external and out-of-folder references to active, rendered elements and assert zero off-origin network requests via `page.on('request')`.
- Snip: copies a PNG of the selected size through the bridge, cancels with `Esc`, hides viewer-owned overlays while active, and is disabled (with its tooltip) where it should be.
- Minimum window size (`640 × 480`): viewer controls and drawers stay visible without overlapping navigation chevrons or the HUD.
- Screenshot baselines for each viewer's state at 1024 × 768.
- WebGL views (3D) run on Chromium's software renderer (SwiftShader), so baselines don't depend on the GPU, and are compared with a small tolerance (at most 2% of pixels differing).

## Fixtures

`tests/fixtures` holds one small file per supported format family, each made for the project or under a licence that allows it to be shipped in a GPLv3 repo, listed with its source in `tests/fixtures/README.md`. No fixture is over 2 MB.

## Memory

A Playwright test steps through 100 fixture files—covering every format family supported by the current release, in turn—and checks the JS heap after the last against a first reading taken once every family has been shown, so each viewer's code has loaded, on the same fixture as the last where it can (with 15 families in turn, after the 25th file). Each viewer's own memory test does the same over its files, its first reading taken after its warm-up: after the tenth file, or the first after it where the viewer loads more on first use (such as fonts, WASM or a renderer). The heap may grow by at most 20%, or 1 MB, whichever is larger: on a heap of 2–3 MB, 20% is within V8's own noise (compiled code and caches), while a leaked document, table or model is far bigger than 1 MB over 90 files. Each reading collects garbage twice first, through one shared helper.

## Manual release check

The check: unzip and start; open by double-click, Open with (confirming Prysmix appears under Open with and isn't made the default), drop, Open… and Recent; step a mixed folder; with a file shown, copy a batch of files into its folder and delete the shown file, and check the list follows without reopening; one file of each format family (confirming a typical 3D model up to 20 MB shows its first frame within 3 seconds); Snip into another app; Edit; the Help menu's items; check nothing is written outside the Data section's list; check the source zip unzips and holds the source. The results go in the release task's summary.

- **Windows 11, and the source zip:** before every release, on a clean Windows 11 machine, unless the owner waives it for that release. A waiver is recorded here and in the release's room minutes. 1.4.0 (2026-12-04) and 1.5.0 (2026-12-05) shipped without it, by the owner's choice.
- **Linux (Ubuntu with GNOME) and macOS (Apple silicon):** the same check, whenever a machine with that system is available for the release. Until then, that system's zip is offered untested, and the release notes say so, as 1.5.0's do.
