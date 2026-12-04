---
type: Review
title: Review of Image viewer, round 1
description: Changes requested, with 7 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T00:53:07.803Z'
---

# Review of Image viewer, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### tests/e2e/image.spec.ts:None

Acceptance criterion 8 requires Playwright tests with screenshot baselines, but tests/e2e/image.spec.ts has no toHaveScreenshot assertions and no baseline PNGs were added under tests/e2e/image.spec.ts-snapshots/.

**Fix:** Add await expect(page).toHaveScreenshot(...) assertions for the static image viewer states (such as fitted/actual-size, zoomed with the HUD zoom readout, transparent checkerboard, and EXIF-rotated photo) and commit the generated baseline PNGs in tests/e2e/image.spec.ts-snapshots/, matching tests/e2e/shell.spec.ts.

### tests/e2e/navigation.spec.ts:27

Hoisting installFakeViewers(page) to a file-level beforeEach breaks the test at line 189 ('the F and 1 keys do nothing harmful when the viewer has no fit or actual size'): the fake viewer in tests/e2e/tiny-mock.ts defines both fit() and actualSize(), so the test no longer exercises a viewer that omits those optional methods.

**Fix:** Keep the line 189 test running against a viewer without fit or actualSize—for example, allow installFakeViewers in tests/e2e/tiny-mock.ts to omit fit and actualSize (via an option or filename convention) and use it in that test, or unroute **/viewers/placeholder.ts* there and open a placeholder-backed file such as p('a.tif').

### tests/e2e/image.spec.ts:78

Acceptance criterion 6 requires that a decode failure rejects with 'damaged', but that path in src/frontend/viewers/image.ts is completely untested (neither in Playwright nor in unit tests).

**Fix:** Add a test in tests/e2e/image.spec.ts (writing an undecodable file such as plain text with a .png extension via testInfo.outputPath, as the too-large test does) that opens it and asserts #error-card p displays "This file looks damaged, or it's in a version of the format Prysmix can't read." with no <img> and no HUD readout.

### src/frontend/viewers/image.ts:85

host.append(img) runs before img.decode(), zoom.withinLimits(image), and draw(zoom.fit(image, win)). Because #stage remains visible behind the loading pill while data-state="loading", the image can render unsized at (0, 0) while loading or momentarily before rejecting with 'too-large'.

**Fix:** Keep img hidden (img.hidden = true) before appending and unhide it only after withinLimits succeeds and draw(zoom.fit(image, win)) has sized and positioned it (or append img after draw).

### src/frontend/viewers/image.ts:101

If an image decodes with naturalWidth === 0 or naturalHeight === 0 (for example, an empty or zero-sized SVG), zoom.withinLimits(image) returns true and the viewer shows an invisible 0x0 image instead of rejecting with 'damaged'.

**Fix:** Add `if (image.width <= 0 || image.height <= 0) throw new ViewerError('damaged');` immediately after reading img.naturalWidth and img.naturalHeight, before calling zoom.withinLimits(image).

### src/frontend/viewers/image.ts:48

onPointerDown captures the pointer and adds the 'image-dragging' class (cursor: grabbing) even when the image fits inside the window and cannot be panned, flashing a grabbing cursor on clicks and double-clicks over non-pannable images.

**Fix:** Extract an isPannable() helper (`image.width * view.scale > win.width || image.height * view.scale > win.height`), reuse it in draw(), and return early in onPointerDown when `!isPannable()`.

### src/frontend/viewers/zoom.ts:49

When an image is large enough relative to the window that fitScale clamps at MIN_SCALE (5%), its scaled extent exceeds the window and fit() passes 0, 0 to placed(), aligning the image to the top-left instead of centring it.

**Fix:** Compute `const scale = fitScale(image, window);` and pass `(window.width - image.width * scale) / 2` and `(window.height - image.height * scale) / 2` to placed(), and add a unit test in tests/unit/zoom.test.ts verifying that a MIN_SCALE-clamped fit is centred.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
