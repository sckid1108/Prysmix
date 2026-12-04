---
type: Plan Step
title: Release 1.3.0
status: draft
delivers:
- spec/requirements/packaging
- spec/libraries
- spec/testing
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T02:55:14Z'
verified:
- by: human:owner
  at: '2026-12-04T00:56:24Z'
- by: human:owner
  at: '2026-12-04T02:55:30Z'
---

# Release 1.3.0

Shipping v1.3 the way 1.2.0 shipped, as small tasks:

1. **Licences check:** each v1.3 library was credited by the task that added it (see the v1.3 part). This task confirms that the built bundle's third-party code all appears in `release/THIRD_PARTY_LICENSES.txt` and the About box at its pinned version, with a source link for any GPL or LGPL item, and that `spec/libraries` lists the same versions. It fixes any gap. Write scope: `release/THIRD_PARTY_LICENSES.txt`, `src/frontend/index.html`, `tests/unit`, `tests/e2e/shell.spec.ts`, `tests/e2e/shell.spec.ts-snapshots`.
2. **Version and guide:** 1.3.0 in `package.json`, `package-lock.json`, `tinyjs.json`, the About box and its baseline. `release/README.txt` adds documents (PDF, Markdown, safe HTML, text and code, tables; selecting and copying text) and the 3D view controls with their keys, and names `Prysmix-1.3.0-source.zip`. `docs/dev/README.md` is updated to match. Write scope: `package.json`, `package-lock.json`, `tinyjs.json`, `src/frontend/index.html`, `release/README.txt`, `docs/dev`, `tests/unit/package.test.ts`, `tests/e2e/shell.spec.ts`, `tests/e2e/shell.spec.ts-snapshots`. Runs after 1.
3. **Build and check:** the human builds with `npm run package` with one click. The zip stays at most 50 MB. They run the manual release check on Windows, including a PDF, a Markdown file, an HTML page, a code file, a `.ts` video and a `.ts` script, a CSV, and the 3D controls.

- **Prerequisites:** Code review: v1.3 and its fixes.
- **Done when:** the About box and the licences list every shipped library at 1.3.0, the README has no placeholders and names the right files, all five checks pass, and the human's manual check passes.
