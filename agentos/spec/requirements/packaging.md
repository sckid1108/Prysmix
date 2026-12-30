---
type: Spec Section
title: Packaging
status: draft
serves:
- spec/goals/self-contained
- spec/goals/opens-from-double-click
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-13T22:53:08Z'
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
- by: human:owner
  at: '2026-12-04T22:12:32Z'
- by: human:owner
  at: '2026-12-04T22:15:42Z'
- by: human:owner
  at: '2026-12-04T22:29:10Z'
- by: human:owner
  at: '2026-12-06T01:58:09Z'
- by: human:owner
  at: '2026-12-13T22:44:03Z'
- by: human:owner
  at: '2026-12-13T22:59:28Z'
---

# Packaging

## What's shipped

Each release ships, side by side:

- `Prysmix-<version>-windows-x64.zip`
- `Prysmix-<version>-linux-x64.zip` (from 1.5.0)
- `Prysmix-<version>-macos-arm64.zip` (from 1.5.0), for Apple-silicon Macs
- `Prysmix-<version>-source.zip`: the complete source of that version, the GPLv3 Corresponding Source.

1.0.0 through 1.4.0 were Windows-only. From 1.5.0 the Linux and macOS zips are built by GitHub and offered untested until someone checks them on those systems; the release notes say so.

Each platform zip unzips to a `Prysmix` folder holding what `tinyjs build` produces on that platform. On Windows that's `prysmix.exe` (which starts the app), `launcher.exe` (the window) and, from 1.12.0, `app-files` (the app and its interface, packed inside the exe before). On Linux it's the equivalent pair from tinyjs's Linux build, and on macOS the `.app` bundle tinyjs builds. The folder also holds:

- `README.txt`: how to start it, use Open with, carry it portably, and remove it, in plain words.
- `LICENSE.txt`: the GNU GPL v3.
- `THIRD_PARTY_LICENSES.txt`: each shipped library's licence.

`README.txt` says the source code is available at https://github.com/sckid1108/Prysmix and in `Prysmix-<version>-source.zip`, shipped alongside the download. It asks anyone passing Prysmix on to pass the source zip or that link on with it.

In the repo, these three files live in `release/`, and the packaging script copies them in.

## Running

- Unzipping and double-clicking the app starts it, with nothing else to install. On Windows 11 it uses the built-in WebView2. On Linux it needs WebKitGTK 4.1 (`libwebkit2gtk-4.1-0` on Debian/Ubuntu), which desktop distributions normally include. On macOS it uses the system's WebKit. README.txt says so.
- The macOS app is ad-hoc signed and not notarized (that needs an Apple Developer ID), so the first time it's opened with right-click, Open. README.txt says so.
- It runs from any folder the user can read, including a USB stick. It writes nothing outside what the Data section allows.
- **Portable (from 1.5.1):** with a `data` folder next to `prysmix.exe` (Windows), or `Prysmix Data` next to the Prysmix folder (Linux) or next to `Prysmix.app` (macOS), Prysmix keeps its data there, so it can travel on a USB stick with its recent files and window place (`spec/data`). README.txt explains how, and that a portable copy isn't in Open with on Windows and Linux.
- The built app runs once per user (tinyjs's single instance), and Open with works as that section describes.

## Version

The version comes from `package.json`, kept equal to `tinyjs.json`'s `version`. The About box and the zip names show it. Each release bumps it:

| Version | Release |
|:--|:--|
| 1.0.0 | v1 |
| 1.1.0 | v1.1 |
| 1.2.0 | v1.2 |
| 1.3.0 | v1.3 |
| 1.4.0 | Live folder |
| 1.5.0 | The first GitHub release built for Windows, Linux and macOS |
| 1.5.1 | Faster file reads, the 3D CAD loading percentage, the macOS Make Default fix, tinyjs v0.82.0 and portable mode |
| 1.6.0 | The 2026-12-17 review's fixes (link containment, media on any drive, recovery reopening the file, and more), tinyjs v0.83.1 with `patches/tinyjs` on Windows, always portable on Windows |
| 1.7.0 | Comics and e-books, more image, RAW and text formats, camera RAWs shown from their own previews, ImageMagick in a background worker, tinyjs v0.83.3 |
| 1.8.0 | Films and sounds the WebView can't play, converted as they play by FFmpeg WASM; no blank picture where only a video's sound can be played |
| 1.9.0 | Word, Rich Text and OpenDocument text, spreadsheets, presentations, and more video and sound types |
| 1.10.0 | Repeat and Play next for video and audio, and a live level display for songs on Windows |
| 1.11.0 | Snip on documents on Windows, tinyjs v0.85.0 |
| 1.12.0 | No unpacking into the user folder (`app-files`), tinyjs v0.86.0 |
| 1.12.1 | tinyjs v0.87.0 |

## Building

`npm run package` runs `tinyjs build` on the platform it's run on (tinyjs builds only for the OS it runs on), and zips the result with the files above into `release-out/`. It runs from a clean checkout, after the checks pass.

It also writes `Prysmix-<version>-source.zip`. That comes from a cleaned export of the committed `HEAD`, made with the same personal-detail scrubbing and fail-closed check as the publish script (`plan/publishing`). So the source matches the built commit, with no personal details from local `agentos/` records. If the check finds a personal detail left in the export, it writes no source zip and fails.

From 1.5.0, releases are built by GitHub Actions (`.github/workflows/release.yml`). Publishing a GitHub release checks that its tag is the version it holds, runs the typecheck, lint and unit tests, then `npm ci` and `npm run package` on three systems, each with the pinned tinyjs. Only when all of that has passed are the three platform zips and one source zip attached to that release, together: a failure anywhere leaves the release's files as they were. The commit the tag names when the run starts is the one that every job after that checks out. Beside its zip each build leaves a record of that commit and of the zips' SHA-256 checksums (`Prysmix-<version>-<os>-<arch>.build.json`), which isn't part of the release. Before anything is uploaded, every file in every zip is unpacked and checked against its checksum, each platform's zip must have its programs and the three files above, the source zip exactly the commit's files, the records must be of that commit, and the tag must still name it. The pin is v0.87.0 from 1.12.1 (v0.86.0 for 1.12.0, v0.85.0 for 1.11.0, v0.83.3 for 1.7.0 to 1.10.0, v0.83.1 for 1.6.0), with Prysmix's own patch built in on Windows from the pinned source commit (`patches/tinyjs`); 1.5.1 was built with v0.82.0 and 1.5.0 with v0.78.0. The three systems are:

- Windows (x64);
- Ubuntu 22.04 (x64): the oldest glibc tinyjs supports, so the Linux zip runs on older distributions too;
- macOS (arm64).

GitHub holds only the cleaned copy, so there the scrubbing finds nothing to change, and the check still runs.
