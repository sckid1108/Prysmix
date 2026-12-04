---
type: Advice
title: The Coordinator's view on a command
description: Fine.
generated:
  by: AgentOS
  at: '2026-12-02T18:34:29.133557+00:00'
---

# The Coordinator's view on a command

**Fine.** It's a read-only self-check for Design the look: it reads each design/*.html page, confirms every local src/href (the reference/ assets, tokens.css) exists, and that there are exactly five pages. It writes, deletes and downloads nothing.

The request: `$pages = Get-ChildItem design/*.html
foreach ($page in $pages) {
  $markup = Get-Content -Raw -LiteralPath $page.FullName
  foreach ($link in [regex]::Matches($markup,'(?:src|href)="([^"]+)"')) {
    $target = $link.Groups[1].Value
    if ($target -notmatch '^https:' -and !(Test-Path -LiteralPath (Join-Path $page.DirectoryName $target))) { throw "Missing $target" }
  }
  Write-Output $page.Name
}
if ($pages.Count -ne 5) { throw "Expected five pages" }`
