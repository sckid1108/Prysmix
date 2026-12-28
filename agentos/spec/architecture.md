---
type: Architecture
title: Architecture
status: draft
serves:
- spec/goals/light-and-steady
- spec/goals/fast
- spec/goals/private-and-read-only
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-13T20:09:29Z'
verified:
- by: human:owner
  at: '2026-12-02T20:28:05Z'
- by: human:owner
  at: '2026-12-03T03:00:10Z'
- by: human:owner
  at: '2026-12-03T23:36:32Z'
- by: human:owner
  at: '2026-12-04T00:56:24Z'
- by: human:owner
  at: '2026-12-04T11:34:19Z'
- by: human:owner
  at: '2026-12-13T20:09:37Z'
---

# Architecture

## Parts

| Part | Runs in | Does |
|:--|:--|:--|
| **Backend** (`src/backend`) | txiki.js | Receives launch files and second launches, lists folders, watches the shown file's folder (with txiki.js's `tjs.watch`, one folder at a time) and tells the frontend when its list changes, reads file bytes, byte ranges and file sizes, grants the window read-only access to a file, and checks a file exists. The only part that decides what may be read, and the only one that touches the operating system. |
| **Frontend** (`src/frontend`) | The WebView, served at `app://localhost/` | The single screen: the shell (splash, loading, error card, HUD, menus, About, grip) and one viewer at a time. |
| **Shared** (`src/shared`) | Both | `formats.ts` (extension → viewer kind, which release supports it, and the `.ts` video-or-TypeScript check), `paths.ts`, `siblings.ts` (in-folder sibling path validation, used by 3D models, Markdown and HTML), `sort.ts` (natural order), and `bridge.ts`, the one typed module that reaches the `tiny` and `tjs` globals. |

The backend and frontend talk only through tinyjs's bridge: the frontend calls the backend's `api` functions and listens for its events, as the Interfaces section lists.

## Viewers

Each kind of file has a viewer module in `src/frontend/viewers/`: `media`, `image`, `cad2d`, `model3d`, from v1.3 `pdf`, `markdown`, `html`, `text` and `table`, from v1.7 `comic` and `book`, and from v1.9 `office`, `sheet` and `slides`. Each implements one interface:

- `load(file, signal)`: shows the file in the viewport. It rejects with a typed error (not found, no permission, damaged, codec, too large, graphics can't show 3D, password-protected) that the shell turns into the error card. If `signal` aborts because a newer file was opened, it stops and frees what it made.
- `dispose()`: frees everything the file used: object URLs, decoded pixels, WASM objects, Three.js geometry, materials and textures, pdf.js documents and pages, and rendered DOM, and stops playback.
- `fit()` and, where it makes sense, `actualSize()`.
- `snapshot(rect)`: the pixels on screen inside `rect`, for Snip, or `null` where the viewer has none to give: on a document (`noSnip` set), whose region is cut from a picture of the page instead (`page-picture.ts`, Windows).
- Optional HUD controls (the image zoom readout, the CAD toolbar and drawer, the 3D toolbar, the PDF toolbar).

The shell picks the viewer from `formats.ts`, always calls `dispose()` on the old viewer before `load()` on the new one, and drops any result from a load that's been overtaken.

## How file contents reach a viewer

- **Audio, video and WebView-native images** load by the URL `tiny.fileURL(path)` gives, so nothing passes through the bridge, and large videos stream from disk with byte ranges. Those the WebView can't play (v1.8) are read in 1 MB blocks through a file source, as PDFs are, and converted in a worker (`src/frontend/media`), which hands the page pieces of MP4 for a MediaSource.
- **ImageMagick images, CAD, 3D and documents** need the bytes in JavaScript.
  - The backend grants the window read-only access to that one file (`grantFileRead`).
  - The page then reads it directly through tinyjs's `tiny.files`, with no base64 and no copy through the backend.
  - Where `tiny.files` isn't available (`tinyjs dev`, whose page comes from Vite, and the browser tests' mock), the backend reads the bytes and passes them as base64 instead.
  - Pictures and style sheets beside a Markdown or HTML file, like textures beside a model, are read the same way after `siblings.ts` allows them, and handed to the view as in-memory copies.
- **PDFs are read in pieces.** pdf.js asks for only the byte ranges it needs, through a file source (`size` and `read(offset, length)`), so the first page shows without reading the whole file.

## Folder watching

The backend batches the watcher's events (500 ms of quiet, at most 2 s between updates), lists the folder once per batch, and pushes the whole new list. It skips events for names inside sub-folders. The frontend decides what a new list means for the shown file (keep it, move on, follow a rename, or show the "can't be found" card) in one pure function, so the rules are unit-tested without a disk.

## Engines

ImageMagick, LibreDWG, Three.js, OpenCascade and pdf.js are initialised once, the first time a file needs them, and kept for later files. Only each file's own objects are freed between files. A later release's engine isn't bundled into an earlier release.

## Why

- One part deciding what may be read keeps "read-only and private" easy to check, and everything else testable in a browser with a mocked bridge. The grants it gives are read-only, for one file, and end when the window's page reloads or closes.
- One viewer interface lets each format arrive in its own task, and makes "free everything between files" one rule the shell enforces.
- File URLs keep big media out of memory. Direct reads and PDF range reads keep big images, models and documents fast.
- Pushing a whole list per batch, rather than each event, keeps a 500-file copy to a handful of listings and redraws.
