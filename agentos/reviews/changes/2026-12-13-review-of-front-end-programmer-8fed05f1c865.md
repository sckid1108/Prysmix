---
type: Agent review
title: Review of Front End Programmer
description: 4 findings and 4 proposals.
generated:
  by: agent:antigravity_cli
  at: '2026-12-13T20:49:27.170258+00:00'
---

# Review of Front End Programmer

Why: Its last task used 1,595,872 tokens for each file it changed, where other agents on the same definition use a median of 338,080.

## What it found

- **Major.** Token usage and working time routinely spike to 5x-10x the peer median on tasks that do not explicitly restrict local test runs to affected files with a quiet or failures-only reporter, while tasks that do restrict local test runs to a single file can miss fast static checks before submission. The current verification rule in front_end_programmer enforces running required full suites before submission but gives no guidance on targeted iteration with quiet output or on running fast type-check and lint when full suites are delegated to automated checks.
  - Peer benchmark on front_end_programmer across 35 finished tasks is a median of 1,851,609 tokens and 374 s working time.
  - Across the 18 merged tasks since high thinking was restored (Commit the text viewer's .log fixture through Faster file reads: PDFs read in pieces), median usage across the 16 tasks with recorded tokens is ~4.39M tokens (2.4x peer median) and median working time across all 18 is 773.5 s (2.1x peer median).
  - The most recent task, Faster file reads: PDFs read in pieces (which omitted targeted-test and quiet-reporter instructions), burned 17,554,595 tokens (9.5x peer median) and 1,107 s despite 1 review round, 0 send-backs, and 0 failed checks; similarly Publish script and hygiene tests burned 10,386,846 tokens (1,044 s), Complete the memory tests 11,167,096 tokens (2,191 s), PDF viewer: toolbar, keys and wiring 17,310,881 tokens (2,001 s), and Play .ts and .mts videos (quick patch) 19,285,619 tokens (1,117 s).
  - By contrast, recent tasks whose prompts explicitly instructed running only touched tests and/or using a failures-only reporter stayed at or below the peer median with 0 send-backs: Make Default and Open with on macOS (1,206,167 tokens, 136 s), Frontend applies folder changes (1,919,661 tokens, 299 s), Package on macOS (1,978,764 tokens, 333 s), Publish tests: no git transport between repositories (171 s), and tinyjs v0.80.0: pins and credits (350 s).
  - On Package on macOS, where the prompt only asked to run tests/unit/package.test.ts locally, the task still hit Checks failed: checks despite passing review in 1 round with 0 send-backs.
- **Major.** Unit tests that execute real git local transports (push/fetch/ls-remote) or spawn real OS subprocesses under short default runner timeouts fail in the low-integrity Windows check sandbox and on loaded check machines, causing check failures, broken master builds, and dedicated follow-up repair tasks.
  - Publish script and hygiene tests hit Checks failed: checks (10,386,846 tokens, 1,044 s) and subsequently broke master's check (checks/logs/d66ded511dc4.log) on tests/unit/publish.test.ts:164, requiring the follow-up task Publish tests: no git transport between repositories because Git for Windows invokes git-receive-pack/git-upload-pack through MSYS sh, which fails intermittently in the check sandbox with NtCreateDirectoryObject 0xC0000022.
  - Earlier subprocess-spawning unit tests hit Vitest's 5,000 ms default timeout on loaded Windows check machines and required two dedicated fix tasks: Steady the process-cleanup timing test (tests/unit/reap.test.ts:282 took 5,448 ms) and Steady the packaging tests' git timeouts (three git-spawning tests in tests/unit/package.test.ts failed twice).
  - Across the last 11 merged tasks (Backend folder watch through Faster file reads: PDFs read in pieces), 4 tasks had Checks failed: checks (Backend folder watch, Complete the memory tests, Package on macOS, Publish script and hygiene tests), compared with 1 in the first 44 merged tasks (Package the source zip).
- **Major.** Cross-layer tasks that modify shared interfaces, backend handlers, frontend callers, and documentation continue to trigger multiple separate write_scope_change interruptions to the human. Line 67 of front_end_programmer is still phrased reactively ('Before requesting a write-scope expansion') and omits cross-layer callers of changed signatures and documentation files.
  - Across all 55 merged tasks, the agent made 28 write_scope_change requests across 20 tasks (36% of merged tasks), including 1 rejected request (TypeScript and checks) and 6 tasks requiring 2-3 separate scope requests (TypeScript and checks, Image viewer, 3D CAD parts, PDF viewer: pdf.js setup and pages, Play .ts and .mts videos (quick patch), and Faster file reads: PDFs read in pieces).
  - On the latest task, Faster file reads: PDFs read in pieces (touching backend readFileRange, bridge.ts, openPdf callers, README.md, release/README.txt, and tests/mocks), the agent still made 2 separate write_scope_change requests even after the v16 edit to line 67.
  - Earlier, Play .ts and .mts videos (quick patch) triggered 3 separate write_scope_change requests.
- **Minor.** Three hyper-specific skill lessons from the v1.3 review batch that are explicitly rated 'this made things worse' in the record were left behind when the prior review pruned or shortened the other three harmful lessons from that same batch. Leaving the auxclick lesson in javascript-ops (and the unshown harmful additions in playwright and css-canvas-viewports, which the owner should Tidy/remove since their text is not included in RECORD.md) adds prompt clutter with negative measured impact.
  - Changes already made to it explicitly rates 'this made things worse' on: javascript-ops (auxclick bullet on PDF annotation layers, still present verbatim at line 828 of RECORD.md), playwright (BundledData.fetch fixture bullet), and css-canvas-viewports (disabled chevron contrast and --model-grey bullet).
  - Removing the sister 'this made things worse' MSE teardown bullet in javascript-ops (v13) and shortening the two 'this made things worse' long bullets in front_end_programmer (v15, v16) were all explicitly rated 'this helped'.

## What it proposed

- **Instructions.** Curbs 10M-19M token blowups from running broad, verbose suites unnecessarily (as in Faster file reads: PDFs read in pieces at 17.55M tokens and Publish script and hygiene tests at 10.39M tokens, versus 1.21M-1.98M tokens when tasks constrained runs to touched tests with a failures-only reporter) while ensuring fast type-check and lint still run locally before submission, preserving the proven v2 gate for explicitly required full suites.

  > - While iterating—and whenever a task does not require running the full suite locally—run type-check, lint, and only the tests your change touches with a quiet or failures-only reporter so verbose passing logs do not bloat context. Before calling `submit_task_for_merge`, run every verification command named in the acceptance criteria in full and report each exact outcome; never substitute one file for a required full suite or assume a receipt covers unlisted commands.

- **Skill.** Prevents Windows sandbox unit-test failures like tests/unit/publish.test.ts:164 dying with MSYS 0xC0000022 in Publish script and hygiene tests (which broke master's check and required Publish tests: no git transport between repositories) and prevents loaded-runner timeout flakes like those fixed in Steady the process-cleanup timing test and Steady the packaging tests' git timeouts.

  > - Avoid invoking real git transports (`git push`, `git fetch`, `git ls-remote`) against local bare repositories in unit tests: on Windows sandboxes, Git for Windows spawns MSYS `sh` helpers (`git-upload-pack`/`git-receive-pack`) that fail intermittently with `0xC0000022`. Inject fetch/push hooks and test exact CLI arguments with a fake runner, or move objects in-process via `git bundle`.
  > - Whenever a unit test must spawn real OS subprocesses (such as `git` or process-cleanup checks), set an explicit per-test timeout using a named, commented constant rather than relying on short runner defaults (e.g., 5 s) that flake on loaded check machines.

- **Instructions.** Shifts scope tracing from reactive ('before requesting a write-scope expansion') to upfront at task start and explicitly includes cross-layer signature callers and documentation files without adding prompt bloat (shorter than the existing line), targeting the 2 separate write_scope_change requests on the latest task (Faster file reads: PDFs read in pieces) and 28 requests across 20 of 55 merged tasks.

  > - At task start (and whenever requirements change), trace every file the acceptance criteria or changed signatures touch—cross-layer callers, docs, manifests, configs, shared types, licences, tests, mocks, and baselines—and request all out-of-scope paths in one consolidated request before editing.

- **Skill.** Removes the remaining overfitted one-off auxclick bullet in javascript-ops that the record explicitly rates 'this made things worse', mirroring the v13 removal of its sister MSE teardown bullet (which was rated 'this helped') to reduce unnecessary skill prompt bloat.
