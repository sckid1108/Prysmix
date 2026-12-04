---
type: Review
title: 'Review of Release 1.2.0: version and guide, round 1'
description: Changes requested, with 3 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T23:23:14.235Z'
---

# Review of Release 1.2.0: version and guide, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### release/README.txt:95

The newly added line says Snip "works on pictures, drawings and 3D models", which omits videos. In src/frontend/app.ts (updateSnip) and src/frontend/viewers/media.ts (snapshot), Snip also works on videos and is only disabled for audio.

**Fix:** Include videos in the sentence, for example: "It works on pictures, videos, drawings and 3D models."

### release/README.txt:60

The Drawings controls omit the R key for fitting a drawing, which does not match src/frontend/help/keys.ts (line 45 lists both F and R for "Fit drawing"), violating the acceptance criterion that keys match src/frontend/help and the rule added in docs/dev/README.md.

**Fix:** Update line 60 to mention both keys, for example: "- Press F or R, or click Fit, to fit the whole drawing in the window again."

### release/README.txt:50

Section 4 now documents 3D models, Gaussian splats and 3D CAD parts (lines 66-81), but its heading still reads "4. LOOK CLOSER AT A PICTURE OR DRAWING".

**Fix:** Update the section 4 heading and its underline to include 3D models, for example: "4. LOOK CLOSER AT A PICTURE, DRAWING OR 3D MODEL".

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
