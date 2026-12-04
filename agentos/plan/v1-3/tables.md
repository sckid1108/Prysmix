---
type: Plan Step
title: Table viewer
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

# Table viewer

The `table` viewer for `.csv` and `.tsv`:

- Papa Parse, pinned, for the parsing. The first row is the header.
- Rows are virtualised, so only the visible rows are in the DOM, and it stays smooth to about 100,000 rows.
- Cell text can be selected, and `PageUp` / `PageDown` scroll.
- Snip is disabled with its tooltip, and the 50 MB limit applies.

- **Prerequisites:** Text and code viewer (both add formats and packages, so they run one after the other).
- **Write scope:** `src/frontend/viewers`, `src/frontend/documents`, `src/shared/formats.ts`, `tinyjs.json`, `package.json`, `package-lock.json`, `tests/e2e`, `tests/unit`, `tests/fixtures/documents`, `tests/fixtures/README.md`.
- **Done when:**
  - Unit tests cover the parsing edge cases.
  - UI tests show a CSV and a TSV, and a 100,000-row file scrolling with only visible rows drawn.
  - The memory test covers tables.
  - The five checks pass.
