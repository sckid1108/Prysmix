---
type: Plan Step
title: Package on macOS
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

# Package on macOS

`npm run package` (`scripts/package/index.js`) today refuses anything but Windows and Linux on x64. It learns macOS on arm64: `darwin` maps to `macos`, the expected build output is the `.app` bundle tinyjs builds (as `docs/tinyjs` describes `tinyjs build` on macOS, ad-hoc signed when no signing identity is set), and the zip is `Prysmix-<version>-macos-arm64.zip`, holding the `.app` with `README.txt`, `LICENSE.txt` and `THIRD_PARTY_LICENSES.txt` in a `Prysmix` folder. The zip keeps the bundle's executable bits and symlinks, so the app still opens after unzipping. Windows and Linux stay as they are.

- **Prerequisites:** none.
- **Write scope:** `scripts/package`, `tests/unit`.
- **Done when:** unit tests cover the platform and architecture mapping (Windows x64, Linux x64, macOS arm64, and a refusal for others), the expected build output per platform, and that the macOS zip keeps executable modes; the project's check passes.
