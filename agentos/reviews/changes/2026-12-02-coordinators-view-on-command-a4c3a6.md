---
type: Advice
title: The Coordinator's view on a command
description: Fine.
generated:
  by: AgentOS
  at: '2026-12-02T18:49:12.484212+00:00'
---

# The Coordinator's view on a command

**Fine.** It's read-only: it checks whether the temporary .review-browser- folder from the screenshot run was left behind, which is good housekeeping, and reads the top of its own README. It changes nothing and uses no network.

The request: `Get-ChildItem -Name -Filter '.review-browser-*'
Get-Content design/README.md | Select-Object -First 40`
