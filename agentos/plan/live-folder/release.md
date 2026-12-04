---
type: Plan Step
title: Release 1.4.0
status: draft
delivers:
- spec/requirements/packaging
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T19:57:17Z'
verified:
- by: human:owner
  at: '2026-12-04T19:55:57Z'
- by: human:owner
  at: '2026-12-04T19:57:21Z'
---

# Release 1.4.0

The owner said (2026-12-04): no testing, just build it. So there's no code review and no manual release check for 1.4.0, only:

1. **Version and guide:** 1.4.0 in `package.json`, `package-lock.json` (Prysmix's own entries only), `tinyjs.json`, the About box and its baseline, and the version test. `release/README.txt` says in plain words that the list of files to step through follows the folder: files copied in can be stepped to, and a deleted file is skipped, without reopening. It names `Prysmix-1.4.0-source.zip`. `docs/dev/README.md` is updated to match: 1.4.0, the folder watch (`watchFolder` and `folder-changed`), and the UI tests' port and worker settings. No library changed since 1.3.0's licences check, so `release/THIRD_PARTY_LICENSES.txt` is left as it is unless the licence parity unit test fails. `CURRENT_RELEASE` stays `v1.3`, since no format or key changes. Like every code task, it passes the project's automatic check. Write scope: `package.json`, `package-lock.json`, `tinyjs.json`, `src/frontend/index.html`, `release/README.txt`, `docs/dev`, `tests/unit/package.test.ts`, `tests/e2e/shell.spec.ts`, `tests/e2e/shell.spec.ts-snapshots`.
2. **Build:** the human builds with `npm run package` with one click, after any stray source zips are moved out of the repo. The zip stays at most 50 MB.

- **Prerequisites:** Backend folder watch, Frontend applies folder changes.
- **Done when:** the About box, zips and README show 1.4.0, the README has no placeholders and names the right files, the version task's check passes, and the build makes the Windows and source zips.
