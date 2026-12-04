---
type: Evaluation
title: Evaluation of plan/v1-2
description: 10 findings and 10 proposals.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T23:34:01.419948+00:00'
---

# Evaluation of plan/v1-2

Why: Every task of plan/v1-2 is finished: 12 tasks, 11 merged and 1 cancelled.

## What it found

- **Major.** The Coordinator dispatched monolithic, multi-concern feature tasks in plan/v1-2 instead of splitting them before dispatch, directly violating its own task-sizing instructions and offloading decomposition onto the worker via a passive 900-line warning.
  - 3D mesh viewer (plan/v1-2/model3d-viewer) packed the shared Three.js view, 10 mesh format loaders, bundled Draco/meshopt/KTX2 decoders, .ply splat detection, two new error cards, Playwright SwiftShader setup, E2E baselines, memory tests, fixtures, and CURRENT_RELEASE/tinyjs.json updates into one task that consumed 35,644,504 tokens (~42% of all v1.2 task tokens) and 2,739 s of working time.
  - The 3D mesh viewer task prompt explicitly offloaded splitting to the worker ('If the change grows past about 900 lines of code (not counting fixtures and baselines), tell the Coordinator so it can be split'), contradicting the Coordinator instruction to split multi-concern plan steps before dispatch rather than waiting for a large change.
  - 3D mesh viewer was sent back in round 1 for 3 defects (model3d.ts abort/constructor leak, model3d.spec.ts 20 s stall, view.ts zero-size bounding box) and still leaked 4 more defects into Code review: v1.2 (findings 2, 3, 4, and 7).
  - 3D CAD parts (plan/v1-2/cad3d) similarly combined dependency pinning (occt-import-js 0.0.23), Web Worker/WASM bundling, CAD mesh conversion, viewer wiring, fixtures, unit tests, E2E tests, and memory tests into one 14,123,451-token, 1,226 s task with 2 write_scope_change requests.
- **Major.** Plan-step and task write scopes in plan/v1-2 systematically omitted required files—dependency manifests, viewer integration files, cross-cutting memory tests, screenshot baselines, fixture scripts, and verified repository filenames—causing write-scope changes on 9 of 10 write tasks.
  - 14 write_scope_change requests occurred across 9 of the 10 write tasks in plan/v1-2 (45% of the project's 31 total write_scope_change requests across 68 tasks): Gaussian splats (4), 3D CAD parts (2), Release 1.2.0: version and guide (2), and 1 each on Safe paths, 3D mesh viewer, Help menu, 3D privacy and texture tests, Make Default on Linux, and Release 1.2.0: licences and About.
  - plan/v1-2/splats omitted src/frontend/viewers/model3d.ts and the memory E2E test file from its write scope despite Done-when requiring splats to show in the shared 3D view and the memory test to cover splats; Gaussian splats hit 4 write_scope_change requests and took 12,226 s.
  - plan/v1-2/cad3d omitted package.json and package-lock.json (despite requiring occt-import-js pinned at 0.0.23), src/frontend/viewers/model3d.ts, and the memory E2E test file, and restricted src/frontend/three to two individual filenames even though the implementation added cad3d-parts.ts.
  - plan/v1-2/release part 2 omitted tests/e2e and baselines even though the task prompt acknowledged 'If a baseline shows the version and needs refreshing, tell the Coordinator.'
  - v1.2 review fixes: Make Default on Linux wrote 'If the existing help spec file has another name, use it and say so,' proving actual filenames were not checked before locking the write scope.
- **Major.** spec/testing and plan falsely state that all five checks—including npm run test:e2e—run automatically on every code task submission, whereas the daemon's automated test receipt only ran four (npm ci, typecheck, lint, test, build), forcing all 10 v1.2 code tasks to rely on manual worker self-reporting and causing a review rejection.
  - spec/testing states: '`npm ci`, then `npm run typecheck`, `npm run lint`, `npm test` (Vitest), `npm run build` and `npm run test:e2e` (Playwright). Every code task runs all five automatically on submission and reports how each ended.' (Edited 2026-12-03T08:42:55 to remove stale manual check-execution wording.)
  - Safe paths for files beside a 3D model, round 1 finding on package.json: 'the test receipt only ran npm ci, typecheck, lint, test, and build (and the worker noted test:e2e was not run).'
  - Every code task in plan/v1-2 (10 of 10) still explicitly instructed workers to 'Run npm run typecheck, lint, test, build and test:e2e, and report each,' contradicting both spec/testing and the Coordinator's Learned-from-reviews rule to map every acceptance command to an automated receipt.
- **Major.** Acceptance criteria for v1.2 viewer tasks omitted key negative, privacy, and observable-output checks (damaged-file error cards for meshes/splats, active-bound refused references with zero off-origin network-request assertions, and rendered-pixel verification for textures), allowing 7 real bugs to pass per-task reviews and reach Code review: v1.2.
  - Code review: v1.2 (diff-scoped, 6,086,662 tokens) uncovered 7 defects in already-merged v1.2 tasks, requiring 3 rework tasks totaling 8,530,168 tokens and 1,809 s.
  - Finding 2 (v1.2 review fixes: 3D loading): damaged .obj, .stl, and .ply files rendered a blank canvas instead of the damaged error card because plan/v1-2/model3d-viewer and its task omitted damaged-file tests (unlike plan/v1-2/cad3d).
  - Finding 3 (v1.2 review fixes: 3D privacy and texture tests): tests/fixtures/model3d/references.gltf placed refused URLs ('../outside.png', 'https://example.com/clay.png', 'C:\Windows\clay.png') on unused materials so GLTFLoader never requested them, and model3d.spec.ts, splats.spec.ts, and cad3d.spec.ts never attached page.on('request') to assert zero off-origin requests.
  - Finding 7 (v1.2 review fixes: 3D privacy and texture tests): model3d.spec.ts verified sibling texture loading only via readFileBytes call logs without checking rendered pixels.
  - Findings 1, 4, and 5 (v1.2 review fixes: 3D loading): splat .ply files were read twice across the bridge, signal.throwIfAborted() was missing after fileSize, and splats.ts kept up to 200 MB object URLs alive until file close.
- **Major.** The Make Default popup specification was split inconsistently across spec/requirements/ui-shell (Windows-only wording and button) and spec/requirements/open-with (Linux-specific wording with no button), causing plan/v1-2/design, plan/v1-2/help-menu, and the Help menu task to omit the Linux behavior.
  - spec/requirements/ui-shell ('Make Default popup (v1.2)') describes only Windows Settings instructions and the 'Open Default apps settings' button, with no mention of Linux.
  - spec/requirements/open-with ('Make Default helps the user do it (v1.2)') states: 'On Linux, until a Linux release ships, the popup explains the file manager's "Open with → Set as default" and has no button.'
  - plan/v1-2/design, plan/v1-2/help-menu, and the Help menu, Keys and Make Default task prompt all omitted the Linux requirement.
  - The omission passed initial review and was caught only in Code review: v1.2 (finding 6), requiring follow-up task v1.2 review fixes: Make Default on Linux (2,200,479 tokens, 333 s, 1 write_scope_change).
- **Major.** plan/v1-2/model3d-viewer contradicted the design dispatched in its first task (Safe paths for files beside a 3D model), specifying a backend sibling-file read in src/backend and src/shared/bridge.ts while the task asked for a pure helper in src/shared with no backend changes, directly fueling a 3-round review bounce.
  - plan/v1-2/model3d-viewer says: 'This may be cut as two tasks: the backend's sibling-file read (src/backend, src/shared/bridge.ts and its unit tests) first, then the viewer' and omits src/shared/siblings.ts (or src/shared) from its write scope.
  - The dispatched task Safe paths for files beside a 3D model instead asked: 'Add a pure function in src/shared (for example siblings.ts)... Change no other behaviour.'
  - Round 1 review of Safe paths rejected src/backend/beside.ts (wrong folder) and unrequested api.readFileBeside additions in src/backend/main.ts and src/shared/bridge.ts, contributing to 3 review rounds, 2 send-backs, 1 write_scope_change, and 2,432,979 tokens for a small pure utility.
- **Major.** Systems Programmer 2 (b7a04315470b, claude-sonnet-5-5) underperformed on requirement adherence, path-security edge cases, and review-fix follow-through, accounting for 3 of the 4 send-backs in plan/v1-2 despite taking smaller tasks than Systems Programmer (32f33ac56b60).
  - Systems Programmer 2 (b7a04315470b): 5 finished tasks, sent back 3 times (16,815,158 tokens), compared to Systems Programmer (32f33ac56b60): 5 larger tasks, sent back once.
  - On Safe paths for files beside a 3D model (3 rounds, 2 send-backs), round 1 reported 7 findings: missing percent-decoding enabling traversal bypasses (%2e%2e/secret.png, ..%2fsecret.png, %2fetc/passwd), rejecting data: URIs instead of returning a marker, rejecting allowed a/../b paths, placing code in src/backend/beside.ts and adding unrequested api.readFileBeside, duplicating joinPath, and omitting test:e2e; round 2 still left the explicitly flagged joinPath duplication unfixed ('Earlier finding not fixed').
  - On Release 1.2.0: version and guide (2 rounds, 1 send-back), round 1 reported 3 omissions in release/README.txt: omitted videos from Snip, omitted the R key despite an explicit acceptance criterion to match src/frontend/help, and failed to update section 4's heading after adding 3D models.
  - On Gaussian splats (12,226 s working time, 4 write_scope_change requests), Code review: v1.2 later caught a double bridge read on splat .ply files and a 200 MB object-URL retention leak in splats.ts.
- **Major.** spec/interfaces, spec/architecture, and spec/libraries drifted behind v1.2 implementation changes rather than being updated before or immediately upon merge, forcing late reactive patches and giving stale library/licence details to Release 1.2.0.
  - spec/interfaces omits the fileSize backend call (referenced at model3d.ts:43-46 in v1.2 review fixes: 3D loading) and states the frontend uses only store, menu, dialog, win, clipboard, app.shell.open (for a file or browser URL), quit, and log ('Nothing else'), omitting ms-settings:defaultapps and platform detection (tiny.system or platform check, cited in Make Default on Linux).
  - spec/architecture omits file size checks from Backend responsibilities, omits the v1.2 WebGL 2 error from load(file, signal)'s typed error list, and omits the 3D Fit control from optional HUD controls.
  - spec/libraries requires 'A library joins this list, through a spec change, before any code uses it,' yet fflate, ktx-parse, and zstddec were added post-hoc at 2026-12-03T10:17 after 3D mesh viewer used them; Release 1.2.0: licences and About was told 'zstddec (MIT)' with no version for @mkkellogg/gaussian-splats-3d; zstddec's MIT AND BSD-3-Clause licence was only fixed at 15:21 and @mkkellogg/gaussian-splats-3d 0.4.7 was only recorded at 15:26 after both release tasks had already merged.
- **Minor.** The Coordinator repeatedly broke rules already written in its own instructions—including request_human_action summary hygiene during v1.2—showing that its instructions have grown overloaded with dense run-on prose and warrant a full Tidy by the owner.
  - Coordinator instructions explicitly state: 'Always give request_human_action a concise plain-language summary naming the task and purpose—never leave the summary blank or paste raw shell commands into it.'
  - After 'Gets v1.2 ready', the Coordinator still issued a human_task with a raw PowerShell command summary ('$ErrorActionPreference='Stop'; $p='B:\Development\AgenticOSProjects\Prysmix'; Se...') and a human_task with a completely blank summary.
  - During v1.2, the Coordinator also bypassed existing rules on upfront task splitting, write-scope auditing, and automated receipt mapping; its section 3 bullet 2 alone is over 1,100 characters in one paragraph, and project-wide Coordinator spend reached 374,888,324 tokens across 430 turns.
- **Minor.** spec/goals/fast still carries an unresolved placeholder at the end of v1.2 despite the software spec template requiring measurable goals to be quantified before locking dependent steps, and spec/testing has no check for the 3-second typical-model budget defined in spec/requirements/models-3d.
  - spec/goals/fast still reads: '*The exact targets, in seconds, are still to be agreed.*'
  - spec/requirements/models-3d already sets a concrete budget: 'A typical model (up to 20 MB) shows its first frame within 3 seconds on a mid-range PC.'
  - spec/testing contains neither an automated check nor a Manual release check item verifying the 3-second load budget for a typical 3D model.

## What it proposed

- **Agent review.** Review Systems Programmer 2 (b7a04315470b) to address its 3 send-backs across 5 v1.2 tasks—missed path-security edge cases, scope creep into backend APIs, failure to fix an explicit round-1 finding in round 2, README parity omissions, and splat resource-handling bugs.
- **Coordinator instructions.** Stop delegating task splits to workers via passive line-count warnings, require verifying real filenames, dependency manifests, integration entry points, and cross-cutting tests before locking write scopes, and keep plan steps aligned when a task's design diverges.

  > - Keep tasks small: one a reviewer can read in one sitting, with a write scope of a few files or one folder. A small change is checked and reviewed sooner, conflicts less and fails in fewer places. Before dispatch, split any multi-concern plan step into separate tasks—for example separating dependency/runtime setup and fixtures, core parser or engine logic, UI/CSS controls, and integration wiring with E2E baselines—and never delegate splitting to a worker via a line-count warning. Verify exact repository paths, dependency manifests, integration entry points, and cross-cutting test files before locking write scopes (never tell a worker to guess a filename), and if a task diverges from a plan step's design or target folder, update the plan step or state the superseding rule explicitly so the worker does not follow stale plan guidance.

- **Coordinator instructions.** Broaden the existing UI verification lesson so platform-conditional behavior, damaged-input negative tests, active-bound privacy/network-request tests, and rendered-output checks are verified upfront in per-task reviews rather than escaping to milestone review.

  > Before dispatching a UI or viewer task, confirm its named design references are available in the worker and reviewer checkout and that the daemon supplies the data and destinations its acceptance requires. Resolve unsupported or platform-conditional behavior explicitly in the task. Require UI, rendering, and navigation tests to verify visible or rendered output where mock or callback assertions alone cannot prove behavior, require damaged-input error tests for every format loader family, and require privacy or confinement fixtures to bind refused references to active rendered elements with zero off-origin network-request assertions.

- **Coordinator instructions.** Trigger spec updates immediately when merged code tasks introduce new APIs, pin library versions, or pull in transitive shipped dependencies, instead of letting specs drift until after release tasks run.

  > - A step's `delivers` names the spec sections it delivers, and a spec document's `serves` names the goal or vision it serves. A change to a section shows you which steps to revisit; when a plan change—or a merged code task that settles a library version, adds a transitive runtime dependency, or introduces a bridge or platform API—alters a requirement, capability, interface, library, or build artifact, update every referencing spec document (Architecture, Interfaces, Data, Testing, Goals, Supported libraries, and sibling Requirements) and affected downstream plan steps (their wording, prerequisites, and write scopes, especially reusable Release steps) immediately before dispatching downstream or release tasks, and retire resolved open points so the spec and plan never contradict each other.

- **Plan.** Align spec/testing with the actual automated submission receipt, add the damaged-mesh, rendered-texture, and active-bound zero-off-origin-request checks missed in v1.2, and cover the 3-second typical 3D model load budget in the manual release check.

  > # Testing
  > 
  > ## Commands
  > 
  > `npm ci`, then `npm run typecheck`, `npm run lint`, `npm test` (Vitest), `npm run build` and `npm run test:e2e` (Playwright). Every code task's submission receipt runs `npm ci`, `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` automatically; until `npm run test:e2e` is wired into the automated submission receipt, workers run `npm run test:e2e` as well and report its result (once added to the automated checks, all five appear in every receipt).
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
  > - From v1.2: the Keys popup's list matches the Keyboard table, sibling-file reads outside a model's folder (including percent-encoded traversals) are refused while `data:` URIs and in-folder relative paths work, and damaged meshes (`.obj`, `.stl`, `.ply`) reject with `damaged` rather than rendering empty geometry.
  > 
  > ## UI tests (Playwright, mocked bridge)
  > 
  > - Every opening path (launch, second launch, drop of file and folder, Open…, Open Recent) shows the right file and title.
  > - Stepping order, wrap-round, dimmed chevrons, and that a slow load overtaken by a newer one never reaches the screen.
  > - Each error card's sentence for its cause, including damaged inputs across every format family (images, 2D CAD, 3D meshes, splats and 3D CAD).
  > - Each viewer with real fixture files from `tests/fixtures`: it shows the file, and its controls work (fit, actual size, zoom, pan, play/pause, CAD layers and sheet, 3D orbit and fit). Textured model tests assert rendered pixels from the texture, not only bridge read calls.
  > - Privacy: 3D viewer tests bind refused external and out-of-folder references to active materials/primitives and assert zero off-origin network requests via `page.on('request')`.
  > - Snip: copies a PNG of the selected size through the bridge, cancels with `Esc`, hides viewer-owned overlays while active, and is disabled where it should be.
  > - Minimum window size (`640 × 480`): viewer controls and drawers stay visible without overlapping navigation chevrons or the HUD.
  > - Screenshot baselines for each viewer's state at 1024 × 768.
  > - WebGL views (3D) run on Chromium's software renderer (SwiftShader), so baselines don't depend on the GPU, and are compared with a small tolerance (at most 2% of pixels differing).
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
  > Before each release, on a clean Windows 11 machine, and on Ubuntu with GNOME for any release that ships a Linux zip: unzip and start; open by double-click, Open with (confirming Prysmix appears under Open with and isn't made the default), drop, Open… and Recent; step a mixed folder; one file of each format family (confirming a typical 3D model up to 20 MB shows its first frame within 3 seconds); Snip into another app; Edit; the Help menu's items; check nothing is written outside the Data section's list; check the source zip unzips and holds the source. The results go in the release task's summary.

- **Plan.** Align spec/requirements/ui-shell's Make Default popup section with spec/requirements/open-with so both Windows and Linux popup variants live in the UI specification.

  > # User interface and look
  > 
  > Prysmix has one screen. Whatever's open fills it, and the controls float on top.
  > 
  > ## Window
  > 
  > - It opens at **1024 × 768**, centred, the first time. After that it reopens at its last size and position.
  > - It can't be made smaller than **640 × 480**. At that size every control is still visible and usable, with nothing overlapping.
  > - A **sizing grip** sits in the lower-right corner: dragging it resizes the window, within the minimum size. It shows a resize cursor on hover, stays visible over every state (splash, a file open, error), and never covers the HUD.
  > - The title is `Prysmix` with no file open, and `Prysmix — <file name>` with one.
  > - It uses the top-level assets from the prototype (in `reference/`): `Splash Screen.jpg` for the splash, `Icon.jpg` and `prysmix.ico` for the app icon, and `tenuvah-bmc_qr.png` for the donation QR code.
  > 
  > ## Splash screen
  > 
  > With no file open, the splash image is centred on a light canvas, with one line saying files can be dropped here or opened with `Ctrl+O`.
  > 
  > ## HUD
  > 
  > A floating toolbar at the bottom centre holds **Snip**, **Edit** and **Support** (a Buy Me a Coffee cup). Edit is disabled while no file is open. Each button has an icon, a label and a tooltip.
  > 
  > ## Navigation chevrons
  > 
  > A previous and a next chevron sit at the left and right edges, centred vertically. They show only while a file is open.
  > 
  > ## Menus
  > 
  > - **File:** Open… (`Ctrl+O`), Open Recent (up to 10 files, then Clear Recent), Exit.
  > - **Help** (from v1.2), in this order, each with an icon beside its label: **Buy Me A Coffee** (a coffee cup), **Keys** (a keyboard), **Make Default** (a check badge), **About Prysmix** (an "i"). Icons are tinyjs menu icons. Where a desktop hides menu icons, the labels alone still work.
  > 
  > ## About box
  > 
  > A modal card with the logo, the name and version, "Built by Tenuvah Designs", the libraries' credits and their licences, and side by side: the donation QR code and Buy Me a Coffee's **official yellow button** (217 × 60, a copy bundled in the app, never loaded from the internet). Clicking the button opens `https://www.buymeacoffee.com/tenuvahdesigns` in the browser.
  > 
  > There's no Close button. A click **outside** the dialog, on the dimmed backdrop, or `Esc` closes it, and a subtle line in the dialog says so. Clicks inside the dialog work normally and never close it.
  > 
  > ## Keys popup (v1.2)
  > 
  > **Help → Keys** or `F1` opens a card in the same style as the About box, listing every key in the Keyboard table (`spec/requirements/opening-files`), grouped as Browsing, Images, Audio and video, Drawings, 3D, and Snip, with each key drawn as a key cap and a few plain words. It closes like the About box.
  > 
  > ## Make Default popup (v1.2)
  > 
  > **Help → Make Default** opens a card in the same style that explains, in plain words, how to make Prysmix the app that opens each kind of file:
  > 
  > - **On Windows:** in Windows Settings, Apps → Default apps → choose a file type → Prysmix; or right-click a file → Open with → Choose another app → Prysmix → Always. Its button **Open Default apps settings** opens `ms-settings:defaultapps` through the OS.
  > - **On Linux (until a Linux release ships):** explains the file manager's "Open with → Set as default" and shows no button.
  > 
  > Windows doesn't let apps make themselves the default, so Prysmix only shows the way: see `spec/requirements/open-with`. It closes like the About box.
  > 
  > ## Error card
  > 
  > When a file can't be shown, a card in the centre of the viewport gives its name and a plain-language reason (for example "This file type isn't supported yet" or "This file looks damaged"), with the Edit button still available.
  > 
  > ## Loading
  > 
  > While a file loads, a small pill shows "Loading…".
  > 
  > ## Look
  > 
  > Light mode only. The HUD, chevrons, cards and pill share one glassy style: translucent light panels, soft blur, subtle shadows, rounded corners and one accent colour. The approved design reference in the repo (`design/`) is the source of truth for colours, sizes and spacing.

- **Plan.** Document the fileSize backend call, ms-settings:defaultapps shell target, and platform detection introduced in v1.2 so spec/interfaces matches src/shared/bridge.ts.

  > # Interfaces
  > 
  > Every interface is typed in `src/shared/bridge.ts`.
  > 
  > ## Backend calls (frontend → backend)
  > 
  > | Call | Promises |
  > |:--|:--|
  > | `readFileBytes({ path })` | The file's bytes as binary data. It rejects with `not-found` or `no-permission` when those apply. Never returns a JSON array of numbers. |
  > | `fileSize({ path })` | The file's size in bytes, so callers can reject oversized files (such as 3D models over 200 MB) before reading them. Rejects with `not-found` or `no-permission` when those apply. |
  > | `listSiblingFiles({ path })` | Full paths of the supported, non-hidden files in `path`'s folder, in natural, case-insensitive order. Includes `path` itself if it still exists. |
  > | `listFolder({ path })` | The same list for a dropped folder. |
  > | `fileExists({ path })` | `true` if a readable file is at `path`. |
  > | `consumeLaunchFiles()` | Files from the launch that started Prysmix, once. Later calls return `[]`. |
  > 
  > ## Backend events (backend → frontend)
  > 
  > | Event | Payload |
  > |:--|:--|
  > | `open-files` | The supported paths from a second launch or Open with. The frontend shows the first. |
  > 
  > ## tinyjs calls the frontend uses
  > 
  > `store.get/set`, `menu.set/on`, `dialog.openFile`, `win.setTitle/onDrop/setSize/setMinSize/center`, `clipboard.write` (PNG as base64), `app.shell.open` (a file in its default app, a URL in the browser, or `ms-settings:defaultapps` on Windows), `system` (OS platform detection), `quit`, `log`. Nothing else.
  > 
  > ## Command line
  > 
  > `prysmix [path ...]`: shows the first supported path. Unsupported paths are ignored. With none supported, Prysmix starts on the splash.
  > 
  > ## Stored values: omitted, null and empty
  > 
  > | Key | Omitted | `null` | Empty or `false` |
  > |:--|:--|:--|:--|
  > | `recentFiles` | No history yet: same as `[]` | Treated as `[]` and rewritten as `[]` | `[]`: the user cleared it |
  > | `windowCentred` | Never centred: centre on this run | Same as omitted | `false`: same as omitted |
  > 
  > Writing one key never changes another.
  > 
  > ## Files
  > 
  > `tinyjs.json` sets the name, id (`com.tenuvahdesigns.prysmix`), version, size (`1024x768`), `rememberWindows`, `readAccess`, icons and the registered `fileExtensions`, which list exactly what the running release supports.

- **Plan.** Update spec/architecture to include fileSize in Backend, siblings.ts in Shared, the WebGL 2 error in the viewer load contract, and the 3D Fit control.

  > # Architecture
  > 
  > ## Parts
  > 
  > | Part | Runs in | Does |
  > |:--|:--|:--|
  > | **Backend** (`src/backend`) | txiki.js | Receives launch files and second launches, lists folders, reads file bytes and file sizes, checks a file exists. The only part that touches the disk or the operating system. |
  > | **Frontend** (`src/frontend`) | The WebView | The single screen: the shell (splash, loading, error card, HUD, menus, About, grip) and one viewer at a time. |
  > | **Shared** (`src/shared`) | Both | `formats.ts` (extension → viewer kind, and which release supports it), `paths.ts`, `siblings.ts` (in-folder sibling path validation), `sort.ts` (natural order), and `bridge.ts`, the one typed module that reaches the `tiny` and `tjs` globals. |
  > 
  > The backend and frontend talk only through tinyjs's bridge: the frontend calls the backend's `api` functions and listens for its events, as the Interfaces section lists.
  > 
  > ## Viewers
  > 
  > Each kind of file has a viewer module in `src/frontend/viewers/`: `media`, `image`, `cad2d`, `model3d`. Each implements one interface:
  > 
  > - `load(file, signal)`: shows the file in the viewport. It rejects with a typed error (not found, no permission, damaged, codec, too large, graphics can't show 3D) that the shell turns into the error card. If `signal` aborts because a newer file was opened, it stops and frees what it made.
  > - `dispose()`: frees everything the file used: object URLs, decoded pixels, WASM objects, Three.js geometry, materials and textures, and stops playback.
  > - `fit()` and, where it makes sense, `actualSize()`.
  > - `snapshot(rect)`: the pixels on screen inside `rect`, for Snip, or `null` where Snip is disabled.
  > - Optional HUD controls (the image zoom readout, the CAD toolbar and drawer, the 3D Fit control).
  > 
  > The shell picks the viewer from `formats.ts`, always calls `dispose()` on the old viewer before `load()` on the new one, and drops any result from a load that's been overtaken.
  > 
  > ## How file contents reach a viewer
  > 
  > - **Audio, video and WebView-native images** load by their file URL. tinyjs's `readAccess` lets the WebView read local files, so nothing passes through the bridge and large videos stream from disk.
  > - **ImageMagick images, CAD and 3D** need the bytes in JavaScript. The backend reads them and passes them as binary data, not as a JSON array of numbers.
  > 
  > ## Engines
  > 
  > ImageMagick, LibreDWG, Three.js and OpenCascade are initialised once, the first time a file needs them, and kept for later files. Only each file's own objects are freed between files. A later release's engine isn't bundled into an earlier release.
  > 
  > ## Why
  > 
  > - One part touching the disk keeps "read-only and private" easy to check, and everything else testable in a browser with a mocked bridge.
  > - One viewer interface lets each format arrive in its own task, and makes "free everything between files" one rule the shell enforces.
  > - File URLs keep big media out of memory, and binary transfer keeps big images and models fast.

- **Template.** Update the software plan template so multi-concern engine steps are split upfront with complete write scopes (dependency manifests, wiring files, cross-cutting tests, baselines) and milestones include a diff- and module-scoped code review before release.

  > The parts a plan starts from, in order, and their steps, each naming the spec section it delivers.
  > 
  > Divide features into independently reviewable user workflows. Separate creation, ordinary editing, duplication or renaming, and conflict recovery when they have different persistence or failure behavior, and split heavy or multi-concern engine steps into separate steps for shared runtime/renderer foundations, format loaders or decoders, and UI wiring with E2E baselines. For each workflow, name the layers it crosses, its prerequisites, its bounded write scope (including dependency manifests, host integration points, cross-cutting tests, and baselines it must touch) and its observable completion criteria. If planning reveals missing backend operations, schedule them as prerequisites rather than absorbing them into a screen task.
  > 
  > ## Foundations
  > 
  > - Repository, ignore rules and active automated checks *(delivers Standards)* — include harness/tool folders in lint and git ignore rules and confirm automated check receipts run on a clean checkout before starting downstream code tasks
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
  > - Licences and third-party notices *(delivers Standards)* — cover only the dependencies actually shipped in the current release, matching runtime build outputs and in-app credits
  > - Packaging *(delivers Requirements)* — split per target platform when the build host cannot cross-compile, separate worktree-safe packaging scripts and unit tests from host-only native builds, and verify real build outputs and smoke tests against the spec
  > - Getting started and developer guides *(delivers Requirements)* — verify documented features, executable names, shortcuts and build/package commands against the current release's code and verified build output, with no unfinished user-facing placeholders
  > - Release check *(delivers Testing)* — verify final built artifacts on each target platform and confirm all release blockers (such as public source links and licence files) are resolved before shipping

- **Template.** Update the software specification template so platform-conditional UI behavior is never split silently across sections and testing sections require malformed-input, active-bound privacy, and observable-output verification.

  > Every spec starts with its vision, its goals and a summary, then these sections. Quantify measurable goals before locking dependent steps, and whenever a requirement changes, update Architecture, Interfaces, Data and Testing together so the spec stays consistent.
  > 
  > ## Requirements
  > 
  > What it must do, each one written so a test can check it. Keep all platform-conditional variants of a UI surface or workflow together (or explicitly cross-referenced) in its primary requirement section. For editing workflows, state which values and content must survive an unrelated edit, how unsaved drafts are protected and how conflicts are recovered without losing the draft.
  > 
  > ## Architecture
  > 
  > Its parts, how they talk to each other, and why. List core third-party runtimes and libraries with their pinned versions, licences, platform limits and any unverified runtime capabilities that must be confirmed against official docs or source before dependent interfaces or UI are designed.
  > 
  > ## Interfaces
  > 
  > Its APIs, commands and files, with what each promises. For writes, define separately what an omitted value, null and an empty value mean. Carry those meanings consistently through forms, bridges and persistence.
  > 
  > ## Data
  > 
  > What it keeps, where, and for how long. Define what a targeted edit may change and what it must preserve, including unexposed metadata, other files and existing line endings.
  > 
  > ## Standards
  > 
  > The rules it follows: style, security and accessibility.
  > 
  > ## Testing
  > 
  > How each requirement is checked, naming which commands run automatically on every commit and which checks (such as OS windowing or native shell integration) require manual or GUI verification on target platforms. Include negative cases for malformed inputs and security/privacy boundaries (using active fixtures and network-request assertions rather than inert references), verify observable or rendered outputs rather than mock calls alone, include round-trip cases that edit one field and verify preservation of unrelated values, and include partial-write cases that distinguish omission from explicit clearing.
