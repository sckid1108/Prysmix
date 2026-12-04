---
type: Review
title: Review of Snip, round 1
description: Changes requested, with 3 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T02:25:12.321Z'
---

# Review of Snip, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### src/frontend/app.ts:78

The task requires verifying tinyjs v0.78.0's clipboard.write image support against its docs and source at github.com/tarwin/tinyjsapp before building the overlay, reporting what was found and where in the summary, and stopping to notify the Coordinator with tell_agent if it does not accept images. This call assumes tiny().clipboard.write({ image: png }) accepts raw base64 PNG data (relying on the pre-existing bridge.ts type), and the submission summary omits any verification or citation from github.com/tarwin/tinyjsapp. Because Playwright mocks window.tiny.clipboard.write, an unsupported or differently shaped call would fail at runtime in tinyjs.

**Fix:** Verify clipboard.write in tinyjs v0.78.0's docs and source at github.com/tarwin/tinyjsapp and state what you found and where in your summary. If it accepts PNG images, match the exact payload format it expects in src/frontend/app.ts and src/frontend/snip.ts; if it does not, stop and inform the Coordinator with tell_agent before working around it.

### src/frontend/snip.ts:67

On a right-click (e.button === 2), pointerdown fires before contextmenu and immediately calls this.cancel(), removing overlay from the DOM. Because overlay is already detached when contextmenu is dispatched, the overlay's contextmenu listener (lines 95-98) never runs and e.preventDefault() is never called, allowing the WebView's native context menu to open over the viewer. In addition, right-clicking while already dragging with the left button (chorded buttons) fires pointermove with (e.buttons & 2) !== 0 rather than pointerdown under the Pointer Events spec, so releasing the left button first still copies instead of cancelling.

**Fix:** Cancel in pointermove as well when (e.buttons & 2) !== 0, and suppress the ensuing contextmenu event after a right-click cancel (for example, by attaching a capture-phase contextmenu listener on doc.defaultView with { capture: true, once: true } that calls e.preventDefault()—cleaned up on the next pointerdown if no contextmenu fires—or by cancelling button 2 on contextmenu). Update tests/e2e/snip.spec.ts to verify that contextmenu is defaultPrevented on right-click cancel.

### src/frontend/snip.ts:41

The getter active() on Snip is unused dead code: nothing in src/ or tests/ reads snip.active, and Snip checks this.overlay directly.

**Fix:** Remove the unused active getter from src/frontend/snip.ts.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
