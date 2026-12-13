---
type: Agent review
title: Review of Front End Programmer
description: 6 findings and 3 proposals.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T07:01:43.745646+00:00'
---

# Review of Front End Programmer

Why: Its last task used 12,905,836 tokens, where other agents on the same definition use a median of 1,957,158.

## What it found

- **Major.** Chronic acceptance-criterion omissions, unhandled error paths, and incomplete test or verification reporting drive a 43% send-back rate, a recent automated-check failure, and five post-merge fix tasks.
  - 9 of 21 merged tasks (43%) were sent back across 32 total review rounds (11 send-backs), and the second-to-last task (Package the source zip) failed daemon checks (Checks failed: checks).
  - Package the source zip (round 1, 3 findings): gitClean() let execFileSync throw an uncaught exit-128 error outside a git repository instead of failing with a clear message and unit test; tests/unit/package.test.ts never asserted the exact git archive command and arguments required by AC 1; and npm run test:e2e was neither run nor reported despite being explicitly required.
  - Recurring AC omissions in earlier tasks: TypeScript and checks (5 round-1 code/test misses including optimizeDeps.exclude, test script, index.html -> app.ts, Credits.html, uppercase/no-ext tests), Lint: leave out design and agent folders (omitted tools/ from eslint.config.js and .gitignore and skipped the tools/x/y.js probe), Image viewer (7 round-1 findings including missing toHaveScreenshot baselines and untested damaged path), ImageMagick images (skipped required tests/fixtures/edge/damaged.png fallback test), Snip (skipped upfront clipboard.write check and left dead active getter), and Audio and video viewer (4 code/CSS/test bugs plus a clipped summary omitting build and test:e2e).
  - Defects that escaped initial merges required five follow-up fix tasks: App icon and manifest fixes, Shell fixes from the Foundations review, v1 review fixes: opening files and recent files, v1 review fixes: right error cards and log detail, and v1 review fixes: test gaps.
- **Major.** The systems_programmer definition's 'Learned from reviews' section has grown into 2,746 characters of dense, single-task rules—including two paragraphs explicitly measured as making things worse—and needs immediate pruning of the harmful entries plus a full owner Tidy.
  - Changes already made to it records 15 evaluated past changes: 10 rated 'made things worse' (8 of them instruction edits to systems_programmer) and 5 rated 'made no difference'; 0 improved results.
  - Two paragraphs still verbatim in systems_programmer (lines 63 and 65) were explicitly rated 'made things worse': the 521-character testing/mock catch-all and the 604-character DOM/overlay/[inert]/pointer-capture paragraph; a third (write_scope_change, line 59) was rated 'made no difference'.
  - Together with two newly added paragraphs not yet followed up (lines 61 and 67: a 774-character submission gate and a 562-character OS process-watching/PID-reuse/CSV-parsing rule), 'Learned from reviews' totals 2,746 characters across unrelated domains—exceeding the 1,500-character replaces limit for a holistic rewrite and warranting a Tidy of the whole definition.
  - Even with these accumulated lessons, Package the source zip still failed checks, skipped test:e2e, and missed two explicit acceptance criteria.
- **Major.** Token consumption and working time are far above peers on the same definition (3.1x-3.7x median tokens and 2.2x median time), and lowering thinking from high to medium did not curb runaway sessions.
  - Peer baseline on systems_programmer (10 finished tasks): median 1,957,158 tokens and 292 s working time.
  - This agent (21 merged tasks; 18 with non-zero recorded tokens): median 7,157,670 tokens across non-zero merged tasks (6,130,488 across all 21 merged tasks) and median 643 s working time; total recorded spend is 143,625,528 tokens and 23,360 s across all 27 tasks, with 0 compactions.
  - After switching to medium thinking (rated 'made no difference'), feature tasks still hit 16,022,040 tokens / 1,301 s (File opening and navigation: frontend, 2 rounds), 12,905,836 tokens / 1,186 s (DXF and DWG loading, 1 round), 11,389,401 tokens / 637 s (Audio and video viewer, 2 rounds), 10,415,288 tokens / 2,800 s (ImageMagick images, 2 rounds), and 7,255,950 tokens / 6,506 s (Image viewer, 2 rounds).
  - Even targeted v1 review fix tasks consumed 6.13M-7.44M tokens each (opening files: 7,438,720 tokens / 580 s; error cards: 7,059,390 tokens / 732 s; test gaps: 6,130,488 tokens / 1,362 s), and cancelled Browser preview of the UI spent 3,103,207 tokens / 238 s.
- **Major.** Undocumented TinyJS v0.78.0 bridge behaviors—missing from the tinyjs skill and masked by inaccurate test mocks—caused two critical v1 bugs, a logging signature mismatch, and a Snip send-back.
  - v1 review fixes: opening files and recent files (AC 1, critical finding 1): backend pushed app.push('open-files', ...), colliding with TinyJS v0.78.0's own reserved 'open-files' event ({ paths: string[] }) and crashing openFirstOf.
  - v1 review fixes: right error cards and log detail (AC 1, critical finding 2): frontend and unit/e2e mocks assumed tiny.api.call rejects with an Error object, whereas TinyJS v0.78.0 rejects with a plain string, causing not-found and no-permission images to show damaged.
  - v1 review fixes: right error cards and log detail (AC 3, finding 6): bridge.ts and app.ts mismatched TinyJS's single-argument log(msg: string) signature.
  - Snip (round 1, finding 1): assumed tiny().clipboard.write({ image: png }) from wrapper types without verifying TinyJS v0.78.0 docs/source, masked by Playwright's mock.
  - tinyjs SKILL.md (v1) documents api.* throwing and onOpenFiles cold-start queuing without mentioning these runtime traps; a prior project-memory note documenting them was rated 'made no difference'.
- **Minor.** Role definition and attached skills are misaligned with the agent's workload, carrying low-level C/allocator instructions and two unused Python skills on a TypeScript/WebView desktop app.
  - systems_programmer instructs the agent to implement lock-free data structures, custom allocators, SIMD routines, thread pools, and run memory sanitizers and race detectors, none of which apply to Prysmix's TypeScript, Vite, CSS/HTML, Playwright, and Node packaging tasks.
  - Two of its four skills (python-async-ops and python-typing-ops, ~420 lines combined) are Python-only; across all 27 tasks only one small fixture script (tests/fixtures/make_fixtures.py in Test fixtures) used Python.
  - The owner should consider moving this agent to a TypeScript/desktop frontend worker definition (or Tidying systems_programmer and dropping the unused Python skills) to reduce irrelevant context.
- **Minor.** Frequent write_scope_change requests interrupted the human 9 times across 7 tasks, including 1 rejected request and 2 separate requests inside a single task.
  - 9 write_scope_change requests across 7 tasks: TypeScript and checks (1 rejected, 1 approved), Build the UI shell (1 approved), Shell fixes from the Foundations review (1 approved), Test fixtures (1 approved), Image viewer (2 approved, alongside a 6,506 s run that still omitted screenshot baselines in round 1), ImageMagick images (1 approved), and v1 review fixes: opening files and recent files (1 approved).
  - A prior instruction bullet on batching write_scope_change requests (line 59) was rated 'made no difference', and several missing paths (such as snapshot directories and shared test mocks) stem partly from initial task scoping rather than worker instructions alone.

## What it proposed

- **Skill.** A previous project-memory note for v0.78.0 traps made no difference because workers consult the tinyjs skill directly when writing bridge code and mocks. Placing these three undocumented runtime semantics in tinyjs SKILL.md ensures every TinyJS agent handles plain-string api.call rejections, avoids colliding with the reserved 'open-files' event, and matches log(msg: string) from the first draft.

  > - Bridge runtime behavior (v0.78.0): throwing in a backend `api.*` handler rejects the page's `tiny.api.call` promise with a plain `string`, not an `Error` instance—handle both `string` and `Error` in page code, and make test mocks reject with plain strings to match. Never emit custom events named `'open-files'`: TinyJS reserves `'open-files'` (payload `{ paths: string[] }`), so push a non-reserved name (e.g. `'files-opened'`) and let the page drain a backend launch queue. `log(msg)` accepts a single string argument—format extra details into that string instead of passing additional parameters.

- **Instructions.** Remove this 604-character paragraph of hyper-specific browser DOM and overlay rules from systems_programmer: it was explicitly measured as making things worse and adds irrelevant prompt weight to non-UI tasks (such as packaging, backend, and CAD loaders), inflating token usage without preventing defects.
- **Instructions.** Remove this 521-character catch-all testing paragraph instead of replacing it with yet another reworded checklist (7 prior checklist edits failed): it was explicitly measured as making things worse and still failed to prevent missing non-git error handling and unasserted git command/argument tests in Package the source zip. Pruning it reduces prompt bloat so the newly added submission gate on line 61 is not diluted.
