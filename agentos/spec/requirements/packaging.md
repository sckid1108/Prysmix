---
type: Spec Section
title: Packaging
status: draft
serves:
- spec/goals/self-contained
- spec/goals/opens-from-double-click
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T19:54:17Z'
verified:
- by: human:owner
  at: '2026-12-02T20:28:05Z'
- by: human:owner
  at: '2026-12-02T20:58:10Z'
- by: human:owner
  at: '2026-12-03T04:05:24Z'
- by: human:owner
  at: '2026-12-03T06:15:23Z'
- by: human:owner
  at: '2026-12-04T07:19:14Z'
- by: human:owner
  at: '2026-12-04T19:55:57Z'
---

# Packaging

## What's shipped

Each release ships, side by side:

- `Prysmix-<version>-windows-x64.zip`
- `Prysmix-<version>-linux-x64.zip`, once a Linux machine is available to build and test it. Until then releases are Windows-only (1.0.0 through 1.4.0 are).
- `Prysmix-<version>-source.zip`: the complete source of that version, the GPLv3 Corresponding Source.

Each platform zip unzips to a `Prysmix` folder holding what `tinyjs build` produces on that platform. On Windows that's `prysmix.exe` (the app, with the interface bundled inside) and `launcher.exe` (the window). On Linux it's the equivalent pair from tinyjs's Linux build. The folder also holds:

- `README.txt`: how to start it, use Open with, and remove it, in plain words.
- `LICENSE.txt`: the GNU GPL v3.
- `THIRD_PARTY_LICENSES.txt`: each shipped library's licence.

`README.txt` says the source code is in `Prysmix-<version>-source.zip`, shipped alongside the download, and asks anyone passing Prysmix on to pass that file on with it. There is no public source URL; if one is made later, README.txt adds it.

In the repo, these three files live in `release/`, and the packaging script copies them in.

## Running

- Unzipping and double-clicking the app starts it, with nothing else to install. On Windows 11 it uses the built-in WebView2. On Linux it needs WebKitGTK 4.1 (`libwebkit2gtk-4.1-0` on Debian/Ubuntu), which desktop distributions normally include. README.txt says so.
- It runs from any folder the user can read, including a USB stick. It writes nothing outside what the Data section allows.
- The built app runs once per user (tinyjs's single instance), and Open with works as that section describes.

## Version

The version comes from `package.json`, kept equal to `tinyjs.json`'s `version`. The About box and the zip names show it. Each release bumps it: 1.0.0 for v1, 1.1.0 for v1.1, 1.2.0 for v1.2, 1.3.0 for v1.3, 1.4.0 for Live folder.

## Building

`npm run package` runs `tinyjs build` on the platform it's run on and zips the result with the files above into `release-out/`, from a clean checkout after the checks pass. It also writes `Prysmix-<version>-source.zip` with `git archive` of the committed `HEAD`, so the source matches the build exactly. The Windows zip is built on Windows and the Linux zip on Linux, unless tinyjs can build Linux from Windows. Only a release task runs it.
