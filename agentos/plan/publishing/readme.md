---
type: Plan Step
title: GitHub README and licence
status: draft
delivers:
- spec/summary
- spec/requirements/packaging
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T21:57:34Z'
verified:
- by: human:owner
  at: '2026-12-04T21:55:25Z'
- by: human:owner
  at: '2026-12-04T21:57:49Z'
---

# GitHub README and licence

A root `README.md` that makes Prysmix look as good as it is, and a root `LICENSE`, so GitHub shows both.

- **README.md:** a short, striking introduction (a single-window, private, read-only viewer for media, images, 2D and 3D CAD, 3D models and splats, and documents, opened by double-click and stepped through with the arrow keys); what it opens, by family; highlights (Live folder, Snip, 3D view controls, privacy: no network, nothing written); pictures; how it was built (tinyjs with a txiki.js backend and the system WebView, TypeScript and Vite, the main libraries, and that it was planned and built by a room of AI agents in AgentOS, with its spec and plan in `agentos/`); the releases 1.0.0 to 1.4.0; how to get it (the Windows zip, and building from source as `docs/dev/README.md` says); keyboard keys, as `release/README.txt` lists them; and the licence (GPLv3, why, and `release/THIRD_PARTY_LICENSES.txt`). It names Tenuvah Designs as the maker and no person, and holds no personal details. Every claim matches the spec, `release/README.txt` and the code.
- **Pictures:** chosen from the app's own Playwright screenshot baselines in `tests/e2e/*-snapshots` (1024 × 768), copied into `docs/images` with plain names, and shown with captions. Only those, so nothing needs a new licence.
- **LICENSE:** the GNU GPL v3 text, the same as `release/LICENSE.txt`.
- **Prerequisites:** none.
- **Write scope:** `README.md`, `LICENSE`, `docs/images`.
- **Done when:** README.md shows on GitHub with working pictures and links (all relative), has no placeholders and no personal details, and the project's check passes. Then the human publishes the cleaned copy to GitHub with one click, as the Publishing part describes.
