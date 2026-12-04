---
type: Plan Step
title: 3D CAD parts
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

# 3D CAD parts

STEP, IGES and BREP through OpenCascade (`occt-import-js`) into the shared 3D view:

- OpenCascade is loaded only when the first CAD file opens, in a Web Worker, so the window never freezes, and it's initialised once.
- Face colours from the file, or neutral grey, with edges drawn.
- OpenCascade's results are freed after conversion.
- The 200 MB limit and the time budget from `spec/requirements/models-3d` apply.

- **Prerequisites:** 3D mesh viewer.
- **Write scope:** `src/frontend/three/cad3d.ts`, `src/frontend/three/cad3d.worker.ts`, `src/shared/formats.ts`, `tinyjs.json`, `vite.config.ts`, `tests/e2e/cad3d.spec.ts`, `tests/unit/cad3d.test.ts`, `tests/fixtures/cad3d`, `tests/fixtures/README.md`.
- **Done when:**
  - UI tests show each CAD fixture with its colours and edges, and a damaged one gets the damaged card.
  - Unit tests check the lazy worker start and that results are freed.
  - The memory test covers CAD parts.
  - The five checks pass.
