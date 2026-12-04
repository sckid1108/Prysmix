# tinyjs v0.78.0, copied for reference

- Source: https://github.com/tarwin/tinyjsapp/archive/refs/tags/v0.78.0.zip
- Tag: v0.78.0
- Downloaded: 2026-12-03 (UTC), as one archive
- License: MIT, see LICENSE in this folder (Copyright (c) 2026 Tarwin Stroh-Spijer)

These files are here for reference only, so agents can read tinyjs's docs and
source without fetching GitHub page by page. Nothing in Prysmix imports, builds
or runs them: eslint ignores this folder, and neither tsconfig includes it.

## What was copied

The archive's layout is kept, without its top folder `tinyjsapp-0.78.0/`.

- `LICENSE`, `README.md`, `CHANGELOG.md`
- `docs/docs/*.md`: the documentation pages, markdown only (`docs/changelog.md`
  is the site's changelog stub)
- `skill/`: the tinyjs agent skill and its references
- `template/types/tiny.d.ts`: the types of the `tiny.*` API
- `native/launcher-win.cc`, `native/launcher-linux.cc`,
  `native/launcher-macos.cc`: the native launchers, which own the window, its
  icon, the clipboard (CLIPWRITE) and quit. `native/combo.h` is their own small
  shared header (hotkey parsing), which all three include.
- `runtime/bridge.js`: the backend glue. It starts the launcher process, talks
  to it over a socket and handles quit and process lifetime.
- `runtime/tiny.js`: the frontend `tiny.*` client the launchers inject into the
  page (their `tiny_client.h` is generated from it), including `tiny.quit` and
  `tiny.clipboard.write`.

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
  https://github.com/tarwin/tinyjsapp/blob/v0.78.0/docs/docs/secrets.md if needed.
- Tests, examples and CI: `test/`, `native/combo_test.cc`, `template/` apart
  from `tiny.d.ts` (including `tjs.d.ts`, the txiki.js runtime types),
  `.github/` and `scripts/`.
- Tooling and other code not about the window, clipboard, quit or process
  lifetime: `cli.js` (the CLI behind `tinyjs dev` and `tinyjs build`), the
  `tinyjs` and `tinyjs.cmd` wrappers, `setup.ps1` and `setup.sh`,
  `runtime/update.js`, `runtime/update-signing.js`, `runtime/txiki.sha256`,
  `native/tiny_ai.swift`, `native/make-icon.jxa`, `native/pad-icon.jxa`,
  `native/gen-client.sh` and `native/patches/`.
- The repo's own notes: `CLAUDE.md` (agent instructions for tinyjs's
  developers, which an agent here would load as its own) and the `TODO-*.md` files.

The archive has no prebuilt binaries or archives.
