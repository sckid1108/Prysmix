// Writes the PDF fixtures in this folder (spec/requirements/documents): a multi-page PDF, a
// password-protected one, a damaged one, one with a web link, a link within itself, a note and a
// form field, one in three standard fonts it doesn't embed, and one in Japanese, read through a CMap.
// Run from the repository root: node tests/fixtures/documents/make_pdfs.mjs
// Every file is written here from code, so they're Prysmix's own (GPLv3). Each is read back with
// pdfjs-dist from node_modules, and the script fails if one doesn't read as it should.
import { createHash } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const out = (name, bytes) => {
  writeFileSync(join(here, name), bytes);
  const size = statSync(join(here, name)).size;
  if (size > 2 * 1024 * 1024) throw new Error(`${name} is over 2 MB`);
  console.log(`${name}\t${size} B`);
};

const latin1 = (text) => Buffer.from(text, 'latin1');
/** A PDF literal string, with its specials escaped. */
const str = (text) => `(${text.replace(/[\\()]/g, (c) => `\\${c}`)})`;

/**
 * A whole PDF file from its objects, numbered from 1 in order. Each object is a string, or
 * `{ dict, stream }` for a stream. `encrypt(num, bytes)` encrypts each stream's data.
 */
function pdfFile(objects, trailer, encrypt = (_num, bytes) => bytes) {
  const parts = [latin1('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n')];
  let length = parts[0].length;
  const offsets = [];
  objects.forEach((object, i) => {
    const num = i + 1;
    offsets.push(length);
    let body;
    if (typeof object === 'string') {
      body = latin1(`${num} 0 obj\n${object}\nendobj\n`);
    } else {
      const data = encrypt(num, latin1(object.stream));
      body = Buffer.concat([
        latin1(`${num} 0 obj\n<< ${object.dict} /Length ${data.length} >>\nstream\n`),
        data,
        latin1('\nendstream\nendobj\n'),
      ]);
    }
    parts.push(body);
    length += body.length;
  });
  const xref = [`xref\n0 ${objects.length + 1}\n`, '0000000000 65535 f \n', ...offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`)].join('');
  parts.push(latin1(`${xref}trailer\n<< /Size ${objects.length + 1} ${trailer} >>\nstartxref\n${length}\n%%EOF\n`));
  return Buffer.concat(parts);
}

/** A page's drawing: a coloured band, a heading and a line of text, in the standard Helvetica. */
function pageContent(heading, line, [r, g, b]) {
  return [
    `${r} ${g} ${b} rg 0 612 612 180 re f`,
    `BT /F1 36 Tf 0 0 0 rg 72 680 Td ${str(heading)} Tj ET`,
    `BT /F1 14 Tf 0 0 0 rg 72 560 Td ${str(line)} Tj ET`,
  ].join('\n');
}

const FONT = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
const ID = '<0123456789abcdef0123456789abcdef>';

// --- multipage.pdf: four Letter pages, each with its own colour band ---
const PAGE_COLOURS = [[0.85, 0.2, 0.2], [0.2, 0.6, 0.3], [0.2, 0.4, 0.85], [0.95, 0.75, 0.1]];
const PAGES = PAGE_COLOURS.length;
const multipage = pdfFile(
  [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${PAGE_COLOURS.map((_, i) => `${4 + 2 * i} 0 R`).join(' ')}] /Count ${PAGES} >>`,
    FONT,
    ...PAGE_COLOURS.flatMap((colour, i) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + 2 * i} 0 R >>`,
      { dict: '', stream: pageContent(`Page ${i + 1} of ${PAGES}`, `Prysmix PDF fixture, page ${i + 1}.`, colour) },
    ]),
  ],
  '/Root 1 0 R',
);
out('multipage.pdf', multipage);

// --- links.pdf: a web link, a link within the PDF, a note (a square with an appearance) and a filled-in text field ---
out('links.pdf', pdfFile(
  [
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [8 0 R] /DA (/Helv 12 Tf 0 g) /DR << /Font << /Helv 3 0 R >> >> >> >>',
    '<< /Type /Pages /Kids [4 0 R] /Count 1 >>',
    FONT,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R /Annots [6 0 R 7 0 R 8 0 R 11 0 R] >>',
    {
      dict: '',
      stream: [
        `BT /F1 24 Tf 0 0 0 rg 72 700 Td ${str('Links and annotations')} Tj ET`,
        `BT /F1 14 Tf 0 0 0.8 rg 72 640 Td ${str('Visit https://example.com/')} Tj ET`,
        `BT /F1 14 Tf 0 0 0.8 rg 72 600 Td ${str('Back to the top of this page')} Tj ET`,
        `BT /F1 12 Tf 0 0 0 rg 72 470 Td ${str('Name:')} Tj ET`,
      ].join('\n'),
    },
    `<< /Type /Annot /Subtype /Link /Rect [70 634 260 656] /Border [0 0 0] /A << /S /URI /URI ${str('https://example.com/')} >> >>`,
    `<< /Type /Annot /Subtype /Square /Rect [380 560 540 660] /C [0.85 0.2 0.2] /Contents ${str('A note on this page')} /T ${str('Prysmix')} /AP << /N 9 0 R >> >>`,
    `<< /Type /Annot /Subtype /Widget /FT /Tx /T ${str('name')} /V ${str('Read-only value')} /Rect [120 460 340 484] /F 4 /DA (/Helv 12 Tf 0 g) /AP << /N 10 0 R >> >>`,
    { dict: '/Type /XObject /Subtype /Form /BBox [0 0 160 100]', stream: '0.85 0.2 0.2 RG 4 w 2 2 156 96 re S' },
    { dict: '/Type /XObject /Subtype /Form /BBox [0 0 220 24] /Resources << /Font << /Helv 3 0 R >> >>', stream: `0.9 0.9 0.95 rg 0 0 220 24 re f BT /Helv 12 Tf 0 g 4 7 Td ${str('Read-only value')} Tj ET` },
    '<< /Type /Annot /Subtype /Link /Rect [70 594 290 616] /Border [0 0 0] /Dest [4 0 R /XYZ 0 792 null] >>',
  ],
  '/Root 1 0 R',
));

// --- fonts.pdf: a line in each of three standard fonts, none embedded, so pdf.js reads its own copies ---
/** The fonts, and the line written in each, top to bottom. */
const STANDARD_FONTS = [['Helvetica', 'Helvetica, not embedded'], ['Times-Roman', 'Times Roman, not embedded'], ['Courier', 'Courier, not embedded']];
out('fonts.pdf', pdfFile(
  [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << ${STANDARD_FONTS.map((_, i) => `/F${i + 1} ${5 + i} 0 R`).join(' ')} >> >> /Contents 4 0 R >>`,
    { dict: '', stream: STANDARD_FONTS.map(([, line], i) => `BT /F${i + 1} 36 Tf 0 0 0 rg 72 ${680 - 80 * i} Td ${str(line)} Tj ET`).join('\n') },
    ...STANDARD_FONTS.map(([font]) => `<< /Type /Font /Subtype /Type1 /BaseFont /${font} /Encoding /WinAnsiEncoding >>`),
  ],
  '/Root 1 0 R',
));

// --- cjk.pdf: Japanese text in a CID font that isn't embedded, read through the predefined CMap UniJIS-UCS2-H ---
const CJK_TEXT = '日本語のテキスト';
/** The text as UniJIS-UCS2-H codes: each character's UTF-16 code unit, big-endian, in hex. */
const cjkCodes = [...CJK_TEXT].map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
out('cjk.pdf', pdfFile(
  [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    { dict: '', stream: `BT /F1 36 Tf 0 0 0 rg 72 680 Td <${cjkCodes}> Tj ET` },
    '<< /Type /Font /Subtype /Type0 /BaseFont /PrysmixMincho /Encoding /UniJIS-UCS2-H /DescendantFonts [6 0 R] >>',
    '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /PrysmixMincho /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 6 >> /FontDescriptor 7 0 R /DW 1000 >>',
    '<< /Type /FontDescriptor /FontName /PrysmixMincho /Flags 6 /FontBBox [0 -120 1000 880] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 740 /StemV 80 >>',
  ],
  '/Root 1 0 R',
));

// --- password.pdf: the Standard security handler, RC4 40-bit (revision 2), user password "prysmix" ---
const PAD = Buffer.from('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a', 'hex');
const md5 = (...parts) => createHash('md5').update(Buffer.concat(parts)).digest();
const padded = (password) => Buffer.concat([latin1(password), PAD]).subarray(0, 32);
function rc4(key, data) {
  const s = [...Array(256).keys()];
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  const result = Buffer.alloc(data.length);
  for (let n = 0, i = 0, j = 0; n < data.length; n++) {
    i = (i + 1) & 255;
    j = (j + s[i]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
    result[n] = data[n] ^ s[(s[i] + s[j]) & 255];
  }
  return result;
}
const PERMISSIONS = -44;
const permissionBytes = Buffer.alloc(4);
permissionBytes.writeInt32LE(PERMISSIONS);
const ownerValue = rc4(md5(padded('prysmix-owner')).subarray(0, 5), padded('prysmix'));
const fileKey = md5(padded('prysmix'), ownerValue, permissionBytes, Buffer.from(ID.slice(1, -1), 'hex')).subarray(0, 5);
const userValue = rc4(fileKey, PAD);
const objectKey = (num) => md5(fileKey, Buffer.from([num & 255, (num >> 8) & 255, (num >> 16) & 255, 0, 0])).subarray(0, 10);
out('password.pdf', pdfFile(
  [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [4 0 R] /Count 1 >>',
    FONT,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>',
    { dict: '', stream: pageContent('Protected page', 'Only shown with the password.', [0.5, 0.5, 0.5]) },
    `<< /Filter /Standard /V 1 /R 2 /Length 40 /P ${PERMISSIONS} /O <${ownerValue.toString('hex')}> /U <${userValue.toString('hex')}> >>`,
  ],
  `/Root 1 0 R /Encrypt 6 0 R /ID [${ID} ${ID}]`,
  (num, bytes) => rc4(objectKey(num), bytes),
));

// --- damaged.pdf: a PDF cut off after its catalog, before any page exists ---
out('damaged.pdf', multipage.subarray(0, multipage.indexOf(latin1('2 0 obj'))));

// --- Read each one back ---
const pdfjs = await import(pathToFileURL(join(root, 'node_modules/pdfjs-dist/legacy/build/pdf.mjs')).href);
pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(join(root, 'node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs')).href;
const open = (name, password) => pdfjs.getDocument({
  data: new Uint8Array(readFileSync(join(here, name))),
  password,
  standardFontDataUrl: `${join(root, 'node_modules/pdfjs-dist/standard_fonts')}/`,
  cMapUrl: `${join(root, 'node_modules/pdfjs-dist/cmaps')}/`,
  verbosity: 0,
}).promise;
const check = (ok, what) => { if (!ok) throw new Error(what); };
/** A page's text, with each run of spaces as one (pdf.js splits a fixed-width font's words apart). */
const textOf = async (page) => (await page.getTextContent()).items.map((item) => item.str ?? '').join(' ').replace(/\s+/g, ' ');

const doc = await open('multipage.pdf');
check(doc.numPages === PAGES, `multipage.pdf has ${doc.numPages} pages`);
for (let i = 1; i <= PAGES; i++) check((await textOf(await doc.getPage(i))).includes(`Page ${i} of ${PAGES}`), `multipage.pdf page ${i} text`);
await doc.loadingTask.destroy();

const links = await open('links.pdf');
const annotations = await (await links.getPage(1)).getAnnotations();
const subtypes = annotations.map((a) => a.subtype).sort().join(',');
check(subtypes === 'Link,Link,Square,Widget', `links.pdf annotations: ${subtypes}`);
check(annotations.find((a) => a.subtype === 'Link' && a.url)?.url === 'https://example.com/', 'links.pdf link URL');
check(annotations.some((a) => a.subtype === 'Link' && Array.isArray(a.dest)), 'links.pdf link within the PDF');
await links.loadingTask.destroy();

const fonts = await open('fonts.pdf');
const fontsText = await textOf(await fonts.getPage(1));
for (const [, line] of STANDARD_FONTS) check(fontsText.includes(line), `fonts.pdf text: ${fontsText}`);
await fonts.loadingTask.destroy();

const cjk = await open('cjk.pdf');
const cjkText = await textOf(await cjk.getPage(1));
check(cjkText.includes(CJK_TEXT), `cjk.pdf text: ${cjkText}`);
await cjk.loadingTask.destroy();

const refused = await open('password.pdf').then(() => null, (err) => err);
check(refused?.name === 'PasswordException', `password.pdf opened without its password: ${refused}`);
const unlocked = await open('password.pdf', 'prysmix');
check((await textOf(await unlocked.getPage(1))).includes('Protected page'), 'password.pdf text with the password');
await unlocked.loadingTask.destroy();

const damaged = await open('damaged.pdf').then(() => null, (err) => err);
check(damaged !== null && damaged.name !== 'PasswordException', 'damaged.pdf opened');
console.log('All PDF fixtures read back as expected.');
