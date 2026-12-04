---
type: Plan Step
title: 2D CAD viewer
status: draft
delivers:
- spec/requirements/cad-2d
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-02T20:25:21Z'
verified:
- by: human:owner
  at: '2026-12-02T20:28:05Z'
---

# 2D CAD viewer

The `cad2d` viewer: the flat camera, pan, zoom toward the pointer, fit on open and with `F` / `R`, the readout, the toolbar, the light/dark sheet with colour 7 flipping, the Layers drawer, `snapshot` for Snip, and disposal.

- **Prerequisites:** DXF and DWG loading, 2D CAD design additions.
- **Write scope:** `src/frontend/viewers/cad2d.ts`, `src/frontend/cad2d`, `src/shared/formats.ts`, `tests/e2e/cad2d.spec.ts`.
- **Done when:** UI tests on the fixtures cover fit, zoom, the readout, the sheet toggle, layer visibility and Snip, with screenshot baselines. The five checks pass.
