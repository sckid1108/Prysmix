---
type: Review
title: Review of ImageMagick images, round 1
description: Changes requested, with 1 finding. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T01:32:40.222Z'
---

# Review of ImageMagick images, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### tests/e2e/magick.spec.ts:140

Acceptance criterion 7 requires Playwright tests to show the damaged card for the damaged fixture (`tests/fixtures/edge/damaged.png`), a truncated PNG that also exercises the WebView-to-ImageMagick fallback failing (criterion 4). Currently `tests/e2e/magick.spec.ts` only tests ad-hoc plain-text `damaged.tif` and 0x07-filled `damaged.cr2` files plus a succeeding fallback (`really-a-qoi.png`), and `tests/e2e/image.spec.ts` neither tests `edge/damaged.png` nor serves real bytes for `readFileBytes`, so the damaged fixture and the failing fallback path through ImageMagick are untested.

**Fix:** Add a Playwright test in `tests/e2e/magick.spec.ts` that opens `fixture('edge/damaged.png')` via `open(page, [path])`, checks that the WebView tried `fileUrl(path)` (`asked` equals `[fileUrl(path)]`) and fell back to ImageMagick (`readTinyCalls(page).backend` contains `readFileBytes ${path}`), and asserts that `card(page)` has text `DAMAGED` with `picture(page)` and `readout(page)` counts of 0.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
