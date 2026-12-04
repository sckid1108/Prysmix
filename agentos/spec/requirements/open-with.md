---
type: Spec Section
title: Right-click Open with
status: draft
serves:
- spec/goals/opens-from-double-click
- spec/goals/self-contained
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-03T16:56:23Z'
verified:
- by: human:owner
  at: '2026-12-02T18:19:41Z'
- by: human:owner
  at: '2026-12-02T20:58:10Z'
- by: human:owner
  at: '2026-12-03T00:56:38Z'
- by: human:owner
  at: '2026-12-03T16:59:31Z'
---

# Right-click Open with

Right-clicking a supported file in Windows Explorer or a Linux file manager and choosing **Open with → Prysmix** opens it in Prysmix, exactly as a double-click would: the single running window shows it, or Prysmix starts showing it.

## tinyjs does it, on both systems

tinyjs's built app adds itself to Open with for the extensions in `tinyjs.json`'s `fileExtensions`, and never as the default. It writes these entries again every time the built app starts (never in `tinyjs dev`):

- **Windows:** per-user ProgID and extension values under `HKEY_CURRENT_USER\Software\Classes`.
- **Linux:** a `.desktop` file and MIME entries for the current user under `~/.local/share`.

Prysmix writes no Open with entries itself. Moving the Prysmix folder is handled too: the next start from the new place writes the entries again with the new path.

`fileExtensions` lists exactly what the running release supports, so a release that adds formats adds them to Open with. A unit test keeps it in step with `src/shared/formats.ts`.

## Never the default

Registering only adds Prysmix to the "Open with" list. It never makes Prysmix the default app for any file type, never changes another app's registration, and never touches the user's chosen defaults (`UserChoice` on Windows, `mimeapps.list` on Linux). The user can still choose Prysmix as the default themselves in their OS.

## Make Default helps the user do it (v1.2)

**Help → Make Default** (see `spec/requirements/ui-shell`) explains how the user makes Prysmix their default, and its button opens Windows' Default apps settings (`ms-settings:defaultapps`) through the OS. The choice is the user's, made in Windows. Prysmix still writes no default itself. On Linux, until a Linux release ships, the popup explains the file manager's "Open with → Set as default" and has no button.

## Removing

Because tinyjs writes its entries back on every start, a removal made while Prysmix is installed wouldn't stick. So Prysmix has no Help → Remove/Add items on either system. README.txt explains:

- **Windows:** how to hide an app from Open with in Windows Settings, and that deleting the Prysmix folder and its entries removes it for good.
- **Linux:** that deleting the Prysmix folder and `~/.local/share/applications/com.tenuvahdesigns.prysmix.desktop` removes it.

## Failure

If tinyjs can't register, Prysmix still works, and Open with simply doesn't list it.

## How it's checked

- A unit test checks that `tinyjs.json`'s `fileExtensions` matches the extensions `src/shared/formats.ts` supports, with no extras and none missing.
- A UI test checks that the Make Default button asks the OS to open `ms-settings:defaultapps` and writes nothing.
- A manual check in the Release check, on Windows 11 (and on one Linux desktop, GNOME Files, once Linux ships), confirms Prysmix appears under Open with, opens the file, and isn't made the default.
