---
type: Spec Section
title: Supported libraries
status: draft
serves:
- spec/goals/self-contained
- spec/goals/light-and-steady
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-13T22:53:08Z'
verified:
- by: human:owner
  at: '2026-12-02T18:19:37Z'
- by: human:owner
  at: '2026-12-02T20:28:05Z'
- by: human:owner
  at: '2026-12-02T20:58:10Z'
- by: human:owner
  at: '2026-12-03T16:43:05Z'
- by: human:owner
  at: '2026-12-03T16:59:31Z'
- by: human:owner
  at: '2026-12-03T18:17:04Z'
- by: human:owner
  at: '2026-12-03T23:21:36Z'
- by: human:owner
  at: '2026-12-03T23:26:19Z'
- by: human:owner
  at: '2026-12-04T00:56:24Z'
- by: human:owner
  at: '2026-12-04T02:55:30Z'
- by: human:owner
  at: '2026-12-04T03:59:13Z'
- by: human:owner
  at: '2026-12-04T04:42:59Z'
- by: human:owner
  at: '2026-12-04T06:53:30Z'
- by: human:owner
  at: '2026-12-04T07:19:25Z'
- by: human:owner
  at: '2026-12-04T07:20:40Z'
- by: human:owner
  at: '2026-12-04T08:01:32Z'
- by: human:owner
  at: '2026-12-04T22:15:42Z'
- by: human:owner
  at: '2026-12-06T01:58:09Z'
- by: human:owner
  at: '2026-12-13T22:59:28Z'
---

# Supported libraries

Every library Prysmix ships or builds with, what it's for, the release that first needs it, and its licence. Prysmix is GPLv3, so every shipped library must be GPLv3-compatible, or a separate work shipped alongside it (such as a font data file).

## Runtime

| Library | What it does in Prysmix | Release | Version | Licence |
|:--|:--|:--|:--|:--|
| **tinyjs** ([github.com/tarwin/tinyjsapp](https://github.com/tarwin/tinyjsapp)): txiki.js backend + native WebView | The app shell: window, menus, dialogs, clipboard, store, drag and drop, file associations, single instance, the bridge between backend and frontend, direct file reads (`tiny.files`), portable mode, and the build (`tinyjs dev`, `tinyjs build`) | First pass | v0.87.0 with `patches/tinyjs` on Windows (from 2026-12-25; 1.6.0 shipped v0.83.1; 1.5.1 shipped v0.82.0; 1.0.0 to 1.5.0 used v0.78.0) | MIT |
| **txiki.js** | The JavaScript runtime behind tinyjs: file reading, folder listing | First pass | bundled with tinyjs | MIT |
| **WebView2** (Windows) | Renders the frontend and plays audio and video natively | First pass | built into Windows 11 | Microsoft runtime licence, redistributable |
| **WebKitGTK 4.1** (Linux) | Renders the frontend and plays audio and video through GStreamer | First pass | system package (`libwebkit2gtk-4.1-0` on Debian/Ubuntu) | LGPL-2.1 |
| **WebKit** (macOS, WKWebView) | Renders the frontend and plays audio and video natively | 1.5.0 | built into macOS | part of macOS, not shipped |
| **@imagemagick/magick-wasm** | Decodes the long tail of 2D images (PSD, EXR, HEIC, TIFF, TGA, DDS, camera RAWs and others) to show in a canvas | v1 | 0.0.34 | Apache-2.0 |
| **@mlightcad/libredwg-web** (LibreDWG) | Parses DWG and DXF drawings into entities | v1.1 | 0.9.7 | GPL-3.0 |
| **three** (Three.js) and its example loaders | Draws 2D CAD in a top-down view (v1.1); draws 3D meshes with studio lighting, and loads glTF, OBJ, FBX, STL, PLY, 3MF, DAE, 3DS and USDZ (v1.2); free 360° rotation controls (v1.3) | v1.1 | 0.172.0 | MIT |
| **Draco decoder** (from three's examples) | Decodes Draco-compressed glTF meshes, bundled, never fetched | v1.2 | as shipped with three 0.172.0 | Apache-2.0 |
| **meshoptimizer decoder** (from three's examples) | Decodes meshopt-compressed glTF, bundled | v1.2 | as shipped with three 0.172.0 | MIT |
| **Basis Universal transcoder** (from three's examples) | Decodes KTX2 textures, bundled | v1.2 | as shipped with three 0.172.0 | Apache-2.0 |
| **fflate** (bundled with three's examples) | Unzips 3MF and USDZ files for their loaders | v1.2 | as shipped with three 0.172.0 | MIT |
| **ktx-parse** (bundled with three's examples) | Reads KTX2 texture containers for the KTX2 loader | v1.2 | as shipped with three 0.172.0 | MIT |
| **zstddec** (bundled with three's examples), embedding Zstandard | Decompresses Zstandard-compressed KTX2 textures | v1.2 | as shipped with three 0.172.0 | MIT AND BSD-3-Clause |
| **@mkkellogg/gaussian-splats-3d** | Renders Gaussian splats (`.splat`, `.ksplat`, `.spz`, splat `.ply`) inside the Three.js view | v1.2 | 0.4.7 | MIT |
| **occt-import-js** (OpenCascade) | Turns STEP, IGES and BREP CAD into meshes for Three.js, in a Web Worker | v1.2 | 0.0.23 | LGPL-2.1 |
| **pdfjs-dist** (pdf.js), legacy build | Renders PDF pages, their text layer for selection, and annotations, in a worker | v1.3 | 6.5.438 | Apache-2.0 |
| Parts bundled with pdf.js: the **Foxit** standard fonts, the **Liberation** fonts (1.07.4), the **Adobe CMaps**, **OpenJPEG**, the **JBIG2** decoder (from PDFium), **qcms** and **core-js** (3.51.0, compiled into the legacy build) | Standard PDF fonts, character maps for CJK text, JPEG 2000, JBIG2 and colour-profile decoding, and JavaScript polyfills, all bundled and never fetched | v1.3 | as shipped with pdfjs-dist 6.5.438 | BSD-3-Clause (Foxit), GPL-2.0 with font exceptions (Liberation; separate font data, with a source link), BSD-3-Clause (CMaps), BSD-2-Clause (OpenJPEG), BSD-3-Clause AND Apache-2.0 (JBIG2), MIT (qcms), MIT (core-js) |
| **marked** | Turns Markdown into HTML | v1.3 | 18.4.0 | MIT |
| **DOMPurify** | Cleans the HTML from Markdown, and HTML pages, before they're shown | v1.3 | 3.5.1 | MPL-2.0 OR Apache-2.0 |
| **highlight.js** | Colours code and data files in the text viewer, including Verilog and VHDL | v1.3 | 11.12.0 | BSD-3-Clause |
| **Papa Parse** | Parses CSV and TSV for the table view | v1.3 | 5.7.1 | MIT |
| **mpegts.js** | Repackages `.ts`, `.mts`, `.m2ts` and `.flv` videos into MP4 in memory, so the WebView can play them, fed from a `blob:` URL with no worker and never fetching anything. It handles H.264/H.265 video with AAC/MP3 audio. Other video, such as Sorenson (old FLV), is left to FFmpeg | v1.3 | 1.8.2 | Apache-2.0 |
| Parts compiled into mpegts.js's dist build: **es6-promise** (4.2.8) and **events** (3.3.0) | Promise and event-emitter code the demuxer uses | v1.3 | as shipped with mpegts.js 1.8.2 | MIT (es6-promise), MIT (events) |
| **libarchive-wasm** (libarchive 3.7.7, with zlib 1.3.1, liblzma 5.6.4 and bzip2 1.0.8 compiled in) | Unpacks RAR, 7-Zip and TAR comics, in a worker stopped after each file | v1.7 | 1.2.0 | MIT (libarchive-wasm), BSD-2-Clause (libarchive), Zlib, 0BSD (liblzma), bzip2-1.0.6 |
| **foliate-js** (its `mobi.js` alone, copied into `src/frontend/books/vendor`) | Reads Kindle books (MOBI 6 and KF8) | v1.7 | commit 78914ae | MIT |
| **FFmpeg** (its libavformat, libavcodec, libswscale and libswresample, built to two WASM modules by `scripts/ffmpeg/build.sh`, with no GPL parts, no HEVC and no network protocols) | Reads and decodes films and sounds the WebView can't play, in a worker stopped when the file is closed | v1.8 | 9.1 | LGPL-2.1-or-later |
| **Emscripten**'s runtime (with musl and compiler-rt), compiled into those modules | Runs them | v1.8 | 7.0.5 | MIT (musl too; compiler-rt is Apache-2.0 with LLVM exceptions) |
| **docx-preview** | Lays out Word documents as pages | v1.9 | 0.4.1 | Apache-2.0 |
| **jszip** (3.10.2, with pako, lie, immediate and setimmediate in its built file) | Unzips Word documents and presentations | v1.9 | as docx-preview and pptx-renderer use it | MIT |
| **odf-kit** (its reader of `.odt` alone), with **fflate** | Turns OpenDocument text into HTML, which is then cleaned | v1.9 | 0.15.0 | Apache-2.0 |
| **@e965/xlsx** (SheetJS Community Edition) | Reads spreadsheets, in a worker | v1.9 | 0.20.3 | Apache-2.0 |
| **@aiden0z/pptx-renderer** (with mtx-decompressor 1.4.2 built in, for embedded fonts) | Draws presentations | v1.9 | 1.4.0 | Apache-2.0; mtx-decompressor MPL-2.0 |
| **echarts**, **zrender** and **tslib** | Draw the charts in presentations | v1.9 | 6.1.0, 6.1.0 and 2.3.0 | Apache-2.0, BSD-3-Clause and 0BSD |

## Build and test only (not shipped)

| Library | What it's for | Licence |
|:--|:--|:--|
| TypeScript | Language and type checking | Apache-2.0 |
| Vite | Dev server and bundler | MIT |
| ESLint with typescript-eslint | Lint | MIT |
| Vitest | Unit tests | MIT |
| Playwright | User-interface tests | Apache-2.0 |
| GitHub Actions (from 1.5.0) | Builds the release zips on Windows, Ubuntu and macOS | GitHub's service, not shipped |

## Rules

- A library joins this list, through a spec change, before any code uses it.
- Each shipped library's licence text goes into `THIRD_PARTY_LICENSES.txt` and its name into the About box's credits, in the same task that adds it. For each GPL or LGPL item (including font data such as the Liberation fonts), `THIRD_PARTY_LICENSES.txt` also says where the source for that exact version can be downloaded.
- Shipped versions are pinned exactly in `package-lock.json`. tinyjs's version is pinned in the getting-started guide for developers, in the release workflow (with each platform archive's SHA-256), and in the vendored `docs/tinyjs`. An upgrade is its own task, with the checks re-run.
- A library only needed by a later release isn't shipped in an earlier one.
- WASM engines free each file's memory when the user moves to another file (see the Light and steady goal).
- What the operating system's WebView provides (codecs, image formats) differs between Windows, Linux and macOS. A format the WebView can't play gets the error card, never a blank screen.

## Decided

- **SheetJS** comes from the npm package `@e965/xlsx`, as SheetJS itself no longer publishes to npm and the last version there (`xlsx` 0.18.5) has known vulnerabilities. Its files are the same, byte for byte, as those of SheetJS's own 0.20.3 release (checked on 2026-12-26).
- **Rich Text** has a reader of Prysmix's own (`src/frontend/office/rtf.ts`): `rtf.js`, the library there is, runs a table's cells together into one line, and hasn't been updated since 2022.

- **tinyjs** is MIT, so it can ship inside a GPLv3 app. It moved from v0.78.0 to v0.80.0 on 2026-12-05 (`plan/maintenance/tinyjs-0-80-0`), and then to v0.82.0 on 2026-12-13 with portable mode on (`plan/maintenance/tinyjs-0-82-0`), and to v0.83.1 on 2026-12-18 with Prysmix's own patch on Windows (`patches/tinyjs`: WebView2 browser-process recovery, and nothing under `AppData\Roaming`), to v0.83.3 on 2026-12-25 to v0.85.0 and v0.86.0 on 2026-12-28 and to v0.87.0 on 2026-12-29 with the same patch, all at the owner's request.
  - 0.81.0's security hardening has two breaking changes, a slow `onNavigate` and Windows build paths with shell characters. Neither applies to Prysmix.
  - 0.81.0 also caps a backend-to-launcher message at 16 MiB on Linux. Built apps read file bytes through `tiny.files`, so no backend result comes near it.
  - Of what 0.84.0 to 0.85.0 added, Prysmix uses `tinyjs test` (`npm run test:native`). It gets without asking: large parameters of `tiny.api.call` no longer take quadratic time (Snip's picture goes to the clipboard that way), a message when a PC has no WebView2, and uncaught page errors printed in `tinyjs dev`. `"logFile"` is off, as Prysmix promises to write no logs. It has no use for the rest: hotkeys, `onSecondLaunch`, `app.upload`, `fetch` signals and `tinyjs build --installer`, as its releases are zips that keep everything in their own folder.
  - 0.86.0 stops built apps unpacking themselves into `~/.tjs`: the app is plain files in `app-files/` beside the exe, which every zip must hold. A Windows or Linux copy removes what older versions unpacked, 8 s after it starts.
  - Prysmix uses nothing 0.87.0 added. `onError` with `source: 'last-run'` would tell it at the next start that it was cut off, but keeps a file in the data folder while the app runs, and has no log to show as `"logFile"` is off; with no `onError`, tinyjs writes no such file. `app.oauth` is for online services, and Prysmix is offline. `system.locale()` has no use, as the page has `Intl` and the interface is in English. The `xdg-open` fix is for apps with links of their own.
- **WebKitGTK 4.1** isn't bundled. It's the one thing Linux users need, which desktop distributions normally include, and README.txt names it.
- **Images on the clipboard:** confirmed in v1 that `clipboard.write` accepts a base64-encoded PNG (see `spec/interfaces`), as used by Snip.
- **The splat library:** `@mkkellogg/gaussian-splats-3d` 0.4.7 was checked against Three.js 0.172 in v1.2's Gaussian splats task and adopted, bundled with no CDN fetches.
- **v1.3 libraries:** pdf.js, marked, DOMPurify, highlight.js and Papa Parse were pinned by the tasks that added them, and each was credited in the same task. Release 1.3.0's licences check found core-js compiled into pdf.js's legacy build, and credited it.
- **Liberation fonts:** pdf.js ships them as separate font data files under GPL-2.0 with font exceptions. They're credited with a source link, and stay separate files rather than being combined into Prysmix's code.
- **mpegts.js** 1.8.2 was pinned and credited (with the es6-promise and events code compiled into it) by Play .ts and .mts videos (517173ee779b), which took the place of the earlier mux.js patch. mux.js isn't shipped.
- **FFmpeg** is built for Prysmix from its release source, not taken from an npm package, with the owner's go-ahead on 2026-12-25: a package built as a converter carries encoders Prysmix doesn't need, some of them GPL, and makes a whole new file before anything can play. Only demuxers and decoders are in; the WebView does the encoding. The built modules are committed in `src/frontend/media/ffmpeg`, and `scripts/ffmpeg/build.sh` remakes them from pinned, checksummed versions.
