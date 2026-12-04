---
type: Spec Section
title: 2D CAD drawings
status: draft
serves:
- spec/goals/simple-for-anyone
- spec/goals/light-and-steady
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-02T20:25:21Z'
verified:
- by: human:owner
  at: '2026-12-02T20:28:05Z'
---

# 2D CAD drawings (v1.1)

## Formats

`.dxf` (ASCII and binary) and `.dwg`, parsed by LibreDWG (WASM). Versions LibreDWG can't read get the "looks damaged or unreadable version" card.

## What's drawn

`LINE`, `LWPOLYLINE` and `POLYLINE` (with arc bulges), `CIRCLE`, `ARC`, `ELLIPSE`, `SPLINE`, `SOLID` and `3DFACE`, `POINT`, nested `INSERT` blocks with their transforms, and `TEXT`, `MTEXT` and `ATTRIB` as labels. Entities are grouped by layer, in each entity's own colour, or its layer's colour when it's "by layer". Model space only. Other entity types are skipped, and the drawing still shows.

## View

- A flat, top-down view: no tilting or orbiting.
- Dragging pans. The wheel zooms toward the pointer.
- On opening, and with `F` or Fit, the drawing fits the window with a small margin. `R` also re-fits.
- **Readout** (top left): the pointer's X and Y in drawing units, and the zoom, where 100% is fitted.
- **Toolbar** (top right):
  - **Fit** (`F`).
  - **Dark / light sheet** (`B`): switches the drawing's background between dark and light. Colour 7 (black/white) strokes and text flip so they stay visible on either.
  - **Layers** (`L`): a drawer listing every layer with a visibility checkbox, plus **All** and **None**.
- The sheet starts light, to match the app.
- Snip works on the drawing.

## Memory

LibreDWG's parsed data is freed as soon as the drawing is converted, and the drawing's geometry and textures when the user moves on.
