---
type: Plan Step
title: Help menu, Keys and Make Default
status: draft
delivers:
- spec/requirements/ui-shell
- spec/requirements/open-with
- spec/requirements/opening-files
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-03T16:56:23Z'
verified:
- by: human:owner
  at: '2026-12-03T16:59:31Z'
---

# Help menu, Keys and Make Default

The Help menu becomes **Buy Me A Coffee**, **Keys**, **Make Default** and **About Prysmix**, in that order, each with its icon from the approved design.

- **Keys** (and `F1`) opens the Keys popup. Its list is generated from one key table in the code, which the keyboard handlers also use, so the popup can't drift from the real keys.
- **Make Default** opens the Make Default popup. Its button opens Windows' Default apps settings through the OS. Prysmix itself writes no defaults.
- Both popups close with `Esc` or a click outside, like the About box.

- **Prerequisites:** v1.2 design additions, and 3D mesh viewer (for the 3D keys).
- **Write scope:** `src/frontend/app.ts`, `src/frontend/index.html`, `src/frontend/styles.css`, `src/frontend/keys.ts`, `src/frontend/help`, `assets`, `tests/e2e`, `tests/unit`.
- **Done when:**
  - UI tests open each menu item, check each popup's content and that `Esc` and an outside click close it, and check that the Make Default button asks the OS to open `ms-settings:defaultapps` and writes nothing.
  - A unit test checks that the Keys list matches the Keyboard table.
  - The five checks pass.
