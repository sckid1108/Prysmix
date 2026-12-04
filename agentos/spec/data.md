---
type: Spec Section
title: Data
status: draft
serves:
- spec/goals/private-and-read-only
- spec/goals/light-and-steady
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T18:52:40Z'
verified:
- by: human:owner
  at: '2026-12-02T20:28:05Z'
- by: human:owner
  at: '2026-12-03T03:00:23Z'
- by: human:owner
  at: '2026-12-04T18:37:36Z'
- by: human:owner
  at: '2026-12-04T18:53:19Z'
---

# Data

## What Prysmix keeps

| What | Where | For how long |
|:--|:--|:--|
| `recentFiles`: up to 10 paths, newest first, no repeats | tinyjs store, the user's own app-data folder | Until Clear Recent, or a path is found missing |
| `windowCentred`: whether the first-run centring happened | tinyjs store | For good |
| The window's last size and position | tinyjs (`rememberWindows`) | For good |
| Open with entries (written by tinyjs on start) | `HKEY_CURRENT_USER\Software\Classes` (Windows) or `~/.local/share/applications` (Linux) | Until the user removes them after uninstalling Prysmix (see README.txt) |

Nothing else is written: no caches, thumbnails, settings files, logs on disk or telemetry. Deleting the Prysmix folder, its app-data folder, and its Open with entries as README.txt describes leaves no trace.

## What an edit may change

- Updating the recent list rewrites only `recentFiles`. Other store keys keep their values.
- tinyjs's Open with registration touches only Prysmix's own per-user entries, named for `com.tenuvahdesigns.prysmix`. Other apps' entries, the user's default apps, and every other file in `~/.local/share/applications` stay as they were. Prysmix itself writes no Open with entries.
- The files Prysmix shows are opened read-only and never written, renamed or touched (their modified time doesn't change).

## In memory

Only the shown file's data is held. Moving to another file frees it before the next loads, so memory stays flat while browsing a folder: after stepping through 100 files, memory use grows by at most 20% or 1 MB, whichever is larger, over what it was once every kind of file in the run had been shown and its viewer loaded (see `spec/testing`).
