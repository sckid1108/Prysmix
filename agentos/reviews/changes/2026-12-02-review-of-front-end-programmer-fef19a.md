---
type: Agent review
title: Review of Front End Programmer
description: 8 findings and 8 proposals.
generated:
  by: agent:antigravity_cli
  at: '2026-12-02T20:50:03.512629+00:00'
---

# Review of Front End Programmer

Why: Reviews found REVIEW.md at fault in 3 of its last 5 tasks.

## What it found

- **Major.** The agent repeatedly submits work with missed explicit acceptance criteria and escaped defects, triggering avoidable review send-backs and two full follow-up fix tasks.
  - TypeScript and checks (merged): 3 review rounds, 2 send-backs, 25,971,011 tokens, 1,215 s working time; Round 1 flagged 5 direct acceptance-criteria misses: missing optimizeDeps.exclude for WASM packages in vite.config.ts (AC 9), combining unit and e2e tests in package.json's test script instead of running vitest run separately (AC 6), loading ./main.ts instead of ./app.ts in src/frontend/index.html (AC 1), omitting assets/Credits.html (AC 2), and omitting upper-case and no-extension cases for isSupportedFile in tests/unit/formats.test.ts (AC 7).
  - Defects from TypeScript and checks (merged) and Build the UI shell (merged) escaped initial review and were caught in Code review: Foundations [76cb512b2c89], requiring App icon and manifest fixes (merged) and Shell fixes from the Foundations review (merged): tinyjs.json kept "about": "menu" and omitted 5 formats (pcx, ppm, pgm, pbm, xcf) from fileExtensions; #btn-about-support and #btn-about-close lacked tooltips and accessible names; src/frontend/window.ts released pointer capture without checking hasPointerCapture (throwing on pointercancel); playwright.config.ts let the device preset override the 1024 x 768 viewport; and src/frontend/styles.css kept unused tokens copied from design/viewer.css.
- **Major.** Tests written by the agent often assert only shallow properties that still pass on broken or placeholder states, and binary-asset changes lack reproducible content verification.
  - App icon and manifest fixes (merged): 2 review rounds, 1 send-back, 333 s working time; Round 1 flagged tests/unit/manifest.test.ts for checking only PNG IHDR dimensions (1024x1024 and 512x512) even though the worker noted the old placeholder icon.png was also 1024x1024, leaving the artwork replacement unverified.
  - App icon and manifest fixes (merged): Round 1 flagged assets/icon.png and assets/icon.ico because binary git diffs did not verify transparent/centred PNG generation from reference/Icon.jpg or byte-for-byte equality with reference/prysmix.ico in the absence of a daemon test receipt.
  - Shell fixes from the Foundations review (merged) had to backfill test gaps left by Build the UI shell (merged): Playwright tests only checked HUD buttons instead of all buttons, window.spec.ts did not verify windowCentred: true persistence across reload, and no tests covered pointercancel, clicking File > Open Recent, or the backend 'open-files' event.
- **Major.** The agent burned an extra review round and send-back resubmitting work to address a project-level missing daemon test receipt that a worker cannot fix, while all 4 merged tasks ran without daemon-verified check receipts.
  - TypeScript and checks (merged): Round 2 review on REVIEW.md confirmed all 5 Round 1 code findings were fixed and reported only that no daemon test receipt existed for commit 646d7ac1d270 because the project had no test or type-check commands configured; the agent still submitted another commit (9db03ab30587) into Round 3 and received the identical missing-receipt finding.
  - The same missing-receipt REVIEW.md finding recurred in Round 1 of Build the UI shell (merged) and Shell fixes from the Foundations review (merged), forcing the Coordinator to add "AgentOS's automatic checks don't run for this project yet, so don't resubmit just to get a receipt" to later task prompts (App icon and manifest fixes; Shell fixes from the Foundations review).
  - Checks failed is reported as none across all tasks only because no automatic daemon checks are configured for the project.
- **Major.** Running claude-opus-5-5 with high thinking consumed 36.9M+ tokens across routine TypeScript, UI shell, and review-fix tasks without preventing basic checklist omissions or simple bugs.
  - Across the 3 merged tasks with recorded token totals, the agent spent 36,942,796 tokens and 2,728 s of working time: TypeScript and checks (25,971,011 tokens, 1,215 s), Build the UI shell (8,322,035 tokens, 1,181 s), and Shell fixes from the Foundations review (2,649,750 tokens, 332 s for 7 small review-fix items).
  - Despite high thinking, the agent missed 5 explicit acceptance criteria in TypeScript and checks Round 1 and shipped straightforward defects in Build the UI shell (playwright.config.ts viewport placement, missing hasPointerCapture check, unused CSS tokens, missing button titles).
- **Major.** The agent is running on the systems_programmer definition with Python and macOS-oriented skills that are completely misaligned with this project's Windows TypeScript, Vite, HTML/CSS, Playwright, and tinyjs workload; the owner should reassign this agent to an appropriate frontend/TypeScript worker definition and replace its Python skills.
  - Definition systems_programmer (version 1) defines low-level runtime/allocator/SIMD responsibilities and memory-sanitizer/race-detector quality gates, none of which apply to Prysmix.
  - Two of the three attached skills are python-async-ops and python-typing-ops (over 420 lines of Python asyncio/mypy guidance), and file-search references macOS installation (brew install fd ripgrep fzf), while the agent has zero TypeScript, Vite, Vitest, Playwright, or accessibility skills.
  - All 7 tasks in the record (3 cancelled and 4 merged: TypeScript and checks, Build the UI shell, App icon and manifest fixes, Shell fixes from the Foundations review) are Windows-targeted TypeScript/Vite/HTML/CSS/Playwright/tinyjs tasks that explicitly strip macOS-only code.
- **Major.** The agent repeatedly interrupted the human with write_scope_change requests (including one rejected request), and Windows write-scope wildcard rules plus the token* filename guard caused 3 cancelled tasks.
  - 4 write_scope_change requests to the human occurred across 3 of 4 merged tasks: TypeScript and checks had 1 rejected and 1 approved request; Build the UI shell had 1 approved request; Shell fixes from the Foundations review had 1 approved request.
  - 3 tasks were cancelled before work merged: two TypeScript and checks tasks used wildcards (tsconfig.*.json and src/**) that AgentOS cannot create/label on Windows, and the first Build the UI shell task named design/tokens.css, which conflicts with AgentOS's guard blocking filenames starting with "token".
- **Minor.** The vcs.history_rewrite capability switch is set to allow, directly contradicting the definition's Safety Rules forbidding rebasing, branch changes, and direct git history edits.
  - Its switches sets vcs.history_rewrite: allow.
  - Its definition, version 1 (Safety Rules) states: "Commit through the room with commit_task_work, never with git. Never merge, push, rebase or change branches: the human approves every merge."
- **Minor.** The agent introduced non-ASCII punctuation in test source code, inconsistent with the repository's ASCII-only style.
  - App icon and manifest fixes (merged): Round 1 finding on tests/unit/manifest.test.ts flagged the curly apostrophe in 'uses Prysmix’s own About box, not the tinyjs one'.

## What it proposed

- **Instructions.** Walk through each acceptance criterion and check the actual diff for exact paths, script definitions, config ordering, leftover code/tokens, and ASCII consistency so obvious requirement misses do not trigger send-backs or follow-up fix tasks.

  > - Before calling `submit_task_for_merge`, audit your full git diff line by line against every acceptance criterion (exact file paths, script names, config precedence, removal of unused styles or legacy flags, and ASCII-only punctuation in code and test names) and verify every required check runs cleanly.

- **Instructions.** Write regression-proving assertions and verifiable hash/content checks so tests catch real bugs and reviewers can trust binary-asset updates even without automated receipts.

  > - Ensure every new test would fail against the old or broken behavior (do not assert only metadata like dimensions when asset or state content changed), cover cancel/error and persistence edge cases, and include reproducible content verification (such as file hashes or byte/pixel assertions) whenever committing binary assets.

- **Instructions.** Escalate project-level harness gaps instead of resubmitting redundant commits that trigger identical review rounds and burn tokens.

  > - When a review finding cites only a project-level harness or configuration gap outside your task scope (such as missing daemon check commands or test receipts) and all code findings are resolved, do not make an extra commit to resubmit; notify the Coordinator via `post_message` and include the exact local command results in your summary.

- **Instructions.** Plan the exact minimal set of needed files once to avoid rejected requests and repeated human interruptions.

  > - Before requesting a `write_scope_change`, identify every file required by the acceptance criteria upfront, exclude read-only reference directories and speculative paths, and submit a single minimal list of exact paths rather than repeated or overbroad requests.

- **Thinking.** Lower thinking from high to medium to curb 2.6M-26M token runs on straightforward UI/config tasks where high thinking did not prevent missed acceptance criteria.

  > medium

- **Memory.** Give workers upfront awareness of the missing daemon receipt so they provide complete local verification and do not loop on resubmissions.

  > Prysmix does not yet have automatic daemon test/type-check commands configured in AgentOS, so reviews will report no test receipt. Do not resubmit solely to obtain a receipt; instead run `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, and `npm run test:e2e` locally, report how each ended in the summary, and include verifiable hashes or content tests for any modified binary assets.

- **Memory.** Prevent cancelled tasks and rejected or repeated write-scope requests caused by Windows wildcard limits and the token* filename guard.

  > Prysmix Windows write-scope and guard constraints: write scopes must use plain folder names (e.g., `src`, `tests`, `assets`) or exact file names (e.g., `package.json`, `tsconfig.json`, `vite.config.ts`, `playwright.config.ts`, `tinyjs.json`), never wildcards like `src/**` or `tsconfig.*.json`. Never name any new file starting with `token` (AgentOS's secrets guard blocks it), and never modify anything inside `reference/`.

- **Switch.** Deny git history rewriting at the capability layer so the switch matches the Safety Rule forbidding rebasing, branch changes, and direct git history edits.

  > deny
