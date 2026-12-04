---
type: Review
title: Review of Audio and video viewer, round 1
description: Changes requested, with 5 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-02T22:53:52.587Z'
---

# Review of Audio and video viewer, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### src/frontend/viewers/media.css:2

.viewer.media-video uses display: grid without a definite grid-template-rows, so its implicit auto row track expands to the video's intrinsic/transferred aspect-ratio height when a video is taller than the viewport (for example, portrait 1080x1920 video or 1080p video in a shorter window). Because .media-video video resolves height: calc(100% - var(--media-footer)) against that oversized row track, the video overflows past the HUD and clips both the picture and the native controls off-screen; media.spec.ts missed this only because sample.mp4 is 192x144.

**Fix:** Give .viewer.media-video a definite row size (grid-template-rows: var(--measure-100pct);) or drop display: grid; place-items: start center; and set display: block; on .media-video video so height: calc(var(--measure-100pct) - var(--media-footer)) always resolves against the viewer's inset: 0 viewport height. Add a test covering a video taller than the viewport.

### src/frontend/viewers/media.ts:66

In play(), the pointerdown/keydown onGesture listeners are attached before awaiting the muted el.play() retry while waitingToStart is still false. If a user gesture arrives before that second play() settles, onGesture removes the gesture listeners and skips calling media.play() because waitingToStart is false, and the subsequent rejection sets waitingToStart = true with no gesture listeners left, leaving playback paused.

**Fix:** Set waitingToStart = true before awaiting the muted el.play() retry, and after the await only clear waitingToStart = false if el === media and the muted play() succeeded (do not overwrite waitingToStart back to true if onGesture already ran).

### tests/e2e/media.spec.ts:25

The assertion expect(asked).toEqual([`file:///${path.replace(/\\/g, '/')}`]) fails on POSIX paths (producing four slashes file:////...) and in any checkout path containing spaces or URL-encoded characters such as # or %, because the viewer encodes URLs with fileUrl().

**Fix:** Import fileUrl from ../../src/shared/paths and assert expect(asked).toEqual([fileUrl(path)]).

### src/frontend/viewers/media.ts:44

onGesture listens on window in the capture phase without checking host.closest('[inert]'). If the About dialog is opened from the native menu while waiting for a gesture, pressing Escape or clicking Close in the About dialog consumes the gesture listener and unmutes or starts playback behind the inert viewport.

**Fix:** Add if (host.closest('[inert]')) return; at the start of onGesture before calling stopWaitingForGesture(), matching onKey.

### REVIEW.md:None

There is no daemon test receipt for commit 132716f80097 (the project has no test or type-check commands configured), so typecheck, lint, unit tests, build, and Playwright e2e results are unverified by a receipt, and the worker's unverified summary was truncated before reporting build and test:e2e outcomes.

**Fix:** Per the task instructions, do not resubmit solely for a missing receipt; after fixing the code and test findings above, include the full unclipped outcomes of all requested commands in the submission, and configure project test/type-check commands in the harness so future merges produce a receipt.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
