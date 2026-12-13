---
type: Plan Part
title: '1.5.0: GitHub release builds'
status: draft
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-06T01:39:09Z'
verified:
- by: human:owner
  at: '2026-12-04T22:15:42Z'
- by: human:owner
  at: '2026-12-06T01:40:38Z'
---

# 1.5.0: GitHub release builds

The owner asked (2026-12-04): once the README and LICENSE are done, make a release, and have GitHub build Windows, Linux and macOS versions. tinyjs builds only for the OS it runs on, so GitHub Actions builds each zip on its own system.

Three steps: `npm run package` learns macOS; the release workflow; and Release 1.5.0. The first two can run beside GitHub README and licence. Release 1.5.0 waits for all three. The Linux and macOS zips are offered untested until someone checks them on those systems.

1.5.0 shipped on 2026-12-05 with all four zips. A follow-up step, Make Default and Open with on macOS, gives Mac users their own Make Default steps in place of Windows'. It ships in the next release.
