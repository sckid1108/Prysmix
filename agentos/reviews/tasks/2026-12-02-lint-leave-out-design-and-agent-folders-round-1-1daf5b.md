---
type: Review
title: 'Review of Lint: leave out design and agent folders, round 1'
description: Changes requested, with 4 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-02T21:07:40.905Z'
---

# Review of Lint: leave out design and agent folders, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### eslint.config.js:7

Acceptance criterion 1 requires eslint.config.js to ignore tools/ alongside .agents/, .tenuvah/, design/, and reference/, but 'tools' is missing from the global ignores array (lines 7-17). Files under tools/ (such as tools/tinyjs or tools/x/y.js) will still be linted and cause npm run lint to fail.

**Fix:** Add 'tools' to the global ignores array in eslint.config.js alongside '.agents', '.tenuvah', and 'design'.

### .gitignore:8

Acceptance criterion 2 requires .gitignore to list .agents/, .tenuvah/, and tools/, but tools/ is missing, leaving the local tools/tinyjs runtime copy untracked and at risk of being committed.

**Fix:** Add tools/ to .gitignore after .tenuvah/.

### REVIEW.md:39

There is no test receipt for commit 2bd72359df33 ('This project has no test or type-check commands set, so there's no receipt'), so the worker's claimed npm ci, typecheck, lint, test, build, and test:e2e results are unverified.

**Fix:** Configure the project's test and type-check commands so a receipt is generated for the submitted commit, and re-run npm ci, typecheck, lint, test, build, and test:e2e after adding the tools/ ignores.

### REVIEW.md:32

Acceptance criterion 3 requires verifying that npm run lint passes when local uncommitted files like .agents/x/y.cjs, tools/x/y.js, or design/z.js exist, but the worker's summary only tested design/z.js and did not perform the tools/x/y.js check (in addition to noting that the AgentOS guard blocked creating .agents/x/y.cjs).

**Fix:** After adding 'tools' to eslint.config.js and tools/ to .gitignore, create a temporary local tools/x/y.js file without committing it, verify npm run lint passes, remove the temporary file, and report the result in the summary.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
