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
  at: '2026-12-04T11:34:12Z'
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
---

# Architecture

## Parts

| Part | Runs in | Does |
|:--|:--|:--|
| **Backend** (`src/backend`) | txiki.js | Receives launch files and second launches, lists folders, watches the shown file's folder (with txiki.js's `tjs.watch`, one folder at a time) and tells the frontend when its list changes, reads file bytes and file sizes, and checks a file exists. The only part that touches the disk or the operating system. |
| **Frontend** (`src/frontend`) | The WebView | The single screen: the shell (splash, loading, error card, HUD, menus, About, grip) and one viewer at a time. |
| **Shared** (`src/shared`) | Both | `formats.ts` (extension → viewer kind, which release supports it, and the `.ts` video-or-TypeScript check), `paths.ts`, `siblings.ts` (in-folder sibling path validation, used by 3D models, Markdown and HTML), `sort.ts` (natural order), and `bridge.ts`, the one typed module that reaches the `tiny` and `tjs` globals. |

The backend and frontend talk only through tinyjs's bridge: the frontend calls the backend's `api` functions and listens for its events, as the Interfaces section lists.

## Viewers

Each kind of file has a viewer module in `src/frontend/viewers/`: `media`, `image`, `cad2d`, `model3d`, and from v1.3 `pdf`, `markdown`, `html`, `text` and `table`. Each implements one interface:

- `load(file, signal)`: shows the file in the viewport. It rejects with a typed error (not found, no permission, damaged, codec, too large, graphics can't show 3D, password-protected) that the shell turns into the error card. If `signal` aborts because a newer file was opened, it stops and frees what it made.
- `dispose()`: frees everything the file used: object URLs, decoded pixels, WASM objects, Three.js geometry, materials and textures, pdf.js documents and pages, and rendered DOM, and stops playback.
- `fit()` and, where it makes sense, `actualSize()`.
- `snapshot(rect)`: the pixels on screen inside `rect`, for Snip, or `null` where Snip is disabled (text, Markdown, HTML and table views).
- Optional HUD controls (the image zoom readout, the CAD toolbar and drawer, the 3D toolbar, the PDF toolbar).

The shell picks the viewer from `formats.ts`, always calls `dispose()` on the old viewer before `load()` on the new one, and drops any result from a load that's been overtaken.

## How file contents reach a viewer

- **Audio, video and WebView-native images** load by their file URL. tinyjs's `readAccess` lets the WebView read local files, so nothing passes through the bridge and large videos stream from disk.
- **ImageMagick images, CAD, 3D and documents** need the bytes in JavaScript. The backend reads them and passes them as binary data, not as a JSON array of numbers. Pictures and style sheets beside a Markdown or HTML file, like textures beside a model, are read the same way after `siblings.ts` allows them, and handed to the view as in-memory copies.

## Folder watching

The backend batches the watcher's events (500 ms of quiet, at most 2 s between updates), lists the folder once per batch, and pushes the whole new list. It skips events for names inside sub-folders. The frontend decides what a new list means for the shown file (keep it, move on, follow a rename, or show the "can't be found" card) in one pure function, so the rules are unit-tested without a disk.

## Engines

ImageMagick, LibreDWG, Three.js, OpenCascade and pdf.js are initialised once, the first time a file needs them, and kept for later files. Only each file's own objects are freed between files. A later release's engine isn't bundled into an earlier release.

## Why

- One part touching the disk keeps "read-only and private" easy to check, and everything else testable in a browser with a mocked bridge.
- One viewer interface lets each format arrive in its own task, and makes "free everything between files" one rule the shell enforces.
- File URLs keep big media out of memory, and binary transfer keeps big images, models and documents fast.
- Pushing a whole list per batch, rather than each event, keeps a 500-file copy to a handful of listings and redraws.
