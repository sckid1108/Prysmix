---
type: Review
title: Review of Release workflow on GitHub, round 1
description: Changes requested, with 2 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-04T22:41:12.619Z'
---

# Review of Release workflow on GitHub, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### .github/workflows/release.yml:75

The Windows install step downloads an unpinned remote PowerShell script from https://tinyjs.app/install.ps1 and pipes it straight to Invoke-Expression (irm ... | iex) inside a release workflow with contents: write permission. Even though TINYJS_VERSION is set to v0.78.0, the installer script itself is mutable and unverified, which executes unpinned remote code during release builds and breaks reproducibility if the hosted script changes.

**Fix:** Remove `irm https://tinyjs.app/install.ps1 | iex` and instead download the pinned v0.78.0 Windows x64 release archive directly from `https://github.com/tarwin/tinyjsapp/releases/download/v0.78.0/<asset>` with `Invoke-WebRequest`, verify its SHA-256 digest against the hardcoded v0.78.0 checksum using `Get-FileHash -Algorithm SHA256`, unpack it into `tools/tinyjs` (so `tools/tinyjs/tinyjs.cmd` is present for `scripts/tinyjs.js`), and keep the `tinyjs.cmd version` verification (checking `$LASTEXITCODE -eq 0` as well).

### .github/workflows/release.yml:88

The Linux and macOS install step downloads an unpinned remote shell script from https://tinyjs.app/install and pipes it straight to `sh` (`curl -fsSL ... | sh`) inside a release workflow with contents: write permission. Although TINYJS_VERSION is set to v0.78.0, the fetched script itself is unpinned and unverified, executing arbitrary mutable remote code during release builds.

**Fix:** Remove `curl -fsSL https://tinyjs.app/install | sh` and instead download the pinned v0.78.0 release archive for Linux x64 / macOS arm64 directly from `https://github.com/tarwin/tinyjsapp/releases/download/v0.78.0/<asset>` with `curl -fsSL`, verify its SHA-256 digest against hardcoded v0.78.0 checksums per platform (`sha256sum` on Linux, `shasum -a 256` on macOS), extract it into `tools/tinyjs` (so `tools/tinyjs/tinyjs` is present for `scripts/tinyjs.js`), and keep the `tinyjs version` verification.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
