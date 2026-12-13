---
type: Plan Step
title: Upgrade tinyjs to v0.82.0, with portable mode
status: draft
delivers:
- spec/libraries
- spec/requirements/packaging
- spec/data
- spec/requirements/open-with
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-13T22:53:08Z'
verified:
- by: human:owner
  at: '2026-12-13T22:59:28Z'
---

# Upgrade tinyjs to v0.82.0, with portable mode

On 2026-12-13 the owner asked to move Prysmix from tinyjs v0.80.0 to v0.82.0 (https://github.com/tarwin/tinyjsapp/releases/tag/v0.82.0, released 2026-12-11) and to turn portable mode on, for release 1.5.1.

## What changed in tinyjs since 0.80.0 (its CHANGELOG.md)

- **0.81.0, security hardening.** These touch Prysmix:
  - `/__tiny/file/` refuses anything outside `readAccess` (Prysmix has `readAccess: true`), and serves with `nosniff` and a sandboxing CSP.
  - On Linux, one message between backend and launcher is capped at 16 MiB, and a bigger backend result ends the app. Built apps read file bytes through `tiny.files` grants, and `readFileRange` pieces are small, but the task confirms that no backend call can return over 16 MiB in a built app.
  - Two breaking changes don't apply to Prysmix. One is a slow `onNavigate`, which Prysmix doesn't export. The other is the Windows build refusing project paths with `& % ! ^ " < > |`, which Prysmix's path doesn't have.
- **0.81.1:** a macOS fix for `"pageOrigin": "file"` apps opening blank. Prysmix uses `"app"`.
- **0.82.0:**
  - `"portable"` in `tinyjs.json`. If a data folder exists beside the built app when it starts, its store, webview storage, cache and logs go there instead of the user's profile. The folder is `data` beside the exe on Windows, and `<title> Data` beside the `.app` on macOS or beside the app's folder on Linux. With no folder nothing changes, so one build works both ways. On Windows and Linux a portable copy registers no file types (so it isn't in Open with) and no Start Menu or `.desktop` entry. A downloaded macOS app must be moved once in Finder first. Docs: `docs/docs/portable-apps.md`.
  - A fix: double-clicking a drag region no longer selects text.

Release assets and SHA-256, from the release's `checksums.txt`:

- `tinyjs-windows-x86_64.zip`: `63621de16822d15f591448f1f7f6d80a3258f7a864d6296a2422b0f15a46e672`
- `tinyjs-linux-x86_64.tar.gz`: `5253b5e426f95175616d1a2586bafd5ea376dcaf26f3def704a20f064f29b08f`
- `tinyjs-macos-arm64.tar.gz`: `6d4048efd79a8bbe8c6b3a272950b916b0ba3022547bbc709ee3ca0635d5bbc2`

## Parts

1. **Local install (the owner, one click).** As for v0.80.0:
   - it downloads the Windows archive, checks its SHA-256, lists its entries and refuses unsafe paths;
   - it swaps the archive into `tools/tinyjs` (git-ignored), with the old copy backed up outside the repository;
   - nothing running from `tools/tinyjs` may be open;
   - `tinyjs version` must report v0.82.0.
2. **Vendored docs (Front End Programmer).**
   - `docs/tinyjs` holds v0.82.0's docs and source, copied by the same rules as before, including the new `docs/docs/portable-apps.md`.
   - `docs/tinyjs/SOURCE.md` records the tag, the date and the archive's SHA-256.
   - The tests that read the vendored runtime (`tests/unit/backend.test.ts`) still pass, and their comments name v0.82.0.
   - Write scope: `docs/tinyjs`, `eslint.config.js`, `tests/unit/backend.test.ts`.
3. **Pins, credits and portable (Front End Programmer, after the vendored docs):**
   - `.github/workflows/release.yml`: `TINYJS_VERSION` v0.82.0 and the three SHA-256 values above, changed together.
   - `docs/dev/README.md` and `README.md` name v0.82.0.
   - `release/THIRD_PARTY_LICENSES.txt` names tinyjs 0.82.0 and the txiki.js version bundled in it.
   - `src/shared/bytes.ts`'s comment names the version it quotes.
   - `tinyjs.json` gets `"portable": true`, and a unit test checks it.
   - `release/README.txt` gets a short section, "Carry Prysmix with you (portable)". It says:
     - with Prysmix closed, create a folder called `data` next to `prysmix.exe` (Windows), or `Prysmix Data` next to the Prysmix folder (Linux), or `Prysmix Data` next to `Prysmix.app` (Mac, after dragging the app once to another folder in Finder);
     - Prysmix then keeps its recent files and window place in that folder, and starts empty the first time;
     - quit Prysmix before moving it or unplugging the drive;
     - on Windows and Linux a portable copy doesn't appear under Open with;
     - removing the folder goes back to normal.
   - `docs/dev/README.md` says the same in a sentence for developers, and that `tinyjs build` clears `dist/`, a `data` folder in it included.
   - The summary confirms that no backend call can return over 16 MiB in a built app.
   - Write scope: `.github/workflows/release.yml`, `docs/dev/README.md`, `README.md`, `release/THIRD_PARTY_LICENSES.txt`, `release/README.txt`, `src/shared/bytes.ts`, `tinyjs.json`, `tests/unit`.
4. **The tinyjs skill.** Foundations lead proposes a change to the project's tinyjs skill:
   - its documentation baseline moves to v0.82.0, with the release link, references and version notes;
   - it adds the 0.79.0 to 0.82.0 changes above, including `tiny.files`, `pageOrigin: "app"` and `portable`;
   - it keeps the Prysmix lessons already in it.
   This replaces the v0.80.0 skill proposal that was never submitted. The owner approves it.
5. **Build check (the owner, once parts 1 to 3 have merged):**
   - one click runs `npm ci` and `npm run package` on Windows with tinyjs v0.82.0;
   - the owner opens the built app from the desktop shortcut;
   - then the owner unzips the built Windows zip to a folder of their own, creates `data` next to `prysmix.exe`, opens a file, and closes Prysmix. The `data` folder should now hold Prysmix's store.

- **Done when:** both tasks are merged with the checks passing, `tools/tinyjs` reports v0.82.0, the skill change is approved, and the Windows build and the portable check succeed. Release 1.5.1 is built with v0.82.0.
