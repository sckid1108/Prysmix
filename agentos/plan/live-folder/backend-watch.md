---
type: Plan Step
title: Backend folder watch
status: draft
delivers:
- spec/interfaces
- spec/architecture
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T11:37:05Z'
verified:
- by: human:owner
  at: '2026-12-04T11:34:19Z'
- by: human:owner
  at: '2026-12-04T11:38:12Z'
---

# Backend folder watch

The backend gains `watchFolder({ path })` and pushes `folder-changed` with `{ folder, files }`, as `spec/interfaces` describes, using txiki.js's `tjs.watch(path, cb)`, which returns a watcher with `close()`. On Windows one watch sees the whole tree, so names with a path separator (inside sub-folders) are skipped.

- One watcher at a time: a new `watchFolder` closes the old one. A watch that fails to start resolves `false`, and is logged once.
- Batching: 500 ms of quiet after the last event, and at most 2 s between pushes while events keep coming, as named constants. Each batch lists the folder once with the existing listing (the one `listSiblingFiles` uses), and a failed listing sends `[]`.
- `src/shared/bridge.ts` gets the call, the event and `watch` on the `tjs` runtime type. `tests/e2e/tiny-mock.ts` gets a `watchFolder` that resolves `true`, and a way for a test to push `folder-changed`, for the frontend step.
- **Prerequisites:** none.
- **Write scope:** `src/backend`, `src/shared/bridge.ts`, `tests/unit`, `tests/e2e/tiny-mock.ts`.
- **Done when:** the backend unit tests in the Testing section (Live folder, backend) pass. While working, the worker runs the tests its change touches: the new unit tests, plus `navigation.spec.ts` and `shell.spec.ts`, which use the mock it changes. The project's check passes, including the whole UI suite once the review passes.
