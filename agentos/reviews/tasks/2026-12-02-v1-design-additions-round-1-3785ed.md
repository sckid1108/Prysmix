---
type: Review
title: Review of v1 design additions, round 1
description: Changes requested, with 7 findings. Sent back to the agent.
generated:
  by: agent:claude_cli
  at: '2026-12-02T20:34:03.505Z'
---

# Review of v1 design additions, round 1

**Changes requested** by claude_cli. Sent back to the agent.

### design/snip-selection.html:1

Four of the seven pages don't have the file names acceptance criterion 1 requires: snip-selection.html (should be snip.html), copied.html (snip-copied.html), only-file.html (single-file.html) and long-error.html (error-long.html). Their screenshots, the README links, the chevron hrefs and states.js all use the wrong names too.

**Fix:** Rename the pages to snip.html, snip-copied.html, single-file.html and error-long.html. Rename their screenshots to match (e.g. snip-640x480.png, snip-copied-1024x768.png). Update every reference: the README table links, the prev/next hrefs in each page, the location.assign targets in states.js, and the main class names and v1.css selectors if you rename those as well.

### design/snip-selection.html:8

The Snip page has no sizing grip: there is no <span class="grip"> element, and snip-selection-640x480.png confirms the corner is empty. Criterion 2 requires the grip on each page, and README line 13 says the grip is present in every state.

**Fix:** Add <span class="grip" aria-hidden="true"></span> before the script tag, as on the other pages. Make sure it stays visible above the dimming shade, then retake both Snip screenshots.

### design/v1.css:2

The new tokens (--zoom-scale, --selection-width, --selection-height, --snip-shade, --media-footer) are defined in a new v1.css. Criterion 2 says each page uses only tokens from design/viewer.css, and the task says to add tokens there only where needed. v1.css also uses raw values where tokens exist or are expected: `width: 100%` twice and `100%` inside the video calc (--measure-100pct exists), `100vmax` in the selection box-shadow, and a raw rgb() for the shade that repeats the --ink colour.

**Fix:** Move the :root block into design/viewer.css, so every token lives there. Replace the raw 100% values with var(--measure-100pct) and tokenise the 100vmax spread. Reuse existing tokens where they fit: one selection-size token instead of two identical 34% ones, and consider whether --scrim can serve as the shade. Keeping the new rules in v1.css is fine if you prefer, as long as it holds no token definitions or raw values.

### design/README.md:120

Criterion 3 requires the contrast table and the token table to be updated. Neither table changed: the diff only adds two prose paragraphs below them. The new tokens are missing from the Design tokens table, and existing rows' 'Used for' columns don't show the new uses (e.g. --muted, --panel and --line on .chev:disabled; --on-accent and --ink on .selection; --mono on .hud output; --edge and --control in the video footer).

**Fix:** Add a row to the Design tokens table for each new token (name, value, used for) and extend the 'Used for' cells of the existing tokens the new rules use. Add rows to the Contrast table for the new pairs with computed ratios: dimmed chevron (#4d5e63 on glass #ebebeb, 5.69:1, against the 3:1 target), the Snip hint and 'Copied' note text on glass, and the zoom readout on glass. Then cut the prose down to what the tables don't cover.

### design/v1.css:9

`header { overflow: hidden; white-space: nowrap; }` cuts the long window title off mid-word with no ellipsis: long-error-640x480.png shows the title ending in 'LayeredPrintProof.' at the window edge. Criterion 2 requires no clipping at 640 x 480.

**Fix:** Truncate the title the way a native title bar does: wrap the title text in an element with `min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap`, so it ends with an ellipsis inside the header padding. Retake the error screenshots.

### design/v1.css:15

The dimmed chevrons are hard to tell from enabled ones. `.chev:disabled` keeps the same panel background, border and shadow as an enabled chevron and only changes the icon from --ink to --muted. In only-file-640x480.png they look the same as the enabled chevrons in the other screenshots, so the page doesn't clearly show the 'chevrons show dimmed' state from spec/requirements/opening-files.

**Fix:** Make the disabled state visibly dimmer while keeping the icon at 3:1 or better against its background: for example drop the shadow (`box-shadow: none`) and use a flatter background, using existing tokens. Record the resulting ratio in the README contrast table and retake the screenshots.

### design/README.md:108

Criterion 5 asks for the screenshots to be listed in the worker's summary. The summary only says 'fourteen screenshots' and names none. Separately, the project has no test or type-check commands, so there's no receipt: the worker's claimed edge checks at both sizes are unverified beyond the committed screenshots.

**Fix:** In the resubmission summary, list all fourteen screenshot paths (seven pages at 640x480 and 1024x768, under the corrected names) so the human can open them directly.
