---
type: Review
title: Review of Package the source zip, round 1
description: Changes requested, with 3 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T06:23:10.267Z'
---

# Review of Package the source zip, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### scripts/package/index.js:88

The task requires failing with a clear message if not in a git repo, but gitClean() calls execFileSync('git', ['status', '--porcelain'], ...) without error handling and main() (line 128) does not catch errors from isClean(base). Running outside a git repository causes an uncaught execFileSync exception (exit code 128) instead of calling fail() with a clear message and returning 1 before running the build, and no unit test covers this path.

**Fix:** Use spawnSync (or catch execFileSync errors) in gitClean() or add an injectable repo check in main() using `git rev-parse --is-inside-work-tree` so that when base is not inside a git repository, main() calls fail() with a clear message (e.g., stating it is not in a git repository) and returns 1 without calling runBuild. Add a unit test in tests/unit/package.test.ts running main() against a non-git temp directory without stubbing the git check to verify exit code 1, the error message, and that runBuild is not called.

### tests/unit/package.test.ts:127

Acceptance criterion 1 requires a unit test in tests/unit/package.test.ts that asserts the git command and its arguments as well as the output name. The current test runs real git archive in a throwaway repo and inspects the resulting zip, but never directly asserts the invoked command ('git') and exact arguments (['archive', '--format=zip', '--prefix=Prysmix-<version>-source/', '-o', <out>, 'HEAD']).

**Fix:** Keep the real-git test, and also assert the exact command and arguments—for example by exporting an archiveArgs(file, version) helper or accepting an optional exec runner in archiveSource(dir, file, version, exec = execFileSync) and adding a unit test asserting that 'git' is called with ['archive', '--format=zip', '--prefix=Prysmix-<version>-source/', '-o', file, 'HEAD'] and { cwd: dir, stdio: 'inherit' }.

### package.json:20

The acceptance criteria require running and reporting npm run typecheck, lint, test, build, and test:e2e, but test:e2e was neither run in the test receipt (which only runs npm ci, typecheck, lint, test, and build) nor run or reported in the worker's summary.

**Fix:** Run `npm run test:e2e` in the worktree alongside the other required checks and report its result (or any environment blocker) in the submission summary.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
