---
type: Plan Step
title: Steady the UI suite in the check
status: draft
delivers:
- spec/testing
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T19:14:39Z'
verified:
- by: human:owner
  at: '2026-12-04T17:54:38Z'
- by: human:owner
  at: '2026-12-04T18:37:44Z'
- by: human:owner
  at: '2026-12-04T19:14:43Z'
---

# Steady the UI suite in the check

The project's check began running `npm run test:e2e` on 2026-12-04, and its first runs failed on `master` too.

- **Port:** `playwright.config.ts` always used port 5173 and reused any server already there, so the check could test another checkout's dev server and fail when it stopped. Each checkout gets its own port, derived from its folder path and overridable by an environment variable. Never reuse an existing server (`reuseExistingServer: false`), and keep `--strictPort` so a taken port fails at once and loudly.
- **Memory tests:** every memory test in `tests/e2e` (the 100-file mixed-format test plus every viewer's memory test, including v1/v1.1 viewers as well as table, text, Markdown, HTML, ImageMagick, PDF, 3D, 3D CAD and splats) uses one shared helper. It collects garbage twice before reading the heap, and allows growth of 20% or 1 MB, whichever is larger, as the Testing section's Memory rule says. The threshold logic is covered by an automated unit test verifying both passing growth and failure above `max(20%, 1 MB)`. Graphics-card and worker checks stay as they are. If the table test still grows by more than 1 MB, that's a real leak, and the table viewer is fixed.
- **Load:** with 16 browsers at once against one dev server, and 3D drawn in software, pages stayed "loading" until their timeouts, on `master` too (2026-12-04). The number of Playwright workers is capped by a named, commented constant, overridable by an environment variable, at what keeps the whole suite steady on the check's machine. Fewer can be used for the 3D project if the installed Playwright supports it. Loads in tests wait with named, commented timeouts rather than default short ones, as the Testing section's Commands say.
- **Prerequisites:** none.
- **Write scope:** `playwright.config.ts`, `tests/e2e`, `tests/unit`, `src/frontend/viewers/table.ts`.
- **Done when:** the unit test proves the shared heap-growth helper fails when growth exceeds `max(20%, 1 MB)`, and the whole check (ending with `npm run test:e2e`) passes on the task's commit.
