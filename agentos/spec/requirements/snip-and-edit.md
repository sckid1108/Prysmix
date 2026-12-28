---
type: Spec Section
title: Snip, Edit and Support
status: draft
serves:
- spec/goals/simple-for-anyone
- spec/goals/private-and-read-only
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T00:55:50Z'
verified:
- by: human:owner
  at: '2026-12-02T20:28:05Z'
- by: human:owner
  at: '2026-12-03T03:00:42Z'
- by: human:owner
  at: '2026-12-03T16:59:31Z'
- by: human:owner
  at: '2026-12-04T00:56:24Z'
---

# Snip, Edit and Support

## Snip

- **Snip** (or `S`) dims the viewport and shows a crosshair with the hint "Drag to copy a region · Esc to cancel".
- Dragging draws a rectangle. Releasing copies exactly what's on screen inside it, at screen resolution, to the clipboard as a PNG image, and shows a short "Copied" note.
- `Esc`, a right-click, or a drag smaller than 4 × 4 pixels cancels without copying.
- It works on images, video frames, 2D CAD, 3D views, comics and PDF pages, and from 1.11.0 on Windows on every document: Markdown, web pages, e-books, office files, text and tables, whose tooltip adds "Select text and press Ctrl+C to copy it". It's disabled, with a tooltip saying why, on the splash, the error card, while loading and on audio, and on documents on Linux and macOS.
- A document's region is cut from a picture of the page that WebView2 takes, which Prysmix's tinyjs patch hands over in memory.
- The HUD, chevrons, grip and each viewer's own controls are never part of the copied image.
- Nothing is written to disk.

## Edit

- **Edit** opens the shown file in the operating system's default app for its type. Its tooltip says "Open in your default app".
- It's available whenever a file is shown or has an error card, and disabled on the splash.
- If no app is registered for the type, the operating system's own "choose an app" prompt appears.

## Support

**Support**, **Help → Buy Me A Coffee**, and the About box's official yellow **Buy Me a Coffee** button open `https://www.buymeacoffee.com/tenuvahdesigns` in the default browser. Prysmix itself never makes a network request.
