# tinyjs v0.87.0, copied for reference

> Prysmix runs a **patched** tinyjs v0.87.0 on Windows. `native/launcher-win.cc`,
> `native/tiny_files_win.h`, `runtime/bridge.js` and `runtime/log.js` here have
> `patches/tinyjs/0001-webview2-recovery-and-self-contained-data.patch` applied; every
> other file is stock upstream. The patch also changes the vendored webview backend
> (`native/include/webview/`) and `cli.js`, which aren't copied here. For what differs and how to
> rebuild the patched launcher, see `patches/tinyjs/README.md`.

- Source: https://github.com/tarwin/tinyjsapp/archive/refs/tags/v0.87.0.zip
- Tag: v0.87.0, released 2026-12-29 (https://github.com/tarwin/tinyjsapp/releases/tag/v0.87.0)
- Downloaded: 2026-12-30 (UTC), as one archive
- Archive SHA-256: 95e7a9f9941af0d0244535de22f1333c847465548ac0428ad8f52e27fe2eaed9
- New since v0.83.3: `runtime/log.js`, `runtime/unpacked.js`, `runtime/zip-names.js`, `runtime/last-run.js`, `runtime/oauth.js` and the `agents`, `ci`, `logging`, `oauth`, `testing` and `windows-setup` pages of
  `docs/docs/`.
- License: MIT, see LICENSE in this folder (Copyright (c) 2026 Tarwin Stroh-Spijer)

These files are here for reference only, so agents can read tinyjs's docs and
source without fetching GitHub page by page. Nothing in Prysmix imports, builds
or runs them: eslint ignores this folder, and neither tsconfig includes it.

## What was copied

The archive's layout is kept, without its top folder `tinyjsapp-0.87.0/`.

- `LICENSE`, `README.md`, `CHANGELOG.md`
- `docs/docs/*.md`: the documentation pages, markdown only (`docs/changelog.md`
  is the site's changelog stub). `docs/docs/portable-apps.md` is new in
  v0.82.0: the `"portable"` setting in `tinyjs.json`, and what moves into the
  data folder beside the app on each OS.
- `skill/`: the tinyjs agent skill and its references
- `template/types/tiny.d.ts`: the types of the `tiny.*` API
- `native/launcher-win.cc`, `native/launcher-linux.cc`,
  `native/launcher-macos.cc`: the native launchers, which own the window, its
  icon, the clipboard (CLIPWRITE) and quit. `native/combo.h` is their own small
  shared header (hotkey parsing), which all three include.
- `native/tiny_files.h` and `native/tiny_files_win.h`: since v0.80.0, the
  native side of `tiny.files` (the File System API: grants and operations
  behind `app://localhost/__tiny/files/`). The Linux and macOS launchers share
  `tiny_files.h`; the Windows launcher includes `tiny_files_win.h`.
- `runtime/bridge.js`: the backend glue. It starts the launcher process, talks
  to it over a socket and handles quit and process lifetime.
- `runtime/tiny.js`: the frontend `tiny.*` client the launchers inject into the
  page (their `tiny_client.h` is generated from it), including `tiny.quit` and
  `tiny.clipboard.write`.
- `runtime/tiny-files.js`: since v0.80.0, the page-side client of `tiny.files`,
  which the launchers inject too (their `TINY_FILES_JS`).
- `runtime/log.js`: since v0.84.0, what `"logFile"` does, copied because the patch changes it.

## What was left out, and why

- Third-party and vendored code: `native/include/webview.h` and
  `native/include/webview/` (the webview library, including its WebView2
  backend) and `native/include/miniaudio.h`. They aren't tinyjs's own code. The
  archive holds no QuickJS, txiki.js or libuv sources: those are downloaded at
  build time.
- Generated files: `docs/docs/api-map.md` (made by `scripts/api-map`), and the
  launchers' `tiny_client.h`, which isn't in the archive.
- The docs site's build machinery, not its content: `docs/.vitepress/`,
  `docs/public/` (site HTML, images, install scripts and
  `public/schema/tinyjs.schema.json`), and its package.json, pnpm and tsconfig
  files. `docs/docs/config.md` describes the same tinyjs.json fields as the schema.
- `docs/docs/secrets.md`, tinyjs's keychain API page: the commit tool skips any
  file named like a secrets file. Read it at
  https://github.com/tarwin/tinyjsapp/blob/v0.87.0/docs/docs/secrets.md if needed.
- Tests, examples and CI: `test/`, `native/combo_test.cc`, `template/` apart
  from `tiny.d.ts` (including `tjs.d.ts`, the txiki.js runtime types),
  `.github/` and `scripts/`.
- Tooling and other code not about the window, clipboard, quit or process
  lifetime: `cli.js` (the CLI behind `tinyjs dev` and `tinyjs build`), the
  `tinyjs` and `tinyjs.cmd` wrappers, `setup.ps1` and `setup.sh`,
  `runtime/testing.js`, `runtime/test-runner.js`, `runtime/control-client.js`, `runtime/mcp.js` and
  `runtime/win-installer.js` (behind `tinyjs test`, `tinyjs mcp` and `--installer`), `runtime/update.js`, `runtime/update-signing.js`, `runtime/txiki.sha256`,
  `native/tiny_ai.swift`, `native/make-icon.jxa`, `native/pad-icon.jxa`,
  `native/gen-client.sh` and `native/patches/`.
- The repo's own notes: `CLAUDE.md` (agent instructions for tinyjs's
  developers, which an agent here would load as its own) and the `TODO-*.md` files.

The archive has no prebuilt binaries or archives. Its one binary file is
`test/page-origin/app/src/frontend/empty.wasm`, an 8-byte empty WebAssembly
module the tests load, left out with the rest of `test/`.
