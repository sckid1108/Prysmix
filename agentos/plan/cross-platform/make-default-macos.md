---
type: Plan Step
title: Make Default and Open with on macOS
status: draft
delivers:
- spec/requirements/ui-shell
- spec/requirements/open-with
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-06T01:39:09Z'
verified:
- by: human:owner
  at: '2026-12-06T01:40:38Z'
---

# Make Default and Open with on macOS

1.5.0 shipped a macOS zip, but on a Mac **Help → Make Default** shows the Windows steps and a button that opens Windows Settings (`ms-settings:defaultapps`), which does nothing there. `src/frontend/app.ts` tells only Linux apart from Windows.

- **The popup** (`src/frontend/index.html`, `src/frontend/app.ts`):
  - adds a macOS block, shown when `tiny().system.os() === 'macos'`: one heading, "Start from a file", and the text "In Finder, select a file of that kind and choose File, then Get Info. Under Open with, choose Prysmix, then click Change All." It has no button, and the block takes the focus, as Linux's does (a focusable region labelled "Make Prysmix the default");
  - Windows shows only its own block and button, Linux only its own, and macOS only its own;
  - the comment saying "until a Linux release ships" goes.
- **README.txt** (`release/README.txt`), section 6:
  - on a Mac, Open With lists Prysmix once Prysmix.app has been opened once;
  - to make it the default on a Mac, use Get Info, Open with, Prysmix, Change All;
  - to remove it on a Mac, move Prysmix.app to the Trash.
- **UI tests** (`tests/e2e/help.spec.ts`), with the tiny mock's `os: 'macos'`:
  - on macOS the popup shows the Finder steps, contains no "Windows" and no "file manager", has no button, and its region has the focus;
  - the Make Default popup on macOS fits at 640 × 480, alongside the Windows and Linux cases;
  - the existing Windows and Linux tests and the Windows screenshot stay unchanged.
- The comment in `tests/unit/manifest.test.ts` that says Open with is added "on Windows and Linux" says "on Windows, Linux and macOS".
- **Write scope:** `src/frontend/app.ts`, `src/frontend/index.html`, `release/README.txt`, `tests/e2e/help.spec.ts`, `tests/unit/manifest.test.ts`.
- **Done when:** the tests above pass, and so does the project's check. It reaches Mac users in the next release.
