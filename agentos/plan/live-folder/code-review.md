---
type: Plan Step
title: 'Code review: Live folder'
status: deprecated
delivers:
- spec/standards
- spec/testing
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T19:57:17Z'
verified:
- by: human:owner
  at: '2026-12-04T19:55:57Z'
- by: human:owner
  at: '2026-12-04T19:57:21Z'
---

# Code review: Live folder

Deprecated on 2026-12-04: the owner chose to ship 1.4.0 without a code review ("no testing, just build it"). No task was made for it.

As planned, it would have been the Reviewer's review of what Live folder changed since 1.3.0 (the diff, and the modules and integration boundaries it touches), not the whole repository: `src/backend/main.ts` (the watch and its batching), `src/shared/bridge.ts` (`watchFolder` and `folder-changed`), `src/frontend/folder-change.ts` and `src/frontend/app.ts` (the rules and how they're applied), and their tests. Its focus:

- **Lifecycle:** one watcher at a time, closed when a new folder is watched; batching timers cleared; nothing left running or growing as folders change.
- **Privacy and read-only:** only the shown folder's file names are listed; sub-folders are skipped; nothing is written, and the shown files are never touched.
- **Frontend:** an event for another folder, or before any file is shown, changes nothing; an older listing still in flight never overwrites a newer one; a deleted shown file leaves Open Recent; the next file opens through the normal open path.

- **Prerequisites:** Backend folder watch, Frontend applies folder changes, and Steady the UI suite in the check.
- **Write scope:** none.
