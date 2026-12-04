---
type: Plan Step
title: Release 1.1.0
status: draft
delivers:
- spec/requirements/packaging
- spec/libraries
- spec/testing
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-03T06:32:12Z'
verified:
- by: human:owner
  at: '2026-12-03T06:36:40Z'
---

# Release 1.1.0

Shipping v1.1 the way 1.0.0 shipped, as small tasks:

1. **Licences and About:** add each library v1.1 ships, such as LibreDWG (`@mlightcad/libredwg-web`), to `release/THIRD_PARTY_LICENSES.txt` with its version, copyright and full licence text, and to the About box. Write scope: `release/THIRD_PARTY_LICENSES.txt`, `src/frontend/index.html`, `tests/unit`, `tests/e2e`.
2. **Version and guide:** `package.json` and `tinyjs.json` go to 1.1.0. `release/README.txt` adds viewing DXF and DWG drawings (pan, zoom, Fit `F`, sheet `B`, Layers `L`) and names `Prysmix-1.1.0-source.zip`. `docs/dev/README.md` is updated to match. Write scope: `package.json`, `package-lock.json`, `tinyjs.json`, `release/README.txt`, `docs/dev`. Runs after 1.
3. **Build and check:** the human builds with `npm run package` (Windows zip and source zip) with one click, and runs the Testing section's manual release check on Windows, including a DXF and a DWG. Linux waits for a Linux machine.

- **Prerequisites:** Code review: v1.1 and its fixes.
- **Done when:** the About box and the licences list every shipped library at version 1.1.0, the README names the source zip and the built executable names with no placeholders, all five checks pass, and the human's manual check passes.
