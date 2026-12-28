---
type: Spec Section
title: Documents
status: draft
serves:
- spec/goals/simple-for-anyone
- spec/goals/private-and-read-only
- spec/goals/light-and-steady
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-13T20:27:42Z'
verified:
- by: human:owner
  at: '2026-12-04T00:56:24Z'
- by: human:owner
  at: '2026-12-04T01:32:28Z'
- by: human:owner
  at: '2026-12-13T20:28:53Z'
---

# Documents (v1.3)

Prysmix shows documents as read-only views. It never runs a document's code, never fetches anything from the web, and never edits a file.

## PDF (`.pdf`)

- Shown with pdf.js. Pages scroll top to bottom, and the view opens fitted to the page width.
- A small toolbar shows the page counter ("3 / 12"), zoom in and out, and Fit. `Ctrl` + wheel also zooms.
- `PageUp` / `PageDown` go to the previous or next page, and `Home` / `End` to the first or last.
- Forms and annotations are shown, and can't be edited.
- Text can be selected and copied (`Ctrl+C`), and Snip works on the pages.
- pdf.js's worker, standard fonts and character maps are bundled. A PDF's own links to web pages open in the default browser only when clicked; nothing else leaves the computer.
- A password-protected PDF gets the card "This PDF is password-protected, and Prysmix doesn't open protected files."
- pdf.js reads a PDF in pieces, as it needs them, so the first page shows without reading the whole file, and a large PDF doesn't have to fit in memory whole.

## Markdown (`.md`, `.markdown`)

- Shown rendered only (headings, lists, tables, code blocks, quotes, pictures), in the app's light style. There is no source view.
- Embedded HTML is cleaned: no scripts, no event handlers, no frames or forms.
- Pictures load only from the file's own folder or below it, by the same rule as files beside a 3D model (`spec/requirements/models-3d`). Web pictures are skipped and leave a small placeholder.

## HTML (`.html`, `.htm`): safe preview

- Shown in a locked-down frame: scripts never run, and nothing is fetched from the web (a content security policy that allows no network, and a sandbox without scripts).
- Pictures and style sheets load only from the page's own folder or below it, by the same rule. At most 256 linked style sheets and 64 imports are used, adding 8 MB of CSS in all, a sheet used twice counted twice. Everything else is skipped, so a page may look plainer than in a browser. Web apps won't work, by design.

## Links in Markdown and HTML

A link to a web page opens in the default browser when clicked, as the Buy Me a Coffee button does. Other links do nothing.

## Text and code

- **Plain text and logs:** `.txt`, `.log`, and from v1.7 `.cir`, `.sp` (SPICE netlists), `.ld` (linker scripts), `.srt`, `.vtt` (subtitles).
- **Data files, highlighted:** `.json` (laid out neatly), `.xml`, `.yaml`, `.yml`, `.ini`, `.toml`.
- **Source code, highlighted:** `.js`, `.jsx`, `.ts`, `.tsx`, `.py`, `.c`, `.h`, `.cc`, `.cpp`, `.hpp`, `.cs`, `.java`, `.kt`, `.swift`, `.go`, `.rs`, `.rb`, `.php`, `.lua`, `.sh`, `.ps1`, `.bat`, `.css`, `.sql`, `.v`, `.sv` (Verilog and SystemVerilog), `.vhd`, `.vhdl` (VHDL). From v1.7 also `.vh`, `.svh` (Verilog headers), `.tcl`, `.xdc`, `.sdc` (Tcl and timing constraints), `.asm`, `.s` (assembly), `.diff`, `.patch`, `.tex` (LaTeX).
- Shown in a fixed-width font, with long lines wrapped. Text can be selected and copied.
- **Reading the text:** UTF-8 (with or without a byte-order mark) and UTF-16 with a byte-order mark are read as such. Other text without zero bytes is read as Windows-1252, as older Windows files often are. A file with a zero byte anywhere, or UTF-16 without a byte-order mark, isn't treated as text and gets the damaged card.
- **`.ts`:** Prysmix looks inside. If it has the MPEG transport-stream pattern (the byte `0x47` at the start of every 188-byte packet, for at least 5 packets), it's a video. Otherwise, if it reads as text, it's TypeScript; if not, it's treated as video.

## Tables (`.csv`, `.tsv`)

- Shown as a table with the first row as the header, with quoted fields, commas, tabs and line breaks inside quotes handled. They're read with the same text rules.
- Scrolling stays smooth up to about 100,000 rows: only the rows on screen are drawn.
- Cell text can be selected and copied.

## Word, Rich Text and OpenDocument text (v1.9: `.docx`, `.docm`, `.dotx`, `.dotm`, `.rtf`, `.odt`)

- Shown as pages in the same locked-down frame as the HTML preview. They open fitted to the window's width. A toolbar has the zoom, zoom in and out, and Fit; `Ctrl` + wheel zooms too.
- Shown: text and its look, headings, lists, tables, pictures, links, footnotes, equations (Word), and in Word files headers and footers. Text in a Word file's shapes shows on a rectangle or an oval, whatever the shape; one with no text in it isn't drawn unless it is a picture.
- Word files break pages where the file marks a break or where Word last put one, so a page may end elsewhere than in Word. Rich Text is read in a background worker, stopped when the file is closed. Rich Text and OpenDocument text show as one long page, without their headers and footers.
- A picture on the web, or of a kind the WebView can't draw (WMF, EMF), leaves the "skipped" placeholder. Tracked changes show as accepted. Comments aren't shown.
- Macros, scripts and embedded objects never run. A web page that a program put whole into a Word file is cleaned as the HTML preview cleans one.
- A link inside the document goes to its place in it. A web link opens in the default browser when clicked.
- What a file is comes from its contents, not its name.

## Spreadsheets (v1.9: `.xlsx`, `.xls`, `.ods`)

- The workbook's sheets are tabs over the sheet shown, which is a table with its columns' letters and rows' numbers, both always in view. Sheets the workbook hides aren't listed, and if it hides them all, a note says so. If what an `.ods` hides can't be read, it isn't opened. Until another sheet has been read, and if it can't be, the one shown stays the selected one; a note says that it failed, and selecting it again tries again.
- A cell shows its value as its own number, date or percent format has it, and text with the spaces it was given. Formulas aren't worked out: the file holds what they last came to. Colours, joined cells, charts and pictures aren't shown.
- It is read in a background worker, stopped when the file is closed. Only the rows on screen are drawn.
- At most 512 columns and 8 million cells of a sheet are shown, and a note says when there are more. A sheet with nothing in its cells says that it is empty: the workbook opens at the sheet it was saved at, which may be one.

## Presentations (v1.9: `.pptx`)

- The slides, one under another, as they are laid out: text, pictures, shapes, tables and charts. Animations and transitions aren't played. A sound or film in a slide has a player.
- A toolbar has the slide counter ("3 / 12"), zoom in and out, and Fit. `PageUp` / `PageDown` go to the previous or next slide, and `Home` / `End` to the first or last. `Ctrl` + wheel zooms.
- A link to another slide goes there, and a web link opens in the default browser.

## Protected and damaged office files

A file with a password gets the card "This file is password-protected or copy-protected, and Prysmix doesn't open protected files." One whose contents aren't what its name says, or are damaged, gets the damaged card. Every part is checked against its checksum before any of it is shown, so a number that a damaged file has wrong never is; a damaged picture, sound or film alone doesn't stop the rest. Of what isn't a workbook, only an `.xls` that is a web page or plain text, as some programs write them, is read as one.

## Limits

- Office files over **200 MB**, or that would unpack to over 1 GB (200 MB for one part that isn't a picture, sound or film), get the "too large" card.

- Text, Markdown, HTML and table files over **50 MB**, and PDFs over **1 GB**, get the "too large" card. (Before PDFs were read in pieces, the PDF limit was 200 MB.)
- Each viewer frees what it made when the user moves on: pdf.js documents and pages, object URLs, and the rendered DOM.

## Snip and copy

Snip works on PDF pages, and on Windows on the text, Markdown, HTML, table, e-book and office views too, with a tooltip that adds "Select text and press Ctrl+C to copy it". On Linux and macOS it's disabled on those, and that is its tooltip.

## Not supported

`.doc`, `.ppt` and `.odp` aren't shown, nor are other office programs' files. They can still be opened in their own app from the file manager. E-books are in `spec/requirements/books`.
