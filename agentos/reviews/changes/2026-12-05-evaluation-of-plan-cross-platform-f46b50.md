---
type: Evaluation
title: Evaluation of plan/cross-platform
description: 6 findings and 10 proposals.
generated:
  by: agent:antigravity_cli
  at: '2026-12-05T00:34:23.065641+00:00'
---

# Evaluation of plan/cross-platform

Why: Every task of plan/cross-platform is finished: 3 tasks, 3 merged and 0 cancelled.

## What it found

- **Major.** Both plan/cross-platform/release-workflow and the Release workflow on GitHub task brief directed the worker to install tinyjs v0.78.0 "the way docs/tinyjs documents" inside a GitHub Actions workflow granted permissions: contents: write, without forbidding remote shell installers (curl | sh, irm | iex) or requiring direct pinned release-archive downloads verified by hardcoded SHA-256 checksums. Following the upstream docs caused two round-1 security findings and a full review send-back. The plan step still records the upstream installer approach and omits pre-upload verification of tag-to-version parity, archive invariants, and required (not optional) Linux GLIBC-floor checking.
  - plan/cross-platform/release-workflow instructs: "installs tinyjs v0.78.0 exactly (the way docs/tinyjs documents, pinned to that version, not 'latest')" with permissions: contents: write and no checksum or pre-upload tag/artifact checks.
  - Task Release workflow on GitHub took 2 review rounds, 1 send-back, 2,987,782 tokens, and 357 s; both round-1 findings on .github/workflows/release.yml flagged `irm https://tinyjs.app/install.ps1 | iex` and `curl -fsSL https://tinyjs.app/install | sh` executing unpinned remote code under contents: write.
  - Task Release workflow on GitHub marked the Ubuntu GLIBC <= 2.35 check (`objdump -T`) as optional despite selecting ubuntu-22.04 specifically for that glibc floor.
- **Major.** The Coordinator overwrote an already-approved packaging spec change with stale full-document text and later dispatched Release 1.5.0: version and guide without two requirements that had been added to plan/cross-platform/release. Because those requirements were missing from the task brief, the task passed review in 1 round and merged without verifying either item.
  - Plan change log: at 2026-12-04T14:12:34-08:00, plan-d848e9d67ca6 updated spec/requirements/packaging; at 2026-12-04T14:15:46-08:00, the Coordinator's 1.5.0 plan commit (d867ada) overwrote it, forcing a corrective plan change at 2026-12-04T14:29:12-08:00 to re-apply plan-d848e9d67ca6.
  - plan/cross-platform/release requires release/README.txt to say the source is public at https://github.com/sckid1108/Prysmix (matching spec/requirements/packaging) and docs/dev/README.md to describe both the release workflow and the publish script.
  - Task Release 1.5.0: version and guide omitted both the public GitHub source URL in release/README.txt and documenting the publish script in docs/dev/README.md, yet merged after 1 review round with 0 send-backs.
- **Major.** Adding macOS builds and shipping Linux in 1.5.0 left contradictions and stale Windows/Linux-only statements across five specification documents, plus a missing symlink-preservation check in spec/testing.
  - spec/requirements/ui-shell (Make Default popup) still labels Linux "(until a Linux release ships)" and does not specify what macOS users see.
  - spec/requirements/open-with still says "on both systems", "until a Linux release ships", and "once Linux ships", omits macOS .app bundle registration and removal steps, and contradicts spec/testing's rule that Linux and macOS zips are offered untested from 1.5.0.
  - spec/goals/opens-from-double-click mentions only Windows Explorer and Linux file managers, omitting macOS Finder, unlike spec/goals/self-contained.
  - spec/data lists Open with entries only for Windows (HKEY_CURRENT_USER\Software\Classes) and Linux (~/.local/share/applications), omitting macOS.
  - spec/testing (Manual release check) contradicts itself within one paragraph—requiring Ubuntu with GNOME "for any release that ships a Linux zip" in the opening sentence while stating Linux and macOS zips are offered untested from 1.5.0 at the end—and its 1.5.0 unit-test bullet checks executable modes without mentioning symlink preservation (required by plan/cross-platform/package-macos and tested in Package on macOS).
- **Major.** plan/cross-platform (1.5.0) silently dropped both the milestone code review required by the root plan and the Windows 11 and source-zip manual release checks required by spec/testing, without recording an owner waiver in either document.
  - Root plan states: "Each release ends with a diff- and module-scoped review of that release's changes and integration boundaries by the Reviewer, and its own release step; 1.4.0 skipped the review and the manual release check, by the owner's choice." No waiver is recorded for 1.5.0.
  - spec/testing (Manual release check) still requires a clean Windows 11 check (including verifying the source zip unzips and holds the source) before each release, exempting only 1.4.0 and the Linux/macOS zips from 1.5.0; spec/requirements/models-3d also requires the Windows zip to stay at most 50 MB.
  - plan/cross-platform defines only three steps (package-macos, release-workflow, release) with no milestone code review step, and plan/cross-platform/release checks only that the four zips appear on GitHub Releases.
- **Major.** Throughout plan/cross-platform, the Coordinator repeatedly violated its own Context Discovery rules by triggering 31 human command approvals—including 10 raw Read/Find operations on agentos/ instead of read_plan/read_plan_document, 1 shell command inspecting a harness-internal transcript directory outside the workspace, 2 commands inspecting .tenuvah/checks/logs inside the workspace instead of using task_state, and 18 unbatched single-file and git/gh diagnostic commands.
  - Coordinator instructions already require reading agentos/ exclusively with read_plan/read_plan_document, batching read-only diagnostic commands, and never inspecting harness-internal directories outside the project workspace (leaving workspace .tenuvah/ directories unmentioned).
  - What it asked of you during plan/cross-platform contains 31 command approvals: 10 raw agentos/ reads/finds (goals/self-contained, standards, media, libraries, cross-platform/release, publishing/*, publishing/index, publishing/readme, packaging, publishing/publish-script), 1 external harness command reading D:\Tenuvah-AgentOS\.tenuvah\cli-homes\shared\.claude\projects\..., 2 workspace .tenuvah\checks\logs commands, and unbatched single-file/git/gh command bursts.
  - Project totals reached 261 command approvals and 672 Coordinator turns consuming 637,083,879 tokens.
- **Minor.** The Coordinator assigned the routine Release 1.5.0: version and guide task (version bumps, README/docs edits, and About-box baseline update) to Front End Programmer on claude-opus-5-5 with high thinking instead of a lighter worker, despite its own instructions to route simpler chores to lighter agents.
  - Release 1.5.0: version and guide ran on Front End Programmer (claude-opus-5-5, high thinking) and consumed 3,553,681 tokens in 268 s—more tokens than either Package on macOS (1,978,764 tokens) or the 2-round Release workflow on GitHub (2,987,782 tokens).
  - Front End Programmer took all 3 tasks in plan/cross-platform (8,520,227 tokens total) while Front End Assistant Programmer (b7a04315470b, claude-sonnet-5-5) had 0 finished tasks.

## What it proposed

- **Template.** Add CI release-workflow supply-chain security (pinned release archives with hardcoded SHA-256 verification instead of remote shell installers) and pre-upload tag/artifact checks to the software plan template's Packaging step so future projects do not hit avoidable review send-backs on write-privileged release workflows.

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
  > - Packaging *(delivers Requirements)* — split per target platform when the build host cannot cross-compile, separate worktree-safe packaging scripts and unit tests from host-only native builds, verify real build outputs and smoke tests against the spec, and for CI release workflows with write permissions, pin minimal permissions, download third-party build tools from pinned release archives verified against hardcoded SHA-256 checksums (never piping remote install scripts to a shell), and check tag-to-version parity and artifact invariants (such as executable modes, symlinks, size budgets, or ABI floors) before upload
  > - Getting started and developer guides *(delivers Requirements)* — verify documented features, executable names, shortcuts and build/package commands against the current release's code and verified build output, with no unfinished user-facing placeholders
  > - Release check *(delivers Testing)* — verify final built artifacts on each target platform and confirm all release blockers (such as public source links and licence files) are resolved before shipping
  > - Public repository publishing *(delivers Standards, Requirements)* — before the first push to a public remote (and for public source archives), audit committed files, harness/approval records, local user paths and commit history for personal details and secrets; add root `README.md` and `LICENSE`; implement repeatable sanitized export/publish flows as a reviewed, unit-tested script shared with source-archive packaging rather than ad-hoc shell commands; add automated checks for licence parity, relative links/images and personal-detail refusal; and keep release docs, public source URLs and hosted release assets in sync

- **Coordinator instructions.** Close the gap in Context Discovery so the prohibition on inspecting harness-internal directories also covers workspace-local `.tenuvah/` paths (such as `.tenuvah/checks/logs`), directing the Coordinator to `task_state` instead of raw shell approvals.

  > - Read the spec and the plan exclusively with `read_plan` and `read_plan_document` (never via shell commands or raw file reads on `agentos/` that trigger human command approvals), query `search_project_memory` before planning, batch unavoidable read-only diagnostic commands instead of issuing piecemeal approvals, and never inspect harness-internal directories either outside the workspace or inside `.tenuvah/` (use `task_state` for check and task status).

- **Coordinator instructions.** Prevent the Coordinator from clobbering concurrent plan approvals, dropping updated plan-step requirements from task briefs, dispatching insecure CI installer instructions, or silently bypassing release quality gates without a recorded owner waiver.

  > Immediately before calling `propose_plan_change`, re-read every target document with `read_plan_document` so a full-text replacement never overwrites recently approved evaluator or human changes; likewise re-read the current plan step immediately before creating or dispatching its tasks so every updated requirement reaches the task brief and review contract. In CI or release-workflow tasks with write permissions, forbid piping remote install scripts to a shell (`curl | sh`, `irm | iex`) even when upstream docs recommend it—require direct downloads of pinned release archives verified against hardcoded SHA-256 checksums, plus pre-upload checks for tag-to-version parity and required artifact invariants (such as ABI floors or archive limits). Never silently omit a required milestone code review or manual release check from a release plan; if the owner waives a gate for a release, record that waiver explicitly in both the plan and the testing spec before shipping.

- **Plan.** Align plan/cross-platform/release-workflow with the secure direct-archive + SHA-256 installation required by code review and make tag-to-version, Windows zip size, and Linux GLIBC <= 2.35 checks mandatory before release upload.

  > # Release workflow on GitHub
  > 
  > `.github/workflows/release.yml` builds and attaches the release zips when a GitHub release is published, and can also be run by hand (`workflow_dispatch`, with the release tag as input) to rebuild one.
  > 
  > - **Jobs:** one per platform: `windows-latest` (x64), `ubuntu-22.04` (x64, the glibc 2.35 floor tinyjs advises) and `macos-latest` (arm64). Each checks out the tag, confirms the release tag (`v<version>`) matches `package.json`'s `version`, sets up Node (the version `package.json` or `docs/dev/README.md` names), downloads tinyjs v0.78.0 directly from `https://github.com/tarwin/tinyjsapp/releases/download/v0.78.0/` and verifies its hardcoded SHA-256 checksum before unpacking into `tools/tinyjs` (never piping remote install scripts such as `install.ps1` or `install` to a shell), installs Linux's WebKitGTK packages where the build needs them, runs `npm ci` and `npm run package`, verifies platform invariants before upload (on Ubuntu, highest GLIBC symbol `<= 2.35` via `objdump -T`; on Windows, zip size `<= 50 MB`), and uploads its zip to the release with `gh release upload --clobber`. Only the Ubuntu job uploads the source zip.
  > - **Permissions:** `contents: write` only, with the built-in `GITHUB_TOKEN`; no other secrets.
  > - **Prerequisites:** Package on macOS (the macOS job runs it).
  > - **Write scope:** `.github`.
  > - **Done when:** the workflow file is valid YAML, pins tinyjs v0.78.0 with hardcoded SHA-256 archive verification (no remote install scripts), enforces tag-to-version parity and pre-upload checks, and the project's check passes.

- **Plan.** Close the two gaps in Release 1.5.0: verify/remediate the two doc requirements dropped from the Release 1.5.0 task brief, and restore the required milestone review and Windows 11 + source-zip release check (or require an explicit owner waiver).

  > # Release 1.5.0
  > 
  > 1. **Version and guide:**
  >    - 1.5.0 in `package.json`, `package-lock.json` (Prysmix's own entries only), `tinyjs.json`, the About box and its baseline, and the version test.
  >    - `release/README.txt`:
  >      - adds how to start Prysmix on Linux (WebKitGTK 4.1) and on macOS (right-click, Open the first time, since it isn't notarized; shortcuts use `Ctrl`);
  >      - says the Linux and macOS versions are new and not yet checked on those systems;
  >      - names `Prysmix-1.5.0-source.zip`;
  >      - says the source is also public at https://github.com/sckid1108/Prysmix and asks anyone passing Prysmix on to pass the source zip or that link on with it (`spec/requirements/packaging`).
  >    - `README.md`'s download section points to the GitHub releases page and lists the three zips.
  >    - `docs/dev/README.md` describes both the release workflow (`.github/workflows/release.yml`) and the publish script (`scripts/publish/index.js`).
  >    - Write scope: `package.json`, `package-lock.json`, `tinyjs.json`, `src/frontend/index.html`, `release/README.txt`, `README.md`, `docs/dev`, `tests/unit/package.test.ts`, `tests/e2e/shell.spec.ts`, `tests/e2e/shell.spec.ts-snapshots`.
  > 2. **Diff-scoped review and release check:**
  >    - Run a diff- and module-scoped milestone review of 1.5.0's packaging, workflow, and release-doc changes (or record an explicit owner waiver in `plan` if skipped).
  >    - Confirm `release/README.txt` includes the public source URL and `docs/dev/README.md` documents the publish script (patching either if omitted by the initial version-and-guide task).
  >    - On a clean Windows 11 machine, verify the built `Prysmix-1.5.0-windows-x64.zip` (`<= 50 MB`) and confirm `Prysmix-1.5.0-source.zip` unzips cleanly and holds the cleaned source (or record an explicit owner waiver in `spec/testing`).
  > 3. **Publish and release (the human, one click):**
  >    - Publish the cleaned copy to GitHub with `node scripts/publish/index.js` (Publish script and hygiene tests).
  >    - Then create the GitHub release `v1.5.0` on `master` with short notes: Windows, Linux and macOS zips; Linux and macOS untested.
  >    - The release workflow builds and uploads the release assets: all three platform zips and the source zip made from GitHub's cleaned copy. That covers `plan/publishing`'s GitHub Releases line, which named only the Windows and source zips. The human checks they appear.
  > 
  > - **Prerequisites:** GitHub README and licence, Package on macOS, Release workflow on GitHub, Publish script and hygiene tests.
  > - **Done when:** the release `v1.5.0` on GitHub has the Windows, Linux, macOS and source zips, all at 1.5.0, the omitted `release/README.txt` and `docs/dev/README.md` requirements are confirmed present, and the Windows 11/source-zip check and milestone review are completed or explicitly waived by the owner.

- **Plan.** Remove the stale '(until a Linux release ships)' qualifier and specify Make Default popup behavior for both Linux and macOS now that 1.5.0 ships builds for all three platforms.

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
  > - **On Linux and macOS:** explains how to set Prysmix as the default in the system file manager (Linux: "Open with → Set as default"; macOS: Finder's Get Info → Open with → Change All) and shows no button.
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

- **Plan.** Bring spec/requirements/open-with into sync with 1.5.0's Windows, Linux, and macOS builds by removing stale pre-Linux wording, documenting macOS .app bundle registration and removal, and aligning its manual check with spec/testing.

  > # Right-click Open with
  > 
  > Right-clicking a supported file in Windows Explorer, a Linux file manager, or macOS Finder and choosing **Open with → Prysmix** opens it in Prysmix, exactly as a double-click would: the single running window shows it, or Prysmix starts showing it.
  > 
  > ## tinyjs handles it on each platform
  > 
  > tinyjs's built app exposes Prysmix in Open with for the extensions in `tinyjs.json`'s `fileExtensions`, and never as the default:
  > 
  > - **Windows:** tinyjs writes per-user ProgID and extension values under `HKEY_CURRENT_USER\Software\Classes` every time the built app starts (never in `tinyjs dev`).
  > - **Linux:** tinyjs writes a `.desktop` file and MIME entries for the current user under `~/.local/share` every time the built app starts (never in `tinyjs dev`).
  > - **macOS (from 1.5.0):** tinyjs records the supported extensions in `Prysmix.app`'s `Info.plist`, which macOS Launch Services reads from the bundle.
  > 
  > Prysmix writes no Open with entries itself. Moving the Prysmix folder is handled too: the next start from the new place updates the Windows/Linux entries with the new path, and macOS Launch Services tracks `Prysmix.app`.
  > 
  > `fileExtensions` lists exactly what the running release supports, so a release that adds formats adds them to Open with. A unit test keeps it in step with `src/shared/formats.ts`.
  > 
  > ## Never the default
  > 
  > Registering only adds Prysmix to the "Open with" list. It never makes Prysmix the default app for any file type, never changes another app's registration, and never touches the user's chosen defaults (`UserChoice` on Windows, `mimeapps.list` on Linux, Launch Services defaults on macOS). The user can still choose Prysmix as the default themselves in their OS.
  > 
  > ## Make Default helps the user do it (v1.2)
  > 
  > **Help → Make Default** (see `spec/requirements/ui-shell`) explains how the user makes Prysmix their default, and its button opens Windows' Default apps settings (`ms-settings:defaultapps`) through the OS. The choice is the user's, made in Windows. Prysmix still writes no default itself. On Linux and macOS, the popup explains how to set the default through the system file manager (Linux: "Open with → Set as default"; macOS: Finder's Get Info → Open with → Change All) and has no button.
  > 
  > ## Removing
  > 
  > Because tinyjs writes its Windows and Linux entries back on every start, a removal made while Prysmix is installed wouldn't stick. So Prysmix has no Help → Remove/Add items on any system. README.txt explains:
  > 
  > - **Windows:** how to hide an app from Open with in Windows Settings, and that deleting the Prysmix folder and its entries removes it for good.
  > - **Linux:** that deleting the Prysmix folder and `~/.local/share/applications/com.tenuvahdesigns.prysmix.desktop` removes it.
  > - **macOS:** that moving `Prysmix.app` to the Trash and deleting its app-data folder removes it.
  > 
  > ## Failure
  > 
  > If tinyjs can't register, Prysmix still works, and Open with simply doesn't list it.
  > 
  > ## How it's checked
  > 
  > - A unit test checks that `tinyjs.json`'s `fileExtensions` matches the extensions `src/shared/formats.ts` supports, with no extras and none missing.
  > - A UI test checks that the Make Default button asks the OS to open `ms-settings:defaultapps` and writes nothing.
  > - A manual check in the Release check, on Windows 11 (and on Linux/macOS once test machines are available; from 1.5.0 those builds are offered untested per `spec/testing`), confirms Prysmix appears under Open with, opens the file, and isn't made the default.

- **Plan.** Align spec/goals/opens-from-double-click with spec/goals/self-contained so all three shipped platforms (Windows, Linux, macOS) are represented consistently.

  > # Opens from a double-click
  > 
  > Double-clicking a supported file in Windows Explorer, a Linux file manager, or macOS Finder, or passing its path on the command line, launches Prysmix showing that file. Only one Prysmix runs at a time: opening another file replaces what's shown, in the same window.

- **Plan.** Update spec/data so macOS Open with declaration and clean-removal scope are documented alongside Windows and Linux.

  > # Data
  > 
  > ## What Prysmix keeps
  > 
  > | What | Where | For how long |
  > |:--|:--|:--|
  > | `recentFiles`: up to 10 paths, newest first, no repeats | tinyjs store, the user's own app-data folder | Until Clear Recent, or a path is found missing |
  > | `windowCentred`: whether the first-run centring happened | tinyjs store | For good |
  > | The window's last size and position | tinyjs (`rememberWindows`) | For good |
  > | Open with entries (written by tinyjs on start on Windows/Linux, or declared in `Prysmix.app`'s `Info.plist` on macOS) | `HKEY_CURRENT_USER\Software\Classes` (Windows), `~/.local/share/applications` (Linux), or inside `Prysmix.app` (macOS) | Until the user removes them after uninstalling Prysmix (see README.txt) |
  > 
  > Nothing else is written: no caches, thumbnails, settings files, logs on disk or telemetry. Deleting the Prysmix folder (or `Prysmix.app` on macOS), its app-data folder, and any Windows/Linux Open with entries as README.txt describes leaves no trace.
  > 
  > ## What an edit may change
  > 
  > - Updating the recent list rewrites only `recentFiles`. Other store keys keep their values.
  > - tinyjs's Open with registration touches only Prysmix's own per-user entries, named for `com.tenuvahdesigns.prysmix` (and on macOS stays inside `Prysmix.app`'s `Info.plist`). Other apps' entries, the user's default apps, and every other file in `~/.local/share/applications` stay as they were. Prysmix itself writes no Open with entries.
  > - The files Prysmix shows are opened read-only and never written, renamed or touched (their modified time doesn't change).
  > 
  > ## In memory
  > 
  > Only the shown file's data is held. Moving to another file frees it before the next loads, so memory stays flat while browsing a folder: after stepping through 100 files, memory use grows by at most 20% or 1 MB, whichever is larger, over what it was once every kind of file in the run had been shown and its viewer loaded (see `spec/testing`).

- **Plan.** Remove the internal contradiction in Manual release check regarding Linux testing, clarify that Windows 11 and source-zip verification apply to every release unless an owner waiver is recorded, and add macOS zip symlink preservation to the 1.5.0 packaging unit-test requirement.

  > # Testing
  > 
  > ## Commands
  > 
  > `npm ci`, then `npm run typecheck`, `npm run lint`, `npm test` (Vitest), `npm run build` and `npm run test:e2e` (Playwright). Since 2026-12-04 the project's check runs them all in a clean checkout:
  > 
  > - **Each round:** the quick check, `npm ci`, typecheck, lint, `npm test` and build.
  > - **Once a review passes:** the whole check, which ends with `npm run test:e2e`. Its receipt is the evidence for the whole UI suite, and untracked or `.gitignore`-excluded fixtures fail there rather than on `master`.
  > 
  > While working, a worker runs only the tests its change touches: the unit tests and UI spec files for what it changed, or that use what it changed (such as the test mock). It doesn't run or report the whole UI suite itself. Tests that spawn real subprocesses or initialize WASM/SwiftShader under parallel workers wait on explicit ready signals (and use named, commented timeout constants where a timeout is still required) rather than default short timeouts.
  > 
  > Each checkout's UI tests use their own dev-server port, and never reuse a server started by another checkout, so the check and workers' own runs can go at the same time without testing each other's code.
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
  > - Live folder, backend (fake timers and a mocked `tjs.watch`): a burst of events gives one listing and one `folder-changed` after 500 ms of quiet; a steady stream still sends one at least every 2 s; sub-folder names are skipped; a new `watchFolder` closes the old watcher; a folder that can't be watched resolves `false`; a gone folder sends `[]`.
  > - Live folder, frontend rules (the pure function): an added file keeps the shown file; a deleted other file keeps it; the shown file deleted moves to the next, wraps to the first when it was last, and gives "can't be found" when none is left; one gone plus one new follows the rename; several deleted including the shown file picks the next survivor.
  > - From 1.5.0: the packaging script's platform mapping (Windows x64, Linux x64, macOS arm64, others refused), its expected build output per platform, and that the macOS zip keeps executable modes and preserves bundle symlinks.
  > 
  > ## UI tests (Playwright, mocked bridge)
  > 
  > - Every opening path (launch, second launch, drop of file and folder, Open…, Open Recent) shows the right file and title.
  > - Stepping order, wrap-round, dimmed chevrons, and that a slow load overtaken by a newer one never reaches the screen.
  > - Live folder: with the mocked bridge pushing `folder-changed`, a new file is reached with `→` while the shown file stays loaded (no second load); dimmed chevrons light up when a second file arrives; deleting the shown file shows the next file and removes it from Open Recent; deleting the last file shows the "can't be found" card; a 500-file batch applies at once and stepping reaches its files; an event for another folder changes nothing.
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
  > A Playwright test steps through 100 fixture files—covering every format family supported by the current release, in turn—and checks the JS heap after the last against a first reading taken once every family has been shown, so each viewer's code has loaded, on the same fixture as the last where it can (with 15 families in turn, after the 25th file). Each viewer's own memory test does the same over its files, its first reading taken after its warm-up: after the tenth file, or the first after it where the viewer loads more on first use (such as fonts, WASM or a renderer). The heap may grow by at most 20%, or 1 MB, whichever is larger: on a heap of 2–3 MB, 20% is within V8's own noise (compiled code and caches), while a leaked document, table or model is far bigger than 1 MB over 90 files. Each reading collects garbage twice first, through one shared helper.
  > 
  > ## Manual release check
  > 
  > Before each release (unless explicitly waived by the owner and recorded here), on a clean Windows 11 machine: unzip and start; confirm the Windows zip is at most 50 MB; open by double-click, Open with (confirming Prysmix appears under Open with and isn't made the default), drop, Open… and Recent; step a mixed folder; with a file shown, copy a batch of files into its folder and delete the shown file, and check the list follows without reopening; one file of each format family (confirming a typical 3D model up to 20 MB shows its first frame within 3 seconds); Snip into another app; Edit; the Help menu's items; check nothing is written outside the Data section's list; check the source zip unzips and holds the cleaned source. The results go in the release task's summary. 1.4.0 shipped without it, by the owner's choice (2026-12-04). From 1.5.0 the Linux and macOS zips built by GitHub are offered untested, and their release notes say so, until a Linux (Ubuntu with GNOME) or macOS machine is available to check them.
