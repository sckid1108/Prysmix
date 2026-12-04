---
type: Plan Step
title: Markdown and safe HTML
status: draft
delivers:
- spec/requirements/documents
- spec/libraries
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T00:55:50Z'
verified:
- by: human:owner
  at: '2026-12-04T00:56:24Z'
---

# Markdown and safe HTML

The `markdown` and `html` viewers, sharing one cleaner and one in-folder picture and style loader:

- **Markdown** rendered with marked, then cleaned with DOMPurify, both pinned. Pictures load through `siblings.ts`; web pictures get a placeholder.
- **HTML** in a sandboxed frame with no scripts and a content security policy that allows no network. Its pictures and style sheets come from its own folder as in-memory copies, and everything else is skipped.
- **Links:** web links open in the default browser on click, and other links do nothing.
- Snip is disabled with its tooltip, and the 50 MB limit applies.

This can be cut as two tasks: Markdown and the shared loader first, then HTML.

- **Prerequisites:** Table viewer (formats and packages one after the other), and PDF viewer.
- **Write scope:** `src/frontend/viewers`, `src/frontend/documents`, `src/shared/formats.ts`, `tinyjs.json`, `package.json`, `package-lock.json`, `tests/e2e`, `tests/unit`, `tests/fixtures/documents`, `tests/fixtures/README.md`.
- **Done when:**
  - Unit tests cover the cleaning.
  - UI tests show each fixture rendered, an HTML fixture whose script would change the page shown unchanged, refused web and out-of-folder references bound to rendered elements with zero off-origin requests, and link clicks going to the OS open call.
  - The memory test covers both.
  - The five checks pass.
