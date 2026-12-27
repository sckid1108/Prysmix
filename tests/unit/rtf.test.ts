import { describe, expect, it } from 'vitest';
import { looksLikeRtf, MAX_DEPTH, readRtf } from '../../src/frontend/office/rtf';

const latin1 = (text: string): Uint8Array => Uint8Array.from(text, (c) => c.charCodeAt(0));
const read = (body: string, head = '') => readRtf(latin1(`{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0\\fswiss Arial;}{\\f1\\froman\\fcharset2 Symbol;}{\\f2\\fcharset204 Times New Roman Cyr;}{\\f3\\fcharset128 MS Mincho;}}{\\colortbl;\\red200\\green0\\blue0;\\red1\\green2\\blue3;}${head}${body}}`));
/** The text shown, a line for each paragraph, with no markup. */
const text = (body: string): string => read(body).html.replace(/<\/p>/g, '\n').replace(/<[^>]*>/g, '').trim();

describe('readRtf', () => {
  it('knows Rich Text by its start', () => {
    expect(looksLikeRtf(latin1('{\\rtf1 x}'))).toBe(true);
    expect(looksLikeRtf(latin1('PK\u0003\u0004'))).toBe(false);
  });

  it('shows the text alone, a paragraph at a time, and none of the tables, styles or headers', () => {
    expect(text('{\\stylesheet{\\s1 Heading 1;}}{\\info{\\title Secret}}{\\header Head\\par}{\\*\\generator Word;}One\\par Two\r\n words\\par')).toBe('One\nTwo words');
  });

  it('escapes text that looks like markup', () => {
    expect(read('<img src=x onerror=alert(1)>&\\{\\}\\\\\\par').html).toContain('&lt;img src=x onerror=alert(1)&gt;&amp;{}\\');
  });

  it('reads characters by the font\'s own encoding, two bytes at a time where it takes them', () => {
    expect(text('caf\\\'e9 {\\f2 \\\'cf\\\'f0\\\'e8} {\\f3 \\\'8a\\\'bf\\\'8e\\\'9a}\\par')).toBe('café При 漢字');
  });

  it('reads Unicode, and leaves out what stands for it in older readers', () => {
    expect(text('\\u937?m \\u8364\\\'80 {\\uc2\\u28450\\\'8a\\\'bf}\\u-10179?\\u-8704?!\\par')).toBe('Ωm € 漢😀!');
  });

  it('takes a sign for what stands for a character as it does a letter, and no more than there are', () => {
    expect(text('\\uc1\\u65\\~B\\u66\\_C\\u67\\{D\\u68\\-E\\par')).toBe('ABBCCDDE');
    expect(text('\\uc0\\u65\\~B{\\uc2\\u67\\~\\_D}\\par')).toBe('A\u00a0BCD');
  });

  it('reads the Symbol font as the letters and signs it draws', () => {
    expect(text('{\\f1 abW\\\'b1\\\'b7} {\\f1\\u-3913?}\\par')).toBe('αβΩ±• •');
  });

  it('keeps bold, italic, colour, size and raised text, for as long as each group says', () => {
    const { html } = read('a{\\b\\i\\fs32\\cf1 b}c\\super d\\nosupersub\\par');
    expect(html).toMatch(/<span style="[^"]*font-size:16pt;font-weight:bold;font-style:italic;color:#c80000">b<\/span>/);
    expect(html).toMatch(/<span style="font-family:'Arial';font-size:12pt">c<\/span>/);
    expect(html).toMatch(/vertical-align:super[^"]*">d</);
  });

  it('keeps a paragraph\'s place and spacing, until \\pard', () => {
    const { html } = read('\\pard\\qc\\li1440\\fi-360\\sa240 a\\par\\pard b\\par');
    expect(html).toContain('<p style="margin:0px 0px 16px 96px;text-indent:-24px;text-align:center">');
    expect(html).toContain('<p style="margin:0px 0px 0px 0px">');
  });

  it('shows a list\'s numbers and bullets as they are written out', () => {
    expect(text('{\\listtext\\f0 1.\\tab}First\\par{\\pntext\\f1\\\'b7\\tab}Dot\\par')).toBe('1.\tFirst\n•\tDot');
  });

  it('lays out a table, with cells joined across and down', () => {
    const row = (cells: string, shapes: string): string => `\\trowd\\trleft0 ${shapes}\\pard\\intbl ${cells}\\row `;
    const { html } = read(`before\\par ${row('a\\cell b\\cell c\\cell', '\\clvmgf\\cellx1000\\cellx2000\\cellx3000')}${row('\\cell wide\\cell', '\\clvmrg\\cellx1000\\cellx3000')}${row('x\\cell\\cell y\\cell', '\\clmgf\\cellx1000\\clmrg\\cellx2000\\clcbpat2\\cellx3000')}\\pard after\\par`);
    const cells = [...html.matchAll(/<td([^>]*)>(.*?)<\/td>/g)].map(([, attributes = '', content = '']) => `${content.replace(/<[^>]*>/g, '')}${/ colspan="(\d)"/.exec(attributes)?.[1] ? `:across${String(/ colspan="(\d)"/.exec(attributes)?.[1])}` : ''}${/ rowspan="(\d)"/.exec(attributes)?.[1] ? `:down${String(/ rowspan="(\d)"/.exec(attributes)?.[1])}` : ''}`);
    expect(cells).toEqual(['a:down2', 'b', 'c', 'wide:across2', 'x:across2', 'y']);
    expect(html).toContain('background-color:#010203');
    expect(html.match(/<table/g)).toHaveLength(1);
    expect(html.indexOf('before')).toBeLessThan(html.indexOf('<table'));
    expect(html.indexOf('</table>')).toBeLessThan(html.indexOf('after'));
  });

  it('reads a picture, in hex or in bytes, once, and says where one can\'t be shown', () => {
    const png = '89504e470d0a1a0a';
    const document = read(`{\\*\\shppict{\\pict\\pngblip\\picwgoal1440\\pichgoal720 ${png.slice(0, 7)}\r\n${png.slice(7)}}}{\\nonshppict{\\pict\\wmetafile8 00}}{\\pict\\jpegblip\\bin4 }\\{{}\\par{\\pict\\wmetafile8 0102}\\par`);
    expect(document.pictures.map(({ type, bytes }) => [type, [...bytes]])).toEqual([
      ['image/png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]], ['image/jpeg', [0x7d, 0x5c, 0x7b, 0x7b]],
    ]);
    expect(document.html).toContain('<img alt="" src="0" style="width:96px;height:48px">');
    expect(document.html).toContain('<img alt="Drawing">');
  });

  it('makes a link of a field that is one, and shows any other field\'s result', () => {
    const { html } = read('{\\field{\\*\\fldinst HYPERLINK "https://example.com/?a=1&b=2"}{\\fldrslt {\\ul site}}} {\\field{\\*\\fldinst PAGE}{\\fldrslt 7}}\\par');
    expect(html).toMatch(/<a href="https:\/\/example\.com\/\?a=1&amp;b=2"><span[^>]*>site<\/span><\/a>/);
    expect(html.replace(/<[^>]*>/g, '')).toBe('site 7');
  });

  it('leads a link to a bookmark in the document to its place, and one in a page on the web there', () => {
    const { html } = read('{\\field{\\*\\fldinst HYPERLINK  \\\\l "Part_2" \\\\o "A tip"}{\\fldrslt Go}}\\par{\\*\\bkmkstart part_2}Here{\\*\\bkmkend part_2}\\par{\\*\\bkmkstart last}{\\field{\\*\\fldinst HYPERLINK "https://a.b/c" \\\\l "d"}{\\fldrslt Web}}\\par{\\*\\bkmkstart end}');
    expect(html).toMatch(/<a href="#bookmark-part_2"><span[^>]*>Go<\/span><\/a>/);
    expect(html).toMatch(/<p[^>]*><a id="bookmark-part_2"><\/a><span[^>]*>Here</);
    expect(html).toMatch(/<a id="bookmark-last"><\/a><a href="https:\/\/a\.b\/c#d">/);
    expect(html).toMatch(/<a id="bookmark-end"><\/a>$/);
    expect(html.replace(/<[^>]*>/g, '')).toBe('GoHereWeb');
  });

  it('lays out a table of a thousand rows that all end elsewhere, in work that grows with it', () => {
    const cells = (count: number): number => {
      const rows = Array.from({ length: count }, (_, i) => `\\trowd\\cellx${String(1000 + i * 30)}\\pard\\intbl a\\cell\\row`).join('');
      const before = performance.now();
      const { html } = read(`${rows}\\pard b\\par`);
      expect(html.match(/<tr>/g)).toHaveLength(count);
      expect(html).toContain(`colspan="${String(count)}"`);
      expect(html.match(/<col /g)).toHaveLength(count);
      return performance.now() - before;
    };
    cells(1000);
    // Sixteen times the rows took 256 times as long, which was minutes.
    expect(cells(16_000)).toBeLessThan(5000);
  });

  it('puts footnotes at the end, numbered, and goes on where it was', () => {
    expect(text('One{\\footnote\\pard The note\\par} two\\par')).toBe('One1 two\n1The note');
  });

  it('shows the text in a shape, and none of the shape\'s values', () => {
    expect(text('{\\shp{\\*\\shpinst\\shpleft0{\\sp{\\sn fFlag}{\\sv 12}}{\\shptxt\\pard Boxed\\par}}{\\shprslt Old}}\\par')).toBe('Boxed');
  });

  it('leaves out hidden text, and text whose deletion is tracked, whichever of the two ends first', () => {
    expect(text('a{\\v hidden}b\\par')).toBe('ab');
    expect(text('old{\\deleted\\v x\\v0 secret}new\\par')).toBe('oldnew');
    expect(text('old{\\v\\deleted x\\deleted0 secret\\v0  seen}new\\par')).toBe('old seennew');
    expect(text('a{\\deleted b{\\v c}d{\\pict\\wmetafile8 00}}e\\par')).toBe('ae');
  });

  it('shows what there is of a document that is cut short, wherever that is', () => {
    const whole = `{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}Start\\par\\trowd\\cellx1000\\pard\\intbl a\\cell\\row{\\pict\\pngblip 8950}{\\footnote n}{\\field{\\*\\fldinst HYPERLINK "https://a.b"}{\\fldrslt x}}\\'e9\\u8364?end\\par}`;
    for (let length = 0; length <= whole.length; length++) expect(() => readRtf(latin1(whole.slice(0, length)))).not.toThrow();
    expect(readRtf(latin1(whole.slice(0, whole.indexOf('\\trowd')))).html).toContain('Start');
  });

  it('gives up on groups nested past any real file', () => {
    expect(() => readRtf(latin1(`{\\rtf1${'{'.repeat(MAX_DEPTH + 1)}`))).toThrow(RangeError);
  });

  it('gives the page\'s size', () => {
    expect(read('x\\par', '\\paperw12240\\margl1440\\margr720').page).toMatchObject({ width: 816, left: 96, right: 48 });
  });
});
