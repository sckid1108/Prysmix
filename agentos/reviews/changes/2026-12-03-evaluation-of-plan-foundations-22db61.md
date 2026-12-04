---
type: Evaluation
title: Evaluation of plan/foundations
description: 9 findings and 14 proposals.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T02:56:14.798783+00:00'
---

# Evaluation of plan/foundations

Why: Every task of plan/foundations is finished: 18 tasks, 12 merged and 6 cancelled.

## What it found

- **Blocker.** Revising spec/requirements/open-with (2026-12-02T16:56:40) to rely on tinyjs's built-in Open with registration and drop the Help > Remove/Add menu items was not propagated to the rest of the specification, leaving five other spec documents directly contradicting it. Similarly, revising spec/requirements/ui-shell (2026-12-02T14:48:49) left spec/requirements/snip-and-edit referencing the old About-box button label and an inconsistent donation URL. Workers implementing v1 from Architecture, Interfaces, Data, or Testing will receive conflicting requirements.
  - Plan change 2026-12-02T16:56:40-08:00 modified only plan/v1/open-with and spec/requirements/open-with ('Prysmix writes no Open with entries itself... Prysmix has no Help -> Remove/Add items on either system').
  - spec/architecture still lists 'registers and removes Open with' as a responsibility of src/backend.
  - spec/interfaces still defines backend calls openWithStatus(), registerOpenWith(), and unregisterOpenWith(), plus the stored key openWith ('registered' or 'removed').
  - spec/data still stores openWith in tinyjs store, says Open with entries last 'Until Help -> Remove from "Open with"', and describes Prysmix registering/removing its own entries.
  - spec/testing still requires Vitest tests for registry/.desktop generation and removal and a manual release check for 'Remove and Add Open with', contradicting spec/requirements/open-with's tinyjs.json fileExtensions parity test.
  - spec/goals/private-and-read-only still claims Open with registration can be removed from the Help menu.
  - Plan change 2026-12-02T14:48:49-08:00 updated only spec/requirements/ui-shell (official yellow Buy Me a Coffee button and https://www.buymeacoffee.com/tenuvahdesigns), leaving spec/requirements/snip-and-edit naming 'Support on Buy Me a Coffee' and https://buymeacoffee.com/tenuvahdesigns.
- **Major.** The Foundations plan had no upfront runtime/platform verification spike or vendored runtime reference before locking dependent specifications and dispatching UI and build tasks. Building on unverified assumptions about tinyjs v0.78.0 and txiki.js caused repeated rework, cancelled tasks, a major spec reversal, and dozens of manual doc fetches.
  - plan/foundations sequenced import-prototype -> typescript-and-checks -> look-design -> ui-shell without first verifying tinyjs dev/build startup, shutdown, icons, window resize, clipboard, or Open with behavior.
  - 11 separate command approvals were spent fetching tinyjs GitHub and tinyjs.app pages at 12:58 after TypeScript and checks, Design the look, and Build the UI shell had already been created; Copy tinyjs v0.78.0 docs and launcher source into the repo (4,216,245 tokens) was only run at the end of Foundations.
  - Unverified runtime assumptions drove: txiki.js lacking Intl crashing startup (Run Prysmix with tinyjs, 7,377,636 tokens, 3 rounds); tinyjs dev failing to open a window (cancelled Make npm start (tinyjs dev) open the window); a cancelled Browser preview of the UI task (3,103,207 tokens); reversing spec/requirements/open-with after already modifying task Right-click Open with: backend; unverified GDI+/ICO behavior in Window title bar shows the Prysmix icon (2,428,289 tokens, 2 rounds); lingering launcher.exe processes (Closing Prysmix ends all its processes, 3,280,094 tokens, 3 rounds); and an unresolved clipboard.write PNG open point in spec/libraries despite spec/interfaces already promising PNG base64.
  - spec/goals/fast still contains an unresolved TBD ('The exact targets, in seconds, are still to be agreed'), and spec/requirements/ui-shell changed theme from dark to light at 11:15 after Design the look, requiring a second design task (Light theme for the design reference, 1,293,786 tokens).
- **Blocker.** The Coordinator dispatched six consecutive code tasks before activating AgentOS's automated project check commands, violating its own Learned from reviews rule, and even after enabling checks left npm run test:e2e out of the daemon receipt. This caused repeated receipt-only review rejections, heavy token burn, and unverified merges.
  - TypeScript and checks (25,971,011 tokens, 3 review rounds, sent back 2 times): all five code findings were resolved after round 1, and rounds 2 and 3 bounced solely because REVIEW.md stated 'This project has no test or type-check commands set, so there's no receipt.'
  - Lint: leave out design and agent folders (2,817,363 tokens, 3 review rounds, sent back 2 times): rounds 2 and 3 bounced solely for the missing daemon receipt.
  - Run Prysmix with tinyjs (7,377,636 tokens, 3 review rounds, sent back 2 times): rounds 1, 2, and 3 all cited the missing daemon receipt.
  - Build the UI shell (8,322,035 tokens) and Shell fixes from the Foundations review (2,649,750 tokens) were merged with round-1 review findings stating no automated receipt existed; the Coordinator told workers in task text 'AgentOS's automatic checks don't run for this project yet, so don't resubmit just to get a receipt' instead of configuring the checks.
  - After checks were finally enabled by Lint: also leave out .claude, the daemon receipt covered npm ci, typecheck, lint, test, and build, but still omitted npm run test:e2e (round 1 finding on package.json).
- **Blocker.** Tasks were merged into the repository despite failing automated checks and unresolved final-round review findings on core acceptance criteria, leaving broken or unverified runtime lifecycle behavior in Foundations.
  - Closing Prysmix ends all its processes was merged with 'Checks failed: checks' after 3 review rounds (sent back 2 times, 3,280,094 tokens, 1,688 s). Its round 3 finding confirmed Acceptance Criteria 1 and 2 remained unmet: GUI close probes (X, File > Exit, Alt+F4) for dist\prysmix.exe, npm run app, and npm start were never run, no one-click PowerShell probe commands were provided to the Coordinator, direct dist\prysmix.exe launches had no cleanup, and hung root/launcher processes on normal close were unhandled.
  - Run Prysmix with tinyjs was merged after 3 review rounds (7,377,636 tokens) with round 3 confirming Acceptance Criterion 5 was unmet because 'npm start (tinyjs dev) still opens no window on the human's machine; nothing was left running after 45 s.' The follow-up task Make npm start (tinyjs dev) open the window was then cancelled with 0 tokens.
- **Major.** The Coordinator assigned a pure systems/Node/txiki.js/Windows-process task to the UI/UX Designer instead of a Systems Programmer, left a provisioned Foundations team lead completely idle, and incurred extreme orchestration overhead and human interruption volume.
  - Run Prysmix with tinyjs (non-Intl sort fallback for txiki.js, Node PATH/launcher scripts in scripts/tinyjs.js, tinyjs.json debugging, and Windows exe startup verification) was assigned to UI/UX Designer (8807f0142650), taking 3 review rounds, 2 send-backs, 7,377,636 tokens, 828 s, and 11 human_task requests (2 rejected) while leaving npm start broken.
  - Foundations lead (e5a86b8b31c0, definition team_lead) logged 0 finished tasks and 0 tokens, whereas Coordinator (32df8f4a5a7a) spent 285 turns and 288,270,411 tokens (more than 4.3x the ~66.6M tokens used by all workers and reviewers combined).
  - The human received 181+ approval/action prompts during this part alone: 98 command approvals, 61 human_task requests (including blank-titled, rejected, and withdrawn entries), 10 write_scope_change requests, 10 plan_change requests, 6 guard_command requests, 3 task_change requests, 2 spawn_agent requests (1 rejected), and 1 restart_agent request.
- **Major.** Recurring task-scoping errors, unaddressed harness constraints, and instructing worktree workers to read git-ignored local paths caused a 37.5% task cancellation rate (6 of 16 Foundations tasks) and avoidable rework.
  - TypeScript and checks was cancelled twice in a row for putting wildcards in write scopes that AgentOS cannot create or label on Windows: first tsconfig.*.json, then src/**.
  - 10 write_scope_change requests (1 rejected) were needed across Design the look, TypeScript and checks (twice), Build the UI shell, and Shell fixes from the Foundations review.
  - Cancelled Build the UI shell specified design/tokens.css despite AgentOS's secret-filename guard blocking files starting with 'token'.
  - Harness-injected worktree folders and local tool directories were omitted from initial lint and .gitignore setup, causing two follow-up tasks spanning 5 review rounds: Lint: leave out design and agent folders (3 rounds, 2,817,363 tokens) and Lint: also leave out .claude (2 rounds).
  - Three tasks (Make npm start (tinyjs dev) open the window, Window title bar shows the Prysmix icon, Closing Prysmix ends all its processes) told workers to consult tools/tinyjs/skill, even though Copy tinyjs v0.78.0 docs and launcher source into the repo later noted 'tools/tinyjs is git-ignored, so it isn't in worktrees.'
  - Code review: Foundations consumed 1,515,640 tokens and 1,746 s and generated findings for two merged fix tasks, yet ended in cancelled status because read-only review work was created as a standard task without a mergeable deliverable.
- **Major.** Systems Programmer 2 (b7a04315470b, claude-sonnet-5-5) underperformed on every task it handled: 100% of its tasks were sent back (4 send-backs across 3 tasks), it repeatedly ignored explicit acceptance criteria and safety warnings, skipped required checks, and introduced dangerous PID-reuse process-killing bugs.
  - Lint: also leave out .claude (2 rounds, sent back 1 time): failed to add .claude/ to .gitignore (Criterion 2), explicitly skipped running typecheck, test, build, and test:e2e without reporting outcomes, and failed to confirm lint passed in a worktree with .claude/ present (Criterion 3).
  - Window title bar shows the Prysmix icon (2 rounds, sent back 1 time, 2,428,289 tokens): set windows.icon to a PNG-compressed .ico without reading tinyjs v0.78.0's Windows launcher source, leaving Criteria 1 and 2 unverified in round 1.
  - Closing Prysmix ends all its processes (3 rounds, sent back 2 times, Checks failed: checks, 3,280,094 tokens, 1,688 s): across all 3 rounds failed to run GUI probes or provide the requested path-filtered one-click PowerShell probe commands; in rounds 1 and 2 introduced PID-reuse bugs in scripts/reap.js capable of sending SIGKILL to unrelated processes (such as AgentOS's launcher) despite an explicit prompt warning, along with an unbounded PowerShell polling queue, leaked spawn-error interval, broken CreationDate CSV parsing, and an orphan-leaking flaky test.
- **Major.** UI/UX Designer (8807f0142650, gpt-6.2-astra) was sent back on 100% of its tasks (4 send-backs across 3 tasks, 10,778,645 tokens), submitting incomplete work that missed numerous explicit acceptance criteria even within its core design domain.
  - Design the look (2 rounds, sent back 1 time, 2,107,223 tokens, 1,717 s): round 1 produced 9 findings—wrong filename (open.html vs file-open.html), wrong credits list (4 required libraries missing, 3 unrequested ones added), About modal rendered over splash instead of file-open, zero screenshots produced (design/screenshots/ missing, leaving 1024x768 and 640x480 layout unverified), hard-coded CSS values instead of custom properties, missing contrast-ratio and token tables in design/README.md, a duplicate .grip inside the About dialog, and unrequested inline JS.
  - Light theme for the design reference (2 rounds, sent back 1 time, 1,293,786 tokens): round 1 left the splash backing panel showing only letterbox strips above and below the dark artwork (Criterion 5) and left design/README.md's token table out of sync.
  - Run Prysmix with tinyjs (3 rounds, sent back 2 times, 7,377,636 tokens): even accounting for the Coordinator's role mismatch, round 1 shipped broken Windows shell:true/ENOENT handling and omitted npm ci, and round 3 still left npm start failing to open a window.
- **Minor.** Systems Programmer (32f33ac56b60) had avoidable round-1 acceptance-criteria omissions on setup/lint tasks and very high token spend on TypeScript and checks, while Reviewer (318d17ede27d) caused an unnecessary round-1 bounce on App icon and manifest fixes by rejecting binary diffs it could inspect in its read-only checkout and nitpicking a curly apostrophe in a test title.
  - Systems Programmer (32f33ac56b60) spent 25,971,011 tokens on TypeScript and checks and missed 5 explicit criteria in round 1 (optimizeDeps.exclude, separate test vs test:e2e scripts, app.ts entry point, assets/Credits.html, and uppercase/no-extension isSupportedFile assertions); in Lint: leave out design and agent folders round 1 it omitted tools/ from both eslint.config.js and .gitignore and skipped the tools/x/y.js lint probe.
  - Reviewer (318d17ede27d) in App icon and manifest fixes round 1 flagged assets/icon.ico and assets/icon.png as 'unverified by the diff' despite having a clean read-only checkout and a byte-for-byte icon.ico check in tests/unit/manifest.test.ts, and flagged a curly apostrophe in a test string as potentially causing lint/type issues.

## What it proposed

- **Plan.** Remove the obsolete 'registers and removes Open with' backend responsibility so spec/architecture matches the updated spec/requirements/open-with (where tinyjs owns Open with registration).

  > # Architecture
  > 
  > ## Parts
  > 
  > | Part | Runs in | Does |
  > |:--|:--|:--|
  > | **Backend** (`src/backend`) | txiki.js | Receives launch files and second launches, lists folders, reads file bytes, checks a file exists. The only part that touches the disk or the operating system. |
  > | **Frontend** (`src/frontend`) | The WebView | The single screen: the shell (splash, loading, error card, HUD, menus, About, grip) and one viewer at a time. |
  > | **Shared** (`src/shared`) | Both | `formats.ts` (extension → viewer kind, and which release supports it), `paths.ts`, `sort.ts` (natural order), and `bridge.ts`, the one typed module that reaches the `tiny` and `tjs` globals. |
  > 
  > The backend and frontend talk only through tinyjs's bridge: the frontend calls the backend's `api` functions and listens for its events, as the Interfaces section lists.
  > 
  > ## Viewers
  > 
  > Each kind of file has a viewer module in `src/frontend/viewers/`: `media`, `image`, `cad2d`, `model3d`. Each implements one interface:
  > 
  > - `load(file, signal)`: shows the file in the viewport. It rejects with a typed error (not found, no permission, damaged, codec, too large) that the shell turns into the error card. If `signal` aborts because a newer file was opened, it stops and frees what it made.
  > - `dispose()`: frees everything the file used: object URLs, decoded pixels, WASM objects, Three.js geometry, materials and textures, and stops playback.
  > - `fit()` and, where it makes sense, `actualSize()`.
  > - `snapshot(rect)`: the pixels on screen inside `rect`, for Snip, or `null` where Snip is disabled.
  > - Optional HUD controls (the image zoom readout, the CAD toolbar and drawer).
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

- **Plan.** Remove the obsolete Open with backend calls (openWithStatus, registerOpenWith, unregisterOpenWith) and openWith store key from spec/interfaces so v1 workers do not implement forbidden APIs.

  > # Interfaces
  > 
  > Every interface is typed in `src/shared/bridge.ts`.
  > 
  > ## Backend calls (frontend → backend)
  > 
  > | Call | Promises |
  > |:--|:--|
  > | `readFileBytes({ path })` | The file's bytes as binary data. It rejects with `not-found` or `no-permission` when those apply. Never returns a JSON array of numbers. |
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
  > `store.get/set`, `menu.set/on`, `dialog.openFile`, `win.setTitle/onDrop/setSize/setMinSize/center`, `clipboard.write` (PNG as base64), `app.shell.open` (a file in its default app, or a URL in the browser), `quit`, `log`. Nothing else.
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

- **Plan.** Remove the obsolete openWith store key and Help > Remove from 'Open with' references from spec/data so it matches spec/requirements/open-with.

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
  > Only the shown file's data is held. Moving to another file frees it before the next loads, so memory stays flat while browsing a folder: after stepping through 100 files, memory use is within 20% of what it was after the first 10.

- **Plan.** Align spec/testing's Open with unit test and manual release check with spec/requirements/open-with (checking tinyjs.json fileExtensions parity and verifying Open with without a Remove/Add menu).

  > # Testing
  > 
  > ## Commands
  > 
  > `npm ci`, then `npm run typecheck`, `npm run lint`, `npm test` (Vitest), `npm run build` and `npm run test:e2e` (Playwright). Every code task runs all five and reports how each ended. Until AgentOS runs them on each submission itself, the human runs them with one click in the task's folder as the evidence for its merge.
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
  > - Snip: copies a PNG of the selected size through the bridge, cancels with `Esc`, and is disabled where it should be.
  > - Screenshot baselines for each viewer's state at 1024 × 768.
  > 
  > ## Fixtures
  > 
  > `tests/fixtures` holds one small file per supported format family, each made for the project or under a licence that allows it to be shipped in a GPLv3 repo, listed with its source in `tests/fixtures/README.md`. No fixture is over 2 MB.
  > 
  > ## Memory
  > 
  > A Playwright test steps through 100 fixture files and checks the JS heap after the last is within 20% of after the tenth (where the browser exposes it).
  > 
  > ## Manual release check
  > 
  > Before each release, on a clean Windows 11 machine and on Ubuntu with GNOME: unzip and start; open by double-click, Open with (confirming Prysmix appears under Open with and isn't made the default), drop, Open… and Recent; step a mixed folder; one file of each format family; Snip into another app; Edit; check nothing is written outside the Data section's list. The results go in the release task's summary.

- **Plan.** Remove the stale reference to removing Open with from the Help menu in spec/goals/private-and-read-only so it matches spec/requirements/open-with.

  > # Private and read-only
  > 
  > Prysmix never modifies the files it shows. It writes only:
  > 
  > - its recent-files list,
  > - its last window size and position, and
  > - its own "Open with" registration for the current user (written by tinyjs, never as the default, with removal steps in README.txt).
  > 
  > It doesn't send anything over the network: the support button only opens the donation page in the user's browser.

- **Plan.** Align spec/requirements/snip-and-edit with the updated spec/requirements/ui-shell (official yellow Buy Me a Coffee button, Help menu item, and consistent donation URL).

  > # Snip, Edit and Support
  > 
  > ## Snip
  > 
  > - **Snip** (or `S`) dims the viewport and shows a crosshair with the hint "Drag to copy a region · Esc to cancel".
  > - Dragging draws a rectangle. Releasing copies exactly what's on screen inside it, at screen resolution, to the clipboard as a PNG image, and shows a short "Copied" note.
  > - `Esc`, a right-click, or a drag smaller than 4 × 4 pixels cancels without copying.
  > - It works on images, video frames, 2D CAD and 3D views. It's disabled, with a tooltip saying why, on the splash, the error card, while loading, and on audio.
  > - The HUD, chevrons and grip are never part of the copied image.
  > - Nothing is written to disk.
  > 
  > ## Edit
  > 
  > - **Edit** opens the shown file in the operating system's default app for its type. Its tooltip says "Open in your default app".
  > - It's available whenever a file is shown or has an error card, and disabled on the splash.
  > - If no app is registered for the type, the operating system's own "choose an app" prompt appears.
  > 
  > ## Support
  > 
  > **Support**, **Help → Buy me a coffee**, and the About box's official yellow **Buy Me a Coffee** button open `https://www.buymeacoffee.com/tenuvahdesigns` in the default browser. Prysmix itself never makes a network request.

- **Template.** Add cross-section consistency, quantified goals, runtime/dependency capability verification, and an explicit automated-vs-manual test boundary to the software specification template so future projects do not lock unverified runtime assumptions or leave contradictory spec sections.

  > Every spec starts with its vision, its goals and a summary, then these sections. Quantify measurable goals before locking dependent steps, and whenever a requirement changes, update Architecture, Interfaces, Data and Testing together so the spec stays consistent.
  > 
  > ## Requirements
  > 
  > What it must do, each one written so a test can check it. For editing workflows, state which values and content must survive an unrelated edit, how unsaved drafts are protected and how conflicts are recovered without losing the draft.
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
  > How each requirement is checked, naming which commands run automatically on every commit and which checks (such as OS windowing or native shell integration) require manual or GUI verification on target platforms. Include round-trip cases that edit one field and verify preservation of unrelated values, and partial-write cases that distinguish omission from explicit clearing.

- **Template.** Require active automated check verification with ignore hygiene and an upfront runtime/platform spike in the software plan template's Foundations section so downstream UI and feature tasks do not build on unverified runtime behavior or unconfigured checks.

  > The parts a plan starts from, in order, and their steps, each naming the spec section it delivers.
  > 
  > Divide features into independently reviewable user workflows. Separate creation, ordinary editing, duplication or renaming, and conflict recovery when they have different persistence or failure behavior. For each workflow, name the layers it crosses, its prerequisites, its bounded write scope and its observable completion criteria. If planning reveals missing backend operations, schedule them as prerequisites rather than absorbing them into a screen task.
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
  > 
  > ## Release
  > 
  > - Packaging *(delivers Requirements)*
  > - Getting started guide *(delivers Requirements)*

- **Coordinator instructions.** Ensure the Coordinator propagates requirement and capability changes across all referencing spec sections in the same plan change, preventing the cross-document contradictions seen after Prysmix's open-with and ui-shell updates.

  > - A step's `delivers` names the spec sections it delivers, and a spec document's `serves` names the goal or vision it serves. A change to a section shows you which steps to revisit; when a plan change alters a requirement, capability, or interface, update every referencing spec document (Architecture, Interfaces, Data, Testing, Goals, and sibling Requirements) in the same proposal so the specification never contradicts itself.

- **Coordinator instructions.** Prevent repeated wildcard write-scope cancellations, filename-guard collisions, follow-up lint-ignore churn, and pointing worktree workers at git-ignored local tool folders.

  > - Design tasks with clear boundaries and non-overlapping write scopes using plain file and folder paths only (never globs or wildcards such as `src/**` or `tsconfig.*.json`). Account for filename guards and harness-injected worktree folders (e.g. `.agents/`, `.claude/`, `.tenuvah/`) in initial lint and ignore setup, and never instruct worktree workers to read git-ignored local paths—vendor shared runtime docs once into the repo instead of triggering repeated per-page fetches.

- **Coordinator instructions.** Tighten the existing check-receipt lesson to block dispatching a new code wave before automated checks (including e2e) are activated with a confirmed receipt, and to forbid merging tasks with failed checks or unverified sandbox-external probes.

  > Before marking a task ready, map each acceptance command to an automated receipt or a submission field visible to its reviewer. Check coverage for every permitted language and layer. Once a project's initial checks task merges, activate every required check command (including e2e where required, or explicitly state its manual evidence path) and verify a passing receipt on the exact commit before dispatching the next code wave. Treat a check script's deployment and its activation as separate conditions. When repeated reviews report unavailable evidence, inspect the check configuration and handoff before requesting another worker submission. Where an acceptance criterion depends on OS or GUI probes that the sandbox cannot run, obtain the probe results before accepting a speculative fix, and never merge a task whose automated checks failed or whose core acceptance criteria remain unmet in its final review round.

- **Coordinator instructions.** Add missing lessons on upfront runtime verification spikes, actually delegating to provisioned team leads to curb Coordinator token burn, and avoiding cancelled read-only review tasks.

  > Before finalizing platform-dependent specs or dispatching UI and feature work on an unfamiliar runtime, run a short verification spike against its official docs and source (covering startup, shutdown, packaging, and native APIs) so later tasks do not churn on unverified assumptions. When a team lead is provisioned for a plan part, route that part's tasks through the lead rather than driving every micro-step from the Coordinator, and keep read-only whole-part reviews out of mergeable code tasks that have to be cancelled once findings are extracted.

- **Agent review.** Systems Programmer 2 (b7a04315470b) was sent back on 100% of its tasks (4 send-backs across 3 tasks), skipped required check commands and acceptance criteria, left Windows icon behavior unverified against runtime source, and across 3 rounds of Closing Prysmix ends all its processes failed checks, failed to deliver requested GUI probe commands, and introduced PID-reuse bugs risking killing AgentOS's launcher despite an explicit prompt warning.
- **Agent review.** UI/UX Designer (8807f0142650) was sent back on 100% of its tasks (4 send-backs across 3 tasks, 10,778,645 tokens), including 9 separate acceptance-criteria omissions on its core Design the look task (wrong filename, wrong credits, hard-coded CSS instead of tokens, missing contrast/token tables, and all 10 required screenshots skipped) and splash-framing/README omissions on Light theme for the design reference.
