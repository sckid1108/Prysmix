---
type: Plan Step
title: GitHub README and licence
status: draft
delivers:
- spec/summary
- spec/requirements/packaging
generated:
  by: the Evaluator
  at: '2026-12-04T22:11:33Z'
verified:
- by: human:owner
  at: '2026-12-04T21:55:25Z'
- by: human:owner
  at: '2026-12-04T21:57:49Z'
- by: human:owner
  at: '2026-12-04T22:12:34Z'
---

# GitHub README and licence

A root `README.md` that makes Prysmix look as good as it is, and a root `LICENSE`, so GitHub shows both.

- **README.md:** a short, striking introduction (a single-window, private, read-only viewer for media, images, 2D and 3D CAD, 3D models and splats, and documents, opened by double-click and stepped through with the arrow keys); what it opens, by family; highlights (Live folder, Snip, 3D view controls, privacy: no network, nothing written); pictures; how it was built (tinyjs with a txiki.js backend and the system WebView, TypeScript and Vite, the main libraries, and that it was planned and built by a room of AI agents in AgentOS, with its spec and plan in `agentos/`); the releases 1.0.0 to 1.4.0; how to get it (the Windows zip from GitHub Releases, and building from source as `docs/dev/README.md` says); keyboard keys matching `spec/requirements/opening-files` and `release/README.txt`; and the licence (GPLv3, why, and `release/THIRD_PARTY_LICENSES.txt`). It names Tenuvah Designs as the maker and no person, and holds no personal details (no personal name, email address or local user path). Every claim matches the spec, `release/README.txt` and the code. All in-repo file links and image paths are relative; external links (such as Buy Me a Coffee or GitHub Releases) use explicit HTTPS URLs.
- **Pictures:** chosen from the app's own Playwright screenshot baselines in `tests/e2e/*-snapshots` (1024 × 768), copied into `docs/images` with plain names, and shown with captions. Only those, so nothing needs a new licence.
- **LICENSE:** the GNU GPL v3 text, byte-for-byte identical to `release/LICENSE.txt`.
- **Prerequisites:** none.
- **Write scope:** `README.md`, `LICENSE`, `docs/images`, plus unit tests in `tests/unit` verifying `LICENSE` parity, relative link/image resolution and personal-detail absence.
- **Done when (pre-merge):** `README.md` has no placeholders and no personal details, all in-repo links and image paths resolve, `LICENSE` matches `release/LICENSE.txt`, and the project's automated check (including those hygiene tests) passes.
- **Post-publish check (human):** after publishing the cleaned snapshot with one click, confirm `README.md`, its pictures, and release download links render properly on GitHub.
