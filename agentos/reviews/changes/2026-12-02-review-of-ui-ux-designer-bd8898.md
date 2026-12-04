---
type: Agent review
title: Review of UI/UX Designer
description: 7 findings and 5 proposals.
generated:
  by: agent:claude_cli
  at: '2026-12-02T20:37:43.494210+00:00'
---

# Review of UI/UX Designer

Why: Reviews found design/viewer.css at fault in 3 of its last 3 tasks.

## What it found

- **Major.** It submits work without checking it against the acceptance criteria as written, so every task was sent back at least once (4 send-backs across 3 tasks, 7 review rounds). The first submission of 'Design the look' missed or broke criteria 1, 3, 5, 6, 7, 8 and 9.
  - Design the look: 9 findings in round 1. The credits named txiki.js, WebView2 and WebKitGTK instead of the five libraries criterion 8 lists.
  - Design the look: the About modal was laid over the splash, not the file-open state (criterion 1).
  - Design the look: the README had no contrast pairs (criterion 7) and no token list or state descriptions (criterion 9).
  - v1 design additions: 7 findings in round 1. snip-selection.html had no sizing grip, though criterion 2 requires one on each page.
- **Major.** It renames the files the task names exactly, and repeated the mistake after being corrected. Each rename then spreads to links, screenshots and the README, which makes the fix larger.
  - Design the look, round 1: file-open.html was delivered as open.html.
  - v1 design additions, round 1: four of seven pages were misnamed (snip-selection.html, copied.html, only-file.html, long-error.html), along with their screenshots, README links, chevron hrefs and states.js.
- **Major.** It submits before doing the task's own verification step, or without reporting it as asked. The project has no test commands, so the screenshots are the only evidence the reviewer and the human get.
  - Design the look, round 1: design/screenshots/ did not exist and the summary said browser rendering was pending, leaving criterion 6 unverified.
  - v1 design additions, round 1: the summary said only 'fourteen screenshots' and named none, against criterion 5.
  - v1 design additions, round 1: its own screenshots showed defects it did not catch: the title clipped mid-word in long-error-640x480.png, and the grip missing in snip-selection-640x480.png.
- **Major.** It doesn't fully resolve review findings on resubmission, which cost a third round on 'v1 design additions'.
  - v1 design additions, round 2: 'Earlier finding not fixed'. `.chev:disabled` only restated what `.glass` already gives, so the dimmed chevrons still looked enabled in single-file-640x480.png.
  - v1 design additions, round 2: 'Earlier finding only partly fixed'. Rows were added for the new tokens, but the 'Used for' cells of existing tokens were not extended, and the prose still repeated a ratio the table now holds.
- **Major.** It keeps breaking this project's token discipline in all three tasks: raw values in CSS, tokens defined outside design/viewer.css, and README token and contrast tables left out of step with the CSS.
  - Design the look, round 1: many hard-coded colours, fonts, sizes, radii and shadows in viewer.css (lines 19-54), and --unit defined but never used.
  - Light theme, round 1: the 'Used for' column was not updated for --blur, --shadow and --button-radius.
  - v1 design additions, round 1: new tokens were defined in a new v1.css with raw 100%, 100vmax and rgb() values, and neither README table was changed.
  - v1 design additions, round 2: the 'Used for' cells were still incomplete.
- **Minor.** It adds things the task didn't ask for, which then have to be removed.
  - Design the look, round 1: a mock File/Help menu with inline onclick JavaScript ('Clear Recent' removes a DOM node), duplicated across all five pages.
  - Design the look, round 1: three credits entries that were not asked for.
  - Design the look needed a write_scope_change request to the human.
- **Minor.** The definition and its one skill don't fit the work it actually gets. The definition describes wireframe specs and flow graphs and says nothing about checking static HTML/CSS deliverables against acceptance criteria. The diagramaker skill (Mermaid and SVG diagrams) had no bearing on any of the three tasks. Token use is high for static pages. Refitting the definition is more than a few added lines can do: the owner could ask for a Tidy.
  - All three finished tasks were static HTML/CSS design references in design/. None was a diagram or a wireframe spec.
  - Design the look: 2,107,223 tokens. Light theme: 1,293,786 tokens for a recolouring. v1 design additions: 988,345 tokens.

## What it proposed

- **Instructions.** The agent should check each criterion literally before submitting, and keep the task's exact names and lists rather than its own.

  > - Before `submit_task_for_merge`, go through the acceptance criteria one by one against your files. Use every file name, page name, label and list exactly as the task writes it: never rename, substitute or add entries. Where a criterion lists items (libraries, pages, buttons), check that your output has exactly those items.

- **Instructions.** The agent should produce and inspect the visual evidence itself before submitting, and name each screenshot in its summary.

  > - Do the task's 'How to check' step before submitting, never after. When it asks for screenshots, render every page at every size named, look at each image for clipped text, overlap and any missing required element, and fix what you see. List every screenshot path in your summary. Never submit with verification pending.

- **Instructions.** The agent should fix every finding completely in one round and confirm visible fixes in the rendered output.

  > - When a review sends work back, treat each finding as a checklist: do every item it lists, not only the first. For a visual finding, re-render and confirm that the result looks different from before. A rule that restates the existing style is not a fix. Then recheck the files that describe what you changed (README, tables) before resubmitting.

- **Instructions.** The agent should stay within the task and raise extras rather than build them.

  > - Build only what the task asks for. Add no extra behaviour, scripts, menus or content to a static design reference. If something beyond the task seems needed, say so with `post_message` and leave it out.

- **Memory.** The agent should keep tokens in viewer.css and bring the README tables and screenshots up to date with every CSS change before submitting.

  > Prysmix design reference (design/): every design token is defined in design/viewer.css only. No other CSS file may hold token definitions, and no rule may use a raw value (colours, sizes, 100%, vmax, rgb()): use var(--…) and reuse an existing token before adding one. Any CSS change must update design/README.md in the same commit: the token table (a row for each new token, and the 'Used for' cell of every existing token a new rule uses) and the contrast table (a row with the computed ratio for each new foreground/background pair). Don't repeat in prose what the tables hold. Screenshots go in design/screenshots/ as <page>-<width>x<height>.png at 1024x768 and 640x480, retaken after any visual change. The project has no test commands, so reviewers judge from these screenshots.
