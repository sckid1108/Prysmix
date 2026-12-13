---
type: Spec Section
title: Right-click Open with
status: draft
serves:
- spec/goals/opens-from-double-click
- spec/goals/self-contained
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-13T22:53:08Z'
verified:
- by: human:owner
  at: '2026-12-02T18:19:41Z'
- by: human:owner
  at: '2026-12-02T20:58:10Z'
- by: human:owner
  at: '2026-12-03T00:56:38Z'
- by: human:owner
  at: '2026-12-03T16:59:31Z'
- by: human:owner
  at: '2026-12-06T01:40:38Z'
- by: human:owner
  at: '2026-12-13T22:59:28Z'
---

# Right-click Open with

Right-clicking a supported file in Windows Explorer, a Linux file manager or the macOS Finder and choosing **Open with → Prysmix** opens it in Prysmix, exactly as a double-click would: the single running window shows it, or Prysmix starts showing it.

## tinyjs does it, on every system

tinyjs's built app adds itself to Open with for the extensions in `tinyjs.json`'s `fileExtensions`, and never as the default (never in `tinyjs dev`):

- **Windows:** per-user ProgID and extension values under `HKEY_CURRENT_USER\Software\Classes`, written again every time the built app starts.
- **Linux:** a `.desktop` file and MIME entries for the current user under `~/.local/share`, written again every time the built app starts.
- **macOS:** the extensions are declared as document types in `Prysmix.app`'s own `Info.plist` at build time. macOS lists Prysmix under Open With once it has seen the app, normally after its first start. Nothing is written outside the app.

Prysmix writes no Open with entries itself. Moving the Prysmix folder (or `Prysmix.app`) is handled too: on Windows and Linux the next start from the new place writes the entries again with the new path, and macOS follows the app.

**A portable copy (from 1.5.1, see `spec/data`)** registers nothing on Windows or Linux, since its entries would break when the folder moves. So it isn't listed under Open with there, and double-clicking a file opens whichever Prysmix is registered, if any. README.txt says so. On macOS, Open With still lists it. If there are two copies, macOS chooses which one opens.

`fileExtensions` lists exactly what the running release supports, so a release that adds formats adds them to Open with. A unit test keeps it in step with `src/shared/formats.ts`.

## Never the default

Registering only adds Prysmix to the "Open with" list. It never makes Prysmix the default app for any file type, never changes another app's registration, and never touches the user's chosen defaults (`UserChoice` on Windows, `mimeapps.list` on Linux, Launch Services' chosen handlers on macOS). The user can still choose Prysmix as the default themselves in their OS.

## Make Default helps the user do it (v1.2)

**Help → Make Default** (see `spec/requirements/ui-shell`) explains how the user makes Prysmix their default on the system it's running on. Prysmix still writes no default itself.

- **Windows:** its button opens Windows' Default apps settings (`ms-settings:defaultapps`) through the OS. The choice is the user's, made in Windows.
- **Linux:** it explains the file manager's "Open with → Set as default", with no button.
- **macOS:** it explains Finder's Get Info → Open with → Prysmix → Change All…, with no button.

## Removing

Because tinyjs writes its Windows and Linux entries back on every start, a removal made while Prysmix is installed wouldn't stick. So Prysmix has no Help → Remove/Add items on any system. README.txt explains:

- **Windows:** how to hide an app from Open with in Windows Settings, and that deleting the Prysmix folder and its entries removes it for good.
- **Linux:** that deleting the Prysmix folder and `~/.local/share/applications/com.tenuvahdesigns.prysmix.desktop` removes it.
- **macOS:** that moving `Prysmix.app` to the Trash removes it, and macOS drops it from Open With.

## Failure

If tinyjs can't register, Prysmix still works, and Open with simply doesn't list it.

## How it's checked

- A unit test checks that `tinyjs.json`'s `fileExtensions` matches the extensions `src/shared/formats.ts` supports, with no extras and none missing.
- UI tests check the Make Default popup on each system: on Windows its button asks the OS to open `ms-settings:defaultapps` and writes nothing; on Linux and on macOS it shows that system's steps and no button.
- The Manual release check (`spec/testing`) confirms, on each system it covers, that Prysmix appears under Open with, opens the file, and isn't made the default.
