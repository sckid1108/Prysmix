---
type: Advice
title: The Coordinator's view on a command
description: Fine.
generated:
  by: AgentOS
  at: '2026-12-02T18:41:28.316095+00:00'
---

# The Coordinator's view on a command

**Fine.** It's read-only: it checks whether Edge, Chrome, Python or Node is installed, so it can take the screenshots the reviewer asked for with a headless browser, and it re-reads two of its own design pages. It runs nothing it finds, writes nothing and uses no network.

The request: `Get-Command msedge,chrome,python,node -ErrorAction SilentlyContinue | Select-Object Name,Source
Test-Path 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
Get-Content design/loading.html,design/error.html`
