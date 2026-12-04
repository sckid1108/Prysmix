# Prysmix: developer guide

Prysmix is a single-window viewer for images, video, audio, 2D CAD drawings (DXF and DWG), 3D models
(Three.js loaders), Gaussian splats, 3D CAD parts (OpenCascade WASM) and documents (PDF with pdf.js,
Markdown, a safe HTML preview, highlighted text and code, and CSV/TSV tables) on Windows and Linux.
It is a TypeScript front end in a native webview with a txiki.js backend, built on tinyjs.
It is read-only and makes no network requests. Users read `release/README.txt`.

## Prerequisites

- Node.js 22 or newer, and npm.
- tinyjs v0.78.0 (see `docs/tinyjs/SOURCE.md`). Unpack its release into `tools/tinyjs` (gitignored), or put `tinyjs` on your PATH.
  `scripts/tinyjs.js` uses the local copy first.
- Windows 11 (WebView2), or Linux with WebKitGTK 4.1 (`libwebkit2gtk-4.1-0`).

## Run it

```
npm ci
npm start      # tinyjs dev: the Vite dev server in a tinyjs window
npm run app    # tinyjs build, then start the built app
npm run dev    # Vite only, to preview the UI in a browser
```

## Checks

```
npm run typecheck
npm run lint
npm test          # unit tests (Vitest)
npm run test:e2e  # browser tests (Playwright)
npm run build     # Vite builds the front end and the backend
```

Test files live in `tests/fixtures`; see its README.

The UI tests read two environment variables (`playwright.config.ts`): `PRYSMIX_E2E_PORT` sets the
dev-server port, and `PRYSMIX_E2E_WORKERS` caps the number of parallel workers.

## Live folder

While a file is shown, the front end calls the backend's `watchFolder({ path })`, which watches that
file's folder and replaces any earlier watch. The backend pushes a `folder-changed` event
(`{ folder, files }`) with the new list. Changes are batched: the list is sent after 500 ms of quiet
(`FOLDER_QUIET_MS`) and at most 2 s after the first change in a batch (`FOLDER_MAX_WAIT_MS`), both in
`src/backend/main.ts`. The front end (`src/frontend/app.ts`) updates the stepping list from it.

## Build the app

```
tools\tinyjs\tinyjs.cmd build     # Windows
tools/tinyjs/tinyjs build         # Linux
```

This runs `npm run build` (set in `tinyjs.json`) and produces the app folder. The release zips, with
`release/README.txt`, `release/LICENSE.txt` and `release/THIRD_PARTY_LICENSES.txt`, are made by
`npm run package`. It also writes `release-out/Prysmix-<version>-source.zip` from `git archive` of
HEAD, the GPLv3 source that ships next to the Windows zip.

## tinyjs reference

tinyjs's docs, launcher source and runtime are copied into `docs/tinyjs` (see `docs/tinyjs/SOURCE.md`
for the version). Start with `docs/tinyjs/docs/docs/index.md`.

## Rules to keep

- `tinyjs.json`'s `fileExtensions` must equal the viewable formats of `CURRENT_RELEASE` (`VIEWABLE_EXTENSIONS` in
  `src/shared/formats.ts`), not the formats of later releases. `tests/unit/manifest.test.ts` checks it.
  tinyjs writes the Open with entries each time a built app starts. Prysmix writes none.
- The version in `package.json` and `tinyjs.json` must stay equal (1.4.0 for Live folder), and so must the
  version in `package-lock.json`. The About box (`src/frontend/index.html`) shows it too, and
  `tests/unit/licences.test.ts` checks that. `release/README.txt` names the version and the source zip
  (`Prysmix-1.4.0-source.zip`) too.
- `src/frontend/help/keys.ts` is the one table of keys and mouse controls. The Keys popup (Help, or `F1`)
  is drawn from it, and `release/README.txt` lists the same controls.
- Every shipped library is in `release/THIRD_PARTY_LICENSES.txt` and the About box, with the source
  location of each GPL or LGPL one. `tests/unit/licences.test.ts` checks the file against `package.json`.
- The spec and plan are in `agentos/`; the approved look is in `design/`.
