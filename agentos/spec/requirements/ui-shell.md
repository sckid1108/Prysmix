---
type: Spec Section
title: User interface and look
status: draft
serves:
- spec/goals/simple-for-anyone
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-06T01:39:09Z'
verified:
- by: human:owner
  at: '2026-12-02T18:07:56Z'
- by: human:owner
  at: '2026-12-02T18:19:45Z'
- by: human:owner
  at: '2026-12-02T19:15:34Z'
- by: human:owner
  at: '2026-12-02T22:48:48Z'
- by: human:owner
  at: '2026-12-03T16:59:31Z'
- by: human:owner
  at: '2026-12-03T23:36:28Z'
- by: human:owner
  at: '2026-12-04T07:19:11Z'
- by: human:owner
  at: '2026-12-06T01:40:38Z'
---

# User interface and look

Prysmix has one screen. Whatever's open fills it, and the controls float on top.

## Window

- It opens at **1024 × 768**, centred, the first time. After that it reopens at its last size and position.
- It can't be made smaller than **640 × 480**. At that size every control is still visible and usable, with nothing overlapping.
- A **sizing grip** sits in the lower-right corner: dragging it resizes the window, within the minimum size. It shows a resize cursor on hover, stays visible over every state (splash, a file open, error), and never covers the HUD.
- The title is `Prysmix` with no file open, and `Prysmix — <file name>` with one.
- It uses the top-level assets from the prototype (in `reference/`): `Splash Screen.jpg` for the splash, `Icon.jpg` and `prysmix.ico` for the app icon, and `tenuvah-bmc_qr.png` for the donation QR code.

## Splash screen

With no file open, the splash image is centred on a light canvas, with one line saying files can be dropped here or opened with `Ctrl+O`.

## HUD

A floating toolbar at the bottom centre holds **Snip**, **Edit** and **Support** (a Buy Me a Coffee cup). Edit is disabled while no file is open. Each button has an icon, a label and a tooltip.

## Navigation chevrons

A previous and a next chevron sit at the left and right edges, centred vertically. They show only while a file is open.

## Menus

- **File:** Open… (`Ctrl+O`), Open Recent (up to 10 files, then Clear Recent), Exit.
- **Help** (from v1.2), in this order, each with an icon beside its label: **Buy Me A Coffee** (a coffee cup), **Keys** (a keyboard), **Make Default** (a check badge), **About Prysmix** (an "i"). Icons are tinyjs menu icons. Where a desktop hides menu icons, the labels alone still work.

## About box

A modal card with the logo, the name and version, "Built by Tenuvah Designs", the libraries' credits and their licences, and side by side: the donation QR code and Buy Me a Coffee's **official yellow button** (217 × 60, a copy bundled in the app, never loaded from the internet). Clicking the button opens `https://www.buymeacoffee.com/tenuvahdesigns` in the browser.

There's no Close button. A click **outside** the dialog, on the dimmed backdrop, or `Esc` closes it, and a subtle line in the dialog says so. Clicks inside the dialog work normally and never close it.

## Keys popup (v1.2)

**Help → Keys** or `F1` opens a card in the same style as the About box, listing every key in the Keyboard table (`spec/requirements/opening-files`), grouped as Browsing, Images, Audio and video, Drawings, 3D, Documents, and Snip, with each key drawn as a key cap and a few plain words. It closes like the About box.

## Make Default popup (v1.2)

**Help → Make Default** opens a card in the same style that explains, in plain words, how to make Prysmix the app that opens each kind of file, for the system it's running on (`tiny.system.os()`), and only that system's steps:

- **On Windows:** in Windows Settings, Apps → Default apps → choose a file type → Prysmix; or right-click a file → Open with → Choose another app → Prysmix → Always. Its button **Open Default apps settings** opens `ms-settings:defaultapps` through the OS.
- **On Linux:** explains the file manager's "Open with → Set as default" and shows no button.
- **On macOS:** in Finder, select a file of that kind and choose File → Get Info; under Open with, choose Prysmix, then click Change All…. It shows no button.

No system lets Prysmix quietly make itself the default, so Prysmix only shows the way: see `spec/requirements/open-with`. Where there's no button, the steps' text takes the focus, so keyboard and screen-reader users land on them. It closes like the About box, and fits at the 640 × 480 minimum on every system.

## Error card

When a file can't be shown, a card in the centre of the viewport gives its name and a plain-language reason (for example "This file type isn't supported yet" or "This file looks damaged"), with the Edit button still available.

## Loading

While a file loads, a small pill shows "Loading…".

## Look

Light mode only. The HUD, chevrons, cards and pill share one glassy style: translucent light panels, soft blur, subtle shadows, rounded corners and one accent colour. The approved design reference in the repo (`design/`) is the source of truth for colours, sizes and spacing.
