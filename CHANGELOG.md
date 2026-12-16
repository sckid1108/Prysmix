# Changelog

All notable changes to Prysmix are listed here, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Releases 1.0.0 through 1.4.0 were built for Windows only. Since 1.5.0, GitHub builds each release for
Windows, Linux and macOS; the Linux and macOS builds are not yet checked on those systems.

## [Unreleased]

### Fixed

- SVG files stored outside your user folder (for example on another drive) now open. They used to show
  the "damaged" card, because the WebView may only load files under the user folder by URL, and
  ImageMagick, the fallback decoder, cannot read SVG. The image viewer now reads the file's bytes itself
  when the WebView can't load it by URL.
- Other native picture formats (`.png`, `.jpg`, `.gif`, `.webp` and the rest) stored outside your user
  folder are now shown by the WebView, as they are inside it, instead of being decoded by ImageMagick.
- A native picture that can't be read now shows why (not found or no permission) instead of "damaged".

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
