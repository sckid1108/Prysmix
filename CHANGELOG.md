# Changelog

All notable changes to Prysmix are listed here, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Releases 1.0.0 through 1.4.0 were built for Windows only. Since 1.5.0, GitHub builds each release for
Windows, Linux and macOS; the Linux and macOS builds are not yet checked on those systems.

## [Unreleased]

## [1.6.0] - 2026-12-17

### Security

- A picture, style sheet, font, texture or other file a document or 3D model refers to is read only if it
  really is in the document's folder or below it: a symbolic link, junction or mount point that leads out
  of the folder is no longer followed. On Windows the page opens such files a folder at a time through
  tinyjs's rooted folder handles, which refuse links; elsewhere the backend checks each file's real path.

### Fixed

- Audio and video stored outside your user folder (for example on another drive) now play, with seeking.
  tinyjs only serves files under the user folder by file URL; Prysmix now plays them through the
  folder's own grant, which works on any drive.
- Reading a file directly no longer holds one native handle per file opened: the page is granted each
  folder once (at most 64 per window; files in further folders are read by the backend).
- A small JSON file nested very deep no longer lays out to millions of characters: past 64 levels or
  800,000 characters of layout it is shown as it is. A style sheet that imports itself, directly or in a
  loop, is expanded once, and a page's imports stop at 64 in all.
- Clear Recent that can't be saved now says so and keeps the list, so you can try again, instead of looking
  cleared and coming back at the next start. Saves of the recent list now always land in order.
- A PDF that gets shorter while it is open, or a read that gives fewer bytes than asked for, no longer
  leaves the PDF loading for good: short reads are completed, and a file cut short shows the "damaged" card.
- Opening a 3D CAD part while another is still converting no longer fails the new one: the abandoned
  conversion is stopped and the new part converts on a fresh worker.
- A file that is deleted and then restored (for example from the Recycle Bin) is shown again when it comes
  back, instead of leaving the "can't be found" card.
- A folder listing that fails for a passing reason (a busy network drive) is tried again and is never taken
  for every file being deleted; a file deleted in the moment between opening and watching its folder is
  noticed.
- A file you drop or open is never overridden by an older change in the previous file's folder.
- Windows: if WebView2 has to restart and reloads the page, the file you were viewing opens again (once a
  minute at most, so a file that crashes the page is not reopened in a loop).
- A folder whose name looks like a file (`docs.txt`) opens as a folder when dropped or launched.
- A texture named by a material library in a sub-folder (`mat/sub.mtl`) is looked for beside the library,
  as the OBJ format says, and then beside the model.
- A CSV record that is one quoted empty field (`""`) is kept as an empty row instead of disappearing.
- Large PDFs no longer slow down while their pages are first laid out, and a PDF with thousands of pages
  fits its width without hitting the engine's argument limit.
- A table too wide to draw (more than 512 columns, or 8 million cells) gets the "too large" card instead of
  swamping the window.
- 2D CAD drawings over 200 MB, and pictures over 256 MB for ImageMagick, get the "too large" card before any
  of the file is read; a picture the WebView can't decode is read once, not twice, before ImageMagick gets it.
- `npm run app` keeps the built app's `dist/data` folder (recent files, window place, WebView2 profile)
  across the rebuild, and `npm start`/`npm run app` no longer end an editor that Prysmix's Edit started when
  they clean up after the app quits.
- Publishing to GitHub refuses to undo files added or edited on GitHub since the last publish, listing them
  (`--allow-remote-changes` replaces them on purpose).
- The Windows release is built only from the pinned tinyjs commit with exactly the patches listed, and both
  the release workflow and `npm run package` refuse a stock tinyjs runtime on Windows.
- Help, Make Default, and the README now say how to add Prysmix to Open with on Windows (browse to
  `prysmix.exe` once), and what Prysmix and its WebView keep on disk.

- SVG files stored outside your user folder (for example on another drive) now open. They used to show
  the "damaged" card, because the WebView may only load files under the user folder by URL, and
  ImageMagick, the fallback decoder, cannot read SVG. The image viewer now reads the file's bytes itself
  when the WebView can't load it by URL.
- Other native picture formats (`.png`, `.jpg`, `.gif`, `.webp` and the rest) stored outside your user
  folder are now shown by the WebView, as they are inside it, instead of being decoded by ImageMagick.
- A native picture that can't be read now shows why (not found or no permission) instead of "damaged".
- Windows: quitting closes WebView2 and waits for it, so no `msedgewebview2.exe` is left holding the
  data folder (tinyjs v0.83.0).
- Windows: if WebView2's browser process dies or is killed, Prysmix rebuilds its webview and reloads the
  page instead of staying blank; a page whose own process dies is reloaded. Once a minute at most, so a
  crash loop stops.
- Windows: a minimized Prysmix no longer keeps rendering at full rate (tinyjs v0.83.0).

### Changed

- tinyjs v0.83.1 (from v0.82.0), with Prysmix's own patch on Windows (`patches/tinyjs`).
- Windows: Prysmix is always portable and writes nothing to `AppData\Roaming`. It makes its `data`
  folder beside `prysmix.exe` if it isn't there, and won't start, saying why, if it can't use it. So it
  no longer adds itself to Open with, and files picked in its Open dialog aren't added to Windows'
  Recent list.

## [1.5.1] - 2026-12-13

### Added

- Portable mode: a `data` folder beside Prysmix (`Prysmix Data` on Linux and macOS) keeps its recent
  files and settings with it, for running from a USB stick.
- An estimated loading percentage while a STEP, IGES or BREP part loads.

### Changed

- Faster file reads. PDFs are read in pieces as their pages are shown, and PDFs up to 1 GB open.
- tinyjs v0.82.0 (from v0.78.0), with its security hardening.

### Fixed

- Make Default and Open with on macOS.

## [1.5.0] - 2026-12-04

### Added

- The first release on GitHub, built there for Windows, Linux and macOS. The Linux and macOS zips are
  new.
- The source is public at https://github.com/sckid1108/Prysmix, with a release workflow and a publish
  script.

## 1.4.0 - 2026-12-04

### Added

- Live folder watching. While a file is open, Prysmix watches its folder and keeps the stepping list in
  step: new files appear in their natural sort position, deleted files are skipped (moving on if the
  shown file is removed), renames are followed, and bursts of changes are batched so the view doesn't
  flicker.

## 1.3.0 - 2026-12-03

### Added

- Read-only document viewers: PDF (pdf.js), Markdown, a safe sandboxed HTML preview, highlighted text
  and code, and virtualised CSV/TSV tables.
- `.ts`, `.mts`, `.m2ts` and `.flv` playback through `mpegts.js`. A `.ts` file that reads as text opens
  as TypeScript.
- JPEG's other extensions: `.jfif`, `.jpe`, `.pjpeg` and `.pjp`.
- 3D view controls: free 360° orbit, wireframe, brightness, background, grid and reset view.

## 1.2.0 - 2026-12-03

### Added

- 3D mesh models (Three.js), Gaussian splats, and 3D CAD parts (`.step`, `.iges`, `.brep` through
  OpenCascade WASM).
- The Help menu, with the Keys (`F1`) and Make Default dialogs.

## 1.1.1 - 2026-12-03

### Added

- Source links for the GPL and LGPL libraries in `THIRD_PARTY_LICENSES.txt`.

## 1.1.0 - 2026-12-03

### Added

- 2D CAD viewer for `.dxf` and `.dwg` (LibreDWG WASM): top-down pan and zoom, coordinate readout,
  dark/light sheet toggle, and a layer visibility drawer.

## 1.0.0 - 2026-12-02

### Added

- The single-window viewer: open a file by double-click, drop or `Ctrl+O`, then step through its folder
  with the arrow keys.
- Audio and video playback streamed from disk.
- Images through the native WebView, and through ImageMagick WASM for PSD, EXR, HEIC, camera RAW and
  other formats.
- Snip to clipboard, Edit (open in the default app), and Open with registration.

[Unreleased]: https://github.com/sckid1108/Prysmix/compare/v1.5.1...HEAD
[1.5.1]: https://github.com/sckid1108/Prysmix/releases/tag/v1.5.1
[1.5.0]: https://github.com/sckid1108/Prysmix/releases/tag/v1.5.0
