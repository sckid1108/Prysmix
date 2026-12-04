---
type: Plan Step
title: Document formats and routing
status: draft
delivers:
- spec/requirements/documents
- spec/requirements/opening-files
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T00:55:50Z'
verified:
- by: human:owner
  at: '2026-12-04T00:56:24Z'
---

# Document formats and routing

Adds every v1.3 document format to `src/shared/formats.ts` (PDF, Markdown, HTML, text, data, code, tables) with the `.ts` check: transport stream → video, text → TypeScript. It sets `CURRENT_RELEASE` to `'v1.3'`. Each document kind shows "coming soon", and stays out of `tinyjs.json`'s `fileExtensions`, until its viewer task makes it reachable. It also adds the shared text decoding (UTF-8, UTF-16 with BOM, binary → damaged) that the text, Markdown, HTML and table viewers use.

- **Prerequisites:** v1.3 design additions.
- **Write scope:** `src/shared`, `src/frontend/viewers/registry.ts`, `tests/unit`, `tests/viewers`.
- **Done when:** unit tests cover every new extension, the `.ts` check and the text decoding, the parity test passes, and the five checks pass.
