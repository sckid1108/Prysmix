# Prysmix: developer guide

Prysmix is a single-window viewer for images, video, audio, 2D CAD drawings (DXF and DWG), 3D models
(Three.js loaders), Gaussian splats, 3D CAD parts (OpenCascade WASM) and documents (PDF with pdf.js,
Markdown, a safe HTML preview, highlighted text and code, CSV/TSV tables, comics, e-books and office files) on Windows and Linux, with macOS zips from 1.5.0.
It is a TypeScript front end in a native webview with a txiki.js backend, built on tinyjs.
It is read-only and makes no network requests. Users read `release/README.txt`.

## Prerequisites

- Node.js 22 or newer, and npm.
- tinyjs v0.86.0 (see `docs/tinyjs/SOURCE.md`). Unpack its release into `tools/tinyjs` (gitignored), or put `tinyjs` on your PATH. On Windows, replace its `native/launcher-win.exe`, `runtime/bridge.js`, `runtime/log.js` and `cli.js` with ones built from the tag plus `patches/tinyjs` (`patches/tinyjs/README.md` says how; the release workflow does the same).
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
npm run test:native  # a few tests of the real window, with tinyjs test (needs tinyjs v0.86.0 and a screen)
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
npm run app                       # build, then start the app
tools\tinyjs\tinyjs.cmd build     # just build, on Windows
tools/tinyjs/tinyjs build         # the same on Linux and macOS
```

The build runs `npm run build` (set in `tinyjs.json`), which puts the front end in `dist-frontend/`, and
leaves the app in `dist/`. tinyjs builds only for the OS it
runs on. `npm run package` (`scripts/package/index.js`) builds and zips it for that OS, with
`release/README.txt`, `release/LICENSE.txt` and `release/THIRD_PARTY_LICENSES.txt`, into
`release-out/Prysmix-<version>-windows-x64.zip`, `-linux-x64.zip` or `-macos-arm64.zip` (macOS zips
only the `<title>.app`). There are zips for Windows and Linux on x64 and macOS on arm64. Other systems
are refused. It refuses uncommitted changes, and `package.json` and `tinyjs.json` versions that differ.
It also writes `release-out/Prysmix-<version>-source.zip`, the GPLv3 source that ships next to the
zips, from the same cleaned export of HEAD as the publish script (below).

`tinyjs.json` sets `"portable": true` (`docs/tinyjs/docs/docs/portable-apps.md`). A built Prysmix that
finds a `data` folder next to `prysmix.exe` (Windows), or `Prysmix Data` next to the Prysmix folder
(Linux) or next to `Prysmix.app` (macOS), keeps its store, window places, webview storage, cache and
logs there, and on Windows and Linux adds no Open with entries. With no folder nothing changes, so one
build works both ways, and `release/README.txt` tells users how. `tinyjs dev` is never portable, so test
it with a built app.

`tinyjs build` clears `dist/`, where on Windows a run of the built app keeps its data (`dist/data`). `npm run app`
and `npm run package` move that folder to `.prysmix-data-keep` for the build and back after it, by renaming it,
so it is always whole in one place. They build nothing if it can't be moved, or if both folders exist: then keep
the one you want as `dist/data`, and move the other away. A bare `tinyjs build` stops while
either exists. Only one of these runs at a time: each holds `.prysmix-build-lock` until the folder is back, and a second
stops and says so. A lock left by a build that was killed is taken over.

## FFmpeg

Films and sounds the WebView can't play are converted as they play (`src/frontend/media`): `convert.ts` runs on the
page and feeds the player, and `convert.worker.ts` and `converter.ts` run in a worker, with FFmpeg as two WASM modules
in `src/frontend/media/ffmpeg`. `demux` reads the file; its reads wait for the page, which Emscripten's Asyncify makes
possible. `decode` holds the decoders, without Asyncify, which would slow them.

The modules are committed, so building Prysmix needs no compiler. To change them, edit `scripts/ffmpeg/demux.c`,
`decode.c` or the lists of formats in `build.sh`, and run it on Linux or WSL:

```
scripts/ffmpeg/build.sh ~/prysmix-ffmpeg           # downloads FFmpeg and Emscripten there, and builds all of it
REUSE=1 scripts/ffmpeg/build.sh ~/prysmix-ffmpeg   # only demux.c and decode.c again
```

Keep `--enable-gpl` and `--enable-nonfree` out of it: the licence texts say LGPL. A new FFmpeg or Emscripten version
goes into `release/THIRD_PARTY_LICENSES.txt` too, which `tests/unit/licences.test.ts` checks against `build.sh`.

## Release workflow

`.github/workflows/release.yml` builds the release zips on GitHub and attaches them to a GitHub
release. It runs when a release is published, or by hand (Run workflow) with an existing release's tag,
such as `v1.5.0`, to rebuild and re-upload its zips. It works on that tag, in three steps, each of which needs
the one before it to have passed whole:

1. **check**: the tag is the version in `package.json` and `tinyjs.json` (`scripts/release/index.js check`), and the
   typecheck, lint and unit tests pass. The browser tests aren't run there: their screenshots are of Edge on Windows.
2. **package**: one job per OS, because tinyjs builds only for the OS it runs on. Their zips are kept as workflow
   artifacts, not put on the release.
3. **publish**: checks that all four zips are there, whole and of that version, and uploads them together
   (`scripts/release/index.js upload`). So a failed platform, or a tag on the wrong commit, changes nothing on the release.


| Runner | Zip |
| :--- | :--- |
| `windows-latest` | `Prysmix-<version>-windows-x64.zip` |
| `ubuntu-22.04` | `Prysmix-<version>-linux-x64.zip` |
| `macos-latest` | `Prysmix-<version>-macos-arm64.zip` |

Each job sets up Node 22, downloads the pinned tinyjs v0.86.0 release archive (`TINYJS_VERSION`, never
"latest") into `tools/tinyjs`, checks it against the SHA-256 in the job's matrix entry, and checks that
`tinyjs version` reports v0.86.0. The Windows job then installs MinGW-w64 (as tinyjs's own release
workflow does), clones tinyjs at that tag, applies `patches/tinyjs/*.patch`, builds the launcher with
tinyjs's `setup.ps1`, and puts that `launcher-win.exe` and the patched `runtime/bridge.js`, `runtime/log.js` and `cli.js` into
`tools/tinyjs`; a patch that no longer applies fails the job. Then it runs `npm ci` and `npm run package`. Linux builds on Ubuntu 22.04 because its glibc 2.35 is the floor tinyjs
supports: a newer runner would make a zip that won't load on older distributions. The Linux job installs
WebKitGTK 4.1, checks that the built binaries need no glibc above 2.35, and is the one that keeps the
source zip. The workflow uses only the built-in `GITHUB_TOKEN`, and only the publish job has
`contents: write`. To move to another tinyjs, change `TINYJS_VERSION` and every matrix entry's
`tinyjs_asset` and `tinyjs_sha256` together, from that release's `checksums.txt`, and rebase `patches/tinyjs` onto the new tag.

## Publish script

```
node scripts/publish/index.js --dry-run   # show the commit it would push, and push nothing
node scripts/publish/index.js             # push it to GitHub
```

`scripts/publish/index.js` publishes a cleaned copy of local `master` to
https://github.com/sckid1108/Prysmix. The cleaning is `scripts/publish/clean.js`:

1. It exports `master`'s committed files with `git archive`, never the working tree or ignored files.
2. It finds this machine's personal details when it runs (nothing personal is written down anywhere):
   every author and committer email in the local history, git's `user.email` and `user.name`, every
   `human:<email>` record in `agentos/`, and the OS profile folder with the usual profile paths of the
   OS user (the OS user name counts only inside those paths). GitHub no-reply addresses, the AI
   co-author's address, the GitHub account `sckid1108` and the publisher, Tenuvah Designs, are public
   and left alone.
3. It scrubs every text file: an email becomes `owner` (`human:owner` in a record), and a profile path
   becomes `~`. A name is not replaced.
4. It checks that no detail is left in any file's contents or name, counting git's `user.name` wherever
   it appears as a whole word. If one is left, it lists the files and pushes nothing.

It then commits the export as one commit, `Publish <hash> of master`, by Tenuvah Designs, on top of
GitHub's `master`, in a throwaway repository in a temp folder, and pushes it without forcing. The local
repository gets no commits, branches, remotes or config. If GitHub already holds the same files, it says
so and pushes nothing. It also stops if it finds no email at all to scrub, as that means it isn't being
run from the project's own checkout. It pushes nothing if it would undo a change made on GitHub since the last
publish (`--allow-remote-changes` lets it), or if there is no earlier publish in GitHub's history to tell that by
(`--first-publish`, for the first ever). `--dry-run` stops before the push and prints the commit.

To release, publish first, then create the GitHub release (for example `v1.5.0` on `master`). The release
workflow then builds and attaches the three zips and the source zip.

## tinyjs reference

tinyjs's docs, launcher source and runtime are copied into `docs/tinyjs` (see `docs/tinyjs/SOURCE.md`
for the version). Start with `docs/tinyjs/docs/docs/index.md`.

## Rules to keep

- `tinyjs.json`'s `fileExtensions` must equal the viewable formats of `CURRENT_RELEASE` (`VIEWABLE_EXTENSIONS` in
  `src/shared/formats.ts`), not the formats of later releases. `tests/unit/manifest.test.ts` checks it.
  tinyjs writes the Open with entries each time a built app starts, unless it is running portable.
  Prysmix writes none.
- The version in `package.json` and `tinyjs.json` must stay equal,
  and so must the version in `package-lock.json`. The About box (`src/frontend/index.html`) shows it too, and
  `tests/unit/licences.test.ts` checks that. `release/README.txt` names the version and the source zip
  (`Prysmix-<version>-source.zip`) too.
- `src/frontend/help/keys.ts` is the one table of keys and mouse controls. The Keys popup (Help, or `F1`)
  is drawn from it, and `release/README.txt` lists the same controls.
- Every shipped library is in `release/THIRD_PARTY_LICENSES.txt` and the About box, with the source
  location of each GPL or LGPL one. `tests/unit/licences.test.ts` checks the file against `package.json`.
- The spec and plan are in `agentos/`; the approved look is in `design/`.
