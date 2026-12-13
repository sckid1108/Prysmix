---
type: Agent review
title: Review of Front End Assistant Programmer
description: 5 findings and 6 proposals.
generated:
  by: agent:antigravity_cli
  at: '2026-12-04T02:49:22.716428+00:00'
---

# Review of Front End Assistant Programmer

Why: Its last task used 15,752,778 tokens, where other agents on the same definition use a median of 3,659,726.

## What it found

- **Major.** Repeatedly skips required end-to-end verification (`npm run test:e2e`) or substitutes a single targeted Playwright spec file, and skips worktree/build verification steps before submitting, despite Prysmix's daemon test receipt omitting `test:e2e` and an existing project memory note. After being moved onto `front_end_programmer` (version 1), the agent lost the hard pre-submission verification gate that previously helped on `systems_programmer`.
  - More JPEG extensions (high thinking, round 1 finding on tests/e2e/image.spec.ts): explicitly skipped `npm run test:e2e` and ran only `npx playwright test tests/e2e/image.spec.ts` despite app-wide changes in `src/shared/formats.ts` and `tinyjs.json`, causing a send-back (2 review rounds).
  - Keys list: the v1.3 keys (high thinking, round 1 finding on tests/e2e/help.spec.ts): ran only `npx playwright test tests/e2e/help.spec.ts` instead of the full `npm run test:e2e` suite despite modifying shared `src/frontend/styles.css` and `src/frontend/help/keys.ts` (2 review rounds).
  - Safe paths for files beside a 3D model (high thinking, round 1 finding on package.json): submitted while noting `npm run test:e2e` was not run (3 review rounds).
  - Windows and Linux zips (medium thinking, round 1 findings on package.json and scripts/package/index.js): skipped `npm run test:e2e` and did not run a real `npm run package` build or extract the zip to verify executables as required by AC5 (2 review rounds).
  - Lint: also leave out .claude (medium thinking, round 1 findings on package.json and eslint.config.js): skipped `typecheck`, `test`, `build`, and `test:e2e`, and did not verify `npm run lint` with `.claude/` present (2 review rounds).
  - Current definition `front_end_programmer` (version 1) has no `## Learned from reviews` rules, whereas the two prior instruction additions that helped were stored on `systems_programmer`.
- **Major.** Frequently submits work without auditing the diff against explicit acceptance criteria, negative scope constraints, or authoritative source files—producing wrong file locations, unrequested scope creep, unfinished placeholders, and documentation/configuration claims that contradict the codebase.
  - Safe paths for files beside a 3D model (high thinking, round 1 — 6 code/scope findings, 3 review rounds, 2 send-backs): created `src/backend/beside.ts` instead of `src/shared`, added unrequested `api.readFileBeside`, `src/shared/bridge.ts`, and `tests/unit/backend.test.ts` despite 'Change no other behaviour', omitted `%20`/percent-decoding, returned `null` instead of a marker for `data:` URIs, rejected `a/../b` unconditionally, and duplicated `joinPath`'s separator logic.
  - Keys list: the v1.3 keys (high thinking, round 1 finding on src/frontend/help/keys.ts): created two separate groups ('Documents' and 'PDF', duplicating `Ctrl + C`) despite the explicit requirement to put PDF and document keys into one 'Documents' group.
  - Release 1.2.0: version and guide (high thinking, round 1 — 3 findings on release/README.txt): omitted videos from Snip support (contradicting `src/frontend/app.ts` and `media.ts`), omitted the `R` key for Fit drawing (contradicting `src/frontend/help/keys.ts`), and failed to update Section 4's heading to include 3D models.
  - Getting started guide (medium thinking, round 1 — 3 findings): left internal placeholder `[WINDOWS SETTINGS WORDING TO BE CONFIRMED BY THE OWNER]`, claimed v1.0.0 supports turning 3D models (contradicting `src/shared/formats.ts` and `registry.ts`), and misstated `tinyjs.json` `fileExtensions` vs `VIEWABLE_EXTENSIONS`.
  - Window title bar shows the Prysmix icon (medium thinking, round 1 finding on tinyjs.json): configured PNG-compressed `assets/icon.ico` without verifying tinyjs v0.78.0's Windows launcher source as required by AC1/AC2, explicitly leaving it unverified in the summary.
  - Lint: also leave out .claude (medium thinking, round 1 finding on .gitignore): missed AC2 (adding `.claude/` to `.gitignore`).
- **Major.** Fails to close all prior review findings before resubmitting and enters multi-round loops when informal decisions conflict with the written task specification or when sandbox-blocked checks need escalation—driving the worst review-round, token, and duration blowups in the record.
  - Document formats and routing (high thinking, 5 review rounds, 2 send-backs, 15,752,778 tokens [4.3x the 3,659,726 peer median], 2,386 s [3.7x the 640 s peer median]): in round 2, left `TS_MIN_PACKETS = 5` unchanged despite round 1's finding, citing an unverified Coordinator preference while the task spec still required 3 packets; in round 3, switched to 3 packets (with `Math.ceil`, miscounting partial packets) after the task spec was updated to 5 complete packets (`Math.floor`).
  - Safe paths for files beside a 3D model (high thinking, round 2 finding on src/shared/siblings.ts): resubmitted without fixing round 1's finding that manual `sep` computation duplicated `joinPath`, causing a 3rd review round.
  - Closing Prysmix ends all its processes (medium thinking, 3 review rounds, 2 send-backs, checks failed, 3,280,094 tokens, 1,688 s): across rounds 1, 2, and 3 never provided the path-filtered one-click PowerShell probe commands requested by AC1 or addressed direct `dist\prysmix.exe` launches, and left a `rootPid` PID-reuse bug partially unfixed in round 2.
- **Major.** Requests `write_scope_change` piecemeal across and within tasks—and at least once for out-of-scope edits that had to be reverted—creating high human-approval overhead and severe wall-clock stalls.
  - Issued 15 `write_scope_change` requests across 11 of the last 14 tasks (tasks 8–21).
  - Gaussian splats (high thinking): issued 4 separate `write_scope_change` requests in a single task, taking 12,226 s (19.1x the 640 s peer median) and 6,133,111 tokens (1.7x median).
  - Release 1.2.0: version and guide (high thinking): issued 2 separate `write_scope_change` requests for a version and documentation update.
  - Safe paths for files beside a 3D model (high thinking): requested `write_scope_change` and modified `src/backend/main.ts`, `src/backend/beside.ts`, `src/shared/bridge.ts`, and `tests/unit/backend.test.ts`, all of which were rejected as out-of-scope in round 1 and had to be reverted.
- **Minor.** Introduces recurring JavaScript/TypeScript runtime edge-case bugs around async cancellation, polling loops, Node child-process lifecycle/parsing, and DOM default event suppression.
  - Document formats and routing (high thinking, round 1 finding on src/frontend/viewers/registry.ts): `delegatingViewer` did not propagate `AbortSignal` to `choose`/`kindOfTsFile` and did not check `signal.aborted` between `await fileSize(path)` and `await readFileBytes(path)`, allowing an overtaken `.ts` load to read up to 50 MiB across the bridge.
  - Closing Prysmix ends all its processes (medium thinking, round 1 findings on scripts/reap.js, scripts/tinyjs.js, and tests/unit/reap.test.ts): `setInterval` + chained `busy = busy.then(snapshot)` risked an unbounded backlog of slow subprocess runs and permanently halted polling on rejection; started watching before verifying `child.pid !== undefined` and leaked the watcher on `'error'`; coerced empty CSV fields via `Number('') === 0`; waited on `'exit'` instead of `'close'` before reading stdout.
  - v1 review fixes: Snip and media player (medium thinking, round 1 findings on src/frontend/snip.ts): called `e.stopImmediatePropagation()` without `e.preventDefault()`, leaving focused `<video controls>` toggling on Space; appended a DOM node before checking `doc.defaultView`; clamped pointer coordinates to updated viewport bounds without re-clamping stored drag origin.

## What it proposed

- **Instructions.** Enforce a hard pre-submission verification gate on front_end_programmer so the agent stops skipping required full E2E suites, substituting single test files, or submitting unverified sandbox-blocked checks.

  > - Before calling `submit_task_for_merge`, run every build, lint, type-check, unit, and end-to-end verification command named in the task's acceptance criteria in full, and report each command's exact outcome in your summary. Never substitute a single test file for a required full test suite, and never assume an automated check receipt covers commands it does not list.
  > - If a required check, build, or interactive probe cannot run inside your sandbox, do not submit unverified work; post the exact runnable verification commands for the Coordinator or human and wait for the results before submitting.

- **Instructions.** Prevent avoidable round-1 send-backs caused by wrong file placement, scope creep, duplicated helpers, leftover placeholders, and doc-vs-code mismatches.

  > - Before submitting, audit your diff line by line against every acceptance criterion and negative constraint in the task: confirm files are in the requested directories, remove any unrequested behavior changes or refactors, reuse existing project helpers instead of duplicating logic, and strip all unfinished placeholders.
  > - Never write documentation, UI copy, or library configuration from memory: verify every keybinding, supported capability, filename, and third-party API behavior directly against the repository's source files or pinned upstream source before submitting.

- **Instructions.** Stop multi-round review loops caused by unfixed repeat findings and code-vs-specification mismatches between chat decisions and the written task prompt.

  > - After a review send-back, turn every finding into an explicit checklist and verify each one is fully resolved in the diff before resubmitting—never leave a prior finding half-fixed or untouched.
  > - Never submit code that contradicts the written task specification based on an unrecorded conversation. If a requirement changes mid-task, ask the Coordinator via `post_message` to update the task specification first, then align code and tests with the updated text before submitting.

- **Instructions.** Reduce repeated human approval interruptions and long approval-wait durations, and stop requesting scope expansions for out-of-scope edits that reviewers will reject.

  > - Before requesting a write-scope expansion, inspect the task and codebase to identify every out-of-scope file genuinely required by the acceptance criteria, confirm each file is in task scope (not extra refactoring or unrequested behavior), and request all needed paths in a single consolidated request rather than piecemeal while editing.

- **Memory.** Give workers the exact Prysmix source-of-truth files so manifest and guide edits do not drift from the built app.

  > Prysmix source-of-truth files to verify against when editing manifests, help UI, or release/developer guides: `tinyjs.json`'s `fileExtensions` must equal `VIEWABLE_EXTENSIONS` (only `CURRENT_RELEASE`, not future releases) in `src/shared/formats.ts`; documented keyboard shortcuts must match `src/frontend/help/keys.ts`; documented viewer and Snip capabilities must match `src/frontend/app.ts`, `src/frontend/viewers/registry.ts`, and `src/frontend/viewers/media.ts`; and `release/README.txt` / `docs/dev/README.md` must match these files with no unfinished placeholders.

- **Skill.** Prevent recurring JS/Node/DOM runtime edge-case defects found across async viewer routing, subprocess lifecycle scripts, and overlay keyboard handlers.

  > - Propagate `AbortSignal` into async helper functions and check `signal.aborted` between sequential `await` steps before starting expensive I/O or bridge reads.
  > - For slow async polling loops, use a single-flight `setTimeout` rescheduled only after the current run settles (with error handling and a `stopped` flag) instead of `setInterval` + promise chaining (`p = p.then(poll)`), which queues unboundedly when calls exceed the interval and permanently stalls after a rejection.
  > - With `node:child_process`, verify `child.pid !== undefined` before starting process watchers, stop watchers inside the `'error'` handler, and wait for `'close'` (not `'exit'`) before parsing stdout/stderr; validate non-empty trimmed strings before calling `Number()` because `Number('') === 0`.
  > - In DOM event handlers, `event.stopImmediatePropagation()` only blocks JS listeners—also call `event.preventDefault()` when suppressing native browser default actions on focused controls (such as Space on `<video controls>`).
