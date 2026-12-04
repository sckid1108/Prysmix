---
type: Advice
title: The Coordinator's view on a command
description: Fine.
generated:
  by: AgentOS
  at: '2026-12-02T18:28:31.861871+00:00'
---

# The Coordinator's view on a command

**Fine.** It's read-only: it reads the prototype's package list, the Supported libraries section and the prototype's credits page, all in its own worktree. That's what it needs for the About box's library credits and licences in Design the look. It was only flagged for the commas and the pipe, and it writes nothing and uses no network.

The request: `Get-Content reference/package.json,agentos/spec/libraries.md,reference/assets/Credits.html | Select-Object -First 65`
