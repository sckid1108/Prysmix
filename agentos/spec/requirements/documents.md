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

## Limits

- Text, Markdown, HTML and table files over **50 MB**, and PDFs over **1 GB**, get the "too large" card. (Before PDFs were read in pieces, the PDF limit was 200 MB.)
- Each viewer frees what it made when the user moves on: pdf.js documents and pages, object URLs, and the rendered DOM.

## Snip and copy

Snip works on PDF pages. On the text, Markdown, HTML and table views it's disabled, with a tooltip saying "Select text and press Ctrl+C to copy it".

## Not supported

`.docx`, `.xlsx`, `.pptx`, `.odt`, `.ods`, `.rtf`, `.doc` and `.xls` aren't shown. Edit opens them in the user's default app. E-books are in `spec/requirements/books`.
