---
type: Plan Step
title: Release workflow on GitHub
status: draft
delivers:
- spec/requirements/packaging
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T22:15:03Z'
verified:
- by: human:owner
  at: '2026-12-04T22:15:42Z'
---

# Release workflow on GitHub

`.github/workflows/release.yml` builds and attaches the release zips when a GitHub release is published, and can also be run by hand (`workflow_dispatch`, with the release tag as input) to rebuild one.

- **Jobs:** one per platform: `windows-latest` (x64), `ubuntu-22.04` (x64, the glibc floor tinyjs advises) and `macos-latest` (arm64). Each checks out the tag, sets up Node (the version `package.json` or `docs/dev/README.md` names), installs tinyjs v0.78.0 exactly (the way `docs/tinyjs` documents, pinned to that version, not "latest"), installs Linux's WebKitGTK packages where the build needs them, runs `npm ci` and `npm run package`, and uploads its zip to the release with `gh release upload`. Only the Ubuntu job uploads the source zip.
- **Permissions:** `contents: write` only, with the built-in `GITHUB_TOKEN`; no other secrets.
- **Prerequisites:** Package on macOS (the macOS job runs it).
- **Write scope:** `.github`.
- **Done when:** the workflow file is valid (it's checked when it first runs on GitHub, since it can't run here), pins tinyjs v0.78.0, and the project's check passes.
