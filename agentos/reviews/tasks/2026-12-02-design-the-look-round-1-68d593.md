---
type: Review
title: Review of Design the look, round 1
description: Changes requested, with 9 findings. Sent back to the agent.
generated:
  by: agent:claude_cli
  at: '2026-12-02T18:40:29.535Z'
---

# Review of Design the look, round 1

**Changes requested** by claude_cli. Sent back to the agent.

### design/about.html:9

Criterion 8 is not met: the credits list names tinyjs, txiki.js, WebView2 and WebKitGTK. Three.js, ImageMagick (magick-wasm), occt-import-js and LibreDWG are missing, and three entries that were not asked for are present.

**Fix:** Make the credits line name exactly tinyjs, Three.js, ImageMagick (magick-wasm), occt-import-js and LibreDWG, each with its licence as listed in the spec's Supported libraries section. Remove txiki.js, WebView2 and WebKitGTK.

### design/about.html:6

Criterion 1 asks for the About modal over the file-open state, but the page renders the splash underneath, with Edit disabled, no chevrons and a 'Prysmix' title. Closing the dialog also redirects to splash.html.

**Fix:** Use the file-open markup under the dialog: the placeholder print, the chevrons, Edit enabled and the title 'Prysmix — Orbit Study.png'. On close, return to file-open.html.

### design/open.html:None

Criterion 1 names the page file-open.html, but it was delivered as open.html.

**Fix:** Rename design/open.html to design/file-open.html and update every link to it in the menus, the chevrons and the README.

### design/screenshots:None

The 'How to check' step was not done: design/screenshots/ does not exist, and the worker's summary says browser rendering is pending. Criterion 6 (no overlap or clipping at 1024 x 768 and 640 x 480) is therefore unverified. There is also no test receipt, because the project has no test commands set.

**Fix:** Open each of the five pages at 1024 x 768 and at 640 x 480, fix any overlap or clipping, save the ten screenshots in design/screenshots/ and list them in the summary.

### design/viewer.css:19

Criterion 3 is not met: many values are hard-coded instead of being tokens. Examples are the colours #191d24, #333842, #38414d, #c4cad6, #e8d8b5, #223d44, #e0a165, #102123, #080b10b8 and #0005; the Consolas font stacks; the 12/13/14/24 px font sizes; the 4/8/12/99 px radii; the box-shadow; and most paddings, gaps, heights and widths (lines 19-54). The --unit token is defined but never used.

**Fix:** Declare a custom property in :root for every colour, font, font size, radius, blur, shadow and spacing value, and reference only var(--…) in the rules. Derive spacing from --unit, or remove that token.

### design/README.md:None

Criterion 7 is not met: the README lists no foreground/background pairs or contrast ratios.

**Fix:** Add a table of every text and icon colour against its panel background with the computed ratio, each at least 4.5:1. Cover ink and muted on panel, accent on panel, ink on the hover background, the dark text on the accent button, and the title-bar and menu text.

### design/README.md:3

Criterion 9 is not met: the README does not list the design tokens by name and value or say what each state shows, and it links to open.html.

**Fix:** Add a list of the pages (with file-open.html), a table of every token in viewer.css with its value and purpose, and a short description of what each of the five states shows.

### design/about.html:9

A second .grip span sits inside the dialog. Because .glass applies backdrop-filter, its position:fixed resolves to the dialog, so a sizing grip is drawn in the About box's corner. The real window grip sits under the modal backdrop, so its resize cursor does not show on hover (criterion 5).

**Fix:** Remove the grip span from inside the dialog. Make the window grip stay visible with its nwse-resize cursor while the modal is open, for example by overlaying a non-top-layer modal instead of using showModal()'s backdrop, or by placing the grip above it.

### design/splash.html:4

The mock File/Help menu goes beyond the task with inline onclick JavaScript ('Clear Recent' removes a DOM node), and the same menu markup is duplicated across all five pages.

**Fix:** Keep the menu bar as static schematic markup with no inline scripts. Drop the Clear Recent behaviour, or show it as a plain static item.
