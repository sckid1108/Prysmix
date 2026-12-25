---
type: Spec Section
title: Comics and e-books
status: draft
serves:
- spec/goals/simple-for-anyone
- spec/goals/private-and-read-only
- spec/goals/light-and-steady
generated:
  by: agent:claude-opus-5-6
  at: '2026-12-25T20:45:00Z'
---

# Comics and e-books (v1.7)

Prysmix opens comics and e-books as read-only views. As with documents, nothing in one ever runs, nothing is fetched from the web, and nothing is unpacked to disk: pages are read into memory and freed when the user moves on.

## Comics (`.cbz`, `.cbr`, `.cb7`, `.cbt`)

- A comic is an archive of pictures: ZIP, RAR (4 and 5), 7-Zip or TAR. Prysmix goes by what the file is, not its name, as many `.cbr` files are really ZIPs.
- Its pages are its pictures, in natural order (`page2` before `page10`). Other files, hidden files and macOS's `__MACOSX` copies are left out.
- One page shows at a time, fitted, and zooms, pans and snips as an image does (`spec/requirements/images`). A page always opens fitted.
- A small toolbar has the previous and next page, the page counter ("3 / 24") and Fit. `PageUp` / `PageDown` turn the pages, and `Home` / `End` go to the first and last. The arrow keys still step between files.
- A page that can't be shown says so in its place, and the others still show: a damaged one (its bytes are checked against the archive's own checksum), or one that is too large.
- An archive that is damaged or cut off part-way, a ZIP included, shows the pages that are whole, and the toolbar says "Incomplete", as pages may be missing.
- Two pages with the same name are both shown, in the archive's order.
- A ZIP is read a page at a time, so a large one opens at once. The others are unpacked by libarchive (WASM) in a background worker of their own, which is stopped when it's done, when it fails or falls silent for a minute, or when the user moves on.

## E-books (`.epub`, `.mobi`, `.azw`, `.azw3`, `.fb2`, `.fbz`)

- EPUB 2 and 3, Kindle books without copy protection (MOBI 6 and KF8), and FictionBook 2.
- A book shows a section (usually a chapter) at a time, in the same locked-down frame as the HTML safe preview (`spec/requirements/documents`): no scripts, no network, and pictures, fonts and style sheets only from the book itself. The book's own style is kept.
- A toolbar has Contents, the previous and next section, the section counter ("3 / 12"), and smaller and larger text. Contents opens a drawer with the book's title and its contents, nested as the book nests them, with the current one marked: the last whose place has reached the top of the window, or the one just chosen. A book with none has no Contents button.
- `PageDown` / `PageUp` move a screen at a time and on into the next or previous section, `Home` / `End` go to the start and end of the book, and `Ctrl` + wheel changes the text's size. The arrow keys still step between files.
- A link inside the book goes to its place in it. A web link opens in the default browser when clicked. Other links do nothing.
- A drawing (SVG) is shown whole, with its pictures, words and shapes, as a picture in which nothing runs or loads.
- A section that can't be shown says so in its place, and whether that is because it is too large. The others still show.
- A newer turn, link or contents line always wins over an older one that is still being looked up or loaded.
- An EPUB with two different files at one path uses neither.
- A page that the book lays out itself (fixed layout) is shown whole, scaled to the window. Text written in vertical columns is read across.
- Text can be selected and copied (`Ctrl+C`). Snip is disabled, with the same tooltip as on the other text views.
- Audio, video and scripts in a book are left out. Prysmix keeps no bookmark: a book opens at its start.

## Protected files

A comic with a password, on any of its pages, and a book with copy protection (DRM), get the card "This file is password-protected or copy-protected, and Prysmix doesn't open protected files." Prysmix never tries to remove protection. An EPUB that only scrambles its fonts opens, with other fonts.

## Limits

- RAR, 7-Zip and TAR comics over **512 MB** get the "too large" card. ZIP comics have no limit of their own. One page may be 100 MB: a larger one says so in its place. A comic whose unpacked pages are over 1 GB together gets the "too large" card.
- Kindle books over **512 MB**, FictionBooks over **100 MB**, and books of one section over 32 MB, markup included, get the "too large" card; in a longer book, that section says so in its place. A section's pictures and style sheets have the same limits as an HTML page's, checked before they are kept.

## Not supported

Kindle's KFX and Topaz books, `.prc`, `.pdb`, `.lit`, `.djvu`, comics in several volumes, and archives that aren't comics.
