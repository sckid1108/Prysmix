---
type: Plan Step
title: DXF and DWG loading
status: draft
delivers:
- spec/requirements/cad-2d
- spec/libraries
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-02T20:25:21Z'
verified:
- by: human:owner
  at: '2026-12-02T20:28:05Z'
---

# DXF and DWG loading

LibreDWG added and pinned, and the prototype's `cad2d-loader` brought up to the spec: every listed entity, layer and "by layer" colours, nested blocks, labels, model space only, unknown entities skipped, and LibreDWG's data freed after conversion.

- **Prerequisites:** v1's release.
- **Write scope:** `src/frontend/cad2d/loader.ts`, `package.json`, `package-lock.json`, `vite.config.ts`, `tests/unit/cad2d-loader.test.ts`, `tests/fixtures/cad2d`.
- **Done when:** unit tests on DXF and DWG fixtures check each entity type's geometry (including arc bulges and block transforms) and that `dwg_free` runs. The five checks pass.
