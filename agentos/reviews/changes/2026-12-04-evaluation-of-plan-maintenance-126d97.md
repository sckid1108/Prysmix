---
type: Evaluation
title: Evaluation of plan/maintenance
description: 5 findings and 7 proposals.
generated:
  by: agent:antigravity_cli
  at: '2026-12-04T18:36:53.995555+00:00'
---

# Evaluation of plan/maintenance

Why: Every task of plan/maintenance is finished: 1 task, 1 merged and 0 cancelled.

## What it found

- **Major.** The Coordinator activated `npm run test:e2e` as an automated check gate on active feature tasks without first validating clean-checkout E2E isolation and stability on `master`. Its first runs immediately failed on both `master` and `Backend folder watch` due to `playwright.config.ts` hardcoding port 5173 with `reuseExistingServer: !CI` (causing cross-checkout dev-server collisions, `ERR_ABORTED`, and 90 s timeouts across 3D and PDF tests) and a 20.9% heap flake on a 2.4 MB heap in the table memory test. That stalled feature work and forced a reactive maintenance step (`plan/maintenance/steady-ui-check`) six hours later. The `plans` template also omits per-checkout port/server isolation when wiring E2E suites into clean-checkout automated checks.
  - 2026-12-04T03:38:14-08:00 plan change enabled `npm run test:e2e` in the project check across `plan`, `plan/live-folder/backend-watch`, `plan/live-folder/frontend-update`, and `spec/testing`.
  - 2026-12-04T09:54:41-08:00 plan change (`plan/maintenance/steady-ui-check`) and task `Steady the UI suite in the check` record that the first E2E check runs failed on `master` (`.tenuvah/checks/logs/afd0e4552c36`) and on `Backend folder watch` (`a89ea9135ae4`, `.tenuvah/checks/logs/302c15a3aff8`).
  - The `plans` template (`Foundations -> Repository, ignore rules and active automated checks`) does not require per-checkout dev-server port isolation (`reuseExistingServer: false` / derived port) or verifying newly activated checks on the base branch before gating feature tasks.
- **Major.** Task `Steady the UI suite in the check` diverged from its plan step (`plan/maintenance/steady-ui-check`), relied on unverified manual worker self-reports instead of automated checks and unit tests, and incurred disproportionate token and time cost. First, `plan/maintenance/steady-ui-check` required the whole UI suite to pass in the project's check twice in a row on the task's commit (which the check harness does not do—it runs `test:e2e` once after review passes) and to reuse a server only if this checkout started it, whereas the task silently substituted `reuseExistingServer: false` and told the worker to run the whole UI suite twice locally in its worktree and self-report both results. Second, requiring the worker to inject a temporary leak, confirm failure, revert it, and report the outcome is uncommitted, unverifiable from the diff or check receipt, and leaves no automated unit test guarding the shared helper's `max(20%, 1 MB)` failure path. Third, executing multiple full Playwright sweeps inside a `Front End Programmer` (`claude-opus-5-5`, high thinking) session consumed 5,851,794 tokens and 744 s while `Front End Assistant Programmer` (`claude-sonnet-5-5`) was unused.
  - `plan/maintenance/steady-ui-check`: 'A server is reused only if this checkout started it' and 'Done when: the whole UI suite passes in the project's check twice in a row on the task's commit, and the memory tests fail when a leak is made on purpose (shown once, and not committed).'
  - Task `Steady the UI suite in the check`: '`reuseExistingServer: false` is fine', 'Run the whole UI suite yourself, twice, in your worktree... Report both results', and 'Make a leak on purpose once... take the leak back out, and say so in your summary.'
  - `spec/testing` ('Commands'): the whole check runs `npm run test:e2e` once after a review passes, not twice in a row.
  - Task `Steady the UI suite in the check` metrics: 5,851,794 tokens and 744 s working time on `Front End Programmer` (`32f33ac56b60`, `claude-opus-5-5`, high thinking), 1 review round, 0 send-backs, 0 failed checks; `Front End Assistant Programmer` (`b7a04315470b`, `claude-sonnet-5-5`) had 0 finished tasks in this part.
- **Major.** The `plan/maintenance` spec update created a direct contradiction between `spec/data` and `spec/testing`, and several other cross-document spec inconsistencies remain unresolved. When `spec/testing` ('Memory') was updated on 2026-12-04 to allow heap growth of `max(20%, 1 MB)` after double-GC, `spec/data` ('In memory') was not updated and still requires memory use to stay strictly within 20%. Additionally, `spec/goals/fast` still contains the unresolved placeholder '*The exact targets, in seconds, are still to be agreed.*' after 102 tasks and 4 releases (despite `spec/requirements/models-3d` and `spec/testing` setting a 3-second target for typical 3D models up to 20 MB), `spec/summary` omits Live folder entirely, `spec/requirements/packaging` lists no version for Live folder, and `spec/requirements/media` ('H.264 video with AAC audio') is narrower than `spec/libraries` ('H.264/H.265 video with AAC/MP3 audio').
  - 2026-12-04T09:54:41-08:00 plan change modified `plan/maintenance`, `plan/maintenance/steady-ui-check`, and `spec/testing`, omitting `spec/data`.
  - `spec/testing` ('Memory'): 'The heap may grow by at most 20%, or 1 MB, whichever is larger... Each reading collects garbage twice first, through one shared helper.'
  - `spec/data` ('In memory'): 'after stepping through 100 files, memory use is within 20% of what it was after the first 10.'
  - `spec/goals/fast`: '*The exact targets, in seconds, are still to be agreed.*' vs `spec/requirements/models-3d` and `spec/testing` ('within 3 seconds' for typical 3D models up to 20 MB).
  - `spec/summary` lists only First pass through v1.3 with no mention of Live folder; `spec/requirements/packaging` lists release versions only through 1.3.0; `spec/requirements/media` vs `spec/libraries` disagree on mpegts.js video/audio codecs.
- **Major.** `plan/maintenance/steady-ui-check` migrated only a hardcoded list of 9 viewer memory tests to the shared double-GC / `max(20%, 1 MB)` helper, omitting the 100-file mixed-format memory test and earlier viewers (`cad2d`, `image`/`media`) required by `spec/testing`, which leaves unlisted memory tests exposed to the same small-heap flake. In addition, the root `plan` document is stale: it still describes already-shipped releases v1.1, v1.2, and v1.3 as upcoming ('Next come v1.1... v1.2... and v1.3...') and does not mention `plan/maintenance`.
  - `spec/testing` ('Memory') requires both a 100-file Playwright test covering every format family supported by the current release and each viewer's own memory test to use the one shared double-GC helper.
  - `plan/maintenance/steady-ui-check` and task `Steady the UI suite in the check` enumerate only 9 tests: `table`, `text`, `markdown`, `html`, `magick`, `pdf`, `model3d`, `cad3d`, and `splats`.
  - `plan` still reads 'Next come **v1.1** ... **v1.2** ... and **v1.3**' despite `spec/requirements/packaging` noting 1.0.0 through 1.3.0 are shipped and completed tasks `Code review: v1.3` and `Release 1.3.0: licences check`, and `plan` omits `plan/maintenance`.
- **Major.** The Coordinator accumulated extreme token cost (580,171,626 tokens across 590 turns, ~983k tokens/turn) and heavy human approval overhead (192 `command`, 88 `human_task`, and 49 `write_scope_change` requests across 102 tasks), repeatedly bypassing its own MCP tools and existing instructions. Even on 2026-12-04 during Live folder and Maintenance, it triggered 13 separate human-approved `command` prompts to read `agentos/` plan and spec files via raw `Read` or PowerShell `Get-Content` instead of `read_plan`/`read_plan_document`, issued 7 piecemeal shell commands to inspect two check logs and two test files, and earlier ran shell commands inspecting harness-internal directories outside the project workspace. It also issued 29 blank-summary and 16 raw-PowerShell `human_task` approvals and failed to sync `spec/data` despite existing rules forbidding both—suggesting the Coordinator prompt (now carrying 7 dense `Learned from reviews` paragraphs plus long multi-rule bullets) has grown too crowded and needs a full owner-requested Tidy.
  - Coordinator record: 590 turns, 580,171,626 tokens across 102 finished tasks; 192 `command`, 88 `human_task`, 49 `write_scope_change`, 32 `plan_change`, and 12 `guard_command` approvals.
  - Approval log shows 13 human-approved `command` calls on 2026-12-04 reading `agentos/spec/*` and `agentos/plan/*` via `Read` or `Get-Content` instead of `read_plan` / `read_plan_document`.
  - Approval log shows 7 separate human-approved shell commands (`Get-ChildItem`, `Get-Content`, `Select-String`, `Read`) to inspect `afd0e4552c36.log`, `302c15a3aff8.log`, `tests/e2e/table.spec.ts`, and `playwright.config.ts`.
  - Approval log shows `command` calls inspecting harness-internal paths outside the workspace: `D:\Tenuvah-AgentOS\.tenuvah\agents\32df8f4a5a7a\...` and `D:\Tenuvah-AgentOS\.tenuvah\cli-homes\shared\.claude\projects\...`.
  - Approval log contains 29 `human_task` requests with blank summaries and 16 with raw PowerShell pasted as the summary, despite the existing rule in `coordinator` instructions.

## What it proposed

- **Template.** Require checkout-isolated dev-server ports (no cross-checkout server reuse) and base-branch verification before activating automated E2E checks so newly enabled checks cannot collide with concurrent checkouts and break the main branch and feature tasks.

  > The parts a plan starts from, in order, and their steps, each naming the spec section it delivers.
  > 
  > Divide features into independently reviewable user workflows. Separate creation, ordinary editing, duplication or renaming, and conflict recovery when they have different persistence or failure behavior, and split heavy or multi-concern engine steps into separate steps for shared runtime/renderer foundations, format loaders or decoders, security-critical sanitization or rewriting engines (unit-tested against adversarial inputs in isolation), and UI wiring with E2E baselines. For each workflow, name the layers it crosses, its prerequisites, its bounded write scope (including dependency manifests, licence notices and in-app credit baselines when a step adds a shipped library, host integration points, cross-cutting tests, and baselines it must touch, while keeping planner-owned spec files out of worker scopes) and its observable completion criteria. If planning reveals missing backend operations, schedule them as prerequisites rather than absorbing them into a screen task.
  > 
  > ## Foundations
  > 
  > - Repository, ignore rules and active automated checks *(delivers Standards)* — include harness/tool folders in lint and git ignore rules, carve out test fixture folders from broad ignore patterns (such as `*.log`), wire E2E suites into clean-checkout automated check receipts with checkout-isolated dev-server ports (never reusing a server started by another checkout), establish ready-signal waits and explicit timeouts for subprocess and WASM/software-rendered tests under parallel load, and confirm automated check receipts pass on a clean checkout of the base branch before activating them as gates for downstream code tasks
  > - Runtime and platform spike *(delivers Architecture)* — verify target runtime startup, shutdown, packaging and any unverified platform APIs from official docs or source (vendoring key reference docs once if agents work offline) before building features or locking dependent specs
  > - Skeleton of each part *(delivers Architecture)*
  > 
  > ## Core
  > 
  > - Data model *(delivers Data)*
  > - Main features, divided into the workflows above *(delivers Requirements)*
  > 
  > ## Interfaces
  > 
  > - API *(delivers Interfaces)*
  > - Commands or screens *(delivers Interfaces)*
  > 
  > ## Testing
  > 
  > - Unit and integration tests *(delivers Testing)*
  > - End-to-end tests *(delivers Testing)*
  > - Milestone code review *(delivers Standards, Testing)* — a read-only, diff- and module-scoped review of the milestone's changes and integration boundaries before release, turning findings into targeted fix tasks
  > 
  > ## Release
  > 
  > - Licences and third-party notices *(delivers Standards)* — audit actual runtime build outputs for shipped dependencies, compiled-in transitive libraries and bundled data/font assets (including GPL/LGPL source links), matching in-app credits
  > - Packaging *(delivers Requirements)* — split per target platform when the build host cannot cross-compile, separate worktree-safe packaging scripts and unit tests from host-only native builds, and verify real build outputs and smoke tests against the spec
  > - Getting started and developer guides *(delivers Requirements)* — verify documented features, executable names, shortcuts and build/package commands against the current release's code and verified build output, with no unfinished user-facing placeholders
  > - Release check *(delivers Testing)* — verify final built artifacts on each target platform and confirm all release blockers (such as public source links and licence files) are resolved before shipping

- **Coordinator instructions.** Tightens the existing acceptance-evidence and check-activation rule so the Coordinator verifies newly enabled checks on the base branch under concurrent-checkout isolation before gating feature work, aligns plan and task gates with the actual check harness, and uses permanent unit tests instead of uncommitted manual negative checks or redundant full-suite worker runs.

  > Before marking a task ready, map each acceptance command to an automated receipt or a submission field visible to its reviewer, and align plan-step and task verification gates with what the check harness actually executes. Never rely on uncommitted manual negative checks (such as temporarily injecting and reverting a bug or leak) or repeated local full-suite runs inside high-cost worker sessions—encode negative assertions in permanent automated unit tests instead. Check coverage for every permitted language and layer. If a task requires additional validation such as full-suite or loaded runs, arrange its evidence path before dispatch. Treat a check script's deployment and its activation as separate conditions: before enabling a new check (especially an E2E suite) as a gate for active feature tasks, verify it passes cleanly on the base branch under concurrent-checkout isolation (checkout-unique ports, no cross-checkout server reuse) and confirm a later receipt on the exact commit shows the intended commands. When repeated reviews report unavailable evidence, inspect the check configuration and handoff before requesting another worker submission.

- **Coordinator instructions.** Stops the Coordinator from triggering unnecessary human command approvals to read `agentos/` files or run piecemeal shell diagnostics, and explicitly bars inspecting harness-internal directories outside the project workspace.

  > - Read the spec and the plan exclusively with `read_plan` and `read_plan_document` (never via shell commands or raw file reads on `agentos/` that trigger human command approvals), query `search_project_memory` before planning, batch unavoidable read-only diagnostic commands instead of issuing piecemeal approvals, and never inspect harness-internal directories outside the project workspace.

- **Plan.** Aligns `spec/data` with the updated `max(20%, 1 MB)` memory rule in `spec/testing` so the specification no longer contradicts itself.

  > # Data
  > 
  > ## What Prysmix keeps
  > 
  > | What | Where | For how long |
  > |:--|:--|:--|
  > | `recentFiles`: up to 10 paths, newest first, no repeats | tinyjs store, the user's own app-data folder | Until Clear Recent, or a path is found missing |
  > | `windowCentred`: whether the first-run centring happened | tinyjs store | For good |
  > | The window's last size and position | tinyjs (`rememberWindows`) | For good |
  > | Open with entries (written by tinyjs on start) | `HKEY_CURRENT_USER\Software\Classes` (Windows) or `~/.local/share/applications` (Linux) | Until the user removes them after uninstalling Prysmix (see README.txt) |
  > 
  > Nothing else is written: no caches, thumbnails, settings files, logs on disk or telemetry. Deleting the Prysmix folder, its app-data folder, and its Open with entries as README.txt describes leaves no trace.
  > 
  > ## What an edit may change
  > 
  > - Updating the recent list rewrites only `recentFiles`. Other store keys keep their values.
  > - tinyjs's Open with registration touches only Prysmix's own per-user entries, named for `com.tenuvahdesigns.prysmix`. Other apps' entries, the user's default apps, and every other file in `~/.local/share/applications` stay as they were. Prysmix itself writes no Open with entries.
  > - The files Prysmix shows are opened read-only and never written, renamed or touched (their modified time doesn't change).
  > 
  > ## In memory
  > 
  > Only the shown file's data is held. Moving to another file frees it before the next loads, so memory stays flat while browsing a folder: after stepping through 100 files, memory use grows by at most 20% or 1 MB, whichever is larger, over what it was after the first 10 (see `spec/testing`).

- **Plan.** Updates the root plan so v1.1, v1.2, and v1.3 (1.0.0–1.3.0) are recorded as complete rather than upcoming and `plan/maintenance` is reflected in the plan overview.

  > # Plan
  > 
  > Prysmix is built in passes. Foundations (the user interface and its look), **v1** (audio, video and images, with Open with), **v1.1** (2D CAD), **v1.2** (3D meshes, splats and 3D CAD, and the Help menu) and **v1.3** (documents: PDF, Markdown, safe HTML, text and code, and tables; plus the 3D view update and transport-stream/FLV playback) are complete and shipped Windows-only (1.0.0 through 1.3.0). Next comes **Live folder**: Prysmix watches the shown file's folder. Each release ends with a diff- and module-scoped review of that release's changes and integration boundaries by the Reviewer, and its own release step. **Maintenance** (`plan/maintenance`) holds small, cross-cutting check and tooling fixes between features.
  > 
  > Every step is one task, or a few small ones, with a write scope of plain file and folder paths. Every code task passes the project's check: the five commands in the Testing section each round, and the whole check, ending with the UI suite, once its review passes. While working, a worker runs only the tests its change touches.

- **Plan.** Reconciles `plan/maintenance/steady-ui-check` with `reuseExistingServer: false` and the automated check harness, extends the shared helper to all memory tests required by `spec/testing` (including the 100-file mixed-format test and earlier viewers), and replaces the unverifiable manual leak test with a permanent unit test.

  > # Steady the UI suite in the check
  > 
  > The project's check began running `npm run test:e2e` on 2026-12-04, and its first runs failed on `master` too.
  > 
  > - **Port:** `playwright.config.ts` always used port 5173 and reused any server already there, so the check could test another checkout's dev server and fail when it stopped. Each checkout gets its own port, derived from its folder path and overridable by an environment variable. Never reuse an existing server (`reuseExistingServer: false`), and keep `--strictPort` so a taken port fails at once and loudly.
  > - **Memory tests:** every memory test in `tests/e2e` (the 100-file mixed-format test plus every viewer's memory test, including v1/v1.1 viewers as well as table, text, Markdown, HTML, ImageMagick, PDF, 3D, 3D CAD and splats) uses one shared helper. It collects garbage twice before reading the heap, and allows growth of 20% or 1 MB, whichever is larger, as the Testing section's Memory rule says. The threshold logic is covered by an automated unit test verifying both passing growth and failure above `max(20%, 1 MB)`. Graphics-card and worker checks stay as they are. If the table test still grows by more than 1 MB, that's a real leak, and the table viewer is fixed.
  > - **Prerequisites:** none.
  > - **Write scope:** `playwright.config.ts`, `tests/e2e`, `tests/unit`, `src/frontend/viewers/table.ts`.
  > - **Done when:** the unit test proves the shared heap-growth helper fails when growth exceeds `max(20%, 1 MB)`, and the whole check (ending with `npm run test:e2e`) passes on the task's commit.

- **Plan.** Adds Live folder (and v1.3's transport-stream/FLV playback) to `spec/summary` so the summary stays consistent with `spec/architecture`, `spec/interfaces`, `spec/requirements/opening-files`, and `spec/requirements/media`.

  > # Summary
  > 
  > Prysmix (`com.tenuvahdesigns.prysmix`) by Tenuvah Designs is a free, open-source (GPLv3), single-window media, model and document viewer for Windows and Linux. It runs on tinyjs: a txiki.js backend with the operating system's own WebView as its frontend. It is written in TypeScript and built with Vite. It started from the human's JavaScript prototype.
  > 
  > **Releases:**
  > 
  > - **First pass:** the user interface and its look (splash screen, HUD, navigation chevrons, menus, About box, error card), before any viewing works.
  > - **v1:** audio and video through the WebView's native HTML5 player, streamed from disk, and 2D images: common formats through the WebView, the long tail (PSD, EXR, HEIC, camera RAWs and others) through ImageMagick WASM.
  > - **v1.1:** 2D CAD drawings (DXF and DWG) through LibreDWG WASM, with a top-down view, layers and a dark/light sheet.
  > - **v1.2:** 3D meshes and splats through Three.js, 3D CAD (STEP, IGES, BREP) through OpenCascade WASM, and a Help menu with Keys and Make Default.
  > - **v1.3:** documents (PDF through pdf.js, Markdown, a safe HTML preview, text and source code with highlighting, and CSV/TSV tables), transport-stream and FLV video playback, and a 3D view update (free 360° rotation, wireframe, brightness, background, grid, reset view).
  > - **Live folder:** watches the shown file's folder and keeps the stepping list up to date without restarting or reopening.
  > 
  > **How it's used:** a file opens from a double-click, the command line, drag and drop, File → Open or Open Recent (the last 10 files). With no file, it shows a splash screen. The arrow keys and the on-screen chevrons step through every supported file in the same folder, in natural order, wrapping round at the ends, with the list updated automatically as files in that folder change. A small floating HUD offers a Snip tool that copies a region to the clipboard, an External Edit button that opens the file in the system's default app, a Buy Me a Coffee button, and controls suited to each kind of file. A file that can't be shown gets an error card explaining why.
  > 
  > **What it keeps:** only the recent-files list and the last window size and position (the window starts centred the first time). There are no saved settings: view choices such as the 3D background last only until Prysmix closes.
  > 
  > **How it's shipped:** a self-contained zip for Windows (and one for Linux once a Linux machine is available to build and test it), with no dependencies to install. Each release's complete source ships beside it as a source zip.
