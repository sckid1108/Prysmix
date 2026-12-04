---
type: Spec Section
title: Standards
status: draft
serves:
- spec/goals/simple-for-anyone
- spec/goals/private-and-read-only
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T22:15:03Z'
verified:
- by: human:owner
  at: '2026-12-02T18:07:56Z'
- by: human:owner
  at: '2026-12-04T07:19:21Z'
- by: human:owner
  at: '2026-12-04T22:15:42Z'
---

# Standards

## Licence

Prysmix is free and open source under the **GNU GPL v3**, so it can ship LibreDWG (GPLv3). Every bundled library's licence must be compatible with GPLv3 and listed in the About box and a `THIRD_PARTY_LICENSES` file.

## Language and build

- **TypeScript** in strict mode for the frontend, the backend and the shared code. `tsc --noEmit` passes with no errors.
- **Vite** builds the frontend. The backend is bundled by the same build into what tinyjs loads.
- **ESLint** with the TypeScript rules passes with no errors.
- Code that only runs inside tinyjs (`tiny.*`, `tjs.*`) is reached through one typed module, so it can be replaced by a mock in tests.

## Platforms

Windows is the platform Prysmix is designed and checked on, and Linux the second. From 1.5.0, macOS zips are built from the same code too. There are no macOS-only code paths, menus or shortcuts (`Ctrl`, never `Cmd`), so on a Mac the shortcuts use `Ctrl` as well.

## Security and privacy

- Prysmix opens files read-only and never writes to them.
- It writes only its recent-files list and its window size and position.
- It makes no network requests. Links (the donation page, and clicked web links in PDF, Markdown and HTML documents) open in the user's browser.

## Accessibility

- Every button has a visible tooltip and an accessible name.
- Every action has a keyboard shortcut or is reachable with the keyboard.
- Text and icons on the HUD have at least a 4.5:1 contrast ratio against what's behind them.

## Tests

**Vitest** for unit tests, and **Playwright** for the user interface, run against the Vite frontend with a mocked `tiny` bridge.
