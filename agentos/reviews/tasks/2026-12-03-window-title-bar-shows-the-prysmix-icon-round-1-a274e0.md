---
type: Review
title: Review of Window title bar shows the Prysmix icon, round 1
description: Changes requested, with 1 finding. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T02:27:25.991Z'
---

# Review of Window title bar shows the Prysmix icon, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### tinyjs.json:17

windows.icon is set to "assets/icon.ico" (all 7 entries of which are PNG-compressed, as checked by tests/unit/manifest.test.ts), without verifying in tinyjs v0.78.0's Windows launcher source on github.com/tarwin/tinyjsapp that both launcher --embed-icon and the runtime window/taskbar icon loader support PNG-compressed .ico files. Your summary explicitly leaves this unverified and suspects GDI+, which on Windows fails to decode PNG-compressed ICO entries—risking a still-blank title bar and taskbar icon after rebuild, which leaves acceptance criteria 1 and 2 unmet.

**Fix:** Read tinyjs v0.78.0's Windows launcher source in github.com/tarwin/tinyjsapp for both --embed-icon and the runtime window/taskbar icon path (and verify linux.icon handling against the docs/source). If either Windows path loads the icon via GDI+ or expects a PNG, point windows.icon to "assets/icon.png" (or drop the windows.icon override if tinyjs inherits the root icon) and update tests/unit/manifest.test.ts so the squareness test reads "assets/icon.ico" directly rather than manifest.windows.icon. If tinyjs expects a .ico with legacy DIB/BMP entries instead of PNG-compressed entries, encode assets/icon.ico in that format. If tinyjs's source does support PNG-compressed .ico for both embedding and the window/taskbar icon, cite the exact source file and function confirming it in your summary.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
