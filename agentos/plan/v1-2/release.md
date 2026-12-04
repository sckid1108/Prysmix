---
type: Plan Step
title: Release 1.2.0
status: draft
delivers:
- spec/requirements/packaging
- spec/libraries
- spec/testing
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-03T16:56:23Z'
verified:
- by: human:owner
  at: '2026-12-03T16:59:31Z'
---

# Release 1.2.0

Shipping v1.2 the way 1.1.0 shipped, as small tasks:

1. **Licences and About:** each library v1.2 ships goes into `release/THIRD_PARTY_LICENSES.txt` with its version, copyright and full licence text, and into the About box. That's at least `occt-import-js` and OpenCascade (LGPL-2.1), the splat library, and the Draco, meshopt and Basis/KTX2 decoders. For each GPL or LGPL library, the file also says where its source code for that exact version can be downloaded. Write scope: `release/THIRD_PARTY_LICENSES.txt`, `src/frontend/index.html`, `tests/unit`, `tests/e2e`.
2. **Version and guide:** `package.json`, `package-lock.json` and `tinyjs.json` go to 1.2.0. `release/README.txt` adds 3D models and CAD (orbit, pan, zoom, `F`), the Keys and Make Default items, and `Prysmix-1.2.0-source.zip`. `docs/dev/README.md` is updated to match. Write scope: `package.json`, `package-lock.json`, `tinyjs.json`, `release/README.txt`, `docs/dev`. Runs after 1.
3. **Build and check:** the human builds with `npm run package` with one click, checks the zip is at most 50 MB, and runs the manual release check on Windows, including a mesh, a splat, a STEP part and the new Help items.

- **Prerequisites:** Code review: v1.2 and its fixes.
- **Done when:** the About box and the licences list every shipped library at 1.2.0, the README has no placeholders and names the right files, all five checks pass, and the human's manual check passes.
