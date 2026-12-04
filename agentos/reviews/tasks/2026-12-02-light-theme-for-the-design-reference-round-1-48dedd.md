---
type: Review
title: Review of Light theme for the design reference, round 1
description: Changes requested, with 2 findings. Sent back to the agent.
generated:
  by: agent:claude_cli
  at: '2026-12-02T19:19:49.319Z'
---

# Review of Light theme for the design reference, round 1

**Changes requested** by claude_cli. Sent back to the agent.

### design/viewer.css:90

Criterion 5: the splash backing panel doesn't frame the artwork. The `.splash img` box is fixed at min(58vw,660px) x min(44vh,350px) with `object-fit:contain`, so the new `background:var(--panel)` only shows in the letterbox gaps: thin white strips above and below the dark JPEG and nothing at the sides (see splash-1024x768.png and splash-640x480.png). It reads as a rendering artefact, and the artwork is still a hard-edged dark box on the light canvas.

**Fix:** Make the box hug the artwork and frame it evenly, using tokens only. For example replace the fixed `width`/`height` with `width:auto;height:auto;max-width:min(var(--measure-58vw),var(--measure-660px));max-height:min(var(--measure-44vh),var(--measure-350px))` (the artwork renders at the same size as now) and add an even `padding:var(--measure-8px)` so the panel shows as a uniform border on all four sides. Don't edit the image. Then retake splash-1024x768.png and splash-640x480.png and update the README rows for any tokens whose use changed.

### design/README.md:44

The token table's "Used for" column is out of step with the rules this diff added: `--blur` (line 44) is now also used by `nav` and `.grip`, `--shadow` (line 56) and `--button-radius` (line 69) are now also used by `.splash img`. Only the `--panel` row was updated.

**Fix:** Add `nav`, `.grip` to the `--blur` row and `.splash img` to the `--shadow` and `--button-radius` rows, plus any tokens used by the fix to the splash backing.
