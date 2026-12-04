---
type: Review
title: Review of 2D CAD design additions, round 1
description: Passed, with 3 findings.
generated:
  by: agent:claude_cli
  at: '2026-12-03T06:38:17.924Z'
---

# Review of 2D CAD design additions, round 1

**Passed** by claude_cli.

### design/cad-layers.html:19

Non-blocking: the All and None buttons have no title, while agentos/spec/standards.md says every button has a visible tooltip. The task only asks for tooltips on the three toolbar buttons, which are present (Fit (F), Dark / light sheet (B), Layers (L)), and the existing approved pages also leave the chevrons without one.

**Fix:** Optionally add title="Show all layers" and title="Hide all layers" to the two buttons, or leave it for the viewer implementation task.

### design/README.md:51

Non-blocking: the token table reorders the 'Used for' entries on rows the task did not need to touch (--panel, --blur, --edge, --measure-12px, --measure-8px) and rewrites --zoom-scale's selector, which adds unrelated churn to the diff. The new values do match viewer.css.

**Fix:** No change needed to merge. In future, only append the new .cad-* selectors to the affected rows.

### design/viewer.css:175

Non-blocking: the open-drawer layout reuses --measure-198px (the print's height offset) as the viewport's right inset and --measure-66pct (the disc's gradient position) as the chevron top. They are unrelated uses that happen to share a value, so a later change to either token for its original purpose would move the CAD layout. This follows the file's existing value-named token convention, and the README records both uses.

**Fix:** No change needed to merge. If the drawer layout is revisited, consider a purpose-named token such as --cad-drawer-inset.
