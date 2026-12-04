---
type: Review
title: Review of Getting started guide, round 1
description: Changes requested, with 3 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T03:44:36.722Z'
---

# Review of Getting started guide, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### release/README.txt:89

Leaves an unfinished internal placeholder (`[WINDOWS SETTINGS WORDING TO BE CONFIRMED BY THE OWNER]`, preceded by three spaces) in user-facing text. Acceptance criterion 1 only permits a placeholder for the GPLv3 source URL and requires plain-word guidance for Windows Settings / hiding and removing Open with.

**Fix:** Remove the placeholder and extra spaces, and write plain, accurate wording for end users—for example, noting that Windows Settings (Settings > Apps > Default apps) lets you choose which app opens each file type by default, that Windows has no Settings switch to hide Prysmix from the Open with list while you keep using it (because Prysmix adds itself back on startup), and that to remove it from Open with completely you follow the removal steps below.

### release/README.txt:3

Claims Version 1.0.0 lets users "turn 3D models", which does not match the app as built: `src/shared/formats.ts` sets `CURRENT_RELEASE = 'v1'` with 3D formats assigned to `v1.2`, and `src/frontend/viewers/registry.ts` only registers image, video, and audio viewers (3D files show the "Viewing this file type is coming soon." card).

**Fix:** Change line 3 to describe only what Version 1.0.0 supports—pictures, videos, and songs (for example, "Look at pictures, and play videos and songs, all in one simple window.")—so it matches `src/` and section 3.

### docs/dev/README.md:53

States that `tinyjs.json`'s `fileExtensions` must equal "the formats in `src/shared/formats.ts`", which is misleading because `src/shared/formats.ts` lists formats for all releases (`v1`, `v1.1`, `v1.2`), whereas `tests/unit/manifest.test.ts` checks `fileExtensions` against `VIEWABLE_EXTENSIONS` (only `CURRENT_RELEASE`) and fails if later-release extensions are added.

**Fix:** Clarify that `tinyjs.json`'s `fileExtensions` must equal the viewable formats for `CURRENT_RELEASE` (`VIEWABLE_EXTENSIONS`) in `src/shared/formats.ts`.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
