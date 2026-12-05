---
type: Agent review
title: Review of Front End Programmer
description: 4 findings and 4 proposals.
generated:
  by: agent:antigravity_cli
  at: '2026-12-04T22:50:00.618390+00:00'
---

# Review of Front End Programmer

Why: Its last task used 2,987,782 tokens for each file it changed, where other agents on the same definition use a median of 353,158.

## What it found

- **Major.** CI and release workflow scripts executed unpinned, unverified remote installer code inside a job with write permissions.
  - In the most recent merged task, 'Release workflow on GitHub' (2 review rounds, 1 send-back, 2,987,782 tokens, 357 s), both Round 1 review findings on .github/workflows/release.yml flagged piping mutable remote installer scripts straight to shells/interpreters under 'permissions: contents: write': 'irm https://tinyjs.app/install.ps1 | iex' on Windows and 'curl -fsSL https://tinyjs.app/install | sh' on Linux/macOS.
  - Passing TINYJS_VERSION=v0.78.0 did not pin or verify the remote installer scripts themselves; Round 2 had to replace both steps with direct downloads of the pinned v0.78.0 GitHub release archives, SHA-256 checksum verification (Get-FileHash, sha256sum, shasum -a 256), extraction into tools/tinyjs, and an explicit '$LASTEXITCODE -eq 0' check on Windows.
  - Neither front_end_programmer's instructions nor any attached or project skill currently covers CI/release workflow security or pinned-archive checksum verification.
- **Major.** Overfitted, run-on additions from the last review cycle bloated the agent's instructions and javascript-ops skill and were measured as making performance worse.
  - All 6 most recent entries under 'Changes already made to it' are rated 'this made things worse': two rewrites to front_end_programmer (lines 61 and 67), two additions to javascript-ops (lines 828 and 830), one to playwright, and one to css-canvas-viewports.
  - In front_end_programmer '## Learned from reviews' (~2,740 characters total), lines 61 (666 chars) and 67 (655 chars) became dense single-sentence walls of text packing 15 file categories and multiple sub-checklists into the system prompt loaded on every turn.
  - In javascript-ops '## Learned from reviews' (10 bullets, ~3,300 characters across unrelated domains), line 828 adds 461 characters on Media Source Extensions (MediaSource/SourceBuffer) from a single Round 1 finding in 'Play .ts and .mts videos (quick patch)' (src/frontend/viewers/transport.ts) even though that same task replaced mux.js/MSE with mpegts.js, and line 830 adds 323 characters duplicating the WebView link-interception context already on line 824.
  - Because javascript-ops '## Learned from reviews' has grown across 10 dense paragraphs and the recent playwright and css-canvas-viewports additions (also rated worse) are outside the full text shown here, the owner should also consider a Tidy of javascript-ops and reviewing those two skill additions.
- **Major.** Token usage and working time remain persistently above the peer median on front_end_programmer, with severe multi-million-token spikes on feature and test-hardening tasks.
  - Other agents on front_end_programmer have a median of 1,906,097 tokens and 405 s working time across 34 finished tasks.
  - Across this agent's 45 merged tasks with recorded non-zero tokens, 40 of 45 (89%) exceed the 1,906,097-token peer median; across the 12 most recent high-thinking tasks ('Commit the text viewer's .log fixture' through 'Release workflow on GitHub'), 11 of 12 exceed the token median (recent median ~4.39M tokens, ~2.3x peer median) and 8 of 12 exceed 405 s (recent median ~906 s, >2.2x peer median).
  - Recent outliers include 'Play .ts and .mts videos (quick patch)' (19,285,619 tokens, 10.1x peer median, 3 write_scope_change requests, 2 rounds), 'PDF viewer: toolbar, keys and wiring' (17,310,881 tokens, 9.1x median, 2,001 s), 'Complete the memory tests' (11,167,096 tokens, 5.9x median, 2,191 s, 2 rounds), and 'Backend folder watch' (22,922 s working time), following earlier monolithic spikes of 35,644,504 tokens ('3D mesh viewer') and 32,050,360 tokens ('PDF viewer: pdf.js setup and pages').
  - Downgrading thinking from high to medium previously made things worse (31.3% send-back rate across 32 tasks, 10 send-backs, and 32M-35.6M token spikes) whereas restoring high thinking helped (2/12 = 16.7% send-backs), so overhead should be reduced by trimming prompt/skill bloat rather than lowering thinking again.
- **Minor.** Automated project checks failed on 3 of the last 5 merged tasks (and 4 of 49 merged tasks overall), adding rework and long run durations.
  - Failed checks occurred on 'Package the source zip' (2 rounds, 1 send-back: uncaught execFileSync outside git repo and omitted test:e2e), 'Backend folder watch' (22,922 s working time), 'Complete the memory tests' (2 rounds, 11,167,096 tokens, 2,191 s), and 'Package on macOS' (1 round, 0 send-backs, 1,978,764 tokens, 333 s).
  - Task records attribute the 'Backend folder watch' and 'Complete the memory tests' check failures to newly enabled E2E suite concurrency issues (fixed port 5173 collision, 2.4 MB heap threshold noise, and 16 parallel Playwright workers stalling one Vite dev server), which were subsequently fixed in 'Steady the UI suite in the check' and 'Complete the memory tests'.
  - The 'Package on macOS' check failure occurred despite 0 review send-backs when the task narrowed local verification to only 'tests/unit/package.test.ts' while the project check ran the full suite; the record does not identify which command inside checks failed, so no instruction change is proposed for it.

## What it proposed

- **Skill.** Prevent supply-chain send-backs like both Round 1 findings on 'Release workflow on GitHub' (.github/workflows/release.yml) by requiring pinned archive downloads with SHA-256 verification and PowerShell exit-code checks whenever writing CI/release pipelines, without adding prompt weight to unrelated UI tasks.

  > # CI & Release Workflows
  > 
  > - Never pipe unpinned remote installer scripts (`curl ... | sh`, `irm ... | iex`) in CI or release workflows, even when setting a version environment variable. Download pinned release archives directly from versioned release URLs and verify hardcoded SHA-256 digests (`sha256sum`, `shasum -a 256`, or `Get-FileHash -Algorithm SHA256`) before unpacking.
  > - In PowerShell steps, check `$LASTEXITCODE -eq 0` after invoking native binaries so non-zero exit codes fail the job.
  > - Keep workflow `permissions` minimal (never expose write tokens to unverified remote scripts) and verify the installed tool's exact version after extraction.

- **Instructions.** Replace the 666-character run-on sentence on line 61—which was explicitly rated 'this made things worse'—with a concise rule that keeps the proven v3/v7 reuse and audit invariants while cutting prompt bloat paid on every turn.

  > - Before adding new helpers, search sibling modules to reuse existing utilities and shared UI contracts. Before submitting, audit your diff and any affected surrounding callers or tests against every acceptance criterion: verify exact paths, remove stale or unrequested code and placeholders, and confirm every required behavior and error path is actively exercised by a test that fails if broken.

- **Instructions.** Replace the 655-character kitchen-sink enumeration on line 67—explicitly rated 'this made things worse'—with a concise rule that preserves the proven v6 consolidated-tracing habit while cutting per-turn prompt bloat in half.

  > - Before requesting a write-scope expansion (at task start or when requirements change), trace all coupled files required by the acceptance criteria—manifests, configs, shared types/registries, licences/credits, tests, mocks, and baselines—verify each is in scope, and request them in one consolidated request before editing.

- **Skill.** Remove this 461-character hyper-specific Media Source Extensions teardown bullet that was explicitly rated 'this made things worse' and overfitted a one-off mux.js Round 1 finding that was replaced by mpegts.js in the same task, reducing unnecessary skill bloat.
