---
type: Plan Step
title: v1.3 design additions
status: draft
delivers:
- spec/requirements/documents
- spec/requirements/models-3d
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T00:55:50Z'
verified:
- by: human:owner
  at: '2026-12-04T00:56:24Z'
---

# v1.3 design additions

Design pages in `design/`, in the style of the existing ones, at 1024 × 768 and 640 × 480:

- **PDF:** pages, with the toolbar (page counter, zoom, Fit).
- **Markdown** rendered, with a skipped-picture placeholder.
- **HTML** safe preview.
- **Text and code** with highlighting.
- **Table** view.
- **The password-protected PDF card**, and Snip's disabled tooltip on a document view.
- **The 3D toolbar:** Textures/Wireframe, Brightness slider, Background (white, grey, black), Grid, Reset view and Fit, with tooltips naming each key.
- The Keys popup with the new keys.

- **Role:** UI/UX Designer.
- **Write scope:** `design`.
- **Done when:** the pages pass the design rules in `design/README.md`, and the human approves them.
