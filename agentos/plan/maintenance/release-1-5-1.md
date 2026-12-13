---
type: Plan Step
title: Release 1.5.1
status: draft
delivers:
- spec/requirements/packaging
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-13T22:53:08Z'
verified:
- by: human:owner
  at: '2026-12-13T22:44:03Z'
- by: human:owner
  at: '2026-12-13T22:59:28Z'
---

# Release 1.5.1

The owner asked for this release on 2026-12-13, and then for it to use tinyjs v0.82.0 with portable mode. It ships what has merged since 1.5.0:

- **Faster file reads:** PDFs are read in pieces as pages are shown, and PDFs up to 1 GB open. The window is served from `app://`, and the page reads files directly through tinyjs.
- **3D CAD loading percentage:** while a STEP, IGES or BREP file loads, the pill shows an estimated percentage.
- **Make Default and Open with on macOS:** fixed.
- **tinyjs v0.82.0** (from v0.78.0 in 1.5.0), with its security hardening.
- **Portable mode:** a `data` folder beside Prysmix (or `Prysmix Data` on Linux and Mac) keeps its recent files and settings with it, for a USB stick.

## 1. Version and notes (Front End Programmer, after Upgrade tinyjs to v0.82.0's pins task)

- 1.5.1 goes in:
  - `package.json`;
  - `package-lock.json` (Prysmix's own two entries only);
  - `tinyjs.json`;
  - the About box (`src/frontend/index.html`, `VERSION 1.5.1`) and its test in `tests/e2e/shell.spec.ts`, with the About baseline in `tests/e2e/shell.spec.ts-snapshots` if it shows the version;
  - the version test (`tests/unit/package.test.ts`).
- **`README.md`:**
  - the version in the opening paragraph;
  - a **1.5.1** line under Releases, naming the five changes above;
  - the download section names the 1.5.1 zips.
  - The note that the Linux and macOS versions are untested stays.
- **`release/README.txt`:** the version, the three zip names and the source zip's name, `Prysmix-1.5.1-source.zip`. The untested Linux and Mac note stays.
- **`docs/dev/README.md`:** the version rule and the source zip's name. Examples such as `v1.5.0` in the workflow text may stay.
- **Not changed:**
  - `.github/workflows/release.yml`'s `v1.5.0`, which is only an example in a description;
  - `release/THIRD_PARTY_LICENSES.txt`'s `webp 1.5.0`, which is a library's version.
- **Write scope:** `package.json`, `package-lock.json`, `tinyjs.json`, `src/frontend/index.html`, `README.md`, `release/README.txt`, `docs/dev/README.md`, `tests/unit/package.test.ts`, `tests/e2e/shell.spec.ts`, `tests/e2e/shell.spec.ts-snapshots`.

## 2. Publish and release (the owner, one click)

Once the version task has merged and the owner's tinyjs v0.82.0 build check has passed:

1. Publish the cleaned copy of `master` to GitHub with `node scripts/publish/index.js`.
2. Create the GitHub release `v1.5.1` on `master` with `gh release create`. It refuses unless GitHub's `package.json` is at 1.5.1. Its notes name the changes above, and say again that the Linux and macOS zips are untested.
3. The release workflow builds and attaches the Windows, Linux and macOS zips and the source zip, with tinyjs v0.82.0.

- **Prerequisites:** Faster file reads, 3D CAD loading percentage, Make Default and Open with on macOS, and Upgrade tinyjs to v0.82.0, with portable mode.
- **Done when:** the GitHub release `v1.5.1` has the Windows, Linux, macOS and source zips, all at 1.5.1.
