---
type: Evaluation
title: Evaluation of plan/v1-1
description: 8 findings and 9 proposals.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T16:39:03.601738+00:00'
---

# Evaluation of plan/v1-1

Why: Every task of plan/v1-1 is finished: 9 tasks, 8 merged and 1 cancelled.

## What it found

- **Major.** The two core v1.1 implementation steps were dispatched as oversized monolithic tasks instead of small, independently reviewable slices, consuming 56% of v1.1 worker and reviewer tokens and letting 8 defects slip past per-task review into master.
  - DXF and DWG loading combined LibreDWG dependency/Vite WASM setup, 15+ entity types, nested INSERT transforms and cycle guards, label rendering, WASM disposal, DXF/DWG fixtures, and unit tests into one task (12,905,836 tokens, 1,186 s); it passed round 1 with 0 findings yet still carried Code review: v1.1 findings 1, 2, 3, 5, and 7.
  - 2D CAD viewer combined the flat camera/pan/zoom/fit, readout, toolbar, light/dark sheet with colour 7 flipping, Layers drawer, Snip snapshot, dispose, registry wiring, CURRENT_RELEASE bump, tinyjs.json fileExtensions, CSS, unit tests, and E2E baselines into one task (17,840,266 tokens, 1,503 s, 2 review rounds, 1 send-back, 1 write_scope_change) yet still left Code review: v1.1 findings 4, 5, 6, and 8.
  - Cleaning up those two tasks required Code review: v1.1 (10,024,219 tokens, 1,107 s) plus three follow-up fix tasks (6,505,854 tokens total), whereas all three small fix tasks passed in 1 review round with 0 send-backs.
- **Major.** Task write scopes repeatedly omitted files named in the task's own description or affected by downstream parity and screenshot baselines, causing write_scope_change interruptions on 3 of the 8 v1.1 worker tasks (37.5%) and 16 times project-wide despite an existing pre-dispatch check rule.
  - 2D CAD viewer triggered a write_scope_change because plan/v1-1/cad2d-viewer (src/frontend/viewers/cad2d.ts, src/frontend/cad2d, src/shared/formats.ts, tests/e2e/cad2d.spec.ts) omitted src/frontend/viewers/registry.ts, tinyjs.json, src/frontend/viewers/cad2d.css, tests/unit/cad2d-viewer.test.ts, and E2E snapshot baselines even though the task description explicitly required registry.ts, tinyjs.json, a unit test, and baselines.
  - plan/v1-1/cad2d-loader omitted src/frontend/cad2d/entities.ts and tests/fixtures/README.md from its plan write scope even though the task prompt required both.
  - Both Release 1.1.0: licences and About and Release 1.1.0: version and guide triggered write_scope_change, showing that plan/v1-1/release's write scopes missed cross-cutting touchpoints (such as About UI, tests, and screenshot baselines updated by credits or version bumps).
  - Project-wide write_scope_change total reached 16.
- **Major.** Running the v1.1 milestone gate as a read-only 'whole-code review of master' (plan/v1-1/code-review) with Write scope: none burned over 10M tokens scanning the entire repository and could only end by cancelling the task via a human approval—a pattern mandated by the root plan document that will repeat in v1.2.
  - The root plan document mandates that both v1.1 and v1.2 end with 'a whole-code review by the Reviewer'.
  - Code review: v1.1 instructed the Reviewer to perform 'A whole-code review of master once the v1.1 (2D CAD) steps have merged' with Write scope: none, spending 10,024,219 tokens and 1,107 s—nearly as much as implementing the entire CAD loader.
  - Because a read-only review produces no mergeable commits, it ended as cancelled via (human_task, approved) Code review: v1.1 (repeating (human_task, approved) Code review: v1), leaving Reviewer (318d17ede27d) recorded with 1 finished task, 1 of them cancelled.
- **Major.** Systems Programmer (32f33ac56b60, claude-opus-5-5) showed disproportionately high token burn and defect leakage across v1.1 compared to Systems Programmer 2 (b7a04315470b, claude-sonnet-5-5), yet the Coordinator continued assigning both large feature tasks and routine release edits to it without requesting an agent review.
  - Systems Programmer (32f33ac56b60) spent 37,000,357 tokens across 4 v1.1 tasks (67.5% of all v1.1 worker and reviewer tokens), versus 6,470,231 tokens across 3 tasks with 0 send-backs for Systems Programmer 2 (b7a04315470b).
  - On the routine Release 1.1.0: licences and About task, Systems Programmer consumed 4,367,023 tokens and 588 s—2.36x the tokens and 2.24x the time of Systems Programmer 2 on Release 1.1.0: version and guide (1,851,609 tokens, 263 s).
  - Across DXF and DWG loading and 2D CAD viewer, Systems Programmer produced 10 review findings (2 in 2D CAD viewer round 1 plus findings 1-8 in Code review: v1.1), including unguarded optional fields causing NaN/TypeError, databaseToGroup running outside try/catch without freeing partial Three.js resources, hard-coded CSS values instead of design tokens, and a cad2d-viewer.test.ts listener mock that failed to match { fn, capture } on removal.
- **Major.** Task descriptions and acceptance criteria omitted explicit spec requirements that directly surfaced as review findings, and a fix task propagated a CSS token-coupling anti-pattern previously flagged in design review.
  - DXF and DWG loading stated 'ASCII DXF can be written by hand' and omitted a binary DXF fixture from acceptance criteria even though spec/requirements/cad-2d specifies '.dxf (ASCII and binary) and .dwg', leading directly to Code review: v1.1 finding 5 ('none covers binary DXF').
  - 2D CAD viewer omitted checks for the 640x480 minimum window layout (spec/requirements/ui-shell), Snip-active hiding of viewer overlays (spec/requirements/snip-and-edit), design-token adherence, non-mocked colour-7 text flipping, and extending spec/testing's 100-file memory test with CAD fixtures, leading to round 1 finding on cad2d.css and Code review: v1.1 findings 4, 5, and 8.
  - 2D CAD design additions requested tooltips only on the three toolbar buttons, omitting All and None despite spec/standards requiring a visible tooltip on every button (round 1 finding on design/cad-layers.html).
  - Release 1.1.0: version and guide omitted the R (re-fit) shortcut from release/README.txt even though spec/requirements/cad-2d specifies 'R also re-fits' and 2D CAD viewer implemented it.
  - v1.1 review fixes: CAD Layers drawer layout instructed porting --measure-198px and --measure-66pct into styles.css for the CAD drawer, directly contradicting the earlier design-review warning on design/viewer.css against coupling CAD drawer layout to unrelated print/disc tokens.
- **Major.** The Coordinator repeatedly violated its own request_human_action summary rule—issuing blank summaries and raw PowerShell script snippets as summaries—while incurring very high orchestration overhead across the project.
  - During v1.1 release wrap-up, the Coordinator issued an empty-summary human_task (continuing 25+ earlier blank human_task entries) and two human_task requests whose summaries were raw PowerShell scripts ('$ErrorActionPreference=\'Stop\'; $p=\'B:\\Development\\AgenticOSProjects\\Prysmix\'; Se…', one approved and one still pending), violating its own instruction to always give request_human_action a clear non-empty summary naming the task and purpose.
  - Across 54 finished tasks, the Coordinator consumed 375 turns and 333,638,719 tokens (~6.18M tokens per task), issuing 73 human_task requests and 109 command requests.
- **Major.** spec/goals/fast remains unquantified after v1 shipped and v1.1 finished, leaving the performance goal untestable before v1.2 introduces heavier 3D meshes, Gaussian splats, and OpenCascade WASM.
  - spec/goals/fast still ends with '*The exact targets, in seconds, are still to be agreed.*'
  - spec/testing defines no latency threshold or timing check for launch, drop, or folder stepping.
  - The software specification template requires quantifying measurable goals before locking dependent steps.
- **Minor.** Three specification documents drifted out of sync with v1 and v1.1: spec/libraries retains a resolved v1 open point, spec/requirements/opening-files omits three v1.1 keyboard shortcuts from its master table, and spec/testing retains stale manual-check wording.
  - spec/libraries (Open points) still states that 'The Snip task checks that it takes a PNG image before building on it', even though Snip shipped in v1 (1.0.0), spec/interfaces already specifies 'clipboard.write (PNG as base64)', and Snip was extended to 2D CAD in v1.1.
  - spec/requirements/opening-files (Keyboard) lists F for 2D CAD but omits R (re-fit), B (dark/light sheet), and L (Layers drawer) from spec/requirements/cad-2d.
  - spec/testing (Commands) still says 'Until AgentOS runs them on each submission itself, the human runs them with one click in the task's folder as the evidence for its merge', whereas all 8 v1.1 worker/design tasks ran automated checks directly (Checks failed: none) with zero human check-running tasks.

## What it proposed

- **Coordinator instructions.** Proactively splitting multi-concern plan steps before dispatch prevents 12M-18M-token monolithic tasks whose diffs overwhelm per-task review and leak defects into expensive post-merge review and rework loops.

  > - Keep tasks small: one a reviewer can read in one sitting, with a write scope of a few files or one folder. A small change is checked and reviewed sooner, conflicts less and fails in fewer places. Before dispatch, split any multi-concern plan step into separate tasks—for example separating dependency/runtime setup and fixtures, core parser or engine logic, UI/CSS controls, and integration wiring with E2E baselines—rather than dispatching a monolithic feature task and waiting for AgentOS to flag a large change.

- **Coordinator instructions.** Auditing description-named files, spec clauses, and downstream parity/baseline ripple touchpoints before dispatch eliminates preventable mid-task write_scope_change requests and catches missing format fixtures, shortcuts, tooltips, and responsive/overlay checks before code merges.

  > Design tasks with clear boundaries and non-overlapping write scopes using plain file and folder paths only (never globs or wildcards such as `src/**` or `tsconfig.*.json`), auditing before dispatch that every file named in the task description, every applicable spec requirement (formats, shortcuts, accessibility tooltips, minimum-size responsive states, overlay interactions, and cross-cutting memory/parity tests), and every downstream ripple touchpoint (registries, stylesheets, version/credits views, unit/E2E tests, ignore files, baselines, and parent folders for new files) is covered in both the acceptance criteria and the write scope. When turning review findings into fix tasks, check earlier review notes on the same files so a fix does not propagate a previously flagged design anti-pattern.

- **Coordinator instructions.** Scoping milestone reviews to the milestone's diff and integration boundaries avoids burning 10M+ tokens re-reading unchanged repository code while keeping the review focused on newly introduced risks.

  > - Ensure review and validation tasks are wired into the DAG where critical merges or security/architecture gates are required. Scope milestone reviews to the milestone's diff, touched modules, and integration boundaries rather than asking for a whole-repository review of `master`.

- **Coordinator instructions.** Explicitly barring blank summaries and raw shell snippets in request_human_action summaries stops the Coordinator from sending opaque approval prompts to the human.

  > Always give `request_human_action` a concise plain-language summary naming the task and purpose—never leave the summary blank or paste raw shell commands into it—and when you need more than one thing, batch them into `steps`: each command, with its folder and whether it needs administrator, and each Start, Cancel or Stop, in order.

- **Agent review.** Systems Programmer (32f33ac56b60, claude-opus-5-5) consumed 37,000,357 tokens across 4 v1.1 tasks (including 4,367,023 tokens on the routine Release 1.1.0: licences and About task vs. 1,851,609 tokens for Systems Programmer 2 on version and guide) and left 10 review findings across DXF and DWG loading and 2D CAD viewer, including defensive-coding, resource-disposal, design-token, and test-mock defects.
- **Plan.** Updating the root plan replaces the whole-code review requirement with a diff- and module-scoped review so v1.2 does not repeat v1.1's 10M-token full-repository review.

  > # Plan
  > 
  > Prysmix is built in passes. Foundations (the user interface and its look), **v1** (audio, video and images, with Open with) and its Release are complete: 1.0.0 shipped Windows-only, and those parts are deprecated. Next come **v1.1** (2D CAD) and **v1.2** (3D meshes, splats and 3D CAD), each ending with a diff- and module-scoped review of that release's changes and integration boundaries by the Reviewer and its own release step.
  > 
  > Every step is one task, or a few small ones, with a write scope of plain file and folder paths. Every code task runs the five checks in the Testing section.

- **Plan.** Retires the resolved v1 Snip clipboard open point from spec/libraries so Open points accurately reflects only unresolved v1.2 questions.

  > # Supported libraries
  > 
  > Every library Prysmix ships or builds with, what it's for, the release that first needs it, and its licence. Prysmix is GPLv3, so every shipped library must be GPLv3-compatible.
  > 
  > ## Runtime
  > 
  > | Library | What it does in Prysmix | Release | Version | Licence |
  > |:--|:--|:--|:--|:--|
  > | **tinyjs** ([github.com/tarwin/tinyjsapp](https://github.com/tarwin/tinyjsapp)): txiki.js backend + native WebView | The app shell: window, menus, dialogs, clipboard, store, drag and drop, file associations, single instance, the bridge between backend and frontend, and the build (`tinyjs dev`, `tinyjs build`) | First pass | v0.78.0 | MIT |
  > | **txiki.js** | The JavaScript runtime behind tinyjs: file reading, folder listing | First pass | bundled with tinyjs | MIT |
  > | **WebView2** (Windows) | Renders the frontend and plays audio and video natively | First pass | built into Windows 11 | Microsoft runtime licence, redistributable |
  > | **WebKitGTK 4.1** (Linux) | Renders the frontend and plays audio and video through GStreamer | First pass | system package (`libwebkit2gtk-4.1-0` on Debian/Ubuntu) | LGPL-2.1 |
  > | **@imagemagick/magick-wasm** | Decodes the long tail of 2D images (PSD, EXR, HEIC, TIFF, TGA, DDS, camera RAWs and others) to show in a canvas | v1 | 0.0.34 | Apache-2.0 |
  > | **@mlightcad/libredwg-web** (LibreDWG) | Parses DWG and DXF drawings into entities | v1.1 | 0.9.7 | GPL-3.0 |
  > | **three** (Three.js) and its example loaders | Draws 2D CAD in a top-down view (v1.1); draws 3D meshes with orbit controls and studio lighting, and loads glTF, OBJ, FBX, STL, PLY, 3MF, DAE, 3DS and USDZ (v1.2) | v1.1 | 0.172.0 | MIT |
  > | **@mkkellogg/gaussian-splats-3d** | Renders Gaussian splats (`.splat`, `.ksplat`, `.spz`) inside the Three.js view | v1.2 | to pin | MIT |
  > | **occt-import-js** (OpenCascade) | Turns STEP, IGES and BREP CAD into meshes for Three.js | v1.2 | 0.0.23 | LGPL-2.1 |
  > 
  > ## Build and test only (not shipped)
  > 
  > | Library | What it's for | Licence |
  > |:--|:--|:--|
  > | TypeScript | Language and type checking | Apache-2.0 |
  > | Vite | Dev server and bundler | MIT |
  > | ESLint with typescript-eslint | Lint | MIT |
  > | Vitest | Unit tests | MIT |
  > | Playwright | User-interface tests | Apache-2.0 |
  > 
  > ## Rules
  > 
  > - A library joins this list, through a spec change, before any code uses it.
  > - Each shipped library's licence text goes into `THIRD_PARTY_LICENSES.txt` and its name into the About box's credits.
  > - Shipped versions are pinned exactly in `package-lock.json`, and tinyjs's version in the getting-started guide for developers. An upgrade is its own task, with the checks re-run.
  > - A library only needed by a later release isn't shipped in an earlier one.
  > - WASM engines free each file's memory when the user moves to another file (see the Light and steady goal).
  > - What the operating system's WebView provides (codecs, image formats) differs between Windows and Linux. A format the WebView can't play gets the error card, never a blank screen.
  > 
  > ## Decided
  > 
  > - **tinyjs** is MIT, so it can ship inside a GPLv3 app.
  > - **WebKitGTK 4.1** isn't bundled. It's the one thing Linux users need, which desktop distributions normally include, and README.txt names it.
  > - **Images on the clipboard:** confirmed in v1 that `clipboard.write` accepts a base64-encoded PNG (see `spec/interfaces`), as used by Snip.
  > 
  > ## Open points
  > 
  > - **The splat library** is proposed. Its fit with Three.js 0.172 is checked in its v1.2 task before it's adopted.

- **Plan.** Adds the v1.1 2D CAD keyboard shortcuts (R, B, L) to the master Keyboard table so spec/requirements/opening-files matches spec/requirements/cad-2d.

  > # Opening files and navigation
  > 
  > How a file gets into Prysmix, how the user moves between files, and what they see when it can't be shown.
  > 
  > ## Ways to open a file
  > 
  > 1. **Double-click, Open with, or the command line** (`prysmix <path> [more paths]`). Prysmix starts showing the file. If Prysmix is already running, the running window shows it instead and comes to the front: there is only ever one Prysmix. With several paths, the first supported one is shown.
  > 2. **Drag and drop** onto the window. A dropped file replaces what's shown. A dropped folder shows the first supported file in it, in natural order. Several dropped files: the first supported one.
  > 3. **File → Open… (`Ctrl+O`)**: the system's open dialog, filtered to supported files.
  > 4. **File → Open Recent**: the last 10 files opened, newest first, then **Clear Recent**.
  > 
  > ## Stepping through a folder
  > 
  > - `←` / `→` and the on-screen chevrons show the previous or next supported file in the shown file's folder.
  > - Order is **natural** and case-insensitive: `img2.png` comes before `img10.png`, and `B.jpg` sorts with `b.jpg`.
  > - Every supported type counts, so a folder of photos and videos steps through both.
  > - Stepping **wraps round**: after the last file comes the first, and before the first comes the last.
  > - Hidden files (names starting with `.`) and sub-folders are skipped.
  > - The folder is listed when a file is opened from outside it (any of the four ways above). Stepping uses that list. A file that has vanished since gets the error card, and the next step carries on from it.
  > - When the shown file is the only supported file in its folder, the chevrons show dimmed and the arrow keys do nothing.
  > - `←` / `→` always step files, even while a video plays. Seeking is done with the player's own bar.
  > 
  > ## While a file loads
  > 
  > - The title becomes `Prysmix — <file name>` at once, and the loading pill shows until the file is on screen.
  > - The previous file's view is closed and its memory freed before the next one loads.
  > - If the user opens or steps to another file before the first has finished loading, the first is abandoned: only the newest request ever reaches the screen.
  > 
  > ## When a file can't be shown
  > 
  > The error card shows the file's name and one plain sentence. The Edit button stays available, so the user can try their default app.
  > 
  > | Situation | What the card says |
  > |:--|:--|
  > | The extension isn't one Prysmix supports | This file type isn't supported. |
  > | Supported in a later release | Viewing this file type is coming soon. |
  > | The file can't be found (moved or deleted) | This file can't be found. It may have been moved or deleted. |
  > | Prysmix isn't allowed to read it | Prysmix doesn't have permission to open this file. |
  > | It fails to decode | This file looks damaged, or it's in a version of the format Prysmix can't read. |
  > | The WebView can't play the codec | This video (or audio) uses a format your computer can't play. |
  > | It's too large to show | This file is too large for Prysmix to show. |
  > 
  > ## Recent files
  > 
  > - A file joins the list when it's shown successfully or gets an error card other than "can't be found".
  > - Opening a recent file that can't be found shows that card and removes it from the list.
  > - The list never holds the same path twice, and never more than 10.
  > 
  > ## Keyboard
  > 
  > | Key | Does |
  > |:--|:--|
  > | `Ctrl+O` | Open… |
  > | `←` `→` | Previous / next file |
  > | `F` | Fit to the window (images, 2D CAD, 3D) |
  > | `R` | Re-fit (2D CAD) |
  > | `1` | Actual size (images) |
  > | `B` | Toggle dark / light sheet (2D CAD) |
  > | `L` | Toggle Layers drawer (2D CAD) |
  > | `Space` | Play / pause (audio and video) |
  > | `S` | Start a Snip |
  > | `Esc` | Cancel a Snip, close the About box |

- **Plan.** Removes stale manual check-execution wording and encodes the 640x480 layout, Snip overlay-hiding, and per-release memory-test coverage checks so v1.2 viewer tasks test them upfront.

  > # Testing
  > 
  > ## Commands
  > 
  > `npm ci`, then `npm run typecheck`, `npm run lint`, `npm test` (Vitest), `npm run build` and `npm run test:e2e` (Playwright). Every code task runs all five automatically on submission and reports how each ended.
  > 
  > ## Unit tests (Vitest)
  > 
  > - `formats.ts`: every listed extension maps to its viewer and release; upper case; no extension; unsupported.
  > - Natural sort, hidden-file filtering and wrap-round stepping.
  > - Recent-files rules: newest first, no repeats, at most 10, missing files removed, `null` and omitted read as `[]`.
  > - Stored values: each omitted, `null` and empty case in the Interfaces table, and that writing one key leaves the others unchanged.
  > - Open with: `tinyjs.json`'s `fileExtensions` matches the extensions `src/shared/formats.ts` supports, with no extras and none missing.
  > - Each viewer's `dispose()` frees what `load()` made (spies on `dispose`, `revokeObjectURL`, WASM frees, Three.js `dispose`).
  > - Bridge byte transfer round-trips binary data unchanged.
  > 
  > ## UI tests (Playwright, mocked bridge)
  > 
  > - Every opening path (launch, second launch, drop of file and folder, Open…, Open Recent) shows the right file and title.
  > - Stepping order, wrap-round, dimmed chevrons, and that a slow load overtaken by a newer one never reaches the screen.
  > - Each error card's sentence for its cause.
  > - Each viewer with real fixture files from `tests/fixtures`: it shows the file, and its controls work (fit, actual size, zoom, pan, play/pause, CAD layers and sheet, 3D orbit and fit).
  > - Snip: copies a PNG of the selected size through the bridge, cancels with `Esc`, hides viewer-owned overlays while active, and is disabled where it should be.
  > - Minimum window size (`640 × 480`): viewer controls and drawers stay visible without overlapping navigation chevrons or the HUD.
  > - Screenshot baselines for each viewer's state at 1024 × 768.
  > 
  > ## Fixtures
  > 
  > `tests/fixtures` holds one small file per supported format family, each made for the project or under a licence that allows it to be shipped in a GPLv3 repo, listed with its source in `tests/fixtures/README.md`. No fixture is over 2 MB.
  > 
  > ## Memory
  > 
  > A Playwright test steps through 100 fixture files—covering every format family supported by the current release—and checks the JS heap after the last is within 20% of after the tenth (where the browser exposes it).
  > 
  > ## Manual release check
  > 
  > Before each release, on a clean Windows 11 machine, and on Ubuntu with GNOME for any release that ships a Linux zip: unzip and start; open by double-click, Open with (confirming Prysmix appears under Open with and isn't made the default), drop, Open… and Recent; step a mixed folder; one file of each format family; Snip into another app; Edit; check nothing is written outside the Data section's list; check the source zip unzips and holds the source. The results go in the release task's summary.
