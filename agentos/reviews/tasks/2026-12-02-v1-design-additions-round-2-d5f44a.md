---
type: Review
title: Review of v1 design additions, round 2
description: Changes requested, with 2 findings. Sent back to the agent.
generated:
  by: agent:claude_cli
  at: '2026-12-02T20:35:24.447Z'
---

# Review of v1 design additions, round 2

**Changes requested** by claude_cli. Sent back to the agent.

### design/viewer.css:130

Earlier finding not fixed: the dimmed chevrons still look like enabled ones. `.chev:disabled` only restates what `.glass` already gives (the same `--panel` background and `--line` border) and keeps the `--shadow`, so the only difference is the icon going from --ink to --muted. In single-file-640x480.png the two chevrons are indistinguishable from the enabled chevrons in error-long-640x480.png and snip-copied-640x480.png, so the page doesn't show the 'chevrons show dimmed' state that criterion 1 and spec/requirements/opening-files ask for.

**Fix:** Make the disabled state visibly flatter using existing tokens: for example `.chev:disabled { color: var(--muted); background: var(--clear); box-shadow: none; backdrop-filter: none; }`, keeping the `--line` border. With a clear background the icon sits on the canvas, so change the README contrast row to 'Dimmed chevrons (#4d5e63) on Canvas (#f0f3f4), 6.08:1' (still above the 3:1 target), or give the ratio for whichever background you choose. Retake single-file-640x480.png and single-file-1024x768.png.

### design/README.md:38

Earlier finding only partly fixed: the Design tokens table gained rows for the five new tokens, but the 'Used for' cells of the existing tokens the new rules use were not extended, so the table no longer matches viewer.css. Missing uses include: `--panel`, `--line` and `--muted` on `.chev:disabled`; `--ink` on `.selection` and `.hint`; `--on-accent` on `.selection`; `--mono` on `.hud output`; `--edge` on `audio`, `.hint` and `--media-footer`; `--control` on `--media-footer`; `--type-small` on the long-error `header`; `--measure-100pct` on `audio` and `video`; `--measure-12px` on `.hud output`; `--measure-1px` on `.chev:disabled` and `.selection`; `--measure-2px` on `.selection`; `--measure-8px` and `--measure-16px` on `.hint`. The contrast row 'Zoom readout and Snip hint' also leaves out the 'Copied' note, and the closing prose paragraph (line 127) still repeats the dimmed-chevron ratio the table now holds.

**Fix:** Append the new selectors to the 'Used for' cell of each existing token listed above, and give the five new token rows selectors in the same style as the rest of the table (`.print` for --zoom-scale, `.selection` for --selection-size, --shade-spread and --snip-shade, `video` for --media-footer). Rename the contrast row to 'Zoom readout, Snip hint and Copied note (#202c30)'. Remove the sentence 'The dimmed arrows use the secondary ink on glass (5.69:1 minimum).' from the closing paragraph.
