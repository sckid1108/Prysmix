# Changelog

All notable changes to Prysmix are listed here, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Releases 1.0.0 through 1.4.0 were built for Windows only. Since 1.5.0, GitHub builds each release for
Windows, Linux and macOS; the Linux and macOS builds are not yet checked on those systems.

## [Unreleased]

## [1.12.1] - 2026-12-29

### Changed

- tinyjs v0.87.0 (from v0.86.0), with Prysmix's own patch on Windows moved to it. Nothing in how Prysmix works changes.

## [1.12.0] - 2026-12-28

### Changed

- On Windows and Linux, Prysmix no longer unpacks a copy of itself into a `.tjs` folder in your user folder for each version.
  Its files are in `app-files` next to the program instead: keep that folder with it, or Prysmix doesn't start.
- tinyjs v0.86.0 (from v0.85.0), with Prysmix's own patch on Windows moved to it.

### Fixed

- Copies of itself that older versions left in the `.tjs` folder are removed, a few seconds after Prysmix starts.

## [1.11.0] - 2026-12-28

### Added

- On Windows, Snip works on every document: Word, Rich Text and OpenDocument files, spreadsheets, presentations, web pages,
  e-books, Markdown, text and tables. As before, nothing is written to disk.

### Changed

- tinyjs v0.85.0 (from v0.83.3), with Prysmix's own patch on Windows moved to it.

### Fixed

- Snip copies a large picture much sooner.
- A Windows PC without WebView2 gets a message with a link to Microsoft's download, instead of nothing happening.

## [1.10.0] - 2026-12-27

### Added

- **Repeat** and **Play next**, two switches in the toolbar while a video or song is open. Repeat plays the file again each
  time it ends. Play next goes on to the next video or song in the folder, past any other files, and stops after the last
  one. Turning one on turns the other off. Both start off, and Prysmix remembers your choice.
- On Windows, a song shows how loud it is in ten bands, from 32 Hz to 16 kHz, as it plays. The sound itself isn't changed.

### Changed

- A video or song now stops at its end. Before, each one always played again; turn on Repeat for that.
- For developers: the unit tests take about a quarter of the time they did (81 s to 21 s on the
  development PC).

## [1.9.0] - 2026-12-26

### Added

- Word documents (`.docx`, `.docm`, `.dotx`, `.dotm`), Rich Text (`.rtf`) and OpenDocument text (`.odt`), as pages that
  open fitted to the window and zoom. Text can be selected and copied, links inside the document work, and web links open
  in the browser. A page may end at another place than in Word. Macros and anything else in a document never run.
- Spreadsheets (`.xlsx`, `.xls`, `.ods`): each sheet as a tab, with its columns' letters and rows' numbers, and every cell as
  its own format shows it. Charts, colours and pictures aren't shown.
- Presentations (`.pptx`): the slides one under another, with their pictures, tables, shapes and charts, a slide counter,
  zoom, and `PageUp`, `PageDown`, `Home` and `End`. Animations aren't played.
- Nothing an office file points to on the web is fetched, and one with a password gets the card that says so.
- `.vob`, `.3gp`, `.asf`, `.m2v` and `.divx` videos, and `.wma` sound.
- A damaged Word, Excel, PowerPoint or OpenDocument file gets the card that says so, rather than show a number it has wrong.

### Fixed

- A TIFF whose camera details are damaged, as some programs leave them when they resize a photo, opens.
- A jump to another place in an `.mpg`, `.mpeg` or large `.ts` video showed one picture for up to half a second, or none,
  before the film went on. It now goes on from the right picture at once.
- A gap in the sound of a damaged film was filled with silence all at once, however long it was, which could stop the film.
- A video that two parts of Prysmix found they couldn't play at the same moment was converted twice, and one of the
  two went on in the background.
- A file opened with Prysmix just as its window recovered from a WebView2 crash could lose to the file shown before.
- Two builds of Prysmix run at once in one folder could delete the built app's own settings. The second now stops and says why.

## [1.8.0] - 2026-12-25

### Added

- Films and sounds the WebView can't play now play, converted as they play: `.avi`, `.wmv`, `.mpg`, `.mpeg`, `.ogv`, old
  `.flv` and `.aiff` files, and any other video or audio file whose codecs it doesn't have, such as Xvid, DivX, WMV, MPEG-1 and
  -2, Motion JPEG and ProRes. They open in a second or two whatever their size, in the same player, with
  seeking, full screen and Snip. FFmpeg, built to WASM, is part of the app: nothing is installed, fetched or
  written to disk. HEVC isn't converted; it plays where the computer itself can play it.
- `.ts`, `.mts`, `.m2ts` and `.flv` videos over 200 MB play, instead of being too large.

### Fixed

- A video whose picture the WebView can't play but whose sound it can, such as Xvid in an `.mp4` or the Theora of most
  `.ogv` files, played its sound under a blank picture. It now shows the picture, or the card that says it can't be
  played.
- The release workflow keeps the zips it is about to upload outside the checkout. They landed among the app's icons, so
  the upload of 1.7.0's zips refused them until this was put right.

## [1.7.0] - 2026-12-25

### Added

- Comics: `.cbz`, `.cbr`, `.cb7` and `.cbt`, a page at a time in natural order, with the image viewer's zoom,
  pan and Snip. `PageUp`, `PageDown`, `Home`, `End` and a small toolbar turn the pages. The archive's kind is
  read from its bytes, so a `.cbr` that is really a ZIP opens. ZIPs are read a page at a time; RAR, 7-Zip and
  TAR are unpacked in memory by libarchive (WASM), in a worker that is stopped if it fails, hangs or isn't needed.
- E-books: `.epub` (2 and 3, fixed layout, right-to-left and vertical text, MathML), Kindle books without
  copy protection (`.mobi`, `.azw`, `.azw3`), and FictionBook (`.fb2`, `.fbz`). A chapter shows at a time in the
  HTML preview's locked-down frame, with a contents drawer, text size, links inside the book, and `PageDown`
  reading on into the next chapter. Copy-protected books get a card that says so.
- A comic that is damaged or cut off shows the pages that are whole, a `.cbz` that lost its directory included, and
  the toolbar says it is incomplete.
- Pictures: `.svgz`, `.pnm`, `.pam`, `.pfm`, `.cur`, `.mng`, `.jng`, `.pct`, `.pict`, `.pcd`, `.sgi`, `.ras`,
  `.xbm`, `.xpm`, `.wbmp`, `.dpx`, `.cin`, and camera RAWs `.crw`, `.nrw`, `.srw`, `.rwl`, `.srf`, `.erf`, `.3fr`,
  `.fff`, `.iiq`, `.kdc`, `.mef`, `.mos`, `.mrw`, `.x3f`.
- Text and code: `.vh`, `.svh`, `.tcl`, `.xdc`, `.sdc`, `.asm`, `.s`, `.diff`, `.patch`, `.tex`, `.cir`, `.sp`, `.ld`,
  `.srt`, `.vtt`.

### Fixed

- Camera RAWs show properly. ImageMagick took many for the TIFF files they are inside, so NEF and DNG files
  could show a thumbnail as small as 128 x 96, and ARW and some PEF files the damaged card. Prysmix now shows the
  camera's own full picture from the file, turned the right way up, and develops the sensor data (telling
  ImageMagick which RAW it is) where there is none of a useful size.
- On Windows, opening a file from Explorer while Prysmix was running could leave a `msedgewebview2.exe` process
  behind each time. The second launch now hands the file over before it starts anything of its own, which is
  quicker too.
- A slow picture no longer freezes the window: ImageMagick runs in a background worker, and moving on stops it.
- Pictures ImageMagick decodes show several times faster: most of the wait was compressing them again for the
  window, which now takes the fastest lossless setting.
- Added and deleted lines in a patch are told apart.
- A page that links to the same style sheet over and over can no longer fill memory: a page's sheets add 8 MB at most.
- HTML pages with very many elements side by side show instead of failing.
- After a slow drop was overtaken by another file, Prysmix stopped noticing files added to or deleted from the
  folder. And a file dropped while the app was starting could be replaced by the one it was started with.
- If Clear Recent couldn't be saved, the menu could lose a file opened just after it.
- Files in more than 64 folders in one session: on Windows, Prysmix now gives the oldest folder back to tinyjs, so
  videos on another drive keep playing, however many folders are opened. Elsewhere, and for a file that is a link,
  media tinyjs won't serve plays from a copy in memory, up to 256 MB. Showing the same picture again no longer adds to what tinyjs keeps.
- One picture or CAD file whose background worker couldn't start no longer blocks every one after it.

### Changed

- tinyjs v0.83.3 (from v0.83.1), with Prysmix's own patch on Windows moved to it.
- Where tinyjs can't open a document's files by folder (Linux and macOS links, `tinyjs dev`), the backend checks the
  very file it has open, not just its path, before reading it.

### Development

- Building can no longer lose the built app's data: `npm run app` and `npm run package` move it by renaming, and build
  nothing if there are two copies or it can't be moved; a bare `tinyjs build` stops while it is there; and the front
  end is built into `dist-frontend/`.
- Closing `npm start` or `npm run app` no longer ends what an editor opened by Edit has started, such as its terminal
  or language server.
- Publishing looks through all of GitHub's history for the last publish, and stops if there is none (`--first-publish`).
- The release workflow checks the tag, runs the checks, and uploads all the zips together, only once every platform has built.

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

[Unreleased]: https://github.com/sckid1108/Prysmix/compare/v1.12.1...HEAD
[1.12.1]: https://github.com/sckid1108/Prysmix/releases/tag/v1.12.1
[1.12.0]: https://github.com/sckid1108/Prysmix/releases/tag/v1.12.0
[1.11.0]: https://github.com/sckid1108/Prysmix/releases/tag/v1.11.0
[1.10.0]: https://github.com/sckid1108/Prysmix/releases/tag/v1.10.0
[1.9.0]: https://github.com/sckid1108/Prysmix/releases/tag/v1.9.0
[1.8.0]: https://github.com/sckid1108/Prysmix/releases/tag/v1.8.0
[1.7.0]: https://github.com/sckid1108/Prysmix/releases/tag/v1.7.0
[1.6.0]: https://github.com/sckid1108/Prysmix/releases/tag/v1.6.0
[1.5.1]: https://github.com/sckid1108/Prysmix/releases/tag/v1.5.1
[1.5.0]: https://github.com/sckid1108/Prysmix/releases/tag/v1.5.0
