---
type: Review
title: 'Review of PDF viewer: pdf.js setup and pages, round 1'
description: Changes requested, with 5 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-04T03:17:24.280Z'
---

# Review of PDF viewer: pdf.js setup and pages, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### src/frontend/viewers/pdf.ts:297

On initial load, `scale` starts at `1`, `area` is appended at `scrollTop = 0`, and `fit()` calls `setScale(fitted, true)`. Because `setScale` preserves the vertical viewport midpoint (`area.scrollTop = middle * ratio - area.clientHeight / 2`, line 223), opening any PDF whose fitted width scale exceeds `1` (such as an A4 page at 1024x768, a Letter page on wider windows, or even the `1024x600` unit test in `tests/unit/pdf.test.ts`, which lands at `scrollTop ≈ 61.8`) scrolls partway down page 1 instead of opening at the top.

**Fix:** Initialize the fitted scale on load without applying the zoom-midpoint scroll offset (e.g., pass a flag to `setScale` or compute the initial `scale = fitWidthScale(firstSize.width, area.clientWidth)` before sizing slots and keep `area.scrollTop = 0`), and assert `column()?.scrollTop === 0` in the load unit test.

### src/frontend/viewers/pdf.ts:333

`snapshot()` draws every rendered `slot.canvas` at its unclipped `getBoundingClientRect()` without clipping `ctx` to `area`'s scroll viewport. Because `.pdf-pages` has `overflow: auto` and `inset: var(--media-footer)`, scrolled or zoomed pages extend outside `area`'s bounds, so a Snip rectangle overlapping the margin around `.pdf-pages` copies hidden, scrolled-off page pixels instead of the backdrop.

**Fix:** Before the `for (const slot of slots)` loop in `snapshot()`, save and clip `ctx` to `area`'s visible inner box (`const view = area.getBoundingClientRect(); ctx.rect((view.left + area.clientLeft - rect.x) * ratio, (view.top + area.clientTop - rect.y) * ratio, area.clientWidth * ratio, area.clientHeight * ratio); ctx.clip();`) and restore afterward. Add a unit test covering `snapshot()`.

### src/frontend/viewers/pdf.ts:327

`snapshot()` fills the backdrop using `win.getComputedStyle(area).backgroundColor`, which resolves to `rgba(0, 0, 0, 0)` (transparent) because neither `.pdf-pages` nor `.viewer.pdf` sets a background color (`styles.css` sets `background: var(--canvas)` on `body`). Any snip covering the margins or gaps between pages therefore contains transparent pixels rather than the canvas backdrop.

**Fix:** Read the backdrop color from `win.getComputedStyle(doc.body).backgroundColor` (or set `background: var(--canvas)` on `.viewer.pdf` / `.pdf-pages`).

### src/frontend/viewers/pdf.css:15

`.pdf-page` combines `border: var(--measure-1px) solid var(--line)` with `box-sizing: content-box`, adding 2 px outside the `width * scale` set by `size()`. Since `fitWidthScale()` only subtracts `.pdf-pages`'s horizontal padding (`2 * PAGE_MARGIN`, 40 px), a page fitted to width overflows `.pdf-pages` by 2 px and triggers a horizontal scrollbar.

**Fix:** Replace `border: var(--measure-1px) solid var(--line)` on `.pdf-page` with `outline: var(--measure-1px) solid var(--line)` (or `box-shadow: 0 0 0 var(--measure-1px) var(--line)`), so the 1 px frame does not add to layout width, or subtract the 2 px border in `fitWidthScale()`.

### src/frontend/viewers/pdf.css:22

`.pdf-page .textLayer` does not set `user-select: text`, so it inherits `user-select: none` from `body` in `src/frontend/styles.css`. Because only `:is(span, br)` sets `user-select: text`, starting a drag selection in whitespace between words or lines starts on an unselectable element and prevents drag selection in Chromium/WebView2.

**Fix:** Add `user-select: text;` to `.pdf-page .textLayer` (`.endOfContent` already overrides it with `user-select: none`).

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
