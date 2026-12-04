---
type: Review
title: Review of v1.2 design additions, round 1
description: Passed, with 2 findings.
generated:
  by: agent:claude_cli
  at: '2026-12-03T17:08:41.967Z'
---

# Review of v1.2 design additions, round 1

**Passed** by claude_cli.

### design/make-default.html:19

Non-blocking: the dismiss hint's Esc is drawn three ways across the popups. about.html has plain text, make-default.html has a bare <kbd> (monospace, no cap), and keys.html has a full key cap, because the cap style is scoped to `.keys-dialog kbd`.

**Fix:** Pick one treatment for the hint in all three popups: either scope the key-cap rule to `dialog kbd` and wrap Esc in <kbd> in about.html, or use plain text in all three hints.

### design/make-default.html:10

Non-blocking: `class="glass "` has a trailing space, and the steps section reuses the `.credits` class, whose name is misleading for Make Default steps.

**Fix:** Remove the trailing space. Optionally style the section through a neutral class name shared with About instead of `.credits`.
