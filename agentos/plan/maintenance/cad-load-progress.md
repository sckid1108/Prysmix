---
type: Plan Step
title: 3D CAD loading percentage
status: draft
delivers:
- spec/requirements/models-3d
- spec/requirements/opening-files
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-13T21:43:49Z'
verified:
- by: human:owner
  at: '2026-12-13T21:45:18Z'
---

# 3D CAD loading percentage

Large STEP files are slow to open, and the loading pill gives no sense of how long is left. The owner's 24.9 MB STEP file (919 parts, 376,430 triangles) took 63 s inside OpenCascade on their PC. A 10× coarser mesh still took 60 s, so the time goes into reading the STEP data, not into meshing. occt-import-js does all of it in one call, with no progress report. On 2026-12-13 the owner chose an estimated percentage over building our own OpenCascade with progress reports.

One task, by Front End Programmer.

## What changes

- **`src/frontend/viewers/types.ts`:** `Viewer.load(file, signal, progress?)`, where `progress(percent: number)` takes a whole number from 0 to 99.
- **`src/frontend/viewers/host.ts`:** `ViewerHost.load` takes an optional `onProgress`. It hands the viewer a `progress` that drops reports from a load that's been overtaken or has finished.
- **`src/frontend/viewers/registry.ts`:** the delegating and lazy viewers pass `progress` on to the viewer they hand the file to.
- **`src/frontend/viewers/model3d.ts`:** `Model3dDeps.loadModel` takes an optional last argument, `progress`, which `load` passes on. The mesh and splat loaders ignore it.
- **`src/frontend/three/cad3d.ts`:**
  - `loadCad` runs the estimate while the worker reads the file.
  - The estimate is a pure, exported `estimatedPercent(elapsedMs, byteLength)`. With T = max(1 s, size in MB × `CAD_SECONDS_PER_MB`) and `CAD_SECONDS_PER_MB` = 2.5:
    - up to T, it rises steadily to 90 (90 × t / T);
    - after T, it creeps on more and more slowly (90 + 9 × (1 − e^(−(t − T) / T))).
    - It's rounded down, and never above 99.
  - It ticks every 250 ms, and reports only when the whole percent changes.
  - Nothing is reported in the first `SHOW_AFTER_MS` (1000 ms), so a quick file keeps the plain pill.
  - The timer stops when the parts arrive, when reading fails, and when the signal aborts. No timer is left running.
- **`src/frontend/app.ts`** (with `index.html` and `styles.css` if needed):
  - `openFile` passes `onProgress`, which shows the percent after the pill's text: `Loading… 42%`.
  - The percent sits in its own element with `aria-hidden="true"`, so the pill's `role="status"` doesn't read out every change.
  - Showing the pill again for the next file clears the percent.
  - Every other file kind's pill is unchanged, as is the existing `loading` screenshot baseline.

## Tests

- **Unit, `estimatedPercent`:**
  - 0 at the start, 45 at T / 2, 90 at T, at most 99 at 10 T;
  - never decreasing;
  - T is at least 1 s for a tiny file.
- **Unit, `loadCad` (fake timers, a fake reader that settles when the test says):**
  - nothing is reported in the first second, then the percents rise;
  - nothing is reported after the parts arrive, after a failure, or after an abort;
  - no timer is left.
- **`tests/viewers/host.test.ts`:** progress from an overtaken load doesn't reach `onProgress`.
- **The pill:** a test that it shows `Loading… N%` while a CAD file loads, and plain `Loading…` again for the next file. Unit or `tests/e2e/cad3d.spec.ts`, whichever can drive it.

## Scope

`src/frontend/viewers/types.ts`, `src/frontend/viewers/host.ts`, `src/frontend/viewers/registry.ts`, `src/frontend/viewers/model3d.ts`, `src/frontend/three/cad3d.ts`, `src/frontend/app.ts`, `src/frontend/index.html`, `src/frontend/styles.css`, `tests/unit`, `tests/viewers`, `tests/e2e/cad3d.spec.ts`.

## Owner check

In a built app, the owner's 24.9 MB STEP file (`transceiver case v2 added more light pipes.step`) shows a percent after about a second. It rises steadily, is near 90% at about a minute, and the model then appears. A small model and a picture still show the plain pill.
