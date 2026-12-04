---
type: Plan Step
title: Release 1.5.0
status: draft
delivers:
- spec/requirements/packaging
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T22:26:07Z'
verified:
- by: human:owner
  at: '2026-12-04T22:15:42Z'
- by: human:owner
  at: '2026-12-04T22:27:00Z'
---

# Release 1.5.0

1. **Version and guide:**
   - 1.5.0 in `package.json`, `package-lock.json` (Prysmix's own entries only), `tinyjs.json`, the About box and its baseline, and the version test.
   - `release/README.txt`:
     - adds how to start Prysmix on Linux (WebKitGTK 4.1) and on macOS (right-click, Open the first time, since it isn't notarized; shortcuts use `Ctrl`);
     - says the Linux and macOS versions are new and not yet checked on those systems;
     - names `Prysmix-1.5.0-source.zip`;
     - says the source is also public at https://github.com/sckid1108/Prysmix (`spec/requirements/packaging`).
   - `README.md`'s download section points to the GitHub releases page and lists the three zips.
   - `docs/dev/README.md` describes the release workflow and the publish script.
   - Write scope: `package.json`, `package-lock.json`, `tinyjs.json`, `src/frontend/index.html`, `release/README.txt`, `README.md`, `docs/dev`, `tests/unit/package.test.ts`, `tests/e2e/shell.spec.ts`, `tests/e2e/shell.spec.ts-snapshots`.
2. **Publish and release (the human, one click):**
   - Publish the cleaned copy to GitHub with `node scripts/publish/index.js` (Publish script and hygiene tests).
   - Then create the GitHub release `v1.5.0` on `master` with short notes: Windows, Linux and macOS zips; Linux and macOS untested.
   - The release workflow builds and uploads the release assets: all three platform zips and the source zip made from GitHub's cleaned copy. That covers `plan/publishing`'s GitHub Releases line, which named only the Windows and source zips. The human checks they appear.

- **Prerequisites:** GitHub README and licence, Package on macOS, Release workflow on GitHub, Publish script and hygiene tests.
- **Done when:** the release `v1.5.0` on GitHub has the Windows, Linux, macOS and source zips, all at 1.5.0.
