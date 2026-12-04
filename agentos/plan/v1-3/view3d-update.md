---
type: Plan Step
title: 3D view update
status: draft
delivers:
- spec/requirements/models-3d
- spec/requirements/opening-files
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T00:55:50Z'
verified:
- by: human:owner
  at: '2026-12-04T00:56:24Z'
---

# 3D view update

In the shared 3D view (`src/frontend/three`), as in `spec/requirements/models-3d`, View controls:

- Free 360° rotation, with no fixed up (for example, three's TrackballControls in place of OrbitControls, keeping right-drag pan and wheel zoom toward the pointer).
- The 3D toolbar from the approved design: Textures/Wireframe (`W`), Brightness, Background (`B`), Grid (`G`), Reset view (`Home`) and Fit (`F`).
- The choices are held for the session, and carried to the next 3D file. Nothing is saved.
- Wireframe is greyed out and brightness doesn't apply for splats.
- The keys are added to the key table in `src/frontend/help`, so the Keys popup shows them.

This can be cut as two tasks: the controls and the session state first, then the toolbar UI and its tests.

- **Prerequisites:** v1.3 design additions.
- **Write scope:** `src/frontend/three`, `src/frontend/viewers/model3d.ts`, `src/frontend/help`, `tests/e2e`, `tests/unit`.
- **Done when:**
  - UI tests show each control changing the rendered view, rotation past the poles, the choices carrying over to the next 3D file, and the toolbar fitting at 640 × 480 with Snip hiding it.
  - The Keys list test passes.
  - The five checks pass.
