---
type: Agent review
title: Review of Front End Assistant Programmer
description: 5 findings and 4 proposals.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T06:18:03.525998+00:00'
---

# Review of Front End Assistant Programmer

Why: Systems Programmer 2 was sent back on 2 of 3 release tasks for omitting explicit acceptance criteria and failing to check outputs against src/, merged its third task with failed checks, and spent 8.05M tokens on three small release tasks; a dedicated agent review should inspect its record and tune its prompt/model/workflow.

## What it found

- **Blocker.** Repeatedly calls submit_task_for_merge with unmet acceptance criteria, skipped verification commands, unverified source assumptions, or unfinished internal placeholders, and keeps resubmitting partial patches instead of escalating sandbox-blocked checks.
  - Closing Prysmix ends all its processes (3 review rounds, 2 send-backs, 3,280,094 tokens, 1,688 s): submitted three consecutive rounds without reproducing the launcher.exe leftover, without providing the Coordinator the path-filtered one-click PowerShell probe commands required by AC 1, and without covering direct dist\prysmix.exe launches or hanging root/launcher processes (AC 1 and 2 remained unmet after round 3).
  - Windows and Linux zips (2 review rounds, 1 send-back, 3,996,166 tokens, 554 s): submitted without running the real npm run package / tinyjs build or verifying the zip contents and extracted executables required by AC 5 (and without escalating if tools/tinyjs was inaccessible in the worktree), while also skipping npm run test:e2e.
  - Window title bar shows the Prysmix icon (2 review rounds, 1 send-back, 2,428,289 tokens, 933 s): pointed windows.icon to a PNG-compressed assets/icon.ico while explicitly leaving verification against tinyjs v0.78.0's Windows launcher source unverified and suspecting GDI+ incompatibility (AC 1 and 2 unmet).
  - Lint: also leave out .claude (2 review rounds, 1 send-back, 125 s): omitted .gitignore (AC 2), explicitly skipped typecheck, test, build, and test:e2e, and did not confirm npm run lint passed in a worktree containing .claude/ (AC 3).
  - Getting started guide (2 review rounds, 1 send-back, 150 s): shipped an internal placeholder ([WINDOWS SETTINGS WORDING TO BE CONFIRMED BY THE OWNER]) in user-facing release/README.txt, falsely claimed v1.0.0 lets users turn 3D models (contradicting src/shared/formats.ts and src/frontend/viewers/registry.ts), and misstated tinyjs.json fileExtensions in docs/dev/README.md despite AC 3 requiring verification against src/.
- **Major.** Introduces severe process-lifecycle, PID-reuse, async-polling, and test-synchronization defects in OS-level code—and failed to close PID-reuse kill hazards even after a direct round-1 finding.
  - Closing Prysmix ends all its processes round 1 (scripts/reap.js, scripts/tinyjs.js, tests/unit/reap.test.ts; checks failed, 3,280,094 tokens, 1,688 s vs. 504 s peer median): five separate engineering bugs—no PID-reuse guard in track() (risking SIGKILL against unrelated processes such as AgentOS's launcher), setInterval(1500) plus unbounded busy.then(snapshot) PowerShell backlog with permanent halt on rejection, reaper(child.pid) started before spawn succeeded and leaked on child.on('error'), WINDOWS_LIST failing on null CreationDate with parseWindowsList coercing Number('') to 0, and racy 300ms/500ms sleeps, 'exit' instead of 'close', and leaked orphans in tests/unit/reap.test.ts.
  - Closing Prysmix ends all its processes round 2 (scripts/reap.js): PID-reuse protection for rootPid remained incomplete—no upper bound on root.created (allowing a fast-exiting rootPid reused before the first snapshot to adopt and kill an unrelated process) and finish() called from child.on('exit') neither marked rootPid exited nor excluded it from kill targets.
- **Major.** Misses coupled browser-event, DOM-cleanup, and geometry-clamping edge cases under medium thinking, contributing to a 67% send-back rate (6 of 9 tasks) that repeated instruction edits have not fixed.
  - v1 review fixes: Snip and media player round 1 (src/frontend/snip.ts; 2 review rounds, 1 send-back, 2,180,030 tokens, 372 s): three edge-case bugs—Space over a focused <video controls> still toggled playback because onKey called e.stopImmediatePropagation() without e.preventDefault(), showNote() appended el to this.viewport before checking doc.defaultView (leaking the DOM element on null window), and pointermove re-clamped current (x, y) to fresh viewport bounds on resize without also re-clamping origin.x and origin.y.
  - Across all 9 finished tasks on claude-sonnet-5-5 with medium thinking: 6 of 9 tasks were sent back (7 send-backs, 16 review rounds total), 2 of 9 tasks failed checks (Closing Prysmix ends all its processes; Licences and About credits), and all 7 evaluated prior instruction edits either made no difference (2) or made things worse (5).
- **Major.** Repeatedly skips npm run test:e2e and worktree-specific checks that are not covered by Prysmix's daemon test receipt.
  - Lint: also leave out .claude round 1 (package.json, eslint.config.js): the daemon test receipt covered npm ci, typecheck, lint, test, and build in a clean checkout, omitting npm run test:e2e and the injected .claude/ folder; the worker skipped npm run test:e2e (along with typecheck, test, and build) and did not verify lint with .claude/ present.
  - Windows and Linux zips round 1 (package.json, scripts/package/index.js): the daemon test receipt again covered only npm ci, typecheck, lint, test, and build, omitting npm run test:e2e; the worker skipped npm run test:e2e and did not run the real npm run package / tools/tinyjs build verification in the worktree.
- **Minor.** Definition systems_programmer v15 has accumulated dense, mismatched instructions and carries two unused Python skills (~420 lines of dead context) for a TypeScript/Node/TinyJS codebase; the owner should run a full Tidy and prune unused skills.
  - Definition v15's body centers on lock-free data structures, custom allocators, SIMD, memory sanitizers, and thread/race detectors while Learned from reviews has accumulated 4 dense paragraphs including a browser UI overlay checklist, whereas all 9 recorded tasks are TypeScript/JavaScript/Node/TinyJS, documentation, or packaging tasks.
  - Changes already made to it records 11 prior instruction edits (5 made things worse, 2 made no difference, 4 not yet followed up), indicating diminishing returns from adding more prose to a cluttered definition.
  - Attached skills python-async-ops v1 and python-typing-ops v1 have zero Python tasks across the 9-task record.

## What it proposed

- **Thinking.** All 7 evaluated prior instruction-only tweaks failed to improve outcomes (5 made things worse, 2 made no difference), while medium thinking repeatedly missed multi-invariant edge cases across two rounds of PID-reuse and polling bugs in scripts/reap.js and scripts/tinyjs.js, three DOM/event/clamping bugs in src/frontend/snip.ts, and incomplete acceptance-criteria verification across 6 of 9 tasks. Raising thinking to high increases upfront edge-case tracing and pre-submission verification rigor.

  > high

- **Instructions.** Replaces the current soft pre-submit checklist (without repeating the obsolete daemon-receipt-only workaround) with a hard submission gate: check documented behavior against source, ban unfinished internal placeholders, refuse to submit skipped or unverified work, and escalate sandbox-blocked checks with exact runnable commands rather than looping across review rounds.

  > - Before writing code or docs, execute upfront investigation prerequisites and verify external/runtime APIs, event names, and documented features against actual docs or source (never rely on wrapper types, mocks, or guesses), and list every required artifact including snapshot baselines and shared test files. Never call `submit_task_for_merge` while any acceptance criterion, required command, real build/packaging check, or source verification is skipped or unconfirmed, and never leave internal confirmation placeholders in user-facing files; if the sandbox blocks a required step (such as GUI probes or host-only tooling), stop and escalate with exact runnable verification commands via `post_message` or `request_human_approval` instead of submitting a partial workaround. Include every requested citation and full, unclipped command outcome in the submission summary.

- **Instructions.** Addresses the concrete OS process-lifecycle, PID-reuse safety, polling-backlog, CSV-parsing, and flaky-test defects that caused 5 findings in round 1 and a repeat PID-reuse hazard in round 2 of Closing Prysmix ends all its processes.

  > - For OS process watching and reaping, treat PIDs as reusable: verify both lower and upper creation-time bounds against a known spawn time, mark exited or missing parents and roots as gone so later processes reusing those PIDs are never adopted or killed, and filter null OS fields and empty CSV tokens before numeric parsing. Use single-flight polling (`setTimeout` scheduled after settle with error handling) instead of `setInterval` promise chains, start watchers only after spawn succeeds with cleanup on `'error'`, and synchronize process tests on observed state and `'close'` events with `afterEach` cleanup rather than fixed sleeps.

- **Memory.** Prevents repeated round-1 send-backs caused by skipping npm run test:e2e or worktree-only checks that the Prysmix daemon test receipt omits (seen in both Lint: also leave out .claude and Windows and Linux zips).

  > Prysmix daemon test receipts run `npm ci`, `typecheck`, `lint`, `test`, and `build` in a clean checkout only. They do NOT run `npm run test:e2e`, do not include worktree-injected folders such as `.claude/`, and do not run `npm run package` / `tools/tinyjs` packaging checks. Whenever a task requires `test:e2e`, worktree-specific lint checks, or a real package build/extraction check, run them directly in the worktree (or escalate if `tools/tinyjs` is unavailable) and report each command's exact outcome in the submission summary without making a dummy commit just for a receipt.
