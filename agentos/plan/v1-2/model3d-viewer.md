---
type: Plan Step
title: 3D mesh viewer
status: draft
delivers:
- spec/requirements/models-3d
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-03T16:56:23Z'
verified:
- by: human:owner
  at: '2026-12-02T20:28:05Z'
- by: human:owner
  at: '2026-12-03T16:59:31Z'
---

# 3D mesh viewer

The `model3d` viewer for meshes, built from the prototype's `src/frontend/viewers/scene3d.ts`. It provides the **shared Three.js view** in `src/frontend/three` that Splats and 3D CAD reuse: one WebGL context kept for the session, camera framing, studio lighting, orbit, pan and zoom toward the pointer, `F`, `snapshot` for Snip, and disposal of geometry, materials and textures.

It also does:

- Each listed mesh loader, with the first animation looping and missing textures tolerated.
- `.ply` detection by its header: Gaussian splat properties go to the splat viewer; everything else is a mesh.
- Sibling files (an `.obj`'s `.mtl` and textures, a `.gltf`'s `.bin` and textures), read through the backend only from the model's own folder or below it.
- The Draco, meshopt and KTX2 decoders, bundled.
- The "too large" and "graphics can't show 3D" cards.

This may be cut as two tasks: the backend's sibling-file read (`src/backend`, `src/shared/bridge.ts` and its unit tests) first, then the viewer.

- **Prerequisites:** v1.2 design additions.
- **Write scope:** `src/frontend/viewers`, `src/frontend/three`, `src/shared/formats.ts`, `src/shared/bridge.ts`, `src/backend`, `tinyjs.json`, `vite.config.ts`, `tests/e2e`, `tests/unit`, `tests/fixtures/model3d`, `tests/fixtures/README.md`.
- **Done when:**
  - UI tests show each mesh fixture framed, orbit and `F` work, Snip copies the view with the overlays hidden, and the controls fit at 640 × 480.
  - Unit tests prove disposal, the context reuse, `.ply` detection, and that sibling reads outside the model's folder (`..`, absolute paths, `http:`/`https:`) are refused.
  - The memory test covers meshes.
  - The five checks pass.
