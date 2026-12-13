---
type: Plan Step
title: Upgrade tinyjs to v0.80.0
status: draft
delivers:
- spec/libraries
- spec/requirements/packaging
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-06T01:57:46Z'
verified:
- by: human:owner
  at: '2026-12-06T01:58:09Z'
---

# Upgrade tinyjs to v0.80.0

The owner asked (2026-12-05) to move Prysmix from tinyjs v0.78.0 to v0.80.0 (https://github.com/tarwin/tinyjsapp/releases/tag/v0.80.0), and to update the tinyjs skill. Its changelog since 0.78.0 only adds things:

- **0.79.0:** `tiny.macos.quickLook` takes size caps.
- **0.79.1:** on Windows the main window opens centred, as on macOS and Linux. Prysmix's own first-run centring (`windowCentred`) stays: it's harmless, and `rememberWindows` still restores the saved place.
- **0.80.0:** `tiny.files` (the browser's File System API on real files), which Prysmix doesn't use. `tinyjs dev` now warns when a backend `api` function has the same name as a built-in call (`log`, `fetch`, `dialog.openFile`, …), since the built-in always wins.

Release assets and SHA-256 (from the release's checksums):

- `tinyjs-windows-x86_64.zip`: `50fa2b2b95908bd15675b939bde2f13547d69e56bd4f9a8be31260b921e0fb62`
- `tinyjs-linux-x86_64.tar.gz`: `c2bf1905077d028b1063ea00735fe10ed2956739e31cb52b94b52597b353abfb`
- `tinyjs-macos-arm64.tar.gz`: `57efb38810e14c3a2421774659745e9741364290a95f21fbc677224af933a2e0`

## Parts

1. **Local install (the owner, one click):** downloads the Windows archive, checks its SHA-256, lists its entries and refuses unsafe paths, and swaps it into `tools/tinyjs` (git-ignored). The old copy goes to a backup outside the repository, so `npm run package` sees no untracked files. Nothing running from `tools/tinyjs` may be open. `tinyjs version` must report v0.80.0.
2. **Vendored docs:** `docs/tinyjs` holds v0.80.0's docs and source, copied by the same rules as `docs/tinyjs/SOURCE.md` (which records the new tag, date and the archive's SHA-256), including the new `docs/docs/files.md`. The tests that read the vendored runtime (`tests/unit/backend.test.ts`) still pass, and their comments name v0.80.0. Write scope: `docs/tinyjs`, `eslint.config.js`, `tests/unit/backend.test.ts`.
3. **Pins and credits** (after the vendored docs):
   - `.github/workflows/release.yml`: `TINYJS_VERSION` v0.80.0 and the three SHA-256 values above, changed together;
   - `docs/dev/README.md` and `README.md` name v0.80.0;
   - `release/THIRD_PARTY_LICENSES.txt` names tinyjs 0.80.0 and the txiki.js version bundled in it (from the vendored docs or source);
   - `src/shared/bytes.ts`'s comment names the version it quotes;
   - none of Prysmix's backend `api` function names clashes with a tinyjs built-in call, checked against the vendored v0.80.0 docs and noted in the summary.
   Write scope: `.github/workflows/release.yml`, `docs/dev/README.md`, `README.md`, `release/THIRD_PARTY_LICENSES.txt`, `src/shared/bytes.ts`.
4. **The tinyjs skill:** Foundations lead proposes a skill change to the project's tinyjs skill. It sets the documentation baseline at v0.80.0 (its release link, references and version notes) and adds the 0.79.0, 0.79.1 and 0.80.0 changes above. It keeps the Prysmix lessons already in it: plain-string `api.call` rejections, the reserved `open-files` event, and `log(msg: string)`. The owner approves it.
5. **Build check (the owner, one click, once parts 1 to 3 have merged):** `npm ci` and `npm run package` on Windows with tinyjs v0.80.0. It builds `Prysmix-<version>-windows-x64.zip`, and the owner opens the built app once from the desktop shortcut.

- **Done when:** both tasks merged with the project's check passing, `tools/tinyjs` reports v0.80.0, the skill change is approved, and the Windows build succeeds. The next GitHub release is built with v0.80.0.
