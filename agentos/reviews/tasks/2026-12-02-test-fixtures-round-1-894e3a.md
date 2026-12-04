---
type: Review
title: Review of Test fixtures, round 1
description: Passed, with 3 findings.
generated:
  by: agent:antigravity_cli
  at: '2026-12-02T20:58:00.656Z'
---

# Review of Test fixtures, round 1

**Passed** by antigravity_cli.

The diff of 5c673c05190d was cut to its first 200,000 characters for this review.

### REVIEW.md:None

No test receipt was provided because this project has no test or type-check commands configured in AgentOS, so the worker's claimed typecheck, lint, test, build, and test:e2e runs could not be independently verified from a daemon receipt.

**Fix:** Run npm ci, npm run typecheck, npm run lint, npm test, npm run build, and npm run test:e2e before merging (or configure the project's test commands so future merges include a daemon receipt).

### tests/fixtures/make_fixtures.py:682

Non-blocking: ffmpeg writes an invalid 'PIXASPECT=inf' header line into tests/fixtures/images/magick/sample.hdr because the temporary PNG input has no sample aspect ratio.

**Fix:** Pass '-vf', 'setsar=1' to the ffmpeg hdr command so sample.hdr records a finite pixel aspect ratio (1.0) if fixtures are regenerated.

### tests/fixtures/make_fixtures.py:306

Non-blocking: tiff_bytes accepts unused width and height parameters (ImageWidth and ImageLength are already supplied via tags).

**Fix:** Remove the unused width and height parameters from tiff_bytes and its call site in dng_bytes.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
