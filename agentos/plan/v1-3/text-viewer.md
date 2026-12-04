---
type: Plan Step
title: Text and code viewer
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

# Text and code viewer

The `text` viewer:

- A fixed-width font, with long lines wrapped, using the shared text decoding.
- highlight.js (pinned, with only the needed languages bundled) for the data and code types, including Verilog and VHDL. JSON is laid out neatly.
- Text can be selected, and `PageUp` / `PageDown` scroll.
- Snip is disabled with its tooltip, and the 50 MB limit applies.
- The DOM is built without innerHTML. Highlighted markup comes from highlight.js's escaped output only.

- **Prerequisites:** Document formats and routing.
- **Write scope:** `src/frontend/viewers`, `src/frontend/documents`, `src/shared/formats.ts`, `tinyjs.json`, `package.json`, `package-lock.json`, `tests/e2e`, `tests/unit`, `tests/fixtures/documents`, `tests/fixtures/README.md`.
- **Done when:**
  - UI tests show a text file, a log, a JSON file and several code files (including `.ts` as TypeScript, `.v` and `.vhd`) highlighted.
  - A binary file gets the damaged card, and an over-limit file the too-large card.
  - The memory test covers text.
  - The five checks pass.
