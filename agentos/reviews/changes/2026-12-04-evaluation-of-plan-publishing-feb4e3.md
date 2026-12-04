---
type: Evaluation
title: Evaluation of plan/publishing
description: 6 findings and 5 proposals.
generated:
  by: agent:antigravity_cli
  at: '2026-12-04T22:11:34.077700+00:00'
---

# Evaluation of plan/publishing

Why: Every task of plan/publishing is finished: 1 task, 1 merged and 0 cancelled.

## What it found

- **Blocker.** The repository was pushed publicly to GitHub before auditing for personal details, git history/author exposure, or adding root README.md and LICENSE, leaking the owner's email into public history and forcing a retroactive history rewrite (push --force-with-lease) that cannot guarantee erasure on GitHub.
  - plan/publishing states the repository went public at https://github.com/sckid1108/Prysmix on 2026-12-04, that the owner afterward asked to remove all personal details (noting their email in agentos/ approval records and commit authors), and that 'First publish' must replace the existing public history via a forced push while admitting 'GitHub may keep the old commits reachable by direct link until its own clean-up.'
  - Coordinator's approval history shows git remote -v followed by three human_task approvals (lines 1353-1356) before the plan_change creating plan/publishing (2026-12-04T13:55:27-08:00, line 1360) and before the plan_change adding personal-detail scrubbing (2026-12-04T13:57:52-08:00, line 1362).
- **Major.** plan/publishing defines an ongoing, fail-closed cleaned-snapshot publish pipeline (exporting committed master, scrubbing personal details, refusing to publish if any personal detail remains, committing as 'Tenuvah Designs' with GitHub's no-reply address and source commit hash, and supporting incremental later publishes), yet includes no plan step, no version-controlled script, and no unit tests to implement or verify it; it also narrows the scrub transformation to replacing only the owner's email without defining what other patterns count as personal details.
  - plan/publishing has only one step (plan/publishing/readme, write scope README.md, LICENSE, docs/images) and 'The tasks' lists only one task (GitHub README and licence) with '0 more are still open', leaving the repeatable publish/scrub workflow outside version control and tests.
  - Coordinator probed git filter-repo/tar (line 1361), issued ad-hoc human_task approvals (lines 1363-1364), and checked GitHub commits via gh api (line 1365) instead of scheduling a reviewed publish script.
  - plan/publishing claims 'The only one is their email, in the agentos/ approval records ... and in commit authors', yet agentos/ approval records also include the owner's handle (sckid1108, lines 1003-1067) and the project's Windows test commands record a local user-profile path containing a personal full name (lines 1215-1216); 'refuse to publish if any personal detail is still found' has no defined deny-list or automated check.
- **Major.** Publishing to GitHub left spec/requirements/packaging contradicting plan/publishing and the owner's privacy requirement in two ways: it still claims there is no public source URL (leaving release/README.txt un-updated despite its own rule to add one), and it still builds Prysmix-<version>-source.zip with raw git archive of committed HEAD, which will leak the owner's personal email from committed agentos/ approval records into every future public source zip.
  - plan/publishing states the project is public at https://github.com/sckid1108/Prysmix (published 2026-12-04) and that local committed agentos/ approval records retain the owner's email because AgentOS rewrites them on every approval.
  - spec/requirements/packaging (line 919) still says 'There is no public source URL; if one is made later, README.txt adds it.'
  - spec/requirements/packaging (line 935) still specifies writing Prysmix-<version>-source.zip via 'git archive of the committed HEAD', with no personal-detail scrubbing.
  - The 2026-12-04T13:55:27 and 2026-12-04T13:57:52 plan changes (lines 1003-1004) updated only plan, plan/publishing, and plan/publishing/readme, omitting spec/requirements/packaging and any release/README.txt or packaging-script step.
- **Major.** plan/publishing/readme and the GitHub README and licence task relied on unautomated and misaligned verification criteria: the step placed post-publish GitHub rendering inside its pre-merge Done-when; no automated test checked LICENSE parity with release/LICENSE.txt, relative link/image resolution, or personal-detail absence; the task narrowed 'no personal details' to 'no person's name' while stating an ambiguous 'All links and image paths relative' rule alongside Windows-zip download instructions; and plan/publishing defines no step for publishing Windows/source zips to GitHub Releases.
  - plan/publishing/readme (line 122) sets 'Done when: README.md shows on GitHub with working pictures and links (all relative), has no placeholders and no personal details, and the project's check passes' before 'Then the human publishes the cleaned copy to GitHub'.
  - GitHub README and licence task prompt (line 1081) narrows the check to 'no person's name' and requires 'All links and image paths relative' while asking for 'how to get it (the Windows zip...)'.
  - spec/testing (lines 400-435) shows the project's automated check (npm ci, typecheck, lint, npm test, build, test:e2e) includes no test for root README.md links/images, root LICENSE parity with release/LICENSE.txt, or personal-detail scanning, even though unit tests enforce parity for fileExtensions, Keys, and THIRD_PARTY_LICENSES.txt.
- **Major.** During plan/publishing, the Coordinator repeatedly violated existing rules in its own instructions: issuing four human_task approvals with blank summaries (three back-to-back instead of batched into steps), issuing three consecutive piecemeal read-only shell commands instead of batching discovery, and failing to update referencing spec documents (spec/requirements/packaging) alongside the publishing plan changes. Because these rules are already written in its instructions, the instruction text is dense enough that existing rules are being missed and warrants a Tidy.
  - Coordinator's approval history during plan/publishing includes blank-summary human_task approvals at lines 1354, 1355, 1356 (three consecutive unbatched requests) and line 1363, violating line 1437 ('Always give request_human_action a concise plain-language summary... never leave the summary blank... batch them into steps').
  - Coordinator issued three consecutive piecemeal read-only shell commands at lines 1357 (CLAUDE/AGENTS check), 1358 (Get-ChildItem -Force), and 1359 (git ls-files tests/e2e/*-snapshots), violating line 1389 ('batch unavoidable read-only diagnostic commands instead of issuing piecemeal approvals').
  - Coordinator proposed two plan_change updates for public GitHub publishing (lines 1003-1004) without updating spec/requirements/packaging, violating line 1394 ('update every referencing spec document... immediately').
- **Minor.** spec/goals/fast still contains an unresolved draft placeholder ('The exact targets, in seconds, are still to be agreed.') after five shipped releases (1.0.0 through 1.4.0) and public publication, even though spec/requirements/models-3d and spec/testing already establish a 3-second target for typical 3D models up to 20 MB.
  - spec/goals/fast (line 476): '*The exact targets, in seconds, are still to be agreed.*'
  - spec/requirements/models-3d (line 892) and spec/testing (line 447): 'A typical model (up to 20 MB) shows its first frame within 3 seconds on a mid-range PC.'

## What it proposed

- **Plan.** Turn the ad-hoc cleaned-snapshot publish process into a planned, version-controlled, unit-tested script with explicit personal-detail patterns, align it with Prysmix-<version>-source.zip and release/README.txt, add automated hygiene tests, and account for GitHub Release binary/source asset uploads.

  > # Publishing
  > 
  > The project is public on GitHub at https://github.com/sckid1108/Prysmix (published 2026-12-04). This part keeps what visitors see there—the README, the licence, release downloads and release notices—and maintains a repeatable, tested workflow that publishes a copy free of personal details.
  > 
  > The owner chose (2026-12-04) to keep GPLv3, since Prysmix bundles LibreDWG (GPL-3.0). They also asked to remove all personal details from public outputs. The local repository keeps its full history and `agentos/` approval records as AgentOS needs them, while every public output (the GitHub snapshot and each release's `Prysmix-<version>-source.zip`) is exported through one cleaned, verified pipeline:
  > 
  > - **What gets scrubbed and blocked:** the owner's email address(es) (including inside `agentos/` approval records), any personal name, and local OS user-profile paths (such as `C:\Users\<name>` or `/home/<name>`) across all exported files, plus git commit author/committer metadata (committed as "Tenuvah Designs" with GitHub's no-reply address and the source commit's hash in the message).
  > - **Publish script and hygiene tests (planned step):** a reviewed, version-controlled script in `scripts/` that exports `master`'s committed files, applies scrubbing, refuses to proceed (non-zero exit) if any configured personal-detail pattern remains anywhere in the export, and creates either the initial history-replacing commit (`--force-with-lease`, approved once by the human) or one incremental non-forced commit on top of GitHub's `master` for later publishes. The same cleaned export feeds `npm run package`'s `Prysmix-<version>-source.zip`. Unit tests verify fail-closed personal-detail refusal, root `LICENSE` parity with `release/LICENSE.txt`, and resolution of every in-repo relative link and `docs/images` image in `README.md`.
  > - **Release docs and GitHub Releases (planned step):** update `release/README.txt` to include `https://github.com/sckid1108/Prysmix` as the public source URL (matching `spec/requirements/packaging`), and publish each release's Windows zip and cleaned source zip as GitHub Release assets so `README.md`'s download instructions resolve to real downloads.
  > - **Human one-click publish:** agents never push or upload releases; after code and checks merge, the human runs the tested publish script with one click and verifies the rendered README and release assets on GitHub.

- **Plan.** Resolve the two contradictions introduced when Prysmix went public on GitHub: record the public source URL for release/README.txt and require Prysmix-<version>-source.zip to use the same cleaned, personal-detail-verified export rather than raw git archive of HEAD.

  > # Packaging
  > 
  > ## What's shipped
  > 
  > Each release ships, side by side:
  > 
  > - `Prysmix-<version>-windows-x64.zip`
  > - `Prysmix-<version>-linux-x64.zip`, once a Linux machine is available to build and test it. Until then releases are Windows-only (1.0.0 through 1.4.0 are).
  > - `Prysmix-<version>-source.zip`: the complete source of that version, the GPLv3 Corresponding Source.
  > 
  > Each platform zip unzips to a `Prysmix` folder holding what `tinyjs build` produces on that platform. On Windows that's `prysmix.exe` (the app, with the interface bundled inside) and `launcher.exe` (the window). On Linux it's the equivalent pair from tinyjs's Linux build. The folder also holds:
  > 
  > - `README.txt`: how to start it, use Open with, and remove it, in plain words.
  > - `LICENSE.txt`: the GNU GPL v3.
  > - `THIRD_PARTY_LICENSES.txt`: each shipped library's licence.
  > 
  > `README.txt` says the source code is available at https://github.com/sckid1108/Prysmix and in `Prysmix-<version>-source.zip` shipped alongside the download, and asks anyone passing Prysmix on to pass the source zip or that link on with it.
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
  > The version comes from `package.json`, kept equal to `tinyjs.json`'s `version`. The About box and the zip names show it. Each release bumps it: 1.0.0 for v1, 1.1.0 for v1.1, 1.2.0 for v1.2, 1.3.0 for v1.3, 1.4.0 for Live folder.
  > 
  > ## Building
  > 
  > `npm run package` runs `tinyjs build` on the platform it's run on and zips the result with the files above into `release-out/`, from a clean checkout after the checks pass. It also writes `Prysmix-<version>-source.zip` from a cleaned export of the committed `HEAD` using the same personal-detail scrubbing and fail-closed verification check as `plan/publishing`, so the source matches the built commit without leaking personal details from local `agentos/` records. The Windows zip is built on Windows and the Linux zip on Linux, unless tinyjs can build Linux from Windows. Only a release task runs it.

- **Plan.** Separate pre-merge worker acceptance criteria from post-publish GitHub rendering verification, clarify relative in-repo links versus external HTTPS links, tie keyboard claims to the authoritative spec table, and verify README/LICENSE/privacy invariants in automated unit tests.

  > # GitHub README and licence
  > 
  > A root `README.md` that makes Prysmix look as good as it is, and a root `LICENSE`, so GitHub shows both.
  > 
  > - **README.md:** a short, striking introduction (a single-window, private, read-only viewer for media, images, 2D and 3D CAD, 3D models and splats, and documents, opened by double-click and stepped through with the arrow keys); what it opens, by family; highlights (Live folder, Snip, 3D view controls, privacy: no network, nothing written); pictures; how it was built (tinyjs with a txiki.js backend and the system WebView, TypeScript and Vite, the main libraries, and that it was planned and built by a room of AI agents in AgentOS, with its spec and plan in `agentos/`); the releases 1.0.0 to 1.4.0; how to get it (the Windows zip from GitHub Releases, and building from source as `docs/dev/README.md` says); keyboard keys matching `spec/requirements/opening-files` and `release/README.txt`; and the licence (GPLv3, why, and `release/THIRD_PARTY_LICENSES.txt`). It names Tenuvah Designs as the maker and no person, and holds no personal details (no personal name, email address or local user path). Every claim matches the spec, `release/README.txt` and the code. All in-repo file links and image paths are relative; external links (such as Buy Me a Coffee or GitHub Releases) use explicit HTTPS URLs.
  > - **Pictures:** chosen from the app's own Playwright screenshot baselines in `tests/e2e/*-snapshots` (1024 × 768), copied into `docs/images` with plain names, and shown with captions. Only those, so nothing needs a new licence.
  > - **LICENSE:** the GNU GPL v3 text, byte-for-byte identical to `release/LICENSE.txt`.
  > - **Prerequisites:** none.
  > - **Write scope:** `README.md`, `LICENSE`, `docs/images`, plus unit tests in `tests/unit` verifying `LICENSE` parity, relative link/image resolution and personal-detail absence.
  > - **Done when (pre-merge):** `README.md` has no placeholders and no personal details, all in-repo links and image paths resolve, `LICENSE` matches `release/LICENSE.txt`, and the project's automated check (including those hygiene tests) passes.
  > - **Post-publish check (human):** after publishing the cleaned snapshot with one click, confirm `README.md`, its pictures, and release download links render properly on GitHub.

- **Coordinator instructions.** Prevent public history/privacy leaks before initial pushes, ensure repeatable publish/sanitization steps are scripted and unit-tested rather than run via ad-hoc human_task commands, and keep pre-merge worker acceptance criteria verifiable in automated receipts.

  > Before requesting the first push to a public remote or shipping a public source archive, audit committed files (including `agentos/` records and logs), git commit authors and history, and archive-creation scripts for personal details (emails, real names, local OS user-profile paths) and confirm root `README.md` and `LICENSE` are ready—never push publicly first and rely on force-pushing afterward to erase leaked metadata. Put repeatable human-triggered publishing and fail-closed sanitization workflows in reviewed, unit-tested repository scripts (along with automated parity, relative-link and personal-detail checks for documentation and publishing tasks) rather than reconstructing them as ad-hoc `request_human_action` shell commands, and keep post-publish remote host checks separate from pre-merge worker acceptance criteria.

- **Template.** Ensure future software plans include a structured public-repository publishing step covering pre-publish privacy/history audits, scripted fail-closed sanitization shared with source archives, automated README/LICENSE hygiene checks, and release-doc/asset synchronization.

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
  > - Public repository publishing *(delivers Standards, Requirements)* — before the first push to a public remote (and for public source archives), audit committed files, harness/approval records, local user paths and commit history for personal details and secrets; add root `README.md` and `LICENSE`; implement repeatable sanitized export/publish flows as a reviewed, unit-tested script shared with source-archive packaging rather than ad-hoc shell commands; add automated checks for licence parity, relative links/images and personal-detail refusal; and keep release docs, public source URLs and hosted release assets in sync
