---
type: Plan Step
title: Gaussian splats
status: draft
delivers:
- spec/requirements/models-3d
- spec/libraries
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-03T16:56:23Z'
verified:
- by: human:owner
  at: '2026-12-02T20:28:05Z'
- by: human:owner
  at: '2026-12-03T16:59:31Z'
---

# Gaussian splats

The proposed splat library (`@mkkellogg/gaussian-splats-3d`) is checked against Three.js 0.172 and pinned. Then `.splat`, `.ksplat`, `.spz` and splat `.ply` files (as the mesh viewer's detection routes them) show in the shared 3D view with the same controls, and are freed on moving on.

- **Prerequisites:** 3D mesh viewer.
- **Write scope:** `src/frontend/three/splats.ts`, `package.json`, `package-lock.json`, `src/shared/formats.ts`, `tinyjs.json`, `tests/e2e/splats.spec.ts`, `tests/unit/splats.test.ts`, `tests/fixtures/splats`, `tests/fixtures/README.md`.
- **Done when:** each splat fixture shows and orbits (or the summary explains why the library doesn't fit and proposes another), disposal is unit-tested, the memory test covers splats, and the five checks pass.
