---
type: Plan
title: Plan
status: draft
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T22:15:03Z'
verified:
- by: human:owner
  at: '2026-12-02T18:07:56Z'
- by: human:owner
  at: '2026-12-02T20:28:05Z'
- by: human:owner
  at: '2026-12-03T06:36:40Z'
- by: human:owner
  at: '2026-12-03T16:43:08Z'
- by: human:owner
  at: '2026-12-04T00:56:24Z'
- by: human:owner
  at: '2026-12-04T11:38:12Z'
- by: human:owner
  at: '2026-12-04T18:37:40Z'
- by: human:owner
  at: '2026-12-04T19:55:57Z'
- by: human:owner
  at: '2026-12-04T19:57:21Z'
- by: human:owner
  at: '2026-12-04T21:55:25Z'
- by: human:owner
  at: '2026-12-04T22:15:42Z'
---

# Plan

Prysmix is built in passes. Foundations (the user interface and its look), **v1** (audio, video and images, with Open with), **v1.1** (2D CAD), **v1.2** (3D meshes, splats and 3D CAD, and the Help menu) and **v1.3** (documents: PDF, Markdown, safe HTML, text and code, and tables; plus the 3D view update and transport-stream/FLV playback) are complete and shipped Windows-only (1.0.0 through 1.3.0). **Live folder** (Prysmix watches the shown file's folder) shipped as **1.4.0**. Next, **1.5.0** (`plan/cross-platform`) is the first GitHub release, built there for Windows, Linux and macOS. Each release ends with a diff- and module-scoped review of that release's changes and integration boundaries by the Reviewer, and its own release step; 1.4.0 skipped the review and the manual release check, by the owner's choice. **Maintenance** (`plan/maintenance`) holds small, cross-cutting check and tooling fixes between features. **Publishing** (`plan/publishing`) keeps the public GitHub repository's README and licence, and its cleaned copy.

Every step is one task, or a few small ones, with a write scope of plain file and folder paths. Every code task passes the project's check: the five commands in the Testing section each round, and the whole check, ending with the UI suite, once its review passes. While working, a worker runs only the tests its change touches.
