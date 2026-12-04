---
type: Plan Step
title: Frontend applies folder changes
status: draft
delivers:
- spec/requirements/opening-files
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T11:37:05Z'
verified:
- by: human:owner
  at: '2026-12-04T11:34:19Z'
- by: human:owner
  at: '2026-12-04T11:38:12Z'
---

# Frontend applies folder changes

The shell calls `watchFolder` whenever it lists a file's folder afresh (a file opened from outside), and applies each `folder-changed` for the shown file's folder, as When the folder changes in `spec/requirements/opening-files` says.

- The rules live in one pure function in a new module, `src/frontend/folder-change.ts`. It takes the old list, the new list and the shown path, and says whether to keep the shown file, open another (the next survivor, or the renamed file) or show "can't be found". `app.ts` applies the result: the new list replaces the old (bumping the listing counter so an older listing still in flight is dropped), the chevrons update, a deleted shown file leaves Open Recent, and another file opens through the normal open path, so overtaking and freeing work as before.
- An event for another folder, or one arriving before any file is shown, changes nothing.
- **Prerequisites:** Backend folder watch.
- **Write scope:** `src/frontend` (only `app.ts` and the new `folder-change.ts`), `tests/unit`, `tests/e2e/navigation.spec.ts`, `tests/e2e/tiny-mock.ts`.
- **Done when:** the frontend unit tests and the Live folder UI tests in the Testing section pass. While working, the worker runs the tests its change touches: the new unit tests, `navigation.spec.ts`, and `shell.spec.ts` (the shell it changes). The project's check passes, including the whole UI suite once the review passes.
