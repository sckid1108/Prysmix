---
type: Plan Step
title: v1.2 design additions
status: draft
delivers:
- spec/requirements/models-3d
- spec/requirements/ui-shell
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-03T16:56:23Z'
verified:
- by: human:owner
  at: '2026-12-03T16:59:31Z'
---

# v1.2 design additions

Design pages in `design/`, in the style of the existing ones, for:

- **3D:** a mesh, a splat and a 3D CAD part framed in the view; the loading pill while a big model or OpenCascade loads; the "too large" and "graphics can't show 3D" cards; and the Fit control, each at 1024 × 768 and 640 × 480.
- **Help menu:** Buy Me A Coffee, Keys, Make Default and About Prysmix, each with its icon (a coffee cup, a keyboard, a check badge, an "i"). Icons are tinyjs menu icons: an `emoji:` glyph, or a small PNG in `assets/` if the design calls for one.
- **Keys popup:** every key from the Keyboard table in `spec/requirements/opening-files`, grouped as Browsing, Images, Audio and video, Drawings, 3D, and Snip.
- **Make Default popup:** the plain-words steps, and its "Open Default apps settings" button.

- **Role:** UI/UX Designer.
- **Write scope:** `design`.
- **Done when:** the pages pass the design rules in `design/README.md`, and the human approves them.
