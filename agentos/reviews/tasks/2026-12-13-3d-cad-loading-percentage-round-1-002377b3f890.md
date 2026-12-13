---
type: Review
title: Review of 3D CAD loading percentage, round 1
description: Changes requested, with 1 finding. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-13T22:04:14.886Z'
---

# Review of 3D CAD loading percentage, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### tests/unit/cad3d.test.ts:342

The test comments 'Each whole percent once, as it changes', but with a 4 MB file (rising 2.25% per 250 ms tick) over 1000-2000 ms, every one of the 5 ticks lands on a distinct whole percent ([9, 11, 13, 15, 18]). Deleting the `if (percent === last) return;` deduplication guard in `startEstimate` (src/frontend/three/cad3d.ts:175) would still pass this test and the entire suite.

**Fix:** Exercise consecutive 250 ms ticks that produce the same whole percent and assert `progress` is only called when the whole percent changes—for example, advance the 4 MB load to 10_000 ms (90%), clear `progress`, advance 1_250 ms across four 90% ticks to 11_250 ms (91%), and assert `progress.mock.calls` is `[[91]]` (or use a 20 MB buffer where ticks from 1000 ms to 2000 ms yield `[1, 2, 3]` across five ticks).

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
