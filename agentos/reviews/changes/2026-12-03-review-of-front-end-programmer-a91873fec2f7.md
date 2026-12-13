---
type: Agent review
title: Review of Front End Programmer
description: 6 findings and 4 proposals.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T22:17:50.691057+00:00'
---

# Review of Front End Programmer

Why: Its last task used 14,123,451 tokens, where other agents on the same definition use a median of 2,015,819.

## What it found

- **Major.** Frequent and repeated write_scope_change requests continue to interrupt the human despite an existing instruction on line 59 (previously rated as making things worse), including two separate scope requests in the most recent task.
  - Across 24 merged tasks, the agent submitted 16 write_scope_change requests (1 rejected in TypeScript and checks, 15 approved).
  - 6 of the last 7 merged tasks (2D CAD viewer, Release 1.1.0: licences and About, Release 1.1.1: source links for GPL libraries, 3D mesh viewer, Help menu, Keys and Make Default, and 3D CAD parts) required write_scope_change requests (7 requests in 7 tasks).
  - Three tasks triggered two separate write_scope_change requests in a single run: TypeScript and checks, Image viewer, and the latest task 3D CAD parts—directly violating line 59's rule to submit a single minimal list.
  - Change 4 (the current line 59 wording, telling the agent only to list files named in acceptance criteria) was recorded as 'this made things worse' because it does not prompt tracing coupled repo files (registries, parity tests, shared test harnesses, bundler configs, snapshot directories) before the first request.
- **Major.** Token usage and working time drastically exceed peers on the same definition, worsened by pushing through oversized monolithic tasks even when given an explicit line-count threshold to split.
  - Other agents on systems_programmer have a median of 2,015,819 tokens and 327 s per task over 16 finished tasks, whereas this agent regularly spends 5M-35.6M tokens and 600-6,500 s on merged tasks (e.g., 3D mesh viewer: 35,644,504 tokens / 2,739 s; TypeScript and checks: 25,971,011 tokens / 1,215 s; 2D CAD viewer: 17,840,266 tokens / 1,503 s; File opening and navigation: frontend: 16,022,040 tokens / 1,301 s; 3D CAD parts: 14,123,451 tokens / 1,226 s; Image viewer: 7,255,950 tokens / 6,506 s).
  - 3D mesh viewer explicitly instructed: 'If the change grows past about 900 lines of code (not counting fixtures and baselines), tell the Coordinator so it can be split.' Instead of splitting, the agent spent 35.6M tokens (17.7x peer median) and 2,739 s (8.4x peer median) and still triggered a Round 1 send-back with 3 findings.
  - 6 of its tasks were cancelled (including Browser preview of the UI after burning 3,103,207 tokens and 238 s), and nearly every task exceeding 7M tokens either required a send-back round or produced follow-up review defects (DXF and DWG loading -> 4 findings in v1.1 review fixes: CAD loader robustness).
- **Major.** Three.js and WebGL viewer tasks repeatedly suffer from GPU resource leaks on abort/throw paths, degenerate geometry/camera-framing math, mirrored-transform culling, and premature DOM mounting, with no Three.js skill available to guide the agent.
  - 3D mesh viewer (Round 1 send-back, src/frontend/viewers/model3d.ts): when signal.aborted was true after await deps.loadModel(...), only model.release() ran without disposeObject(model.root), leaking geometries, materials, textures, and skeletons; and if new ModelView(...) threw before view.show(model), neither cleanup ran.
  - 3D mesh viewer (Round 1 send-back, src/frontend/three/view.ts): fit() fell back to size = 1 for a non-empty zero-size Box3 (single-vertex .ply), but frameDistance(...) still returned 0, placing camera.position on controls.target and setting controls.maxDistance = 0 below minDistance.
  - DXF and DWG loading produced 4 bugs fixed in v1.1 review fixes: CAD loader robustness: databaseToGroup(db) ran outside try/catch without disposing partial Three.js resources on throw (loader.ts:70), makeLabel used THREE.FrontSide causing mirrored-INSERT labels to cull (entities.ts:277), and unguarded optional/zero fields (rotation, endPoint, direction, spline weight divisor h > 0) produced NaN or TypeError.
  - 2D CAD viewer (Round 1 send-back, src/frontend/viewers/cad2d.ts): load() added the opaque white cad2d class and appended area before awaiting readBytes/loadDrawing and signal.throwIfAborted(), flashing white behind the loading pill.
  - Change 21 placed conversion-crash, resource-leak, and degenerate-input rules in project memory and was measured as 'made no difference', whereas adding library semantics to the tinyjs skill (Change 20) 'helped'.
- **Major.** Playwright E2E tests repeatedly fail review due to broken wait/error patterns, over-broad beforeEach mocking, static mocks, hand-built file URLs, and missing required boundary/overlay/baseline assertions, with no Playwright skill loaded.
  - 3D mesh viewer (Round 1 send-back, tests/e2e/model3d.spec.ts): await open(page, 'vessel.stl').catch(() => undefined) called a happy-path helper asserting data-state='viewer' with a 20 s timeout on a WebGL-disabled error test, stalling 20 s of Playwright's 30 s timeout and swallowing real setup failures.
  - 2D CAD viewer (Round 1 send-back, src/frontend/viewers/cad2d.css & tests/e2e/cad2d.spec.ts): failed to hide CAD overlays during Snip or assert they are hidden in E2E tests.
  - Snip (Round 1 send-back, tests/e2e/snip.spec.ts): failed to verify contextmenu was defaultPrevented on right-click cancel.
  - ImageMagick images (Round 1 send-back, tests/e2e/magick.spec.ts): tested ad-hoc synthetic files instead of the required tests/fixtures/edge/damaged.png fallback path.
  - Image viewer (Round 1 send-back, tests/e2e/image.spec.ts & tests/e2e/navigation.spec.ts): omitted required toHaveScreenshot baselines, left decode failure untested, and hoisted installFakeViewers(page) into file-level beforeEach, neutering a test for viewers without fit/actualSize.
  - Audio and video viewer (Round 1 send-back, tests/e2e/media.spec.ts): hand-constructed file:/// URLs instead of importing fileUrl() and used a 192x144 video that hid viewport overflow; File opening and navigation: frontend (tests/e2e/navigation.spec.ts) used a static siblings array that never tested state.siblings reset.
- **Minor.** Package the source zip suffered the agent's only failed-check run (Checks failed: checks) and a Round 1 send-back for unguarded subprocess error handling, an indirect unit test that omitted the required command/argument assertion, and skipping npm run test:e2e.
  - Package the source zip (Round 1 send-back, Checks failed: checks): scripts/package/index.js called execFileSync('git', ['status', '--porcelain']) without error handling outside a git repo (uncaught exit 128 instead of fail() + exit 1) and lacked a non-git unit test.
  - tests/unit/package.test.ts ran real git archive without directly asserting the 'git' command and exact argument list required by AC1.
  - package.json finding: npm run test:e2e was required by the acceptance criteria (and not covered by the daemon check receipt) yet was neither run nor reported in the submission summary—a single lapse that did not recur in the 8 subsequent merged tasks.
- **Minor.** The agent's assigned skill set and definition mission do not match its actual workload: it carries Python skills (python-async-ops, python-typing-ops) and low-level allocator/sanitizer instructions while primarily implementing TypeScript, Three.js/WebGL, and Playwright desktop UI code.
  - Definition systems_programmer (lines 10-44) targets lock-free data structures, custom allocators, SIMD, thread pools, memory sanitizers, and race detectors.
  - Its loaded skills (lines 67-828) include python-async-ops and python-typing-ops despite only one small Python fixture helper (tests/fixtures/make_fixtures.py in Test fixtures) across 34 tasks, while lacking skills for Three.js and Playwright where recent send-backs cluster.

## What it proposed

- **Instructions.** Line 59 (from Change 4, rated 'made things worse') only tells the agent to list files named in acceptance criteria, so it still misses coupled wiring, parity tests, shared mocks, and snapshot directories and returns for a second write_scope_change (as in Image viewer and the latest task, 3D CAD parts). Requiring concrete repo-tracing of coupled files before the first request tries this differently and targets repeat human interruptions.

  > - Before requesting a `write_scope_change`, inspect the repository to trace every coupled file your change will touch—including registries, manifests and their parity tests, build/bundler configs, shared test mocks or suites, and snapshot or fixture folders—exclude read-only reference paths, and submit one complete minimal list so you do not return for a second expansion.

- **Instructions.** In 3D mesh viewer, the task explicitly asked the worker to tell the Coordinator to split if the change grew past ~900 lines of code, yet the agent pushed through a 35.6M-token, 2,739 s monolithic run (17.7x peer median tokens) and still got sent back in Round 1 with 3 defects. Checking diff size against split caps prevents runaway token burn and mega-diff bugs.

  > - When a task states a size or line-count cap for splitting, or implementation is expanding across multiple independent subsystems, estimate scope upfront and check your diff size mid-task; if it will cross the cap, stop and message the Coordinator via `post_message` to split the task instead of pushing through an oversized monolithic run.

- **Skill.** Putting resource-leak and degenerate-input rules in project memory (Change 21) made no difference, while placing library rules in the tinyjs skill (Change 20) helped. A dedicated general Three.js skill delivers exact disposal, framing, culling, and mounting invariants during 2D/3D viewer work without bloating systems_programmer instructions for non-3D tasks.

  > # Three.js & WebGL Viewer Rules
  > 
  > - **Dispose GPU resources on every exit path:** After any `await` that loads or builds an `Object3D`/scene graph, check `signal.aborted` and wrap renderer/view creation and handoff in `try/catch`; on abort or throw before ownership transfers, dispose all geometries, materials, textures, and skeletons (not only blob URLs), and dispose partially built groups if entity conversion throws.
  > - **Guard camera framing and geometry against degenerate inputs:** Treat empty or zero-extent `Box3` bounds (such as single-vertex point clouds) with a positive fallback size and ensure computed camera distance is strictly positive (`distance || fallbackSize`) so `camera.position` never collapses onto `controls.target` and `controls.maxDistance` never drops below `controls.minDistance`. Default optional numeric fields (rotations, directions, endpoints) and guard divisors (`> 0`) so geometry never receives `NaN`.
  > - **Account for mirrored transforms:** Use `THREE.DoubleSide` on labels, planes, and 2D solids that may render inside negatively scaled or mirrored parent groups so they are not back-face culled.
  > - **Mount viewer containers only after async load settles:** Defer adding opaque viewer background classes and appending the canvas container to the DOM until async loading resolves and `signal.throwIfAborted()` passes, so loading overlays do not flash bare backgrounds and failed loads leave no stray DOM.

- **Skill.** Seven prior attempts to put generic testing checklists into systems_programmer instructions made things worse and had to be pruned (Change 18), while Playwright-specific defects persisted through 3D mesh viewer (20 s timeout stall in model3d.spec.ts). Moving these concrete Playwright patterns into a dedicated skill mirrors the successful tinyjs skill approach without adding prompt weight to non-E2E tasks.

  > # Playwright E2E Testing Rules
  > 
  > - **Never wrap happy-path wait helpers in `.catch(() => undefined)` for error tests:** Do not call a helper that asserts a loaded/success state with a long timeout when testing an error or disabled-capability path; trigger the action directly and assert the expected error state immediately so tests neither stall until timeout nor swallow real setup failures.
  > - **Scope specialized mocks to the tests that need them:** Avoid hoisting route or bridge stubs into file-level `beforeEach` hooks when other tests in the file exercise fallback paths or missing optional methods.
  > - **Make mocks input-sensitive and reuse app URL helpers:** Vary mocked responses by path or input rather than returning static arrays (which hide state-reset bugs), and import the application's own file-URL/path helper instead of hand-building `file:///` strings that break on spaces, `#`, `%`, or POSIX paths.
  > - **Exercise required boundary fixtures and visual baselines:** Test required damaged, oversized, overflow, and fallback fixtures rather than only ad-hoc synthetics; verify modal/capture overlays hide sibling controls and cancel events call `preventDefault()`; and commit all required `toHaveScreenshot` baselines at the configured viewport.
