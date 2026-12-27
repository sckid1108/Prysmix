---
type: Spec Section
title: Opening files and navigation
status: draft
serves:
- spec/goals/opens-from-double-click
- spec/goals/drop-to-view
- spec/goals/simple-for-anyone
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-13T21:43:49Z'
verified:
- by: human:owner
  at: '2026-12-02T20:28:05Z'
- by: human:owner
  at: '2026-12-03T16:42:58Z'
- by: human:owner
  at: '2026-12-03T16:59:31Z'
- by: human:owner
  at: '2026-12-04T00:56:24Z'
- by: human:owner
  at: '2026-12-04T11:34:19Z'
- by: human:owner
  at: '2026-12-13T21:45:18Z'
---

# Opening files and navigation

How a file gets into Prysmix, how the user moves between files, and what they see when it can't be shown.

## Ways to open a file

1. **Double-click, Open with, or the command line** (`prysmix <path> [more paths]`). Prysmix starts showing the file. If Prysmix is already running, the running window shows it instead and comes to the front: there is only ever one Prysmix. With several paths, the first supported one is shown.
2. **Drag and drop** onto the window. A dropped file replaces what's shown. A dropped folder shows the first supported file in it, in natural order. Several dropped files: the first supported one.
3. **File → Open… (`Ctrl+O`)**: the system's open dialog, filtered to supported files.
4. **File → Open Recent**: the last 10 files opened, newest first, then **Clear Recent**.

A file's kind comes from its extension. The one exception is `.ts`, which Prysmix opens as video or as TypeScript by looking inside it (`spec/requirements/documents`).

## Stepping through a folder

- `←` / `→` and the on-screen chevrons show the previous or next supported file in the shown file's folder.
- Order is **natural** and case-insensitive: `img2.png` comes before `img10.png`, and `B.jpg` sorts with `b.jpg`.
- Every supported type counts, so a folder of photos and videos steps through both.
- Stepping **wraps round**: after the last file comes the first, and before the first comes the last.
- Hidden files (names starting with `.`) and sub-folders are skipped.
- The folder is listed when a file is opened from outside it (any of the four ways above), and the list is kept up to date while the folder is watched (see When the folder changes). Stepping uses that list. A file that vanished without Prysmix noticing gets the error card, and the next step carries on from it.
- When the shown file is the only supported file in its folder, the chevrons show dimmed and the arrow keys do nothing.
- `←` / `→` always step files, even while a video plays or a document is shown. Seeking is done with the player's own bar, and documents scroll.

## When the folder changes

While a file is shown, Prysmix watches its folder (that folder only, not sub-folders) and keeps the stepping list up to date, without being restarted or reopened.

- **A file is added:** it joins the list in its natural place. The shown file stays on screen and nothing jumps. `←` / `→` reach the new file, and the chevrons light up if the shown file was alone before.
- **Another file is deleted:** it leaves the list, and nothing on screen changes.
- **The shown file is deleted:** Prysmix shows the file that took its place in the order: the next one, or the first if it was the last. It's removed from Open Recent. If no supported file is left in the folder, the "can't be found" card shows, with the chevrons dimmed, until a file arrives.
- **The shown file is renamed** (it vanishes and exactly one new file appears in the same batch): Prysmix shows it again under its new name, and the title changes.
- **Many changes at once** (a copy, a camera import, a big delete): they're gathered and applied together once the folder has been quiet for half a second, and at least every 2 seconds while a long copy goes on. The shown file stays put, nothing flickers, and stepping always uses the latest list. If the shown file is among those deleted, the rule above picks the next file that's still there. A file still being copied can be stepped to: if it shows the damaged card, stepping away and back shows it once the copy has finished.
- A change to the shown file's contents doesn't reload it.
- Opening a file from another folder stops watching the old one, so only one folder is watched at a time. The folder itself being deleted or renamed counts as every file in it being deleted.
- Watching only reads. If a folder can't be watched (some network drives), stepping uses the list made when the file was opened, as before.

## While a file loads

- The title becomes `Prysmix — <file name>` at once, and the loading pill shows until the file is on screen. For a 3D CAD file, the pill adds an estimated percentage after the first second (`spec/requirements/models-3d`).
- The previous file's view is closed and its memory freed before the next one loads.
- If the user opens or steps to another file before the first has finished loading, the first is abandoned: only the newest request ever reaches the screen.

## When a file can't be shown

The error card shows the file's name and one plain sentence. The Edit button stays available, so the user can try their default app.

| Situation | What the card says |
|:--|:--|
| The extension isn't one Prysmix supports | This file type isn't supported. |
| Supported in a later release | Viewing this file type is coming soon. |
| The file can't be found (moved or deleted) | This file can't be found. It may have been moved or deleted. |
| Prysmix isn't allowed to read it | Prysmix doesn't have permission to open this file. |
| It fails to decode | This file looks damaged, or it's in a version of the format Prysmix can't read. |
| The WebView can't play the codec | This video (or audio) uses a format your computer can't play. |
| It's too large to show | This file is too large for Prysmix to show. |
| A 3D file, and the graphics can't run WebGL 2 (v1.2) | This computer's graphics can't show 3D files. |
| A password-protected PDF (v1.3) | This PDF is password-protected, and Prysmix doesn't open protected files. |
| Any other password-protected or copy-protected (DRM) file: a comic or an e-book (v1.7), or a Word, Excel, PowerPoint or OpenDocument file (v1.9) | This file is password-protected or copy-protected, and Prysmix doesn't open protected files. |

## Recent files

- A file joins the list when it's shown successfully or gets an error card other than "can't be found".
- Opening a recent file that can't be found shows that card and removes it from the list. So does the shown file being deleted while it's watched.
- The list never holds the same path twice, and never more than 10.

## Keyboard

This table is the one list of keys. The Keys popup (v1.2) shows exactly these.

| Key | Does |
|:--|:--|
| `Ctrl+O` | Open… |
| `←` `→` | Previous / next file |
| `F` | Fit to the window (images, 2D CAD, 3D, PDF page width, comics) |
| `R` | Re-fit (2D CAD) |
| `1` | Actual size (images) |
| `B` | Dark / light sheet (2D CAD); background white, grey or black (3D, v1.3) |
| `L` | Toggle Layers drawer (2D CAD) |
| `W` | Textures / wireframe (3D, v1.3) |
| `G` | Grid on / off (3D, v1.3) |
| `Home` | Reset view (3D, v1.3); first page (PDF, v1.3; comics and e-books, v1.7; presentations, v1.9) |
| `End` | Last page (PDF, v1.3; comics and e-books, v1.7; presentations, v1.9) |
| `PageUp` `PageDown` | Previous / next page (PDF); scroll (text, Markdown, HTML, tables) (v1.3); previous / next page (comics and e-books, v1.7; presentations, v1.9) |
| `Ctrl` + wheel | Zoom (PDF, v1.3; Word files and presentations, v1.9); text size (e-books, v1.7) |
| `Ctrl+C` | Copy selected text (PDF, text, Markdown, HTML, tables, v1.3; e-books, v1.7; office files, v1.9) |
| `Space` | Play / pause (audio and video) |
| `S` | Start a Snip |
| `F1` | Show the Keys popup (v1.2) |
| `Esc` | Cancel a Snip; close the About, Keys or Make Default popup |

In the 3D view the mouse does the rest: left-drag rotates, right-drag or `Shift` + drag pans, and the wheel zooms. The Keys popup lists these too.
