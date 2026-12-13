---
type: Spec Section
title: 3D models and 3D CAD
status: draft
serves:
- spec/goals/simple-for-anyone
- spec/goals/light-and-steady
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-13T21:43:49Z'
verified:
- by: human:owner
  at: '2026-12-02T20:28:05Z'
- by: human:owner
  at: '2026-12-03T16:59:31Z'
- by: human:owner
  at: '2026-12-04T00:56:24Z'
- by: human:owner
  at: '2026-12-04T07:19:18Z'
- by: human:owner
  at: '2026-12-13T21:45:18Z'
---

# 3D models and 3D CAD (v1.2, view update in v1.3)

## Formats

- **Meshes (Three.js loaders):** `.glb`, `.gltf`, `.obj` (with its `.mtl` and textures beside it, when present), `.fbx`, `.stl`, `.ply`, `.3mf`, `.dae`, `.3ds`. `.usdz` is best effort.
- **Gaussian splats:** `.splat`, `.ksplat`, `.spz`, and `.ply` files whose header has Gaussian splat properties (such as `f_dc_0`, `opacity`, `scale_0`, `rot_0`). Any other `.ply` is a mesh.
- **3D CAD (OpenCascade WASM):** `.step`, `.stp`, `.iges`, `.igs`, `.brep`, `.brp`.
- `.mtl` files aren't opened on their own: they belong to an `.obj`.
- A model that refers to textures that aren't there still shows, untextured.

## Files beside a model

An `.obj`'s `.mtl` and textures, and a `.gltf`'s `.bin` and textures, are read only from the model's own folder or below it. A reference that leaves that folder (`..`, an absolute path), or points to the web (`http:`, `https:`), is skipped, and the model shows without it. Prysmix never fetches anything. The Draco, meshopt and KTX2 decoders are bundled in the app.

## View

- On opening, the model is centred and framed to fill most of the window, with soft studio lighting from several sides.
- Left-drag rotates, right-drag (or `Shift` + drag) pans, and the wheel zooms toward the pointer.
- **From v1.3, rotation is free in every direction (360°):** the model can be turned over the top and underneath, with no fixed "up". Rotation is smooth and stops when the mouse is released.
- `F` re-frames the model from the current angle.
- Models with animations play their first animation in a loop.
- 3D CAD parts show each face in its colour from the file, or a neutral grey, with their edges drawn.
- Snip works on the 3D view.

## View controls (v1.3)

The 3D toolbar, following the approved design, holds:

- **Textures / Wireframe** (`W`): shows the model as wireframe, and back. Greyed out for splats.
- **Brightness**: a slider for the lighting's strength. It doesn't apply to splats, which carry their own colour.
- **Background** (`B`): starts on the app's light canvas colour, then cycles white, grey, black and back to the default light canvas.
- **Grid** (`G`): shows or hides the ground grid.
- **Reset view** (`Home`): back to the opening angle and zoom.
- **Fit** (`F`).

These choices stay the same from one 3D file to the next while Prysmix is open, and reset when it restarts. They aren't saved to disk.

## Limits and memory

- Files over **200 MB**, and models too big for the computer's graphics memory, get the "too large" card instead of freezing.
- A typical model (up to 20 MB) shows its first frame within **3 seconds** on a mid-range PC. While a model loads, the loading pill shows.
- **3D CAD loading percentage:** a large CAD file can take a minute or more. For example, a 24.9 MB STEP file took 63 s on the owner's PC. While a 3D CAD file loads, the loading pill adds an estimated percentage after the first second, as in `Loading… 42%`.
  - OpenCascade reports no progress of its own, so the figure is estimated from the file's size, at about 2.5 seconds per MB.
  - It rises steadily to 90% at the expected time, then creeps on more and more slowly. It never shows 100% before the model is on screen.
  - Screen readers hear `Loading…` alone, not every change.
  - Other files' pills don't change.
- OpenCascade is loaded only when the first CAD file is opened, in a background worker, so the window stays responsive.
- If the computer's graphics can't run WebGL 2, 3D files get the card "This computer's graphics can't show 3D files."
- All geometry, materials and textures are freed when the user moves on, and the WebGL context is kept and reused, not recreated for every file.
- The Windows zip stays at most **50 MB**.
