# tinyjs patches

Prysmix builds with tinyjs v0.87.0 plus the patch here, which matters on Windows only.
`tools/tinyjs` (git-ignored) is the v0.87.0 release with `native/launcher-win.exe` built from
the patched source and the patched `runtime/bridge.js`, `runtime/log.js` and `cli.js`; the release's own files sit beside
them as `native/launcher-win.v0.87.0-stock.exe` and `runtime/*.v0.87.0-stock.js`. The release
workflow (`.github/workflows/release.yml`) does the same on its Windows runner, and fails if the
patch no longer applies.

## What v0.83 and later already do (upstream, #129 and #130)

- Quitting hides every window, `Close()`s every WebView2 controller and waits up to 1 s for
  `BrowserProcessExited`, so no `msedgewebview2.exe` is left holding the data folder.
- Minimized and hidden windows tell WebView2 they're hidden (throttled like a background tab,
  `document.visibilityState` is `'hidden'`).
- `crash` navigation events only for the page's own renderer or the browser process, not for GPU,
  utility or iframe processes.
- Frameless windows keep their minimize/maximize animations (#130; Prysmix's window has a frame).

Upstream leaves recovery to the app: its docs say to `app.reload()` on `crash`, and that after the
browser process dies "reloading can't bring them back. The app has to be started again."

## 0001-webview2-recovery-and-self-contained-data.patch

**WebView2 recovery**

- `BROWSER_PROCESS_EXITED` (`ProcessFailed`) or a `FAILED` `BrowserProcessExited` (on #129's
  listener) queues one recovery, run after the event handler returns (WebView2 forbids a message loop
  inside its handlers). Main is rebuilt in place by the engine's new `tinyjs_recreate()`, which
  replays every document-start script, and is re-wired by `main_wv_wire()`; named windows are rebuilt
  through `SecCtrlHandler`. Each reloads the page it last loaded, and the quit listener moves to the
  new environment.
- `RENDER_PROCESS_EXITED` reloads that window's page.
- `Navigate`, `ExecuteScript`, `NavigateToString` and `Reload` that return `RPC_E_DISCONNECTED`
  recover first, then are made once more.
- At most one browser recovery, and one reload per window, per 60 s: a crash loop stops, and the
  `crash` event still goes out. Its `error` names the failure, ending `(recovering)` or
  `(reloading)` when tinyjs is dealing with it.

**No stray WebView2 from a second launch**

- Opening a file from Explorer while the app runs starts the exe again, only to hand the file over. Stock
  tinyjs starts that second launch's own launcher and WebView2 first and exits when it finds the running
  instance, so a `msedgewebview2.exe` that was still starting stayed behind each time, holding the data
  folder. The hand-over now comes first, and no launcher starts.

**Nothing under `AppData\Roaming`**

- With `"portable"` set, a built app always uses `data` beside its exe and makes it if missing;
  `tinyjs dev` uses `<project>\data` (or `TINYJS_PORTABLE_DIR`). A folder that can't be used stops
  the app with a message box (`launcher.exe --fatal`) instead of falling back to `%APPDATA%`.
- The launcher's own WebView2 data fallback (no folder from the bridge) is `data\WebView2` beside
  the exe, not `%APPDATA%\<exe>`.
- `"logFile"` (new in v0.84.0; Prysmix has it off) writes in the data folder too, which is made if missing. Stock
  tinyjs falls back to `%LOCALAPPDATA%\<id>\Logs` when the folder isn't there, as on a first start.
- The backend's own `localStorage` and cookies (`$TJS_HOME`, per app since v0.86.0) are in that folder, in dev too.
  Stock tinyjs makes `AppData\Roaming\<id>` for them on a first start, before the folder is there, and always in dev.
- A portable copy makes no Start Menu shortcut (even for toasts), and its Open/Save dialogs set
  `FOS_DONTADDTORECENT`. As before, it writes no Open with entries.

**Giving a folder grant back**

- `app.files.revoke(window, token)` (`FREVOKE` to the launcher) ends one `app.files.grant`: the folder's
  native handle is closed, and its URLs stop working. Stock tinyjs keeps every grant until the page goes, so
  Prysmix, which grants the folder of each file it shows, could keep only its first 64 folders. With this it
  keeps the last 64 used. It isn't there on Linux and macOS, where Prysmix's backend reads files in further
  folders, and media in them plays from tinyjs's file URL or a copy in memory.

**A picture of the page in memory**

- `app.win.snapshotData()` (`SNAP` with `data:` for a path) is stock tinyjs's `app.win.snapshot()` with the PNG
  given back as base64. Stock writes a file, and Prysmix promises that Snip saves nothing. It isn't there on Linux
  and macOS, where Snip stays disabled on documents.

## Rebuilding `tools/tinyjs` by hand (Windows)

1. Unpack the v0.87.0 release (`tinyjs-windows-x86_64.zip`, SHA-256 in its `checksums.txt`) into
   `tools/tinyjs`.
2. `git -c core.autocrlf=false clone --depth 1 --branch v0.87.0 https://github.com/tarwin/tinyjsapp.git`,
   then in it `git config core.autocrlf false` and
   `git apply <Prysmix>\patches\tinyjs\0001-webview2-recovery-and-self-contained-data.patch`.
3. `powershell -ExecutionPolicy Bypass -File setup.ps1 -SkipPath` there. It needs MinGW-w64 g++
   (WinLibs, or Chocolatey's `mingw` as the release workflow uses) and fetches the pinned txiki.js
   and WebView2 SDK header, checking their hashes.
4. Copy its `native\launcher-win.exe`, `runtime\bridge.js`, `runtime\log.js` and `cli.js` into `tools\tinyjs`.

Build on Windows. A launcher cross-built on Linux (Debian's mingw-w64 GCC 13) crashed at startup
with 0xC0000005 even without the patch.

## Moving to another tinyjs

Rebase the patch onto the new tag (`git am` it on the old tag, then `git rebase --onto`), check
the conflicts against the new release's changes, regenerate it with
`git format-patch -1 --zero-commit`, and change `TINYJS_VERSION` and the matrix hashes in the
release workflow together.
