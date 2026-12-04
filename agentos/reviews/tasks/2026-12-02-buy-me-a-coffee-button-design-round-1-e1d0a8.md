---
type: Review
title: 'Review of Buy Me a Coffee button: design, round 1'
description: Passed, with 3 findings.
generated:
  by: agent:claude_cli
  at: '2026-12-02T22:28:56.145Z'
---

# Review of Buy Me a Coffee button: design, round 1

**Passed** by claude_cli.

### design/viewer.css:112

Not blocking. `.actions a{background:var(--accent);color:var(--on-accent)}` is now dead: both remaining anchors in `.actions` (`.coffee` and `.close`) override it. The new `.actions .coffee` rule on line 114 also uses a literal `transparent` where the rest of the sheet uses `var(--clear)`.

**Fix:** Drop the accent background and colour from `.actions a`, which makes the `background` override on `.coffee` unnecessary, or at least use `var(--clear)` in `.actions .coffee`.

### design/README.md:92

Not blocking. The design tokens table is slightly stale after the CSS change: `--measure-74px` lists `.actions img` but the selector is now `.actions > img`, and `--accent` / `--on-accent` (lines 43 and 58) still list `.actions a`, which no longer paints anything visible.

**Fix:** Update the 'Used for' cells to match the selectors in viewer.css.

### design/screenshots/about-640x480.png:None

Not blocking. At 640 x 480 the About dialog shows a vertical scrollbar, although the QR code, button and Close are all fully visible and nothing is clipped. The action row's height is still set by the 74px QR code, not the 60px button, so this change does not appear to cause it. There is no test receipt (the project has no test commands), so this review rests on the diff and the two retaken screenshots.

**Fix:** No change needed for this task. If the scrollbar is unwanted, trim the dialog's vertical padding or margins at small heights in a follow-up.
