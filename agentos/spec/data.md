---
type: Spec Section
title: Data
status: draft
serves:
- spec/goals/private-and-read-only
- spec/goals/light-and-steady
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-13T22:53:08Z'
verified:
- by: human:owner
  at: '2026-12-02T20:28:05Z'
- by: human:owner
  at: '2026-12-03T03:00:23Z'
- by: human:owner
  at: '2026-12-04T18:37:36Z'
- by: human:owner
  at: '2026-12-04T18:53:19Z'
- by: human:owner
  at: '2026-12-06T01:41:53Z'
- by: human:owner
  at: '2026-12-13T22:59:28Z'
---

# Data

## What Prysmix keeps

| What | Where | For how long |
|:--|:--|:--|
| `recentFiles`: up to 10 paths, newest first, no repeats | tinyjs store, in Prysmix's data folder (see below) | Until Clear Recent, or a path is found missing |
| `windowCentred`: whether the first-run centring happened | tinyjs store | For good |
| The window's last size and position | tinyjs (`rememberWindows`) | For good |
| Open with entries (written by tinyjs on start, except in a portable copy) | `HKEY_CURRENT_USER\Software\Classes` (Windows) or `~/.local/share/applications` (Linux) | Until the user removes them after uninstalling Prysmix (see README.txt) |
| Open With on macOS | Declared inside `Prysmix.app` (its `Info.plist`, at build time); nothing is written outside the app. macOS keeps its own record of apps it has seen | Until `Prysmix.app` is moved to the Trash, when macOS drops it |

## Where the data folder is (portable mode, from 1.5.1)

`tinyjs.json` has `"portable": true`. When a built Prysmix starts, tinyjs looks for a data folder beside it:

- **Windows:** `data`, next to `prysmix.exe`.
- **macOS:** `Prysmix Data`, next to `Prysmix.app`.
- **Linux:** `Prysmix Data`, next to the Prysmix folder.

If the folder is there, the store, the webview's storage and tinyjs's cache and logs go into it. If not, they go in the user's own app-data folder, as before. Prysmix never creates the folder itself: the user does, as README.txt describes. Existing data isn't moved, so a portable copy starts empty.

On Windows and Linux a portable copy writes no Open with entries, no Start Menu shortcut and no `.desktop` entry. If the folder can't be used (a folder Prysmix can't write to, a link, a network drive), Prysmix still runs and uses the usual place. `tinyjs dev` is never portable.

Nothing else is written: no caches, thumbnails, settings files, logs on disk or telemetry beyond tinyjs's own, in the data folder. Deleting the Prysmix folder (on macOS, `Prysmix.app`) and its data folder, and on Windows and Linux its Open with entries, as README.txt describes, leaves no trace.

## What an edit may change

- Updating the recent list rewrites only `recentFiles`. Other store keys keep their values.
- tinyjs's Open with registration touches only Prysmix's own per-user entries, named for `com.tenuvahdesigns.prysmix`. Other apps' entries, the user's default apps, and every other file in `~/.local/share/applications` stay as they were. On macOS nothing outside `Prysmix.app` is written. Prysmix itself writes no Open with entries.
- The files Prysmix shows are opened read-only and never written, renamed or touched (their modified time doesn't change).

## In memory

Only the shown file's data is held. Moving to another file frees it before the next loads, so memory stays flat while browsing a folder: after stepping through 100 files, memory use grows by at most 20% or 1 MB, whichever is larger, over what it was once every kind of file in the run had been shown and its viewer loaded (see `spec/testing`).
