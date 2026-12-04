---
type: Advice
title: The Coordinator's view on a command
description: Fine.
generated:
  by: AgentOS
  at: '2026-12-02T18:23:33.180309+00:00'
---

# The Coordinator's view on a command

**Fine.** It's read-only: it lists the first 70 file names in its own worktree (ripgrep honours .gitignore), so the UI/UX Designer can find reference/ and the spec for Design the look. It writes nothing, uses no network and reads no file contents.

The request: `rg --files | Select-Object -First 70`
