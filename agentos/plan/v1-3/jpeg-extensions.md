---
type: Plan Step
title: More JPEG extensions
status: draft
delivers:
- spec/requirements/images
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T01:16:43Z'
verified:
- by: human:owner
  at: '2026-12-04T01:20:11Z'
---

# More JPEG extensions

`.jfif`, `.jpe`, `.pjpeg` and `.pjp` join the WebView image formats in `src/shared/formats.ts`, and Open with's `fileExtensions` in `tinyjs.json`. They open exactly like `.jpg`.

- **Prerequisites:** Document formats and routing (both change `formats.ts`).
- **Write scope:** `src/shared/formats.ts`, `tinyjs.json`, `tests/unit`, `tests/e2e/image.spec.ts`, `tests/fixtures/images`, `tests/fixtures/README.md`.
- **Done when:** a unit test maps each new extension to the image viewer, a UI test opens a `.jfif` fixture (a small JPEG made for the project and saved as `.jfif`), the parity test passes, and the five checks pass.
