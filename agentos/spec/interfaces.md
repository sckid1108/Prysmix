---
type: Spec Section
title: Interfaces
status: draft
serves:
- spec/goals/opens-from-double-click
- spec/goals/private-and-read-only
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-13T20:09:29Z'
verified:
- by: human:owner
  at: '2026-12-02T20:28:05Z'
- by: human:owner
  at: '2026-12-03T03:00:17Z'
- by: human:owner
  at: '2026-12-03T23:36:30Z'
- by: human:owner
  at: '2026-12-04T11:34:19Z'
- by: human:owner
  at: '2026-12-13T20:09:37Z'
---

# Interfaces

Every interface is typed in `src/shared/bridge.ts`.

## Backend calls (frontend → backend)

| Call | Promises |
|:--|:--|
| `readFileBytes({ path })` | The file's bytes as binary data. It rejects with `not-found` or `no-permission` when those apply. Never returns a JSON array of numbers. Used where `tiny.files` isn't available. |
| `readFileRange({ path, offset, length })` | Up to `length` bytes from `offset`, encoded as `readFileBytes` encodes them. Fewer near the end of the file, none past it. Rejects as `readFileBytes` does. Used where `tiny.files` isn't available. |
| `grantFolderRead({ path })` | A token the page opens with `tiny.files.fromGrant`, giving the calling window read-only access to that folder and what is below it, following no link. Rejects with `not-found` or `no-permission` when those apply. The page holds at most 64 of these. |
| `revokeFolderRead({ token })` | Gives one back. `false` where tinyjs can't (Prysmix's patch adds it, on Windows). |
| `siblingSize({ document, path })`, `readSiblingBytes({ document, path, size })` | The size and bytes of a file a document refers to, only if the very file opened is in the document's folder or below it, and no more bytes than `size`. Rejects with `not-found` if it isn't. Used where the page can't open the folder itself. |
| `fileSize({ path })` | The file's size in bytes, so callers can reject oversized files (such as 3D models over 200 MB) before reading them. Rejects with `not-found` or `no-permission` when those apply. |
| `listSiblingFiles({ path })` | Full paths of the supported, non-hidden files in `path`'s folder, in natural, case-insensitive order. Includes `path` itself if it still exists. |
| `listFolder({ path })` | The same list for a dropped folder. |
| `fileExists({ path })` | `true` if a readable file is at `path`. |
| `consumeLaunchFiles()` | Files from the launch that started Prysmix, once. Later calls return `[]`. |
| `watchFolder({ path })` | Starts watching `path`'s folder (that folder only), closing any earlier watch, so only one folder is ever watched. Resolves `true` if it's watched, `false` if the folder can't be watched. It never rejects for a folder that can't be watched. |

## Backend events (backend → frontend)

| Event | Payload |
|:--|:--|
| `open-files` | The supported paths from a second launch or Open with. The frontend shows the first. |
| `folder-changed` | `{ folder, files }`: the watched folder and its new list, exactly as `listSiblingFiles` would give it (`[]` if the folder is gone or can't be listed). It's sent once the folder has been quiet for 500 ms after a change, and at least every 2 s while changes keep coming. Changes inside sub-folders don't send it. The frontend ignores it unless `folder` is the shown file's folder. |

## tinyjs calls the frontend uses

`store.get/set`, `menu.set/on`, `dialog.openFile`, `win.setTitle/onDrop/setSize/setMinSize/center`, `clipboard.write` (PNG as base64), `app.shell.open` (a file in its default app, a URL in the browser, or `ms-settings:defaultapps` on Windows), `system` (OS platform detection), `fileURL` (URLs for pictures and media), `files.fromGrant` (reading a granted file), `quit`, `log`. Nothing else.

## Command line

`prysmix [path ...]`: shows the first supported path. Unsupported paths are ignored. With none supported, Prysmix starts on the splash.

## Stored values: omitted, null and empty

| Key | Omitted | `null` | Empty or `false` |
|:--|:--|:--|:--|
| `recentFiles` | No history yet: same as `[]` | Treated as `[]` and rewritten as `[]` | `[]`: the user cleared it |
| `windowCentred` | Never centred: centre on this run | Same as omitted | `false`: same as omitted |

Writing one key never changes another. Prysmix keeps nothing in `localStorage` or IndexedDB.

## Files

`tinyjs.json` sets the name, id (`com.tenuvahdesigns.prysmix`), version, size (`1024x768`), `rememberWindows`, `readAccess`, `pageOrigin` (`"app"`), icons and the registered `fileExtensions`, which list exactly what the running release supports.
