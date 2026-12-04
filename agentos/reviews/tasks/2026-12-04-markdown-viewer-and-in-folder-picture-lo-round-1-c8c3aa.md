---
type: Review
title: Review of Markdown viewer and in-folder picture loader, round 1
description: Changes requested, with 2 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-04T04:23:49.832Z'
---

# Review of Markdown viewer and in-folder picture loader, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### src/frontend/documents/clean.ts:9

DOMPurify's `html` profile allows `<map>`, `<area href="...">`, and `usemap` by default, and none of them are in `FORBIDDEN_TAGS` or `FORBIDDEN_ATTRIBUTES`. Because `bindLinks` (`src/frontend/documents/markdown.ts:54`) and `onLink` (`src/frontend/viewers/markdown.ts:22`) only handle `<a>` elements, a Markdown document with `<img src="ok.svg" usemap="#m"><map name="m"><area shape="rect" coords="0,0,100,100" href="https://example.invalid/"></map>` (or a non-http/https `href`) keeps the `<area>` link intact, and clicking it bypasses `event.preventDefault()`, navigating the app's WebView directly instead of using the OS-open call or doing nothing.

**Fix:** Add `'area'` and `'map'` to `FORBIDDEN_TAGS` and `'usemap'` to `FORBIDDEN_ATTRIBUTES` in `src/frontend/documents/clean.ts`, and add a unit test in `tests/unit/markdown.test.ts` verifying that `<map>`, `<area href="...">`, and `usemap` are stripped.

### tests/e2e/markdown.spec.ts:332

`expect(sizes.scroll).toBeGreaterThanOrEqual(sizes.client)` is a tautology (`scrollWidth` is always `>= clientWidth` for any element), so the `'a wide table and a long unbroken line stay inside the sheet'` test never verifies the wide table. In `src/frontend/viewers/markdown.css:55`, `.markdown-view .paper table` keeps default `display: table`, which ignores `max-width: 100%` when 12 columns exceed the sheet width and overflows past `.paper`'s right border at 640x480.

**Fix:** Keep wide tables inside `.paper` in `src/frontend/viewers/markdown.css` (for example, add `display: block; overflow-x: auto;` to `.markdown-view .paper table`, or `overflow-x: auto;` on `.markdown-view .paper`), and replace `expect(sizes.scroll).toBeGreaterThanOrEqual(sizes.client)` in `tests/e2e/markdown.spec.ts` with a bounding-box check verifying that `table`'s rendered right edge does not exceed `.paper`'s right edge.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
