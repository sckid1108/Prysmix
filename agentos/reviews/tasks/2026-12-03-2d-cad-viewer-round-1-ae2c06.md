---
type: Review
title: Review of 2D CAD viewer, round 1
description: Changes requested, with 2 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T07:24:13.579Z'
---

# Review of 2D CAD viewer, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### src/frontend/viewers/cad2d.css:22

While Snip is active (#viewport.snipping), src/frontend/snip.css only hides direct children of #viewport (.snipping > :is(.hud, .chev)). Because .cad-readout and .cad-tools (the CAD toolbar and Layers drawer) are mounted inside #stage > .viewer.cad2d, they stay visible during Snip, collide with the top-centred .snip-hint at narrow window widths (down to 640px), and appear lit up inside a dragged selection even though snapshot() excludes them.

**Fix:** Add `#viewport.snipping :is(.cad-readout, .cad-tools) { visibility: hidden; }` in src/frontend/viewers/cad2d.css so the CAD readout, toolbar and Layers drawer step aside while snipping without shifting .cad-viewport's layout, and assert they are hidden while snipping in tests/e2e/cad2d.spec.ts.

### src/frontend/viewers/cad2d.ts:169

load() adds the `cad2d` class (which paints a `#ffffff` sheet background) and appends `area` before awaiting `deps.readBytes` and `deps.loadDrawing`. While LibreDWG loads or when a file is missing/damaged, the viewport flashes stark white behind the loading pill before either rendering or reverting to `--canvas` on the error card.

**Fix:** Move `host.classList.add('cad2d')` and `host.append(area)` to after `deps.loadDrawing` resolves and `signal.throwIfAborted()` passes (just before `size = areaSize()`), so the viewport keeps the default canvas background until the drawing is ready to draw.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
