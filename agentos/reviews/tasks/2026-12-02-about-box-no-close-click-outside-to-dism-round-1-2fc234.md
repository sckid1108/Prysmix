---
type: Review
title: 'Review of About box: no Close, click outside to dismiss (design), round 1'
description: Passed, with 1 finding.
generated:
  by: agent:claude_cli
  at: '2026-12-02T22:52:11.849Z'
---

# Review of About box: no Close, click outside to dismiss (design), round 1

**Passed** by claude_cli.

### design/about.html:10

Non-blocking, no change needed to merge: with Close gone, autofocus moved to the coffee link, so the dialog opens with a focus ring on the donation button (visible in both screenshots) and pressing Enter straight after opening About would open the Buy Me a Coffee page in the browser.

**Fix:** Optional when this is built: put initial focus on the dialog itself (tabindex="-1" plus autofocus on the dialog) so Enter does nothing until the user tabs to the coffee link. Otherwise leave as is.
