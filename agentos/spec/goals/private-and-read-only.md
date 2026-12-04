---
type: Goal
title: Private and read-only
status: draft
serves:
- spec/vision
generated:
  by: the Evaluator
  at: '2026-12-03T02:56:14Z'
verified:
- by: human:owner
  at: '2026-12-02T18:06:12Z'
- by: human:owner
  at: '2026-12-02T18:19:41Z'
- by: human:owner
  at: '2026-12-03T03:00:29Z'
---

# Private and read-only

Prysmix never modifies the files it shows. It writes only:

- its recent-files list,
- its last window size and position, and
- its own "Open with" registration for the current user (written by tinyjs, never as the default, with removal steps in README.txt).

It doesn't send anything over the network: the support button only opens the donation page in the user's browser.
