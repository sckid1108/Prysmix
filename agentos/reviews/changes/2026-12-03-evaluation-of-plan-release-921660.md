---
type: Evaluation
title: Evaluation of plan/release
description: 8 findings and 12 proposals.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T04:11:40.219995+00:00'
---

# Evaluation of plan/release

Why: Every task of plan/release is finished: 3 tasks, 3 merged and 0 cancelled.

## What it found

- **Blocker.** Code tasks in plan/release bypassed automated verification: Licences and About credits merged despite a failed automated check receipt, while the automated check receipt only runs 4 of the 5 checks mandated by spec/testing (omitting npm run test:e2e). Relying on unverified worker self-reports and telling workers 'Don't resubmit just for a receipt' allowed npm run test:e2e to be skipped in Windows and Linux zips round 1 and left even round 2 without a daemon-verified e2e receipt.
  - Licences and About credits (merged): '1 review round, sent back 0 times', 'Checks failed: checks', and prompt instructs 'Don't resubmit just for a receipt.'
  - Windows and Linux zips round-1 finding on package.json: 'npm run test:e2e was skipped by the worker and is not included in the test receipt (which only covers npm ci, typecheck, lint, test, and build).'
  - Windows and Linux zips round-1 reviewer instruction: 'report how it ended in the summary without making a dummy commit just for a receipt.'
  - spec/testing and plan both require all five checks (typecheck, lint, test, build, test:e2e) on every code task, yet spec/testing still says 'Until AgentOS runs them on each submission itself, the human runs them with one click in the task's folder as the evidence for its merge.'
- **Blocker.** The packaging step (plan/release/packaging) collapsed Windows and Linux zip builds into one task on a Windows host and was marked merged with only the Windows zip built and without the required startup smoke test. V1.0.0 is left without a Linux zip or a defined cross-OS build path, blocking plan/release/release-check and violating spec/goals/self-contained.
  - plan/release/packaging: 'Done when: both zips build, a smoke test unzips each and starts the app headless where the platform allows, and the zip contents match the Packaging section.'
  - spec/requirements/packaging: requires both Prysmix-<version>-windows-x64.zip and Prysmix-<version>-linux-x64.zip, noting 'The Windows zip is built on Windows and the Linux zip on Linux, unless tinyjs can build Linux from Windows.'
  - Windows and Linux zips (merged): AC 5 only built and inspected the Windows zip and explicitly told the worker 'Don't try to open a window.'
  - plan/release/release-check has no created task ('0 more are still open, and not here') and requires testing both built zips on clean Windows 11 and Ubuntu with GNOME.
- **Major.** Packaging assumptions about tinyjs v0.78.0 build outputs and cross-compilation were never verified before locking specs and release tasks. spec/requirements/packaging and release tasks assumed tinyjs build produces both prysmix.exe (written Prysmix.exe in two tasks) and launcher.exe and left Linux cross-building undecided until a real 1.0.0 build proved tinyjs produces only prysmix.exe.
  - spec/requirements/packaging still states: 'On Windows that's prysmix.exe (the app, with the interface bundled inside) and launcher.exe (the window). On Linux it's the equivalent pair from tinyjs's Linux build' and 'unless tinyjs can build Linux from Windows.'
  - Windows and Linux zips AC 5 required checking 'Prysmix.exe and launcher.exe are there', and Getting started guide AC 1 instructed documenting 'Windows: Prysmix.exe'.
  - How they changed (2026-12-02T20:05:25-08:00): 'Packaging: match what tinyjs v0.78.0 actually builds. Your build of the 1.0.0 Windows zip (Windows and Linux zips [1bb16908df8b]) shows the Prysmix folder holds just prysmix.exe'.
- **Major.** Windows and Linux zips instructed a worktree worker to execute a git-ignored local tool (tools/tinyjs) to build and inspect the real Windows zip (AC 2 and AC 5). Because tools/tinyjs was not available in the isolated worktree, the worker submitted round 1 without a real build (leaving Vite dist/ vs tinyjs build dist/ interaction unverified), causing a send-back, ~4M token spend, and 4 ad-hoc PowerShell command/human_task interventions in the main checkout.
  - Windows and Linux zips AC 2, AC 3, AC 5: requires running tinyjs build via tools/tinyjs, failing clearly if tools/tinyjs is missing, and 'Build the Windows zip yourself'.
  - Windows and Linux zips round-1 finding on scripts/package/index.js: 'the Windows release zip (Prysmix-1.0.0-windows-x64.zip) was not built with a real tinyjs build ... Because a real build has not been run, the interaction between Vite's dist/ output and tinyjs build's dist/ output in plan() is also unverified.'
  - Coordinator 'What it asked of you': 4 command + human_task PowerShell pairs targeting B:\Development\AgenticOSProjects\Prysmix (including process cleanup via Get-CimInstance Win32_...) right before the 20:05:25 packaging spec change.
  - Windows and Linux zips consumed 3,996,166 tokens and 554 s across 2 review rounds.
- **Major.** The reusable plan/release documents are out of date with the specification and repository structure, driving write-scope changes now and risking repeated mistakes in v1.1 and v1.2. Specifically: plan/release/getting-started still calls for 'add and remove Open with' (removed from spec/requirements/open-with), runs before packaging (so docs cannot verify packaging commands or real executable names), and names wrong root file paths; plan/release/licences names non-existent/wrong write-scope paths and over-scopes libraries beyond the current release; plan/release/packaging omits .gitignore and tests/unit from its write scope; and no release step gates shipping on replacing the GPLv3 source URL placeholder permitted by Getting started guide AC 1.
  - plan/release states: 'These steps run first for v1 (1.0.0), and again for v1.1 and v1.2 with new tasks each time.'
  - plan/release/getting-started: specifies 'add and remove Open with' and write scope 'README.txt, README.md', contradicting spec/requirements/open-with ('no Help -> Remove/Add items') and Getting started guide (release/README.txt, docs/dev/README.md; required write_scope_change).
  - plan/release/licences: write scope lists 'LICENSE.txt, THIRD_PARTY_LICENSES.txt, src/frontend/about.ts, tests/e2e/about.spec.ts' and 'every shipped library in Supported libraries', contradicting spec/requirements/packaging ('live in release/') and Licences and About credits (release/, src/frontend/index.html, unit test, v1-only libraries).
  - plan/release/packaging: write scope 'scripts/package, package.json, tinyjs.json' omitted .gitignore and tests/unit needed by AC 1, AC 2, and AC 4 of Windows and Linux zips (required write_scope_change).
  - Getting started guide AC 1 allowed leaving the GPLv3 source URL 'as a clearly marked placeholder if there's no public URL yet', with no check in plan/release/packaging or plan/release/release-check to replace it before shipping.
- **Major.** Systems Programmer 2 (b7a04315470b) underperformed across all three plan/release tasks: sent back on 2 of 3 tasks (67%), merged the third with failing checks, and spent 8,045,862 tokens (~2.68M tokens per small release task). Its failures were basic self-verification omissions: leaving an unfinished internal placeholder in user-facing README.txt, falsely claiming v1.0.0 supports 3D models without checking src/shared/formats.ts, misstating fileExtensions parity rules in docs/dev/README.md, and silently omitting both AC 5 and npm run test:e2e in Windows and Linux zips rather than running them or escalating.
  - The agents: Systems Programmer 2 (b7a04315470b) on claude-sonnet-5-5 — 3 finished tasks, 0 cancelled, sent back 2 times, 8,045,862 tokens.
  - Licences and About credits: 2,315,409 tokens, 448 s, Checks failed: checks.
  - Getting started guide: 1,734,287 tokens, 150 s, 2 rounds; round-1 findings caught '[WINDOWS SETTINGS WORDING TO BE CONFIRMED BY THE OWNER]', claiming v1.0.0 lets users 'turn 3D models', and misstating tinyjs.json fileExtensions parity in docs/dev/README.md.
  - Windows and Linux zips: 3,996,166 tokens, 554 s, 2 rounds; round-1 findings caught skipped AC 5 (real zip build) and skipped npm run test:e2e.
- **Major.** The Coordinator incurred extreme token and human-interruption overhead (312.5M tokens over 327 turns for 43 tasks, 66 human_task requests, 102 commands, 13 write_scope_changes), failed to propagate spec changes across referencing spec docs and downstream plan steps, issued repeated and blank-titled human tasks on stuck work, and never requested an agent review for Systems Programmer 2 despite repeated send-backs and high token burn.
  - The Coordinator: 327 turns, 312,467,063 tokens (~7.27M tokens/task across 43 finished tasks); What was asked of you: 66 human_task (median 60 s), 102 command, 9 guard_command, 13 write_scope_change.
  - How they changed: Coordinator's plan_changes at 14:48:49 (ui-shell) and 16:56:40 (open-with) left contradictions that sckid1108 had to clean up manually in 6 commits from 19:00:13 to 19:00:43, while plan/release/getting-started remained stale.
  - What it asked of you: repeated human_task prompts on the same tasks (Run Prysmix with tinyjs x12 with 2 rejected; TypeScript and checks x6 with 1 withdrawn; Buy Me a Coffee button: build x5 with 2 rejected) and ~16 blank-title human_task prompts.
  - 2 of 3 release tasks (Getting started guide, Windows and Linux zips) and 13 of 43 total tasks required write_scope_change.
- **Minor.** Stale and incomplete items remain in the specification at v1.0.0 release time: spec/goals/fast still has no numeric targets (and spec/testing has no latency check), spec/libraries still lists the resolved Snip clipboard check as an Open point despite v1 being complete and spec/interfaces specifying clipboard.write (PNG as base64), and release task acceptance criteria drifted from spec/libraries (omitting txiki.js from licence checks and omitting tinyjs's pinned version from the developer guide).
  - spec/goals/fast: '*The exact targets, in seconds, are still to be agreed.*'
  - spec/libraries Open points: 'Images on the clipboard: tinyjs's docs show clipboard.write with text only. The Snip task checks that it takes a PNG image before building on it.' vs spec/interfaces ('clipboard.write (PNG as base64)') and Code review: v1 (merged).
  - spec/libraries lists txiki.js in Runtime and requires 'tinyjs's version in the getting-started guide for developers', whereas Licences and About credits AC 2 omitted txiki.js and Getting started guide AC 2 omitted pinning tinyjs v0.78.0.

## What it proposed

- **Agent review.** Systems Programmer 2 was sent back on 2 of 3 release tasks for omitting explicit acceptance criteria and failing to check outputs against src/, merged its third task with failed checks, and spent 8.05M tokens on three small release tasks; a dedicated agent review should inspect its record and tune its prompt/model/workflow.
- **Template.** The current software plan template has only two bare Release bullets ('Packaging' and 'Getting started guide'), which left licensing, per-OS packaging splits, worktree vs host build separation, guide verification against real release code/build outputs, and pre-ship blocker checks unaddressed.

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
  > - Licences and third-party notices *(delivers Standards)* — cover only the dependencies actually shipped in the current release, matching runtime build outputs and in-app credits
  > - Packaging *(delivers Requirements)* — split per target platform when the build host cannot cross-compile, separate worktree-safe packaging scripts and unit tests from host-only native builds, and verify real build outputs and smoke tests against the spec
  > - Getting started and developer guides *(delivers Requirements)* — verify documented features, executable names, shortcuts and build/package commands against the current release's code and verified build output, with no unfinished user-facing placeholders
  > - Release check *(delivers Testing)* — verify final built artifacts on each target platform and confirm all release blockers (such as public source links and licence files) are resolved before shipping

- **Coordinator instructions.** Updating only one spec document left six contradictory spec files (fixed manually by the human) and left downstream reusable plan/release steps and resolved spec open points permanently stale.

  > - A step's `delivers` names the spec sections it delivers, and a spec document's `serves` names the goal or vision it serves. A change to a section shows you which steps to revisit; when a plan change alters a requirement, capability, interface, or build artifact, update every referencing spec document (Architecture, Interfaces, Data, Testing, Goals, and sibling Requirements) and affected downstream plan steps (their wording, prerequisites, and write scopes, especially reusable Release steps) in the same proposal, and retire resolved open points so the spec and plan never contradict each other.

- **Coordinator instructions.** Two of three release tasks (and 13 of 43 overall) needed write_scope_change due to missing test/ignore/folder paths, and instructing a worktree worker to run git-ignored tools/tinyjs caused a failed round and 4 ad-hoc main-checkout PowerShell human tasks.

  > - Design tasks with clear boundaries and non-overlapping write scopes using plain file and folder paths only (never globs or wildcards such as `src/**` or `tsconfig.*.json`), checking before dispatch that every acceptance criterion's touchpoints (tests, ignore files, baselines, and parent folders rather than non-existent file paths for new files) are included. Account for filename guards and harness-injected worktree folders (e.g. `.agents/`, `.claude/`, `.tenuvah/`) in initial lint and ignore setup, and never instruct worktree workers to read or execute git-ignored local paths or tools (or produce artifacts for an OS not on the host)—vendor shared runtime docs once into the repo and split host-only or other-OS build steps explicitly instead of letting worktree tasks fail.

- **Coordinator instructions.** Licences and About credits merged with 'Checks failed: checks', and telling workers 'Don't resubmit just for a receipt' while npm run test:e2e was absent from the automated check suite led to skipped e2e tests and unverified merges.

  > Start review only after all checks for the submitted commit finish, and never let a task with a failed check receipt pass or merge without fixing the failure (or repairing the check environment) and getting a passing receipt on the exact commit. Never instruct workers to skip resubmitting for a receipt to mask an unautomated or failing required check; either add the required command to the automated check suite before dispatch or record an explicit human verification step. Supply matching receipts with commands, outcomes, exit codes and bounded output tails, plus the worker's bounded hand-in clearly marked unverified. Before sending a task back for missing evidence, establish whether the command was omitted, its receipt is pending, or its evidence was lost in review-input assembly.

- **Coordinator instructions.** The Coordinator generated 66 human_task requests including ~16 blank-title entries and 5–12 repeated requests on single tasks instead of batching steps and diagnosing root causes.

  > - Always give `request_human_action` a clear non-empty summary naming the task and purpose, and when you need more than one thing, batch them into `steps`: each command, with its folder and whether it needs administrator, and each Start, Cancel or Stop, in order. They do each with one click; a command or button described only in words can't be clicked. If two human actions on the same task fail or are rejected, stop issuing more and diagnose the underlying setup or task defect first.

- **Plan.** Aligns plan/release/licences with the actual repo layout (release/, src/frontend/index.html, unit/e2e tests) and current-release library scoping so v1.1 and v1.2 re-runs do not hit scope mismatches or include unshipped later-release libraries.

  > # Licences and About credits
  > 
  > `release/LICENSE.txt` (GPLv3), `release/THIRD_PARTY_LICENSES.txt` with each library actually shipped in the current release (matching `package.json` runtime dependencies, bundled runtimes such as tinyjs/txiki.js, and WASM/native components in the build), and the About box's credits and version matching them.
  > 
  > - **Layers:** repo release files, frontend About box, unit and e2e tests.
  > - **Prerequisites:** the version's code review.
  > - **Write scope:** `release`, `src/frontend/index.html`, `tests/unit`, `tests/e2e`.
  > - **Done when:** every library shipped in the current release has its version, copyright and full licence text in `release/THIRD_PARTY_LICENSES.txt`, the About box lists the same names and the `package.json` version, unit tests enforce About/licence and version parity, the About screenshot baseline is updated, and all five checks pass.

- **Plan.** Removes the stale 'add and remove Open with' requirement, fixes write-scope paths to match release/README.txt and docs/dev/README.md, requires pinning tinyjs's version and checking against CURRENT_RELEASE in src/, and forbids unfinished internal placeholders.

  > # Getting started guide
  > 
  > `release/README.txt` for the zips, in plain words for non-technical users: unzip and start (matching the built executable names for Windows and Linux), open files, step through a folder, zoom/pan, Snip, Edit, Open with (how Prysmix adds itself on start without becoming the default, and how to remove it after uninstalling), what Prysmix writes, the Linux WebKitGTK 4.1 note, the GPLv3 source download URL, and the Buy Me a Coffee link. Also `docs/dev/README.md` for developers: prerequisites (Node and pinned tinyjs version), running, checking, building and packaging (`npm run package`), and `fileExtensions` parity with `CURRENT_RELEASE` (`VIEWABLE_EXTENSIONS`).
  > 
  > - **Layers:** docs.
  > - **Prerequisites:** the version's code review (and verified executable/package details from Packaging for any first-time format or build changes).
  > - **Write scope:** `release`, `docs/dev`.
  > - **Done when:** every documented feature, format, key, menu name, executable name and command matches `src/` for `CURRENT_RELEASE` and the verified build output, no unfinished internal placeholders remain, `npm run lint` passes, and the human approves the wording.

- **Plan.** Adds missing .gitignore and tests/unit to the write scope, separates worktree-safe script work from local/host-OS builds so workers aren't asked to execute git-ignored tools/tinyjs, and requires both Windows and Linux zips to be built on their respective hosts before release.

  > # Windows and Linux zips
  > 
  > `npm run package` builds the current platform's release zip (`Prysmix-<version>-windows-x64.zip` on Windows, `Prysmix-<version>-linux-x64.zip` on Linux) from a clean checkout through tinyjs's build into git-ignored `release-out/`, bundling `release/README.txt`, `release/LICENSE.txt` and `release/THIRD_PARTY_LICENSES.txt` alongside tinyjs's actual build output.
  > 
  > Split worktree-safe script/config/unit-test work from host-machine native builds when `tools/tinyjs` is local and git-ignored or when building for the second OS requires a Linux host.
  > 
  > - **Layers:** build scripts, packaging config, unit tests.
  > - **Prerequisites:** Licences and About credits, and Getting started guide.
  > - **Write scope:** `scripts/package`, `package.json`, `tinyjs.json`, `.gitignore`, `tests/unit`.
  > - **Done when:** `package.json` and `tinyjs.json` match the release version (enforced by a unit test), a unit test verifies packaged zip contents against `spec/requirements/packaging`, all five checks pass, and both the Windows zip (built on Windows) and the Linux zip (built on Linux, unless cross-building is verified) are built, unzipped, and verified for expected contents and launch on their target platforms.

- **Plan.** Adds explicit pre-ship gates confirming both platform zips exist, no GPLv3 source URL placeholder remains in release/README.txt, and documented executable names match the actual built binaries.

  > # Release check
  > 
  > The manual release check from the Testing section, on a clean Windows 11 machine and on Ubuntu with GNOME, using both built release zips. It's done by the human, or by a tester agent with access to those machines, with each item's result in the task summary.
  > 
  > - **Prerequisites:** Windows and Linux zips (both `Prysmix-<version>-windows-x64.zip` and `Prysmix-<version>-linux-x64.zip` built).
  > - **Write scope:** none.
  > - **Done when:** both platform zips are verified, `release/README.txt` has a real GPLv3 source download URL (no placeholders) and matches each platform's built executable name, and every manual check item passes (or each failure has a fix task and the human decides whether to ship).

- **Plan.** Removes the erroneous launcher.exe / 'equivalent pair' assumption to match verified tinyjs v0.78.0 output, clarifies per-OS Linux build execution, and prohibits shipping a placeholder GPLv3 source URL.

  > # Packaging
  > 
  > ## What's shipped
  > 
  > Each release ships one zip per platform:
  > 
  > - `Prysmix-<version>-windows-x64.zip`
  > - `Prysmix-<version>-linux-x64.zip`
  > 
  > Each unzips to a `Prysmix` folder holding what `tinyjs build` produces on that platform. On Windows (`tinyjs` v0.78.0), that is `prysmix.exe` (self-contained, with no separate `launcher.exe`). On Linux, it holds the verified Linux binary output produced by `tinyjs build` on Linux. The folder also holds:
  > 
  > - `README.txt`: how to start it (matching the actual built executable names), use Open with, and remove it, in plain words.
  > - `LICENSE.txt`: the GNU GPL v3.
  > - `THIRD_PARTY_LICENSES.txt`: each shipped library's licence.
  > 
  > `README.txt` gives the real public URL where the source code can be downloaded (never a placeholder in a shipped zip).
  > 
  > In the repo, these three files live in `release/`, and the packaging script copies them in.
  > 
  > ## Running
  > 
  > - Unzipping and double-clicking the app starts it, with nothing else to install. On Windows 11 it uses the built-in WebView2. On Linux it needs WebKitGTK 4.1 (`libwebkit2gtk-4.1-0` on Debian/Ubuntu), which desktop distributions normally include. `README.txt` says so.
  > - It runs from any folder the user can read, including a USB stick. It writes nothing outside what the Data section allows.
  > - The built app runs once per user (tinyjs's single instance), and Open with works as that section describes.
  > 
  > ## Version
  > 
  > The version comes from `package.json`, kept equal to `tinyjs.json`'s `version`. The About box and the zip names show it. Each release bumps it: 1.0.0 for v1, 1.1.0 for v1.1, 1.2.0 for v1.2.
  > 
  > ## Building
  > 
  > `npm run package` runs `tinyjs build` on the current platform from a clean checkout after the checks pass and zips the result with the files in `release/` into git-ignored `release-out/`. The Windows zip is built on Windows and the Linux zip is built on Linux (cross-building is only used if verified for the pinned tinyjs version). Only a release task or host build step runs it.

- **Plan.** Replaces the obsolete manual-check note, enforces passing verification for all five commands (specifically closing the npm run test:e2e receipt gap), documents the release-integrity unit tests, and adds pre-ship checks for both zips and real GPLv3 source links.

  > # Testing
  > 
  > ## Commands
  > 
  > `npm ci`, then `npm run typecheck`, `npm run lint`, `npm test` (Vitest), `npm run build` and `npm run test:e2e` (Playwright). Every code task runs all five checks and must have passing verification on the exact merge commit: all five should run in the automated AgentOS check receipt, and if `npm run test:e2e` is not yet wired into the daemon receipt, it must be explicitly verified before merge rather than skipped or waived.
  > 
  > ## Unit tests (Vitest)
  > 
  > - `formats.ts`: every listed extension maps to its viewer and release; upper case; no extension; unsupported.
  > - Natural sort, hidden-file filtering and wrap-round stepping.
  > - Recent-files rules: newest first, no repeats, at most 10, missing files removed, `null` and omitted read as `[]`.
  > - Stored values: each omitted, `null` and empty case in the Interfaces table, and that writing one key leaves the others unchanged.
  > - Open with: `tinyjs.json`'s `fileExtensions` matches the extensions `src/shared/formats.ts` supports for `CURRENT_RELEASE`, with no extras and none missing.
  > - Release integrity: `package.json` and `tinyjs.json` versions match (and match the About box), every library credited in the About box appears in `release/THIRD_PARTY_LICENSES.txt`, and the packaging script's zip plan matches `spec/requirements/packaging`.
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
  > Before each release, on a clean Windows 11 machine and on Ubuntu with GNOME, using both built zips: confirm `README.txt` has a real GPLv3 source URL (no placeholders) and matches each platform's executable name; unzip and start; open by double-click, Open with (confirming Prysmix appears under Open with and isn't made the default), drop, Open… and Recent; step a mixed folder; one file of each format family; Snip into another app; Edit; check nothing is written outside the Data section's list. The results go in the release task's summary.
