// Makes the text, data, code, table, Markdown and HTML fixtures in this folder. Run: node tests/fixtures/documents/make_documents.mjs
// Every file is written here from the text below, so it is synthetic and covered by the project's licence.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const write = (name, content) => { writeFileSync(join(dir, name), content); };

/** Text files, as UTF-8 with LF line ends. */
const TEXT = {
  'sample.txt': [
    'Prysmix text sample',
    '',
    'A plain text file shows in a fixed-width font on a white sheet. This long line has no line break of its own, so the viewer has to wrap it to the width of the window instead of scrolling sideways.',
    '',
    'Unbroken: ' + 'abcdefghij'.repeat(20),
    '',
  ].join('\n'),
  'sample.log': [
    '2026-12-04 09:00:01 INFO  Gauge ready',
    '2026-12-04 09:00:02 WARN  Cover not seated',
    '2026-12-04 09:00:03 INFO  Cover seated, inspecting',
    '',
  ].join('\n'),
  // One line, as a tool would write it: the viewer lays it out.
  'sample.json': '{"part":"Bearing cover","drawing":"BC-104","revision":3,"dimensions_mm":{"bore":44,"flange":86},"mounting_holes":4,"notes":[],"big":12345678901234567890}\n',
  // Not valid JSON (a trailing comma): shown as it is, in plain text.
  'invalid.json': '{"part": "Bearing cover", "revision": 3,}\n',
  'sample.xml': '<?xml version="1.0"?>\n<part id="BC-104">\n  <!-- A bearing cover -->\n  <bore unit="mm">44</bore>\n</part>\n',
  'sample.yaml': '# A bearing cover\npart: Bearing cover\nrevision: 3\nholes: [4, 6]\n',
  'sample.toml': '# A bearing cover\n[part]\nname = "Bearing cover"\nrevision = 3\n',
  'sample.ts': '// The answer.\nexport const answer: number = 42;\n\nexport function describe(n: number): string {\n  return `The answer is ${String(n)}`;\n}\n',
  'sample.py': '# The answer.\ndef describe(n):\n    return f"The answer is {n}"\n\n\nprint(describe(42))\n',
  // The design's source page (design/code.html).
  'inspection_gate.v': [
    '// Enable inspection when the cover is seated.',
    'module inspection_gate (',
    '    input wire cover_seated,',
    '    input wire gauge_ready,',
    '    output wire inspect',
    ');',
    '',
    'assign inspect = cover_seated & gauge_ready;',
    '',
    'endmodule',
    '',
  ].join('\n'),
  'sample.vhd': [
    '-- Enable inspection when the cover is seated.',
    'library ieee;',
    'use ieee.std_logic_1164.all;',
    '',
    'entity inspection_gate is',
    '  port (cover_seated, gauge_ready : in std_logic; inspect : out std_logic);',
    'end entity;',
    '',
    'architecture rtl of inspection_gate is',
    'begin',
    '  inspect <= cover_seated and gauge_ready;',
    'end architecture;',
    '',
  ].join('\n'),
};
for (const [name, content] of Object.entries(TEXT)) write(name, content);

/** The design's table page (design/csv.html), as rows. */
const REGISTER = [
  ['Part ID', 'Description', 'Quantity', 'Inspection'],
  ['BC-104', 'Bearing cover', '4', 'Passed'],
  ['BR-050', 'Bearing ring', '8', 'Passed'],
  ['SP-018', 'Spacer, inner', '8', 'Pending'],
  ['SH-032', 'Drive shaft', '2', 'Passed'],
  ['HS-210', 'Lower housing', '2', 'Pending'],
  ['SC-008', 'Socket screw', '16', 'Passed'],
];
/** One field of a CSV: quoted where it holds a comma, a quote or a line break. */
const field = (value) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
write('inspection_register.csv', REGISTER.map((row) => row.map(field).join(',')).join('\n') + '\n');
write('inspection_register.tsv', REGISTER.map((row) => row.join('\t')).join('\n') + '\n');
// Quoted fields with a comma, a doubled quote and a line break in them, and a row with a cell missing.
write('quoted.csv', 'Part,Note,Qty\nBC-104,"Cover, seated",4\nBR-050,"Ring ""B"" worn",8\nSP-018,"Two lines\nin one cell",2\nSH-032,short\n');

// Windows-1252 text (é is 0xE9, £ is 0xA3, € is 0x80): not valid UTF-8, so it is read as Windows-1252.
write('windows-1252.txt', Buffer.from([...Buffer.from('Caf'), 0xe9, ...Buffer.from(' '), 0xa3, ...Buffer.from('5 '), 0x80, ...Buffer.from('6\n')]));
// UTF-16 little-endian with a byte-order mark.
write('utf16-le.txt', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('UTF-16 text: café £5\n', 'utf16le')]));
// Not text: it has zero bytes.
write('binary.log', Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x08, 0x00, 0xff, 0xd8, 0x00, 0x10]));

// Markdown (design/markdown.html): a picture in a folder below the file, a web picture, one outside the
// folder that does exist (images/webview/sample.jpg, which must not be read), a table and a web link.
mkdirSync(join(dir, 'pictures'), { recursive: true });
write('pictures/bearing-cover.svg', [
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="160" viewBox="0 0 320 160">',
  '  <title>Bearing cover</title>',
  '  <rect width="320" height="160" fill="#e5ebed"/>',
  '  <circle cx="160" cy="80" r="56" fill="#00685f"/>',
  '  <circle cx="160" cy="80" r="20" fill="#ffffff"/>',
  '</svg>',
  '',
].join('\n'));
write('inspection_notes.md', [
  '# Inspection notes',
  '',
  'Check the bearing cover before assembly.',
  '',
  '## Surface inspection',
  '',
  '- Inspect the rim for burrs.',
  '- Wipe the seating face with a clean cloth.',
  '',
  '![Bearing cover](pictures/bearing-cover.svg)',
  '',
  '![Seating face detail](https://example.invalid/seating-face.png)',
  '',
  '![Outside the folder](../images/webview/sample.jpg)',
  '',
  '| Part | Result |',
  '| --- | --- |',
  '| BC-104 | Passed |',
  '',
  'Read the [inspection checklist](https://example.com/checklist) first. See [the other notes](other.md) too.',
  '',
].join('\n'));

// HTML (design/html-preview.html): the page of the design, with a style sheet and a picture in its own
// folder, a web picture, a web style sheet, a style sheet and a picture outside the folder, a web link and
// a relative one. Its script would replace the whole page, and its body-load, click and picture-load handlers would set a flag or change it.
write('bulletin.css', 'h1 { color: rgb(0, 104, 95); }\n');
write('bulletin.html', [
  '<!doctype html>',
  '<html lang="en"><head><meta charset="utf-8"><title>Workshop bulletin</title>',
  '<link rel="stylesheet" href="bulletin.css">',
  '<link rel="stylesheet" href="https://example.invalid/web.css">',
  '<link rel="stylesheet" href="../outside.css">',
  '<style>h2 { color: rgb(77, 94, 99); }</style>',
  '<script>document.body.innerHTML = "<p>Changed by the page</p>"; window.__pwned = 1;</script>',
  '</head><body onload="window.__pwned = 1; document.body.textContent = &quot;Changed by the page&quot;"><article>',
  '<small>Workshop bulletin &middot; Issue 04</small><hr><h1>Inspection bench</h1>',
  '<p>The west bench is reserved for dimensional checks on the bearing cover.</p>',
  '<h2>Available gauges</h2><ul><li>Depth micrometer</li><li>Dial indicator</li><li>Bore gauge</li></ul>',
  '<img src="pictures/bearing-cover.svg" alt="Bearing cover" onload="window.__pwned = 1">',
  '<img src="https://example.invalid/bench.png" alt="Bench photo">',
  '<img src="../images/webview/sample.jpg" alt="Outside the folder">',
  '<p>Read the <a href="https://example.com/schedule">bench schedule</a> or <a href="archive.html">the archive</a>.</p>',
  '<p onclick="window.__pwned = 1">Click me</p>',
  '</article></body></html>',
  '',
].join('\n'));
