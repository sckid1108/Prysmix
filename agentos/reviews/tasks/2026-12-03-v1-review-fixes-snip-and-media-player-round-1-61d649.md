---
type: Review
title: 'Review of v1 review fixes: Snip and media player, round 1'
description: Changes requested, with 3 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T03:14:38.161Z'
---

# Review of v1 review fixes: Snip and media player, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### src/frontend/snip.ts:144

When the <video> element has focus (for example, after clicking or scrubbing the video to pick a frame) and Snip is started with 's', pressing Space still toggles playback via the browser's built-in <video controls> default action. media.ts returns early on host.closest('.snipping') without calling e.preventDefault(), and Snip's onKey only calls e.stopImmediatePropagation() (which stops JS listeners, not browser default actions) before returning on non-Escape keys.

**Fix:** Call e.preventDefault() in Snip's onKey for Space (or for any unmodified key while the overlay is up) so focused controls such as <video controls> cannot run their default action during Snip, and cover the focused-video case in tests/e2e/snip.spec.ts by focusing the player (await player(page).focus()) before pressing 's' and Space.

### src/frontend/snip.ts:167

In showNote(), this.viewport.append(el) runs before checking const win = doc.defaultView; if (!win) return;. If doc.defaultView is null, the 'Copied' element is left in the DOM without assigning this.note, so hideNote() can never remove it.

**Fix:** Check const win = doc.defaultView; if (!win) return; right after reading doc (before creating and appending el).

### src/frontend/snip.ts:82

In the pointermove handler, the current pointer coordinates are clamped to the fresh viewport bounds, but origin.x and origin.y are still only clamped to the bounds from pointerdown. If the viewport shrinks or shifts past origin mid-drag, rect extends outside the current viewport bounds.

**Fix:** Clamp origin.x and origin.y against the current bounds inside pointermove (e.g. const ox = clampX(origin.x, bounds); const oy = clampY(origin.y, bounds);) and compute rect from (x, y) and (ox, oy).

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
