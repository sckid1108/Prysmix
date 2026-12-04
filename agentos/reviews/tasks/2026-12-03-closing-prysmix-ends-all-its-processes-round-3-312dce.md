---
type: Review
title: Review of Closing Prysmix ends all its processes, round 3
description: Changes requested, with 1 finding.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T02:40:36.082Z'
---

# Review of Closing Prysmix ends all its processes, round 3

**Changes requested** by antigravity_cli.

### scripts/tinyjs.js:72

Acceptance criteria 1 and 2 remain unmet: the GUI close probes (window X, File > Exit, Alt+F4) for dist\prysmix.exe, npm run app, and npm start have not been completed, so the surviving process IDs and root cause of the launcher.exe leftover remain unconfirmed. Direct launches of dist\prysmix.exe are not covered at all because cleanup only runs inside scripts/tinyjs.js, and even under scripts/tinyjs.js watch.finish() runs only in child.on('exit') or on SIGINT/SIGTERM, so a root or launcher process that hangs after a normal window close is never cleaned up unless the wrapper is manually interrupted.

**Fix:** Give the Coordinator exact path-filtered one-click PowerShell probe commands (ending in one summary line) for the human to run across dist\prysmix.exe, npm run app, and npm start with X, File > Exit, and Alt+F4; use the probe results to confirm which process IDs survive each launch and close method and what causes them; and fix the lifecycle that owns every surviving or hanging process (covering direct dist\prysmix.exe launches and any hanging root/launcher process) rather than relying solely on post-exit or interrupt-triggered cleanup in scripts/tinyjs.js.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
