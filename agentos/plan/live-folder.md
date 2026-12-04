---
type: Plan Part
title: Live folder
status: draft
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T19:57:17Z'
verified:
- by: human:owner
  at: '2026-12-04T11:34:19Z'
- by: human:owner
  at: '2026-12-04T19:55:57Z'
- by: human:owner
  at: '2026-12-04T19:57:21Z'
---

# Live folder

Prysmix watches the shown file's folder and keeps the stepping list up to date (`spec/requirements/opening-files`, When the folder changes; `spec/interfaces`, `watchFolder` and `folder-changed`). It's its own piece of work, started after 1.3.0's release, and the owner chose (2026-12-04) to ship it as 1.4.0.

Three steps, in order: the backend watch, which settles the bridge contract and the test mock; the frontend, which applies the new lists; and Release 1.4.0. The owner chose to ship 1.4.0 without a code review or a manual release check, so Code review: Live folder is deprecated. No new library, so no licence changes.
