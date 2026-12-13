---
type: Plan Step
title: PDF viewer
status: draft
delivers:
- spec/requirements/documents
- spec/libraries
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-13T20:36:21Z'
verified:
- by: human:owner
  at: '2026-12-04T00:56:24Z'
- by: human:owner
  at: '2026-12-13T20:44:21Z'
---

# PDF viewer

The `pdf` viewer with pdfjs-dist, pinned. Its worker, standard fonts and character maps are bundled through Vite, and never fetched.

- Pages scroll, and the view opens fitted to the page width.
- The toolbar: page counter, zoom in and out, and Fit. `Ctrl` + wheel zooms.
- `PageUp`, `PageDown`, `Home` and `End` move between pages.
- The text layer, for selection and `Ctrl+C`.
- Annotations and forms shown read-only. Web links open in the default browser on click.
- The password card, the size limit (200 MB here; Faster file reads, in Maintenance, raised it to 1 GB once PDFs were read in pieces), Snip on pages, and `destroy` on dispose.

This can be cut as two tasks: setup and rendering first, then the toolbar, keys and tests.

- **Prerequisites:** Document formats and routing.
- **Write scope:** `src/frontend/viewers`, `src/frontend/documents`, `src/shared/formats.ts`, `tinyjs.json`, `package.json`, `package-lock.json`, `vite.config.ts`, `src/frontend/help`, `tests/e2e`, `tests/unit`, `tests/fixtures/documents`, `tests/fixtures/README.md`.
- **Done when:**
  - UI tests show each PDF fixture with its pages, zoom and keys working, text selectable, the password and damaged cards, Snip on a page, zero off-origin requests, and the toolbar at 640 × 480.
  - Unit tests prove disposal.
  - The memory test covers PDF.
  - The five checks pass.
