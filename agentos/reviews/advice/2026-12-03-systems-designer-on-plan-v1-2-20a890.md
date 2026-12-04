---
type: Advice
title: systems_designer on plan/v1-2
description: An advisor's opinion on plan/v1-2.
generated:
  by: agent:claude_cli
  at: '2026-12-03T16:37:48Z'
---

# systems_designer on plan/v1-2

The direction is sound, but the v1.2 part is too thin to start from as written. I only read ADVICE.md (the one-line part description and the outline), not the body of spec/requirements/models-3d or the steps, so some of this may already be covered there.

**Gaps in the step list**
- **No release step.** The Plan says each version ends with a code review and its own release step, and v1.1 has `release`. v1.2 stops at `code-review`.
- **No design-additions step.** v1 and v1.1 both started with one. 3D needs more new UI than 2D CAD did: orbit/pan/zoom, reset view, wireframe/shading, a loading and progress state, and error states. I would add it.
- **No fixtures or licences work named.** Small test files are needed for each format. The licence work is real this time: a STEP/IGES/BREP reader almost certainly means OpenCascade compiled to WASM (LGPL with an exception), plus a splat library. Either put it in the release step or give it its own step.

**Ordering**
- "One Three.js view" means `splats` and `cad3d` both sit on the viewer shell from `model3d-viewer`. Make that dependency explicit, and have the first step deliver the shared camera, lighting and disposal code. Otherwise three tasks will each write their own.
- **`.ply` is ambiguous.** It can be a mesh or a Gaussian splat. Detection by header properties has to belong to one step, or the mesh and splat steps will collide.

**Decisions to pin down before tasks are cut**
- **Format lists.** "Meshes" and "splats" are not scopes. Name them: for example glTF/GLB, OBJ, STL, PLY, and maybe FBX or 3MF for meshes; `.ply`, `.splat`, `.spz` or `.ksplat` for splats.
- **Budgets for the Fast and Light goals.** An OpenCascade WASM build is typically tens of MB, and tessellating a large STEP file can take many seconds and a lot of memory. Set the largest file size, the triangle and splat counts, the time to first frame, and how much the zip may grow. Load the CAD kernel lazily in a worker, and only when a CAD file is opened.
- **Sibling files and privacy.** `.gltf` with external `.bin` and textures, and `.obj` with `.mtl`, need reads next to the opened file. The plan should say whether that is allowed. Remote URIs must be refused. Draco, meshopt and KTX2 decoders must be bundled, not fetched from a CDN.
- **Memory.** GPU memory must be released when moving between files. This is the classic Three.js leak and deserves an explicit test.
- **Testing.** WebGL screenshot baselines are flaky across GPUs and software renderers, especially on Linux. Decide the tolerance, or use a fixed software renderer, before the first viewer task, and say what happens when WebGL2 is unavailable.

**Recommendation**
Keep the three feature steps, with `cad3d` last because it is the riskiest and heaviest. Add design-additions at the front and a release step (with licences) at the end. Write the format lists and the numeric budgets into the part before it leaves draft.
