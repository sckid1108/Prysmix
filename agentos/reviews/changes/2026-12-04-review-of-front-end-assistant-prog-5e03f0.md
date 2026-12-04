---
type: Agent review
title: Review of Front End Assistant Programmer
description: 6 findings and 5 proposals.
generated:
  by: agent:antigravity_cli
  at: '2026-12-04T05:44:37.637961+00:00'
---

# Review of Front End Assistant Programmer

Why: Front End Assistant Programmer keeps leaving uncommitted changes in its worktree after submitting. Approved merges have failed for this reason three times: twice on Document formats and routing (54952aef803a), and now on Safe HTML preview (1f363425335f). Each one costs another check-and-review round. On Safe HTML preview, round 2 also found two round-1 findings unfixed, probably because the fixes were sitting uncommitted when it submitted. Its instructions or skills likely need a firm "commit, verify worktree_status is clean, then submit, and don't edit afterwards" step.

## What it found

- **Major.** Sanitized HTML in the Markdown viewer allowed image-map links (<map>, <area href>, usemap) through DOMPurify's default html profile, bypassing <a>-only link interception and letting clicks navigate the app's WebView directly.
  - Markdown viewer and in-folder picture loader (merged, 2 review rounds, 1 send-back, 19,428,308 tokens, 3,022 s): round 1 finding on src/frontend/documents/clean.ts flagged that DOMPurify's html profile allows <map>, <area href="...">, and usemap by default while bindLinks (src/frontend/documents/markdown.ts:54) and onLink (src/frontend/viewers/markdown.ts:22) only handle <a> elements.
- **Major.** Relative sibling-path resolution failed to percent-decode URL-encoded references before path validation—creating encoded traversal/separator bypasses and breaking valid %20 names—and unconditionally rejected all '..' segments instead of normalizing in-folder segments with a stack.
  - Safe paths for files beside a 3D model (merged, 3 review rounds, 2 send-backs, high thinking, 2,432,979 tokens, 275 s): round 1 finding on src/backend/beside.ts flagged that resolveBesideModel did not percent-decode ref before validation, leaving my%20texture.png undecoded and letting %2e%2e/secret.png, ..%2fsecret.png, and %2fetc/passwd bypass traversal and leading-separator checks.
  - Safe paths for files beside a 3D model, round 1 finding on src/backend/beside.ts: every '..' segment was rejected unconditionally (including valid in-folder paths like textures/../paint.png and a/../b) instead of normalizing segments with a stack and rejecting only traversal leaving the root or Windows dot-space segments.
- **Major.** A tautological Playwright overflow assertion (scrollWidth >= clientWidth) passed without actually verifying layout containment, masking a real horizontal overflow bug in the Markdown viewer E2E suite.
  - Markdown viewer and in-folder picture loader (merged, 2 review rounds, 1 send-back, 19,428,308 tokens, 3,022 s): round 1 finding on tests/e2e/markdown.spec.ts flagged that expect(sizes.scroll).toBeGreaterThanOrEqual(sizes.client) is always true for any element, so 'a wide table and a long unbroken line stay inside the sheet' never caught the overflowing 12-column table.
- **Major.** An HTML table inside a constrained document sheet kept default display: table, which ignores max-width: 100% and overflowed past the sheet's right border at the required 640x480 viewport.
  - Markdown viewer and in-folder picture loader (merged, 2 review rounds, 1 send-back, 19,428,308 tokens, 3,022 s): round 1 finding on src/frontend/viewers/markdown.css:55 reported that .markdown-view .paper table retained default display: table, causing a 12-column table to overflow past .paper's right border at 640x480.
- **Major.** Frequent mid-task write-scope expansion requests—often multiple separate requests on the same task—repeatedly interrupt the human and inflate working time, because the agent lacks a Prysmix-specific map of coupled files alongside its general coupled-file instruction.
  - 19 write_scope_change requests across 14 of 26 merged tasks, including 17 requests across 12 of the last 14 merged tasks (Release 1.1.0 through Markdown viewer).
  - Gaussian splats (merged, 1 review round, 6,133,111 tokens) required 4 separate write_scope_change requests and took 12,226 s of working time (18.7x the 654 s peer median across 45 tasks).
  - Release 1.2.0: version and guide (2 write_scope_change requests) and Text and code viewer (2 write_scope_change requests, 17,115,137 tokens, 2,014 s) also split expansions across multiple approval rounds.
- **Major.** Across the record, the agent repeatedly skipped full npm run test:e2e runs, left prior review findings unfixed or contradicted the written spec across rounds, and burned 3.7x-4.6x the peer median tokens on large greenfield tasks; recent un-followed-up instructions on front_end_programmer (lines 58-69) already target these behaviors and should be evaluated before adding duplicate instruction rules.
  - Skipped full npm run test:e2e or substituted a single spec file in 5 merged tasks, including 3 on high thinking: Lint: also leave out .claude (round 1), Windows and Linux zips (round 1), Safe paths for files beside a 3D model (round 1), Keys list: the v1.3 keys (round 1, ran only help.spec.ts), and More JPEG extensions (round 1, ran only image.spec.ts).
  - Repeat or spec-contradicting send-backs occurred in Closing Prysmix ends all its processes (3 rounds, 2 send-backs, checks failed), Safe paths for files beside a 3D model (3 rounds, 2 send-backs; joinPath duplication remained unfixed in round 2), and Document formats and routing (5 rounds, 2 send-backs, 15,752,778 tokens, 2,386 s; kept TS_MIN_PACKETS = 5 in round 2 citing an unrecorded conversation).
  - High-thinking feature tasks ran 3.7x-4.6x the 4,216,245-token peer median: Document formats and routing (15,752,778 tokens, 2,386 s), Text and code viewer (17,115,137 tokens, 2,014 s), and Markdown viewer and in-folder picture loader (19,428,308 tokens, 3,022 s).

## What it proposed

- **Skill.** Blocks <area href> image-map links from bypassing <a>-only click interception and navigating the host WebView directly, preventing the security regression caught in Markdown viewer and in-folder picture loader.

  > - When sanitizing untrusted HTML with DOMPurify for an in-app viewer or WebView that intercepts `<a>` clicks, explicitly forbid image-map navigation too (add `'area'` and `'map'` to `FORBIDDEN_TAGS` and `'usemap'` to `FORBIDDEN_ATTRIBUTES`), because DOMPurify's `html` profile allows `<area href>` by default and clicking one bypasses `<a>`-only handlers to navigate the frame directly.

- **Skill.** Prevents encoded traversal/separator payloads (%2e%2e, ..%2f, %2f) from bypassing validation and ensures valid %20 names and in-folder relative segments like a/../b work properly, addressing the round 1 defects in Safe paths for files beside a 3D model.

  > - When resolving untrusted relative file references against a base directory, check URL schemes (including case-insensitive `data:`) first, then percent-decode via `decodeURIComponent` (rejecting malformed `%` sequences) before checking leading separators, drive letters, UNC paths, or traversal; normalize path segments with a stack so in-folder `a/../b` resolves cleanly while any stack underflow (`..` leaving the root) or Windows dot-space segment (`.. `, `...`) is rejected.

- **Skill.** Replaces tautological scroll-width checks with real geometry assertions that fail when elements overflow their container, preventing the missed overflow in Markdown viewer and in-folder picture loader.

  > - Never assert `scrollWidth >= clientWidth` to verify layout containment—it is a tautology that always passes even when content overflows. Verify wide tables or long lines stay inside their container by comparing rendered `boundingBox()` edges (e.g. child `x + width <= container.x + container.width`) or asserting `scrollWidth <= clientWidth` on the non-scrolling ancestor.

- **Skill.** Prevents wide tables from overflowing past the sheet's right border at 640x480, as occurred in Markdown viewer and in-folder picture loader.

  > - In constrained document or sheet layouts, HTML `<table>` elements with default `display: table` ignore `max-width: 100%` and overflow horizontally when column content exceeds the sheet width; contain wide tables explicitly (for example `display: block; overflow-x: auto;` on the table, or `overflow-x: auto;` on the sheet/wrapper) and check fit at the minimum supported viewport.

- **Memory.** Pairs the generic coupled-file instruction with Prysmix's concrete file map so the agent requests all required paths in one upfront batch instead of interrupting the human repeatedly (19 write_scope_change requests across 14 of 26 merged tasks, including 4 on Gaussian splats with 12,226 s working time).

  > Coupled Prysmix files to check upfront before requesting one consolidated write_scope_change: (1) adding or enabling a viewer/format commonly touches package.json, package-lock.json, tinyjs.json (fileExtensions), src/shared/formats.ts, src/frontend/viewers/registry.ts, src/frontend/styles.css, tests/unit/manifest.test.ts, tests/fixtures/README.md, the E2E memory test, and screenshot snapshot baselines under tests/e2e/; (2) release version/guide updates commonly touch package.json, package-lock.json, tinyjs.json, release/README.txt, docs/dev/README.md, and affected E2E screenshot baselines; (3) key-list updates touch src/frontend/help/keys.ts, src/frontend/help/keys-list.ts, tests/unit/keys.test.ts, tests/e2e/help.spec.ts, and tests/e2e/help.spec.ts-snapshots/.
