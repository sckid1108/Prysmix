---
type: Review
title: Review of Safe paths for files beside a 3D model, round 1
description: Changes requested, with 7 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T17:06:47.921Z'
---

# Review of Safe paths for files beside a 3D model, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### src/backend/beside.ts:25

resolveBesideModel does not decode URL percent-encoding before normalizing and validating ref. Allowed %20-encoded names (such as my%20texture.png) are left un-decoded, and encoded traversal or separator payloads (such as %2e%2e/secret.png, ..%2fsecret.png, or %2fetc/passwd) bypass the '..' and leading-separator checks and resolve to paths instead of returning null.

**Fix:** After checking for data: URIs and generic URL schemes, percent-decode ref (e.g. via decodeURIComponent, returning null on malformed % sequences) before checking leading separators, drive letters, UNC paths, bad characters, and '..' segments. Add unit tests covering %20-encoded names and encoded traversal/separator cases (%2e%2e/x, a/%2e%2e/%2e%2e/x, ..%2fx, %2fetc/passwd).

### src/backend/beside.ts:23

data: URIs match SCHEME and return null (and tests/unit/beside.test.ts line 52 asserts data:image/png;base64,AAAA returns null), whereas the task requires returning a marker telling the loader to use data: URIs in place.

**Fix:** Check for data: URIs case-insensitively (e.g. /^data:/i) before the generic scheme check and return a dedicated marker (for example a discriminated result or sentinel value rather than null) so loaders use them in place while other schemes still return null. Update the unit tests to assert that data: URIs (including mixed/upper case) return that marker.

### src/backend/beside.ts:27

Every '..' segment is rejected unconditionally (and tests/unit/beside.test.ts line 38 asserts textures/../paint.png returns null). The task requires allowing relative references that resolve inside the model's folder or below it (explicitly calling out a/../b inside as allowed) and refusing only '..' that leaves the folder (such as a/../../x or ../x).

**Fix:** Normalize path segments with a stack: skip empty and '.' segments, pop from the stack on exact '..' (returning null if the stack is empty, meaning traversal leaves the model's folder), keep refusing Windows dot-space segments like '.. ' or '...' and forbidden characters, and return null if the resulting stack is empty. Update unit tests so a/../b (including mixed slashes like a\../b) resolves inside the folder while a/../../x and ../x return null.

### src/backend/beside.ts:22

The pure path-resolution function was added in src/backend/beside.ts instead of src/shared as requested ('Add a pure function in src/shared (for example siblings.ts)').

**Fix:** Move the pure sibling-path resolver into src/shared (for example src/shared/siblings.ts), update the unit tests to import it from src/shared, and remove src/backend/beside.ts.

### src/backend/main.ts:54

Adding api.readFileBeside (along with the readBase64 refactor in src/backend/main.ts, readFileBeside in src/shared/bridge.ts, and its tests in tests/unit/backend.test.ts) goes beyond the task, which asks only for the pure function in src/shared and its unit tests and explicitly states 'Change no other behaviour.'

**Fix:** Revert the changes to src/backend/main.ts, src/shared/bridge.ts, and tests/unit/backend.test.ts so the merge only adds the pure sibling-path helper in src/shared and its unit tests.

### src/backend/beside.ts:32

const sep = dir.includes('\\') ? '\\' : '/' duplicates the separator-selection logic already implemented in joinPath in src/shared/paths.ts, contrary to 'Reuse src/shared/paths.ts helpers (dirname and so on); don't duplicate them.'

**Fix:** Build the output path by folding joinPath over the normalized segments (for example names.reduce(joinPath, dirname(modelPath))) instead of computing sep manually.

### package.json:20

The task acceptance criteria require running npm run typecheck, lint, test, build, and test:e2e and reporting each, but the test receipt only ran npm ci, typecheck, lint, test, and build (and the worker noted test:e2e was not run).

**Fix:** Run npm run test:e2e in addition to typecheck, lint, test, and build and include its result when resubmitting.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
