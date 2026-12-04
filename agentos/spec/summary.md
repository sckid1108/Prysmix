---
type: Summary
title: Summary
status: draft
serves:
- spec/vision
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T22:15:03Z'
verified:
- by: human:owner
  at: '2026-12-02T18:06:12Z'
- by: human:owner
  at: '2026-12-02T18:07:56Z'
- by: human:owner
  at: '2026-12-04T00:56:24Z'
- by: human:owner
  at: '2026-12-04T18:37:47Z'
- by: human:owner
  at: '2026-12-04T19:55:57Z'
- by: human:owner
  at: '2026-12-04T22:15:42Z'
---

# Summary

Prysmix (`com.tenuvahdesigns.prysmix`) by Tenuvah Designs is a free, open-source (GPLv3), single-window media, model and document viewer for Windows, with Linux and macOS builds from 1.5.0. It runs on tinyjs: a txiki.js backend with the operating system's own WebView as its frontend. It is written in TypeScript and built with Vite. It started from the human's JavaScript prototype.

**Releases:**

- **First pass:** the user interface and its look (splash screen, HUD, navigation chevrons, menus, About box, error card), before any viewing works.
- **v1:** audio and video through the WebView's native HTML5 player, streamed from disk, and 2D images: common formats through the WebView, the long tail (PSD, EXR, HEIC, camera RAWs and others) through ImageMagick WASM.
- **v1.1:** 2D CAD drawings (DXF and DWG) through LibreDWG WASM, with a top-down view, layers and a dark/light sheet.
- **v1.2:** 3D meshes and splats through Three.js, 3D CAD (STEP, IGES, BREP) through OpenCascade WASM, and a Help menu with Keys and Make Default.
- **v1.3:** documents (PDF through pdf.js, Markdown, a safe HTML preview, text and source code with highlighting, and CSV/TSV tables), transport-stream and FLV video playback, and a 3D view update (free 360° rotation, wireframe, brightness, background, grid, reset view).
- **Live folder (1.4.0):** watches the shown file's folder and keeps the stepping list up to date without restarting or reopening.
- **1.5.0:** the first release on GitHub, built there for Windows, Linux and macOS, with the public README and licence.

**How it's used:** a file opens from a double-click, the command line, drag and drop, File → Open or Open Recent (the last 10 files). With no file, it shows a splash screen. The arrow keys and the on-screen chevrons step through every supported file in the same folder, in natural order, wrapping round at the ends, with the list updated automatically as files in that folder change. A small floating HUD offers a Snip tool that copies a region to the clipboard, an External Edit button that opens the file in the system's default app, a Buy Me a Coffee button, and controls suited to each kind of file. A file that can't be shown gets an error card explaining why.

**What it keeps:** only the recent-files list and the last window size and position (the window starts centred the first time). There are no saved settings: view choices such as the 3D background last only until Prysmix closes.

**How it's shipped:** a self-contained zip for each of Windows, Linux and macOS, with no dependencies to install, attached to each GitHub release. Each release's complete source ships beside it as a source zip.
