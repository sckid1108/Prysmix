# Prysmix

**One simple window for everything you want to look at — fast, private, and strictly read-only.**

Prysmix is a free, open-source (GPLv3), single-window viewer built by **Tenuvah Designs** (v1.12.1). It opens audio and video, images (including PSD, EXR, HEIC, and camera RAW), 2D CAD drawings (DXF and DWG), 3D models and Gaussian splats, 3D CAD parts (STEP, IGES, and BREP), comics and e-books (CBZ, CBR, EPUB, Kindle without DRM, FictionBook), office files (Word, Excel, PowerPoint, OpenDocument, and Rich Text), and documents (PDF, Markdown, safe HTML, text and code, and CSV/TSV tables).

Double-click a file — or drop it onto the window — and step straight through every supported file in its folder with the arrow keys. Prysmix only looks: it never edits your files and never connects to the internet.

![Prysmix splash screen](docs/images/splash.png)
*Prysmix opens to a clean drop target — drag a file or folder in, double-click a file, or press `Ctrl+O`.*

[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-orange?logo=buy-me-a-coffee)](https://buymeacoffee.com/tenuvahdesigns)

---

## What it opens

All supported file types count when stepping through a folder in natural order (`img2` before `img10`), wrapping seamlessly from the last file back to the first while skipping hidden files and sub-folders.

| Family | Formats | Notes |
| :--- | :--- | :--- |
| **Images (native)** | `.png`, `.jpg`, `.jpeg`, `.jfif`, `.jpe`, `.pjpeg`, `.pjp`, `.gif`, `.apng`, `.webp`, `.svg`, `.svgz`, `.bmp`, `.ico`, `.avif` | Fitted on open, zoom 5%–3200%, pan, EXIF orientation honoured, checkerboard transparency, animated GIF/APNG/WebP playback. |
| **Images (ImageMagick WASM)** | `.tif`, `.tiff`, `.psd`, `.psb`, `.xcf`, `.tga`, `.dds`, `.exr`, `.hdr`, `.heic`, `.heif`, `.jxl`, `.jp2`, `.qoi`, `.pcx`, `.ppm`, `.pgm`, `.pbm`, `.pnm`, `.pam`, `.pfm`, `.cur`, `.mng`, `.jng`, `.pct`, `.pict`, `.pcd`, `.sgi`, `.ras`, `.xbm`, `.xpm`, `.wbmp`, `.dpx`, `.cin`, and camera RAWs (`.dng`, `.cr2`, `.cr3`, `.nef`, `.arw`, `.orf`, `.raf`, `.rw2`, `.pef`, `.crw`, `.nrw`, `.srw`, `.rwl`, `.srf`, `.erf`, `.3fr`, `.fff`, `.iiq`, `.kdc`, `.mef`, `.mos`, `.mrw`, `.x3f`) | Multi-page TIFF and layered PSD show the first page or flattened image; camera RAWs show the camera's own preview at once where it is large enough, and are developed otherwise; RAWs and rarer formats are best effort. Decoded in a background worker. Up to 16,384 px per side / 256 MP. |
| **Video** | `.mp4`, `.m4v`, `.mov`, `.webm`, `.mkv`, `.avi`, `.ogv`, `.wmv`, `.flv`, `.ts`, `.mts`, `.m2ts`, `.mpg`, `.mpeg`, `.vob`, `.3gp`, `.asf`, `.m2v`, `.divx` | What the system WebView can play (such as H.264, VP9 or AV1 in `.mp4`, `.webm` or `.mkv`) streams straight from disk; `.ts`, `.mts`, `.m2ts`, and `.flv` with H.264 (up to 200 MB) are repackaged in memory with `mpegts.js`. Anything else, such as most `.avi`, `.wmv`, `.mpg`, `.ogv` and old `.flv` files (Xvid, DivX, WMV, MPEG-1/2, Theora, Motion JPEG, ProRes and more), is converted as it plays by a bundled FFmpeg WASM: nothing to install, nothing fetched, nothing written to disk. |
| **Audio** | `.mp3`, `.wav`, `.flac`, `.aac`, `.m4a`, `.ogg`, `.opus`, `.aiff`, `.wma` | Streamed from disk in a centred player card with native playback controls and, on Windows, a live level display in ten bands; what the WebView can't play, such as `.aiff`, is converted as it plays. |
| **2D CAD** | `.dxf`, `.dwg` | Parsed via LibreDWG WASM; flat top-down view, X/Y coordinate and zoom readout, dark/light sheet toggle, and per-layer visibility drawer (`All` / `None`). |
| **3D Models** | `.glb`, `.gltf`, `.obj`, `.fbx`, `.stl`, `.ply`, `.3mf`, `.dae`, `.3ds`, `.usdz` *(best effort)* | Studio lighting, bundled Draco / meshoptimizer / Basis KTX2 decoders, looping animations, local in-folder textures and `.mtl`/`.bin` sidecars only. Up to 200 MB. |
| **Gaussian Splats** | `.splat`, `.ksplat`, `.spz`, splat `.ply` | Rendered inside the same 3D viewport with full orbit, pan, zoom, background, and grid controls. |
| **3D CAD** | `.step`, `.stp`, `.iges`, `.igs`, `.brep`, `.brp` | Meshed in a background Web Worker via OpenCascade WASM, preserving face colours with crisp drawn edges. Up to 200 MB. |
| **PDF** | `.pdf` | Rendered with pdf.js (up to 1 GB, read in pieces as pages are shown); continuous page scroll fitted to width, page counter, zoom/fit toolbar, selectable text, read-only forms and annotations. Password-protected PDFs are not opened. |
| **Comics** | `.cbz`, `.cbr`, `.cb7`, `.cbt` | A page at a time in natural order, with the image viewer's zoom, pan and Snip. RAR, 7-Zip and TAR are unpacked in memory by libarchive WASM (up to 512 MB); ZIP comics are read a page at a time. Password-protected comics are not opened. |
| **E-books** | `.epub`, `.mobi`, `.azw`, `.azw3`, `.fb2`, `.fbz` | A chapter at a time with a contents drawer, text size, the book's own style, and links inside the book, in the same script-free, network-free frame as HTML. Copy-protected (DRM) books are not opened. |
| **Markdown** | `.md`, `.markdown` | Clean rendered view (headings, lists, tables, code blocks, quotes, and local in-folder images only); sanitised with DOMPurify. |
| **HTML (safe preview)** | `.html`, `.htm` | Locked-down sandboxed frame with no scripts and no network access; loads only images and style sheets from the page's own folder or below. |
| **Text, Data & Code** | `.txt`, `.log`, `.cir`, `.sp`, `.ld`, `.srt`, `.vtt`, `.json` *(pretty-printed)*, `.xml`, `.yaml`, `.yml`, `.ini`, `.toml`, `.js`, `.jsx`, `.ts`, `.tsx`, `.py`, `.c`, `.h`, `.cc`, `.cpp`, `.hpp`, `.cs`, `.java`, `.kt`, `.swift`, `.go`, `.rs`, `.rb`, `.php`, `.lua`, `.sh`, `.ps1`, `.bat`, `.css`, `.sql`, `.v`, `.vh`, `.sv`, `.svh`, `.vhd`, `.vhdl`, `.tcl`, `.xdc`, `.sdc`, `.asm`, `.s`, `.diff`, `.patch`, `.tex` | Fixed-width font with wrapped lines and `highlight.js` syntax colouring (up to 50 MB). A `.ts` file is checked by bytes: MPEG transport streams open as video, while text `.ts` files open as TypeScript. |
| **Word, Rich Text & OpenDocument** | `.docx`, `.docm`, `.dotx`, `.dotm`, `.rtf`, `.odt` | Pages with their text styles, lists, tables, pictures and links, in a locked-down frame: macros never run and nothing is fetched. Zooms; text can be copied; links and bookmarks inside the document work. Pages may end elsewhere than in Word. Files with a password are not opened, nor damaged ones. |
| **Spreadsheets** | `.xlsx`, `.xls`, `.ods` | Each sheet as a tab, with column letters and row numbers, and cells as their own formats show them. Every part of the file is checked before a value is shown, and hidden sheets stay hidden. Read in a background worker. No charts or colours. Of a very large sheet, up to 512 columns and 8 million cells are shown. |
| **Presentations** | `.pptx` | Slides with their pictures, shapes, tables, charts, sounds and films, a slide counter and zoom. No animations. |
| **Tables** | `.csv`, `.tsv` | First row as header; handles quoted fields, commas, tabs, and line breaks inside quotes, with smooth virtualised scrolling up to 100,000 rows (up to 50 MB). |

Older and other office formats (`.doc`, `.ppt`, `.xlsm`, `.odp`) are not rendered inside Prysmix; click **Edit** on the bottom bar to open any file in your computer's default app.

---

## Highlights

- **Live folder watching:** While a file is open, Prysmix watches its folder and keeps the stepping list in sync automatically without restarting or reopening. New files appear in their natural sort position, deleted files are skipped (advancing to the next file if the current one is removed), and renames are followed automatically. Rapid bursts of changes are batched cleanly so the view never flickers.
- **Snip to clipboard:** Press `S` or click **Snip** to drag a box over an image, video frame, 2D CAD drawing, 3D model, comic page, or PDF page. Releasing copies that exact region to the clipboard as a PNG — excluding the HUD, chevrons, and toolbars — without writing anything to disk. On Windows it works on text, Markdown, HTML, e-book, office, and table views too; select text there and press `Ctrl+C` to copy the text itself.
- **3D view controls:** Turn any 3D mesh, Gaussian splat, or 3D CAD part freely 360° in every direction (over the top and underneath, with no fixed "up"), pan with right-drag or `Shift` + drag, and zoom toward the pointer. The floating 3D toolbar gives one-click access to **Textures / Wireframe** (`W`), **Brightness**, **Background** colour cycling (`B`: default canvas, white, grey, black), ground **Grid** (`G`), **Reset view** (`Home`), and **Fit** (`F`). Choices persist across 3D files during the session and reset when Prysmix closes.
- **Private and read-only by design:**
  - Never modifies the files you view, and writes no logs or file copies.
  - Makes zero network requests: textures for 3D models and images/style sheets for Markdown and HTML are loaded only from the file's own folder or sub-folders — remote URLs and parent-folder paths are skipped.
  - Links to web pages (in PDF, Markdown, HTML, or the Support button) open in your default browser only when you click them.
  - Remembers only your last 10 opened files (`File → Open Recent`, with `Clear Recent`) and your last window size and position. On Windows these live in a `data` folder next to `prysmix.exe`, beside the WebView2 profile (the embedded browser's own cache and settings), and nothing goes under `AppData`; Prysmix doesn't add itself to **Open with** there, so browse to `prysmix.exe` once from **Open with → Choose another app**. On Linux it adds a per-user **Open with** entry (never taking over file defaults). Only one Prysmix window runs at a time.

---

## Screenshots

| | |
| :---: | :---: |
| ![Image viewer fitted to window](docs/images/image-viewer.png)<br>*Image viewer fitted to the window with zoom readout in the HUD and folder navigation chevrons.* | ![Video player](docs/images/video-player.png)<br>*Native video playback streamed from disk with built-in transport controls.* |
| ![2D CAD drawing on a dark sheet](docs/images/cad-2d.png)<br>*2D CAD viewer (DXF/DWG) on a dark sheet with X/Y coordinate readout, zoom percentage, and toolbar.* | ![3D mesh viewer with toolbar](docs/images/model-3d.png)<br>*3D model viewer with soft studio lighting and floating 3D view controls.* |
| ![3D CAD part viewer](docs/images/cad-3d.png)<br>*3D CAD part (STEP/IGES/BREP) meshed via OpenCascade WASM with face colours and drawn edges.* | ![PDF viewer](docs/images/pdf-viewer.png)<br>*PDF viewer powered by pdf.js with page counter, zoom controls, and Fit to width.* |
| ![Markdown viewer with remote images skipped](docs/images/markdown-viewer.png)<br>*Rendered Markdown showing local in-folder images while blocking remote and out-of-folder pictures.* | ![CSV table viewer](docs/images/table-viewer.png)<br>*CSV/TSV table view with header row and smooth scrolling for large files.* |
| ![Syntax-highlighted source code](docs/images/code-viewer.png)<br>*Syntax-highlighted source code viewer (shown here with a Verilog module).* | ![Snip region selection in progress](docs/images/snip.png)<br>*Snip overlay (`S`) selecting a region to copy straight to the clipboard as a PNG.* |

![About Prysmix dialog](docs/images/about.png)
*About Prysmix dialog displaying the version, Tenuvah Designs attribution, and bundled library credits.*

---

## How it was built

- **Shell & runtime:** Built on **tinyjs** (v0.87.0, patched on Windows), combining a **txiki.js** JavaScript backend (the only part that touches the disk or OS) with the operating system's native WebView (**WebView2** on Windows 11, **WebKitGTK 4.1** on Linux, **WKWebView** on macOS). No bundled browser engine.
- **Frontend & build:** Written in **TypeScript** and bundled with **Vite**. The single-window frontend (`src/frontend`) communicates with the backend (`src/backend`) exclusively through tinyjs's typed bridge (`src/shared/bridge.ts`).
- **Main bundled libraries** (full versions, licences, and copyleft source links are in [`release/THIRD_PARTY_LICENSES.txt`](release/THIRD_PARTY_LICENSES.txt)):
  - **Images:** `@imagemagick/magick-wasm` (ImageMagick)
  - **Video demuxing:** `mpegts.js` (with bundled `es6-promise` and `events`)
  - **Video and sound the WebView can't play:** FFmpeg's demuxers and decoders, built to WASM with Emscripten (`scripts/ffmpeg`)
  - **2D CAD:** `@mlightcad/libredwg-web` (LibreDWG) and `three` (Three.js)
  - **3D Models & Splats:** `three` (with bundled Draco, Basis Universal, meshoptimizer, fflate, ktx-parse, and zstddec) and `@mkkellogg/gaussian-splats-3d`
  - **3D CAD:** `occt-import-js` (OpenCascade)
  - **Comics & e-books:** `libarchive-wasm` (libarchive, with zlib, liblzma and bzip2) and the Kindle reader from `foliate-js`
  - **Office files:** `docx-preview` with `jszip` (Word), `odf-kit` (OpenDocument text), SheetJS (`@e965/xlsx`, spreadsheets), and `@aiden0z/pptx-renderer` with `echarts` (presentations). Rich Text is read by Prysmix's own reader
  - **Documents:** `pdfjs-dist` (pdf.js, with bundled Foxit and Liberation fonts, Adobe CMaps, OpenJPEG, JBIG2, qcms, and core-js), `marked`, `dompurify`, `highlight.js`, and `papaparse`
- **Built by AI agents in AgentOS:** Prysmix was planned, designed, implemented, tested, and reviewed by a room of AI agents operating in **AgentOS**, starting from an initial JavaScript prototype. The complete specification, architectural decisions, implementation plan, and review records are kept in [`agentos/`](agentos/index.md).

---

## Releases

- **1.0.0** — Single-window UI shell, audio and video playback streamed from disk, 2D images (native WebView + ImageMagick WASM), Snip, Edit, and Open with registration.
- **1.1.0** — 2D CAD viewer (`.dxf` and `.dwg` via LibreDWG WASM) with top-down pan/zoom, coordinate readout, dark/light sheet toggle, and layer visibility drawer.
- **1.2.0** — 3D mesh models (Three.js), Gaussian splats, and 3D CAD parts (`.step`, `.iges`, `.brep` via OpenCascade WASM), plus the Help menu with Keys (`F1`) and Make Default dialogs.
- **1.3.0** — Read-only document viewers (PDF via pdf.js, Markdown, safe HTML preview, highlighted text/code, virtualised CSV/TSV tables), `.ts`/`.mts`/`.m2ts`/`.flv` playback via `mpegts.js`, JPEG extension aliases, and the 3D view controls update (free 360° orbit, wireframe, brightness, background, grid, reset view).
- **1.4.0** — Live folder watching, automatically updating the stepping list as files in the shown folder are added, deleted, or renamed.
- **1.5.0** — The first release on GitHub, built there for Windows, Linux, and macOS. The Linux and macOS zips are new and not yet checked on those systems.
- **1.5.1** — Faster file reads (PDFs are read in pieces as their pages are shown, and PDFs up to 1 GB open), an estimated loading percentage while a STEP, IGES, or BREP part loads, Make Default and Open with fixed on macOS, tinyjs v0.82.0 (from v0.78.0) with its security hardening, and portable mode: a `data` folder beside Prysmix (or `Prysmix Data` on Linux and macOS) keeps its recent files and settings with it, for a USB stick.
- **1.6.0** — Fixes from a full review: files a document or 3D model refers to are never read through a link that leads out of its folder; audio and video on other drives play; a WebView2 restart reopens the file you were viewing; Clear Recent says when it can't save; a shorter-than-expected PDF, an abandoned 3D CAD conversion, a restored file and very deep JSON or looping style sheets no longer get stuck; quoted empty CSV rows are kept; and much more (see `CHANGELOG.md`). tinyjs v0.83.1 with Prysmix's own patch on Windows, where Prysmix is always portable and writes nothing to `AppData\Roaming`.
- **1.7.0** — Comics (`.cbz`, `.cbr`, `.cb7`, `.cbt`) and e-books (`.epub`, `.mobi`, `.azw`, `.azw3`, `.fb2`, `.fbz`); 30 more image and camera RAW types, and more text and code types. Camera RAWs now show properly: many showed a tiny thumbnail or failed before. ImageMagick runs in the background, and its pictures show several times faster. tinyjs v0.83.3.
- **1.8.0** — Films and sounds the WebView can't play, such as `.avi`, `.wmv` and `.mpg`, play too, converted as they play by a bundled FFmpeg WASM. A video whose picture couldn't be played no longer shows a blank picture with sound.
- **1.9.0** — Office files: Word (`.docx`, `.docm`, `.dotx`, `.dotm`), Rich Text (`.rtf`), OpenDocument text (`.odt`), spreadsheets (`.xlsx`, `.xls`, `.ods`) and presentations (`.pptx`), all read-only and offline. DVD, phone and older Windows Media files too: `.vob`, `.3gp`, `.asf`, `.m2v`, `.divx` and `.wma`. Seeking in `.mpg` and large `.ts` videos lands on the right picture, a TIFF with damaged camera details opens, and much more (see `CHANGELOG.md`).
- **1.10.0** — Repeat and Play next switches for video and audio, which are remembered; a file now stops at its end unless Repeat is on. On Windows, songs show a live level display in ten bands.
- **1.11.0** — On Windows, Snip works on documents too: Word, Rich Text and OpenDocument files, spreadsheets, presentations, web pages, e-books, Markdown, text and tables. Large pictures are copied much sooner. tinyjs v0.85.0.
- **1.12.0** — On Windows and Linux, Prysmix no longer unpacks a copy of itself into your user folder for each version, and it removes the copies older versions left there. Its files are in `app-files` next to the program: keep that folder with it. tinyjs v0.86.0.
- **1.12.1** — Built with tinyjs v0.87.0. Nothing in how Prysmix works changes.

---

## How to get it

### Prebuilt download

Download Prysmix from the [GitHub releases page](https://github.com/sckid1108/Prysmix/releases). Release 1.12.1 has one self-contained zip for each system, plus the complete GPLv3 source:

| Download | For |
| :--- | :--- |
| `Prysmix-1.12.1-windows-x64.zip` | Windows 11 (x64) |
| `Prysmix-1.12.1-linux-x64.zip` | Linux (x64) with WebKitGTK 4.1 |
| `Prysmix-1.12.1-macos-arm64.zip` | macOS on Apple silicon |
| `Prysmix-1.12.1-source.zip` | The source code |

> The Linux and macOS versions are new in 1.5.0 and not yet checked on those systems. Windows is the system Prysmix is designed and checked on.

1. Unzip the download anywhere you like, even onto a USB stick. There is nothing to install.
2. Open the `Prysmix` folder and start Prysmix:
   - **Windows:** double-click `prysmix.exe`. Windows 11 already includes WebView2.
   - **Linux:** run `prysmix`. It needs WebKitGTK 4.1 (on Debian/Ubuntu: `sudo apt install libwebkit2gtk-4.1-0`).
   - **macOS:** the first time, right-click `Prysmix.app` and choose **Open**, since the app isn't notarized. After that, double-click it. Shortcuts use `Ctrl`, not `Cmd`.
3. Drop a file on the window or press `Ctrl+O`.

Full usage, **Open with**, and removal steps are in [`release/README.txt`](release/README.txt).

### Build from source

Prerequisites: **Node.js 22+** with npm, and **tinyjs v0.87.0** (on Windows, with the patch in `patches/tinyjs` built in) unpacked into `tools/tinyjs` or available on your `PATH` (see [`docs/tinyjs/SOURCE.md`](docs/tinyjs/SOURCE.md)).

```bash
npm ci
npm start      # run in tinyjs dev mode (Vite dev server inside a tinyjs window)
npm run app    # build and run the packaged app
```

To produce a release zip (and matching `Prysmix-<version>-source.zip`) in `release-out/`, run `npm run package`. See [`docs/dev/README.md`](docs/dev/README.md) for the full developer guide, tests, and build rules.

---

## Keyboard and mouse controls

Press `F1` (or open **Help → Keys**) inside Prysmix to view this reference at any time.

### Browsing

| Control | Action |
| :--- | :--- |
| `Ctrl+O` | Open a file (`File → Open`) |
| `←` / `→` | Previous / next file in the same folder |
| `F1` | Show the Keys list |
| `Esc` | Cancel a Snip, or close the About, Keys, or Make Default dialog |

### Images

| Control | Action |
| :--- | :--- |
| Mouse wheel | Zoom in or out (toward pointer) |
| Drag | Pan around the image |
| `F` | Fit whole image in the window |
| `1` | View at actual size (100%) |

### Audio and video

| Control | Action |
| :--- | :--- |
| `Space` | Play or pause |
| **Repeat** | Play the file again each time it ends |
| **Play next** | When the file ends, play the next video or song in its folder, stopping after the last |

Repeat and Play next are switches in the toolbar. Both start off, only one can be on, and Prysmix remembers the choice.

### 2D CAD drawings (`.dxf`, `.dwg`)

| Control | Action |
| :--- | :--- |
| Drag | Pan |
| Mouse wheel | Zoom toward pointer |
| `F` / `R` | Fit whole drawing in the window |
| `B` | Switch between dark and light sheet |
| `L` | Show or hide the Layers drawer |

### 3D models, Gaussian splats, and 3D CAD

| Control | Action |
| :--- | :--- |
| Left-drag | Free 360° orbit |
| Right-drag / `Shift` + drag | Pan |
| Mouse wheel | Zoom toward pointer |
| `F` | Fit whole model in the window |
| `Home` | Reset view to how the model first opened |
| `W` | Toggle Textures / Wireframe *(does not apply to splats)* |
| `B` | Cycle background colour (default, white, grey, black) |
| `G` | Show or hide the ground grid |

### Comics, e-books, and documents

| Control | Action |
| :--- | :--- |
| `Ctrl` + wheel | Zoom (PDF); text size (e-books) |
| `F` | Fit page width (PDF); fit page (comics) |
| `PageUp` / `PageDown` | Previous / next page (PDF, comics); a screen back / on (e-books); or scroll |
| `Home` / `End` | First / last page (PDF, comics); start / end (e-books) |
| `Ctrl+C` | Copy selected text |

### Snip

| Control | Action |
| :--- | :--- |
| `S` | Start a Snip (images, video frames, 2D CAD, 3D views, comic pages, PDF pages; on Windows, documents and tables too) |
| `Esc` / Right-click | Cancel a Snip |

---

## Licence

Prysmix is free software built by **Tenuvah Designs** and licensed under the **GNU General Public License v3.0 (GPLv3)** — see [`LICENSE`](LICENSE).

**Why GPLv3:** Prysmix bundles `@mlightcad/libredwg-web` (LibreDWG, licensed under GPL-3.0) to parse `.dwg` and `.dxf` CAD drawings, so the application as a whole is distributed under GPLv3.

Full licence texts, copyright notices, and source links for every shipped library (including all GPL and LGPL components) are listed in [`release/THIRD_PARTY_LICENSES.txt`](release/THIRD_PARTY_LICENSES.txt).
