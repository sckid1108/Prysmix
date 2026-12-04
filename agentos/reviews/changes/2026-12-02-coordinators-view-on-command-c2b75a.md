---
type: Advice
title: The Coordinator's view on a command
description: Fine.
generated:
  by: AgentOS
  at: '2026-12-02T18:45:50.711027+00:00'
---

# The Coordinator's view on a command

**Fine.** It's read-only: it only asks Python whether screenshot tools (Playwright, Selenium, Pillow, websocket) are installed, without importing or running them, and it reads the end of its own viewer.css. It installs nothing, writes nothing and uses no network.

The request: `python -c "from importlib.util import find_spec; print([(n,bool(find_spec(n))) for n in ['playwright','websocket','PIL','selenium']])"
Get-Content design/viewer.css | Select-Object -Last 36`
