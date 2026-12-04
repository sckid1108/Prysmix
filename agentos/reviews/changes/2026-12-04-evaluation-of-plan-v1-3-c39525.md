---
type: Evaluation
title: Evaluation of plan/v1-3
description: 10 findings and 12 proposals.
generated:
  by: agent:antigravity_cli
  at: '2026-12-04T07:18:24.147653+00:00'
---

# Evaluation of plan/v1-3

Why: Every task of plan/v1-3 is finished: 27 tasks, 24 merged and 3 cancelled.

## What it found

- **Blocker.** Playwright end-to-end tests (`npm run test:e2e`) remained outside the daemon's automated clean-checkout submission receipt for the entire v1.3 milestone, allowing a `.gitignore`-excluded fixture to break `master` and causing repeated review rejections for skipped full-suite runs.
  - spec/testing defers automated E2E execution indefinitely ('until `npm run test:e2e` is wired into the automated submission receipt, workers run `npm run test:e2e` as well and report its result').
  - Text and code viewer merged with tests/fixtures/text/sample.log ignored by .gitignore line 6 (*.log); the worker's local worktree E2E run saw the untracked file while the clean-checkout daemon receipt never ran test:e2e, breaking tests/e2e/text.spec.ts lines 41, 75, 210, 248, and 294 on master until Commit the text viewer's .log fixture fixed .gitignore and recreated the file.
  - Keys list: the v1.3 keys (Round 1 finding on tests/e2e/help.spec.ts) and More JPEG extensions (Round 1 finding on tests/e2e/image.spec.ts) were both sent back because the daemon receipt omitted test:e2e and the worker ran only a single spec file instead of the required full suite.
- **Major.** The Coordinator agreed to a requirement change with a worker out of band without updating the specification or submitting `request_task_change`, causing five review rounds and 15.75M tokens of churn on Document formats and routing while still letting a bug slip into `master`.
  - Document formats and routing took 5 review rounds, 2 send-backs, 15,752,778 tokens, and 2,386 s.
  - Round 1 and Round 2 findings on src/shared/formats.ts both rejected TS_MIN_PACKETS = 5 because the task still required 3 packets ('Although the unverified worker account states the Coordinator chose 5 packets, the task specification was not changed').
  - The worker reverted to 3 packets just as the Coordinator finally applied the plan_change (2026-12-03T17:32:30-08:00) and task_change to 5 packets, causing Round 3 to reject TS_MIN_PACKETS = 3 and Math.ceil; despite Round 3 explicitly requesting Math.floor, Math.ceil still merged at formats.ts:142 and required v1.3 review fixes: .ts packet count and table header tooltips.
- **Major.** Front End Assistant Programmer (`b7a04315470b`, `claude-sonnet-5-5`) severely underperformed across `plan/v1-3`, incurring 8 send-backs across 12 tasks and 100.1M tokens while repeatedly ignoring instructions, leaving review findings unfixed, skipping full test runs, and shipping security/sanitization gaps.
  - Agent metrics: Front End Assistant Programmer (b7a04315470b) finished 12 tasks (1 cancelled), was sent back 8 times across 6 tasks, and consumed 100,142,631 tokens—more tokens than Front End Programmer (32f33ac56b60, claude-opus-5-5), which finished 12 tasks with 0 cancelled, 1 send-back, and 82,715,577 tokens.
  - Repeated instruction and test skips: skipped full npm run test:e2e on Keys list: the v1.3 keys (Round 1) and repeated the same skip on More JPEG extensions (Round 1); added separate 'Documents' and 'PDF' key groups with duplicate Ctrl+C despite explicit instructions for one 'Documents' group; merged Text and code viewer without committing sample.log; left Math.ceil in isTransportStream after Round 3 explicitly requested Math.floor.
  - Unfixed findings and security defects: on Safe HTML preview (4 review rounds, 2 send-backs, 32,501,087 tokens), resubmitted Round 2 with two Round 1 findings (WHOLE_DOCUMENT: true DOMPurify sanitization and AbortSignal handling on the iframe ready promise) completely unfixed, and still left 3 CSS/CSP security bugs caught in Code review: v1.3 (then sent back again in v1.3 review fixes: HTML style sheet safety for CSS newline handling); on Markdown viewer and in-folder picture loader (19,428,308 tokens, 2 rounds), missed <map>/<area href>/usemap WebView navigation escape and wrote a tautological assertion (scrollWidth >= clientWidth) masking 640x480 table overflow.
- **Major.** The Coordinator routed v1.3's highest-risk security and sanitization tasks to the high-churn Assistant Programmer while assigning routine test-steadying chores to the stronger Opus programmer, and created two premature or orphaned tasks that had to be cancelled.
  - After Front End Assistant Programmer (b7a04315470b) was sent back on Keys list: the v1.3 keys, Document formats and routing (5 rounds), and More JPEG extensions, and broke master in Text and code viewer, the Coordinator still assigned Markdown viewer and in-folder picture loader (19.4M tokens, 2 rounds), Safe HTML preview (32.5M tokens, 4 rounds, 3 post-merge security bugs), and v1.3 review fixes: HTML style sheet safety (2 rounds) to b7a04315470b.
  - Routine timeout fixes (Steady the process-cleanup timing test, Steady the packaging tests' git timeouts, Steady the 3D browser tests under load, Steady the ImageMagick browser tests under load) were assigned to Front End Programmer (32f33ac56b60, claude-opus-5-5).
  - Safe HTML preview: styles and fonts from the page's folder was created as a follow-up to Safe HTML preview and cancelled at 0 tokens when the fixes were completed inside Safe HTML preview's later review rounds; an earlier Steady the packaging tests' git timeouts was assigned to a deleted agent and cancelled at 0 tokens.
- **Major.** Plan step write scopes and dispatched task briefs were systematically under-scoped and drifted from `plan/v1-3`'s own licence-crediting policy, forcing 15 mid-task write-scope changes across 11 of 24 merged v1.3 tasks.
  - 11 of 24 merged tasks in plan/v1-3 required write_scope_change approvals (15 total in v1.3, 46 across the project), including 3 on PDF viewer: pdf.js setup and pages and 2 each on Text and code viewer and Safe HTML preview.
  - On 2026-12-03T18:55:32-08:00, plan/v1-3 was updated so each task adding a library also credits it in release/THIRD_PARTY_LICENSES.txt, src/frontend/index.html, and the About baseline, yet none of the four child steps (plan/v1-3/pdf, plan/v1-3/text-viewer, plan/v1-3/tables, plan/v1-3/markdown-html) had those paths added to their write scopes, and none of the four dispatched task prompts mentioned licence crediting.
  - plan/v1-3 incorrectly includes spec/libraries in each worker task's scope even though only the Coordinator edits agentos/ via propose_plan_change.
  - plan/v1-3/text-viewer listed tests/fixtures/documents while Text and code viewer wrote tests/fixtures/text/sample.log (colliding with .gitignore's *.log rule); plan/v1-3/jpeg-extensions listed tests/fixtures/images and still required a write_scope_change.
- **Major.** `v1.3 design additions` was allowed to merge with a failed check receipt (`Checks failed: checks`), violating the Coordinator's explicit rule against merging without a passing receipt on the exact commit.
  - v1.3 design additions (commit 21ca201ed632) is recorded as merged with 'Checks failed: checks', 1 review round, and 0 send-backs.
  - Steady the process-cleanup timing test confirms tests/unit/reap.test.ts:282 exceeded its 5000 ms bound (5448 ms) during v1.3 design additions's check run and was only stabilized in a later task after v1.3 design additions had already merged.
  - Coordinator instructions (## Learned from reviews) explicitly require: 'never let a task with a failed check receipt pass or merge without fixing the failure (or repairing the check environment) and getting a passing receipt on the exact commit.'
- **Major.** Oversized multi-concern tasks (`PDF viewer: pdf.js setup and pages` and `Safe HTML preview`) lacked isolated sanitization testing, bundled-asset execution fixtures, and built-bundle licence checks, burning 64.6M tokens and letting major defects survive until milestone code review and release.
  - PDF viewer: pdf.js setup and pages consumed 32,050,360 tokens and 4,848 s (3 write_scope_change approvals, 5 Round 1 bugs) combining pdf.js Vite bundling, fixtures, canvas rendering, text/annotation layers, error cards, and Snip—yet its fixture list omitted non-embedded standard fonts, CJK CMaps, and WASM decoders, leaving BundledData unwired (openPdf passed no cMapUrl, standardFontDataUrl, or wasmUrl) until Code review: v1.3 finding 2 (v1.3 review fixes: PDF bundled data and links, 7.14M tokens).
  - Safe HTML preview consumed 32,501,087 tokens and 2,798 s across 4 review rounds combining whole-document DOMPurify sanitization, CSS url()/@import rewriting, CSP policy, sandboxed iframe lifecycle, and E2E tests—and its prompt suggested a CSP missing base-uri 'none'; form-action 'none' without adversarial CSS unit cases, allowing 3 security defects into master (v1.3 review fixes: HTML style sheet safety).
  - Bundled sub-dependencies of pdfjs-dist—compiled-in core-js 3.51.0 (MIT) and GPL-2.0 Liberation fonts—went undetected when pdfjs-dist was added; Release 1.3.0: licences check's own brief inaccurately stated 'None of them is GPL or LGPL' before the worker audited the built bundle.
- **Major.** Unversioned spec-to-test coupling in `tests/unit/keys.test.ts` broke `npm test` on `master` immediately when the v1.3 spec was approved, forcing an unplanned hotfix that exposed unimplemented shortcuts in the Help popup.
  - Keys list: the v1.3 keys explains that approving the v1.3 spec (commit 3e48650) updated agentos/spec/requirements/opening-files.md, which broke tests/unit/keys.test.ts and therefore npm test on master and every task's checks.
  - Unlike src/shared/formats.ts and tinyjs.json (which gate new entries behind CURRENT_RELEASE), tests/unit/keys.test.ts enforced strict parity against the live spec file with no release gating.
  - plan/v1-3/view3d-update and plan/v1-3/pdf expected new shortcuts to land with their viewers, yet Keys list: the v1.3 keys had to be injected first (under plan/v1-3/view3d-update, 2 rounds, 1.85M tokens) to list v1.3 shortcuts in the UI before any handlers existed.
- **Major.** Load-induced test timeouts were stabilized reactively across five separate tasks (four misfiled under `plan/v1-3/doc-formats`), consuming 10.58M+ tokens and over 77 minutes on one recurring root cause.
  - Five merged tasks (plus one cancelled duplicate) fixed the same root cause—default 5000 ms Vitest/Playwright timeouts for real subprocesses and slow WASM/SwiftShader initialization under parallel workers on a loaded Windows machine: Steady the process-cleanup timing test (1,495,228 tokens, 562 s), Steady the packaging tests' git timeouts (198 s), Steady the 3D browser tests under load (3,829,911 tokens, 1,890 s), Steady the ImageMagick browser tests under load (4,303,911 tokens, 1,325 s), and Steady the 2D CAD browser tests under load (954,125 tokens, 671 s)—totaling 10,583,175 tokens and 4,646 s.
  - Each Playwright stabilization task required three consecutive full npm run test:e2e runs rather than auditing all WASM/SwiftShader specs together after the first failure.
  - Four of the five tasks were filed under plan/v1-3/doc-formats despite having no relation to document formats or routing.
- **Minor.** Five living specification documents remain stale or ambiguous after v1.3 (`spec/requirements/ui-shell`, `spec/requirements/packaging`, `spec/requirements/models-3d`, `spec/standards`, and `spec/goals/fast`).
  - spec/requirements/ui-shell (Keys popup) still lists only the six v1.2 groups ('Browsing, Images, Audio and video, Drawings, 3D, and Snip'), omitting the Documents group added in v1.3 (Keys list: the v1.3 keys, v1.3 design additions).
  - spec/requirements/packaging still lists version bumps only through '1.2.0 for v1.2' (omitting 1.3.0 for v1.3) and says 'Until then releases are Windows-only (1.0.0 is)'.
  - spec/requirements/models-3d ('Background (B): cycles white, grey and black. The default is the app's light canvas colour') left the default canvas vs. white state ambiguous, causing a Round 1 finding on design/model-light.html before 3D view: free rotation and view settings implemented a 4-state cycle (canvas default, white, grey, black).
  - spec/standards still states 'Links (the donation page) open in the user's browser', omitting clicked web links in PDF, Markdown, and HTML documents (spec/requirements/documents).
  - spec/goals/fast still contains the draft placeholder '*The exact targets, in seconds, are still to be agreed.*' after four releases, omitting the 3-second target for typical 3D models up to 20 MB already agreed in spec/requirements/models-3d and spec/testing.

## What it proposed

- **Agent review.** Review Front End Assistant Programmer (b7a04315470b) for its 8-of-12 send-back rate and 100.1M token spend across plan/v1-3, including repeated skips of full npm run test:e2e, resubmitting Round 1 review findings unfixed in Round 2 on Safe HTML preview, leaving Math.ceil unfixed after Round 3, writing tautological assertions, and shipping multiple sanitization/security gaps.
- **Coordinator instructions.** Prevent multi-round review thrash caused by agreeing to requirement changes out of band while the task brief and spec still state the old contract (as happened across 5 rounds on Document formats and routing).

  > - To change a task that has started, its text, its scope or who has it, use `request_task_change`. The human approves it. Never agree to a requirement or design change with a worker in messages while leaving the spec or task brief unchanged—propose the plan/spec update and submit `request_task_change` first so the worker and reviewer judge the same contract.

- **Coordinator instructions.** Stop assigning security-critical sanitization and complex viewer tasks to a high-churn worker while routing routine test-timeout fixes to the stronger agent.

  > - Decide which CLI harness and thinking level best suit each task, routing security-critical, sanitization, or complex engine tasks to the most reliable worker rather than an agent with repeated send-backs (assign simpler chores and routine fixes to lighter agents). Ask for a new agent with `request_agent`, naming both, when no agent in the room suits it.

- **Coordinator instructions.** Close the remaining v1.3 planning and verification gaps not yet covered by coordinator_instructions: clean-checkout E2E and .gitignore fixture tracking, child-step propagation without agentos/ in worker scopes, isolated sanitization and bundled-asset/built-bundle licence verification, release-gated spec-parity tests, batched load-flake stabilization, and avoiding premature follow-up tasks.

  > Wire required E2E suites into the automated clean-checkout receipt rather than relying indefinitely on local worktree runs; while any required suite remains unautomated, verify new fixture paths against `.gitignore` rules (such as `*.log`) before dispatch and require workers to confirm every new fixture is tracked (`git ls-files`) so ignored files cannot pass locally and break `master`. Never list Coordinator-owned `agentos/` spec paths in a worker task's scope, and when a parent plan part adds a cross-cutting rule (such as per-task licence crediting), propagate its required files and acceptance checks into every child plan step and task brief before dispatch.
  > 
  > Split security-critical sanitization, CSS/HTML rewriting, and CSP logic from viewer/iframe wiring so adversarial inputs and strict CSP directives (`base-uri`, `form-action`) are unit-tested in isolation. When a library bundles offline runtime assets (fonts, character maps, WASM decoders, compiled-in polyfills), require fixtures and tests proving the bundled loader is actually invoked offline with zero network fetches, and audit built bundle outputs for transitive or bundled licences (including GPL/LGPL data files) before stating licence claims in release prompts. Gate spec-parity unit tests by the active release (or sequence the parity update with the spec change) so approving a next-milestone spec does not break `master`'s checks.
  > 
  > When load-induced timeouts appear under parallel workers, audit and stabilize all affected subprocess, WASM, and software-rendered suites in one coordinated task filed under an appropriate testing step rather than spawning piecemeal fixes under unrelated feature steps. Do not create a follow-up task for an active task's unfixed findings until the active task has merged or been explicitly narrowed.

- **Template.** Update the software specification template so projects track bundled/transitive sub-dependencies up front, run E2E suites in clean-checkout receipts, release-gate spec-parity tests, and require fixtures that actually invoke bundled offline runtime assets.

  > Every spec starts with its vision, its goals and a summary, then these sections. Quantify measurable goals before locking dependent steps, and whenever a requirement changes, update Architecture, Interfaces, Data and Testing together so the spec stays consistent.
  > 
  > ## Requirements
  > 
  > What it must do, each one written so a test can check it. Keep all platform-conditional variants of a UI surface or workflow together (or explicitly cross-referenced) in its primary requirement section. For editing workflows, state which values and content must survive an unrelated edit, how unsaved drafts are protected and how conflicts are recovered without losing the draft.
  > 
  > ## Architecture
  > 
  > Its parts, how they talk to each other, and why. List core third-party runtimes and libraries—including bundled or vendored runtime assets and compiled-in transitive sub-dependencies (such as fonts, character maps, WASM decoders and polyfills)—with their pinned versions, licences, platform limits and any unverified runtime capabilities that must be confirmed against official docs or source before dependent interfaces or UI are designed.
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
  > How each requirement is checked, naming which commands run automatically on every commit in a clean checkout (including E2E suites, so `.gitignore`-excluded or untracked fixtures cannot pass locally and break the main branch) and which checks (such as OS windowing or native shell integration) require manual or GUI verification on target platforms. Gate spec-parity unit tests by the active release so approving a future-milestone spec does not break checks on the main branch. Include negative cases for malformed inputs and security/privacy boundaries (using active fixtures and network-request assertions rather than inert references), include fixtures that exercise bundled offline runtime assets (such as fonts, character maps and WASM decoders), verify observable or rendered outputs rather than mock calls alone, include round-trip cases that edit one field and verify preservation of unrelated values, and include partial-write cases that distinguish omission from explicit clearing.

- **Template.** Update the software plan template to isolate security-critical sanitization steps, include licence/credit files in library-adding write scopes (excluding planner-owned spec paths), carve out fixture paths from broad ignore rules while wiring clean-checkout E2E and load-safe timeouts in Foundations, and audit actual built outputs for transitive/bundled licences.

  > The parts a plan starts from, in order, and their steps, each naming the spec section it delivers.
  > 
  > Divide features into independently reviewable user workflows. Separate creation, ordinary editing, duplication or renaming, and conflict recovery when they have different persistence or failure behavior, and split heavy or multi-concern engine steps into separate steps for shared runtime/renderer foundations, format loaders or decoders, security-critical sanitization or rewriting engines (unit-tested against adversarial inputs in isolation), and UI wiring with E2E baselines. For each workflow, name the layers it crosses, its prerequisites, its bounded write scope (including dependency manifests, licence notices and in-app credit baselines when a step adds a shipped library, host integration points, cross-cutting tests, and baselines it must touch, while keeping planner-owned spec files out of worker scopes) and its observable completion criteria. If planning reveals missing backend operations, schedule them as prerequisites rather than absorbing them into a screen task.
  > 
  > ## Foundations
  > 
  > - Repository, ignore rules and active automated checks *(delivers Standards)* — include harness/tool folders in lint and git ignore rules, carve out test fixture folders from broad ignore patterns (such as `*.log`), wire E2E suites into clean-checkout automated check receipts, establish ready-signal waits and explicit timeouts for subprocess and WASM/software-rendered tests under parallel load, and confirm automated check receipts run on a clean checkout before starting downstream code tasks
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

- **Plan.** Update Prysmix's living spec/testing to require clean-checkout E2E receipts (and git ls-files checks until wired), release-gate keys.test.ts by CURRENT_RELEASE, document ready-signal/named-timeout rules for parallel load, and include the bundled pdf.js asset and CSS/CSP checks added in v1.3.

  > # Testing
  > 
  > ## Commands
  > 
  > `npm ci`, then `npm run typecheck`, `npm run lint`, `npm test` (Vitest), `npm run build` and `npm run test:e2e` (Playwright). Wire all five commands—including `npm run test:e2e`—into the automated clean-checkout submission receipt so untracked or `.gitignore`-excluded fixtures cannot pass locally and break `master`. Until `npm run test:e2e` appears in the automated receipt, every code task must verify that all new fixtures are tracked with `git ls-files` and report the full `npm run test:e2e` suite result. Tests that spawn real subprocesses or initialize WASM/SwiftShader under parallel workers wait on explicit ready signals (and use named, commented timeout constants where a timeout is still required) rather than default short timeouts.
  > 
  > ## Unit tests (Vitest)
  > 
  > - `formats.ts`: every listed extension maps to its viewer and release; upper case; no extension; unsupported.
  > - Natural sort, hidden-file filtering and wrap-round stepping.
  > - Recent-files rules: newest first, no repeats, at most 10, missing files removed, `null` and omitted read as `[]`.
  > - Stored values: each omitted, `null` and empty case in the Interfaces table, and that writing one key leaves the others unchanged.
  > - Open with: `tinyjs.json`'s `fileExtensions` matches the extensions `src/shared/formats.ts` supports, with no extras and none missing.
  > - Each viewer's `dispose()` frees what `load()` made (spies on `dispose`, `revokeObjectURL`, WASM frees, Three.js `dispose`, pdf.js `destroy`).
  > - Bridge byte transfer round-trips binary data unchanged.
  > - From v1.2: the Keys popup's list matches the Keyboard table for the active `CURRENT_RELEASE` (so approving a future-milestone spec does not break `master`), sibling-file reads outside a model's folder (including percent-encoded traversals) are refused while `data:` URIs and in-folder relative paths work, and damaged meshes (`.obj`, `.stl`, `.ply`) reject with `damaged` rather than rendering empty geometry.
  > - From v1.3: the `.ts` check (transport stream → video, text → TypeScript, neither → video); text decoding (UTF-8 with and without BOM, UTF-16 LE/BE with BOM, binary → damaged); CSV/TSV parsing (quotes, escaped quotes, separators and line breaks inside quotes, BOM, ragged rows); Markdown and HTML cleaning (scripts, event handlers, `javascript:` links, frames and forms removed; web and out-of-folder pictures skipped; CSS `url()` escaping, comment-wrapped `@import`, and strict CSP); bundled pdf.js offline data loading (standard font, CMap and WASM decoder).
  > 
  > ## UI tests (Playwright, mocked bridge)
  > 
  > - Every opening path (launch, second launch, drop of file and folder, Open…, Open Recent) shows the right file and title.
  > - Stepping order, wrap-round, dimmed chevrons, and that a slow load overtaken by a newer one never reaches the screen.
  > - Each error card's sentence for its cause, including damaged inputs across every format family (images, 2D CAD, 3D meshes, splats, 3D CAD, PDF, text and tables).
  > - Each viewer with real fixture files from `tests/fixtures`: it shows the file, and its controls work (fit, actual size, zoom, pan, play/pause, CAD layers and sheet, 3D rotation and fit, PDF pages and zoom, table scrolling). Textured model tests assert rendered pixels from the texture, not only bridge read calls.
  > - From v1.3: each 3D view control (360° rotation past the poles, wireframe, brightness, background, grid, reset view) changes the rendered result, and the choices carry over to the next 3D file; PDF fixtures requiring a non-embedded standard font and a CJK CMap render offline; an HTML fixture whose script would change the page shows unchanged; a 100,000-row CSV scrolls without drawing every row.
  > - Privacy: 3D viewer, Markdown, HTML and PDF tests bind refused external and out-of-folder references to active, rendered elements and assert zero off-origin network requests via `page.on('request')`.
  > - Snip: copies a PNG of the selected size through the bridge, cancels with `Esc`, hides viewer-owned overlays while active, and is disabled (with its tooltip) where it should be.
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

- **Plan.** Add the v1.3 Documents group to the Keys popup specification in spec/requirements/ui-shell so it matches spec/requirements/opening-files and the implemented popup.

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
  > **Help → Keys** or `F1` opens a card in the same style as the About box, listing every key in the Keyboard table (`spec/requirements/opening-files`), grouped as Browsing, Images, Audio and video, Drawings, 3D, Documents, and Snip, with each key drawn as a key cap and a few plain words. It closes like the About box.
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

- **Plan.** Update spec/requirements/packaging to include 1.3.0 for v1.3 and reflect that 1.0.0 through 1.3.0 are Windows-only.

  > # Packaging
  > 
  > ## What's shipped
  > 
  > Each release ships, side by side:
  > 
  > - `Prysmix-<version>-windows-x64.zip`
  > - `Prysmix-<version>-linux-x64.zip`, once a Linux machine is available to build and test it. Until then releases are Windows-only (1.0.0 through 1.3.0 are).
  > - `Prysmix-<version>-source.zip`: the complete source of that version, the GPLv3 Corresponding Source.
  > 
  > Each platform zip unzips to a `Prysmix` folder holding what `tinyjs build` produces on that platform. On Windows that's `prysmix.exe` (the app, with the interface bundled inside) and `launcher.exe` (the window). On Linux it's the equivalent pair from tinyjs's Linux build. The folder also holds:
  > 
  > - `README.txt`: how to start it, use Open with, and remove it, in plain words.
  > - `LICENSE.txt`: the GNU GPL v3.
  > - `THIRD_PARTY_LICENSES.txt`: each shipped library's licence.
  > 
  > `README.txt` says the source code is in `Prysmix-<version>-source.zip`, shipped alongside the download, and asks anyone passing Prysmix on to pass that file on with it. There is no public source URL; if one is made later, README.txt adds it.
  > 
  > In the repo, these three files live in `release/`, and the packaging script copies them in.
  > 
  > ## Running
  > 
  > - Unzipping and double-clicking the app starts it, with nothing else to install. On Windows 11 it uses the built-in WebView2. On Linux it needs WebKitGTK 4.1 (`libwebkit2gtk-4.1-0` on Debian/Ubuntu), which desktop distributions normally include. README.txt says so.
  > - It runs from any folder the user can read, including a USB stick. It writes nothing outside what the Data section allows.
  > - The built app runs once per user (tinyjs's single instance), and Open with works as that section describes.
  > 
  > ## Version
  > 
  > The version comes from `package.json`, kept equal to `tinyjs.json`'s `version`. The About box and the zip names show it. Each release bumps it: 1.0.0 for v1, 1.1.0 for v1.1, 1.2.0 for v1.2, 1.3.0 for v1.3.
  > 
  > ## Building
  > 
  > `npm run package` runs `tinyjs build` on the platform it's run on and zips the result with the files above into `release-out/`, from a clean checkout after the checks pass. It also writes `Prysmix-<version>-source.zip` with `git archive` of the committed `HEAD`, so the source matches the build exactly. The Windows zip is built on Windows and the Linux zip on Linux, unless tinyjs can build Linux from Windows. Only a release task runs it.

- **Plan.** Clarify the 4-state Background (B) cycle in spec/requirements/models-3d (default light canvas, white, grey, black) to remove the ambiguity flagged on design/model-light.html and match the v1.3 implementation.

  > # 3D models and 3D CAD (v1.2, view update in v1.3)
  > 
  > ## Formats
  > 
  > - **Meshes (Three.js loaders):** `.glb`, `.gltf`, `.obj` (with its `.mtl` and textures beside it, when present), `.fbx`, `.stl`, `.ply`, `.3mf`, `.dae`, `.3ds`. `.usdz` is best effort.
  > - **Gaussian splats:** `.splat`, `.ksplat`, `.spz`, and `.ply` files whose header has Gaussian splat properties (such as `f_dc_0`, `opacity`, `scale_0`, `rot_0`). Any other `.ply` is a mesh.
  > - **3D CAD (OpenCascade WASM):** `.step`, `.stp`, `.iges`, `.igs`, `.brep`, `.brp`.
  > - `.mtl` files aren't opened on their own: they belong to an `.obj`.
  > - A model that refers to textures that aren't there still shows, untextured.
  > 
  > ## Files beside a model
  > 
  > An `.obj`'s `.mtl` and textures, and a `.gltf`'s `.bin` and textures, are read only from the model's own folder or below it. A reference that leaves that folder (`..`, an absolute path), or points to the web (`http:`, `https:`), is skipped, and the model shows without it. Prysmix never fetches anything. The Draco, meshopt and KTX2 decoders are bundled in the app.
  > 
  > ## View
  > 
  > - On opening, the model is centred and framed to fill most of the window, with soft studio lighting from several sides.
  > - Left-drag rotates, right-drag (or `Shift` + drag) pans, and the wheel zooms toward the pointer.
  > - **From v1.3, rotation is free in every direction (360°):** the model can be turned over the top and underneath, with no fixed "up". Rotation is smooth and stops when the mouse is released.
  > - `F` re-frames the model from the current angle.
  > - Models with animations play their first animation in a loop.
  > - 3D CAD parts show each face in its colour from the file, or a neutral grey, with their edges drawn.
  > - Snip works on the 3D view.
  > 
  > ## View controls (v1.3)
  > 
  > The 3D toolbar, following the approved design, holds:
  > 
  > - **Textures / Wireframe** (`W`): shows the model as wireframe, and back. Greyed out for splats.
  > - **Brightness**: a slider for the lighting's strength. It doesn't apply to splats, which carry their own colour.
  > - **Background** (`B`): starts on the app's light canvas colour, then cycles white, grey, black and back to the default light canvas.
  > - **Grid** (`G`): shows or hides the ground grid.
  > - **Reset view** (`Home`): back to the opening angle and zoom.
  > - **Fit** (`F`).
  > 
  > These choices stay the same from one 3D file to the next while Prysmix is open, and reset when it restarts. They aren't saved to disk.
  > 
  > ## Limits and memory
  > 
  > - Files over **200 MB**, and models too big for the computer's graphics memory, get the "too large" card instead of freezing.
  > - A typical model (up to 20 MB) shows its first frame within **3 seconds** on a mid-range PC. While a model loads, the loading pill shows.
  > - OpenCascade is loaded only when the first CAD file is opened, in a background worker, so the window stays responsive.
  > - If the computer's graphics can't run WebGL 2, 3D files get the card "This computer's graphics can't show 3D files."
  > - All geometry, materials and textures are freed when the user moves on, and the WebGL context is kept and reused, not recreated for every file.
  > - The Windows zip stays at most **50 MB**.

- **Plan.** Update spec/standards so its browser-link rule reflects clicked web links in PDF, Markdown, and HTML documents alongside the donation page.

  > # Standards
  > 
  > ## Licence
  > 
  > Prysmix is free and open source under the **GNU GPL v3**, so it can ship LibreDWG (GPLv3). Every bundled library's licence must be compatible with GPLv3 and listed in the About box and a `THIRD_PARTY_LICENSES` file.
  > 
  > ## Language and build
  > 
  > - **TypeScript** in strict mode for the frontend, the backend and the shared code. `tsc --noEmit` passes with no errors.
  > - **Vite** builds the frontend. The backend is bundled by the same build into what tinyjs loads.
  > - **ESLint** with the TypeScript rules passes with no errors.
  > - Code that only runs inside tinyjs (`tiny.*`, `tjs.*`) is reached through one typed module, so it can be replaced by a mock in tests.
  > 
  > ## Platforms
  > 
  > Windows and Linux only. No macOS-only code paths, menus or shortcuts (`Ctrl`, never `Cmd`).
  > 
  > ## Security and privacy
  > 
  > - Prysmix opens files read-only and never writes to them.
  > - It writes only its recent-files list and its window size and position.
  > - It makes no network requests. Links (the donation page, and clicked web links in PDF, Markdown and HTML documents) open in the user's browser.
  > 
  > ## Accessibility
  > 
  > - Every button has a visible tooltip and an accessible name.
  > - Every action has a keyboard shortcut or is reachable with the keyboard.
  > - Text and icons on the HUD have at least a 4.5:1 contrast ratio against what's behind them.
  > 
  > ## Tests
  > 
  > **Vitest** for unit tests, and **Playwright** for the user interface, run against the Vite frontend with a mocked `tiny` bridge.

- **Plan.** Record the already-agreed 3-second target for typical 3D models up to 20 MB in spec/goals/fast rather than leaving the entire goal as an unquantified draft placeholder.

  > # Fast
  > 
  > A typical supported file shows quickly after launch or a drop, and stepping to the next file in a folder feels instant.
  > 
  > - **3D models:** a typical model (up to 20 MB) shows its first frame within **3 seconds** on a mid-range PC (see `spec/requirements/models-3d` and `spec/testing`).
  > - *Exact second targets for other format families remain to be agreed.*
