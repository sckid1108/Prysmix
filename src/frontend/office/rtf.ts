/**
 * Reads Rich Text (RTF 1.9.1, as Word, WordPad and LibreOffice write it) into HTML: characters, paragraphs, lists as
 * their written-out numbers, tables, pictures, links and footnotes. Prysmix's own, as the libraries there are flatten tables.
 * The HTML is still to be cleaned (documents/clean.ts): this only escapes the text in it.
 */

/** A picture in the document, which the HTML names by its place in the list (`<img src="0">`). */
export interface RtfPicture { type: string; bytes: Uint8Array<ArrayBuffer> }
export interface RtfDocument {
  html: string;
  pictures: RtfPicture[];
  /** The page, in CSS pixels. */
  page: { width: number; top: number; right: number; bottom: number; left: number };
}

/** The most groups inside one another: real files have a few dozen. */
export const MAX_DEPTH = 5000;

const BACKSLASH = 0x5c;
const OPEN = 0x7b;
const CLOSE = 0x7d;
/** 1/20 of a point, in CSS pixels. */
const TWIP = 96 / 1440;
const px = (twips: number): string => `${String(Math.round(twips * TWIP * 100) / 100)}px`;
const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** Where a group's text goes. `quiet` drops it, but may hold a group that shows. */
type Destination = 'body' | 'skip' | 'quiet' | 'fonts' | 'colors' | 'picture' | 'instruction' | 'bookmark';

interface Characters {
  bold: boolean; italic: boolean; underline: boolean; strike: boolean; hidden: boolean; deleted: boolean; caps: boolean; smallCaps: boolean;
  raised: 'super' | 'sub' | null;
  /** In half points. */
  size: number;
  font: number; color: number; back: number;
}
interface Group extends Characters {
  destination: Destination;
  /** How many characters stand for each `\u`, for readers without Unicode. */
  fallback: number;
}
const PLAIN: Characters = { bold: false, italic: false, underline: false, strike: false, hidden: false, deleted: false, caps: false, smallCaps: false, raised: null, size: 24, font: -1, color: 0, back: 0 };

interface Paragraph { align: string; left: number; right: number; first: number; before: number; after: number; line: number; inTable: boolean; rightToLeft: boolean }
const PARAGRAPH: Paragraph = { align: '', left: 0, right: 0, first: 0, before: 0, after: 0, line: 0, inTable: false, rightToLeft: false };

/** One cell as its row's definition has it: where it ends, and how it looks and joins others. */
interface CellShape { right: number; borders: string[]; back: number; align: string; across: 'first' | 'rest' | null; down: 'first' | 'rest' | null }
const CELL: Omit<CellShape, 'right'> = { borders: [], back: 0, align: '', across: null, down: null };
interface Row { left: number; cells: { shape: CellShape; html: string }[] }

/** Windows character sets (`\fcharset`) as the encodings a WebView knows. 2 is Symbol's own. */
const CHARSETS: Readonly<Record<number, string>> = {
  0: 'windows-1252', 77: 'macintosh', 128: 'shift_jis', 129: 'euc-kr', 134: 'gb18030', 136: 'big5', 161: 'windows-1253', 162: 'windows-1254',
  163: 'windows-1258', 177: 'windows-1255', 178: 'windows-1256', 186: 'windows-1257', 204: 'windows-1251', 222: 'windows-874', 238: 'windows-1250',
};
const CODE_PAGES: Readonly<Record<number, string>> = {
  437: 'windows-1252', 850: 'windows-1252', 866: 'ibm866', 874: 'windows-874', 932: 'shift_jis', 936: 'gb18030', 949: 'euc-kr', 950: 'big5', 10000: 'macintosh', 65001: 'utf-8',
};
const encodingOfPage = (page: number): string => CODE_PAGES[page] ?? (page >= 1250 && page <= 1258 ? `windows-${String(page)}` : 'windows-1252');

const lettersFrom = (first: number, letters: string): [number, string][] => Array.from(letters, (letter, i) => [first + i, letter]);
/** The Symbol font's letters and the signs of its and Wingdings' that documents use, which no text encoding has. */
const SYMBOLS = new Map<number, string>([
  ...lettersFrom(0x41, 'ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ'),
  ...lettersFrom(0x61, 'αβχδεϕγηιφκλμνοπθρστυϖωξψζ'),
  [0x2d, '−'], [0xa3, '≤'], [0xa5, '∞'], [0xab, '↔'], [0xac, '←'], [0xad, '↑'], [0xae, '→'], [0xaf, '↓'], [0xb0, '°'], [0xb1, '±'], [0xb3, '≥'], [0xb4, '×'],
  [0xb5, '∝'], [0xb6, '∂'], [0xb7, '•'], [0xb8, '÷'], [0xb9, '≠'], [0xba, '≡'], [0xbb, '≈'], [0xbc, '…'], [0xc5, '⊕'], [0xce, '∈'], [0xd1, '∇'], [0xd6, '√'], [0xd7, '⋅'], [0xe5, '∑'], [0xf2, '∫'],
]);
const WINGDINGS = new Map<number, string>([[0x6c, '●'], [0x6e, '■'], [0x71, '❑'], [0x75, '◆'], [0x76, '❖'], [0x9f, '•'], [0xa7, '▪'], [0xa8, '◻'], [0xd8, '➢'], [0xe0, '→'], [0xfb, '✗'], [0xfc, '✓']]);

/** The 16 colours `\highlight` numbers. */
const HIGHLIGHTS = ['', '#000000', '#0000ff', '#00ffff', '#00ff00', '#ff00ff', '#ff0000', '#ffff00', '#ffffff', '#00008b', '#008b8b', '#006400', '#8b008b', '#8b0000', '#808000', '#808080', '#c0c0c0'];

/** Control words that stand for a character. */
const CHARACTERS: Readonly<Record<string, string>> = {
  tab: '\t', emdash: '—', endash: '–', emspace: '\u2003', enspace: '\u2002', qmspace: '\u2005', bullet: '•', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', zwj: '\u200d', zwnj: '\u200c', ltrmark: '\u200e', rtlmark: '\u200f',
};

/** Groups that hold no text of the document. Those marked with `\*` that aren't named here at all are left out too. */
const SKIPPED = new Set([
  'stylesheet', 'info', 'header', 'headerl', 'headerr', 'headerf', 'footer', 'footerl', 'footerr', 'footerf', 'listtable', 'listoverridetable', 'revtbl', 'rsidtbl', 'nonshppict', 'shprslt',
  'object', 'objdata', 'objclass', 'filetbl', 'template', 'private', 'tc', 'xe', 'pnseclvl', 'pntxta', 'pntxtb', 'ftnsep', 'ftnsepc', 'aftnsep', 'aftnsepc', 'annotation', 'comment', 'do',
]);

const ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escape = (text: string): string => text.replace(/[&<>"]/g, (sign) => ESCAPES[sign] ?? sign);

/** A bookmark's place in the page. Word doesn't tell capitals apart in their names. */
const placeOf = (bookmark: string): string => `bookmark-${bookmark.trim().toLowerCase()}`;

/** What a field leads to, if it is a link: a web address, a bookmark in the document (`\l`), or a place in a page on the web. */
function linkOf(instruction: string): string | null {
  const [, rest] = /\bHYPERLINK\b(.*)/is.exec(instruction) ?? [];
  if (rest === undefined) return null;
  let address = '';
  let place = '';
  let option = '';
  for (const [, quoted, letter, bare] of rest.matchAll(/"([^"]*)"|\\([a-z])\b|([^\s"]+)/gi)) {
    if (letter !== undefined) { option = letter.toLowerCase(); continue; }
    const value = quoted ?? bare ?? '';
    if (option === 'l') place ||= value;
    // A tip, or the name of a window.
    else if (option !== 'o' && option !== 't') address ||= value;
    option = '';
  }
  // LibreOffice writes a bookmark as an address.
  if (!place && address.startsWith('#')) [address, place] = ['', address.slice(1)];
  if (address) return place ? `${address}#${place}` : address;
  return place ? `#${placeOf(place)}` : null;
}

/** Whether the bytes are Rich Text. */
export function looksLikeRtf(bytes: Uint8Array): boolean {
  return new TextDecoder('latin1').decode(bytes.subarray(0, 64)).trimStart().startsWith('{\\rtf');
}

/** Reads the document. Never throws for what is in it: one cut short shows what there is. Throws a RangeError past MAX_DEPTH. */
export function readRtf(bytes: Uint8Array): RtfDocument {
  const pictures: RtfPicture[] = [];
  const page = { width: 12_240, top: 1440, right: 1800, bottom: 1440, left: 1800 };
  const fonts = new Map<number, { name: string; encoding: string; symbol: 'symbol' | 'wingdings' | null }>();
  const colors: string[] = [];
  let documentEncoding = 'windows-1252';
  let defaultFont = 0;

  let group: Group = { ...PLAIN, destination: 'body', fallback: 1 };
  const stack: Group[] = [];
  /** Text shown so far of the paragraph being read, and whether it has any. */
  let runs = '';
  /** The run being read, whose end is still to be written: the next letters that look the same go into it. */
  let run = '';
  /** Bookmarks that start before the next text, which links lead to. */
  let anchors = '';
  let bookmark = '';
  let paragraph: Paragraph = { ...PARAGRAPH };
  /** Finished paragraphs: of the document, of the cell being read, and of the row's cells before it. */
  let body = '';
  let cell = '';
  let cells: string[] = [];
  let rows: Row[] = [];
  let rowLeft = 0;
  let shapes: CellShape[] = [];
  let shape: Omit<CellShape, 'right'> = { ...CELL, borders: [] };
  /** Footnotes, by the depth their group is at: what was being read when each began. */
  const notes: string[] = [];
  let note: { depth: number; runs: string; paragraph: Paragraph; cell: string; body: string; rows: Row[]; cells: string[] } | null = null;
  /** Links and what they lead to, by the depth of the field's group. */
  const fields: { depth: number; instruction: string; open: boolean }[] = [];

  let pendingFont: { number: number; charset: number; name: string } | null = null;
  let color = { red: 0, green: 0, blue: 0, given: false };
  let picture: { type: string; width: number; height: number; scaleX: number; scaleY: number; data: Uint8Array[]; hex: number; count: number; part: Uint8Array } | null = null;

  /** Bytes of text not decoded yet: a character may take two. */
  let pending: number[] = [];
  /** Characters still to leave out, as they stand for the `\u` before them. */
  let toSkip = 0;

  const fontOf = (): { name: string; encoding: string; symbol: 'symbol' | 'wingdings' | null } | undefined => fonts.get(group.font < 0 ? defaultFont : group.font);

  function flush(): void {
    if (pending.length === 0) return;
    const taken = pending;
    pending = [];
    const font = fontOf();
    if (font?.symbol) {
      const signs = font.symbol === 'symbol' ? SYMBOLS : WINGDINGS;
      show(taken.map((byte) => signs.get(byte) ?? (byte < 0x80 ? String.fromCharCode(byte) : '▪')).join(''));
      return;
    }
    show(new TextDecoder(font?.encoding ?? documentEncoding).decode(Uint8Array.from(taken)));
  }

  /** The style of the text being read. */
  function styleOf(): string {
    const styles: string[] = [];
    const font = fontOf();
    if (font && !font.symbol && font.name) styles.push(`font-family:'${font.name.replace(/[^\p{L}\p{N} _-]/gu, '')}'`);
    styles.push(`font-size:${String(clamp(group.size, 2, 800) / 2)}pt`);
    if (group.bold) styles.push('font-weight:bold');
    if (group.italic) styles.push('font-style:italic');
    if (group.underline || group.strike) styles.push(`text-decoration:${[group.underline ? 'underline' : '', group.strike ? 'line-through' : ''].join(' ').trim()}`);
    if (group.caps) styles.push('text-transform:uppercase');
    if (group.smallCaps) styles.push('font-variant:small-caps');
    if (group.raised) styles.push(`vertical-align:${group.raised}`, 'font-size:smaller');
    const ink = colors[group.color];
    if (ink) styles.push(`color:${ink}`);
    if (group.back > 0) {
      const back = HIGHLIGHTS[group.back] ?? '';
      if (back) styles.push(`background-color:${back}`);
    } else if (group.back < 0) {
      const back = colors[-group.back];
      if (back) styles.push(`background-color:${back}`);
    }
    return styles.join(';');
  }

  let lastStyle = '';
  const isVisible = (): boolean => group.destination === 'body' && !group.hidden && !group.deleted;
  function endRun(): void {
    if (run) runs += `${run}</span>`;
    run = '';
    lastStyle = '';
  }
  /** Puts the bookmarks met where the text has got to. */
  function setAnchors(): void {
    if (!anchors) return;
    endRun();
    runs += anchors;
    anchors = '';
  }
  function show(text: string): void {
    if (text === '') return;
    if (group.destination === 'fonts') {
      if (pendingFont) pendingFont.name += text;
      return;
    }
    if (group.destination === 'instruction') {
      const field = fields.at(-1);
      if (field) field.instruction += text;
      return;
    }
    if (group.destination === 'bookmark') {
      bookmark += text;
      return;
    }
    if (!isVisible()) return;
    setAnchors();
    const style = styleOf();
    if (style !== lastStyle || !run) {
      endRun();
      run = `<span style="${escape(style)}">`;
      lastStyle = style;
    }
    run += escape(text);
  }
  /** Markup among the text. */
  function put(html: string): void {
    flush();
    endRun();
    if (!isVisible()) return;
    setAnchors();
    runs += html;
  }

  function endParagraph(): void {
    flush();
    endRun();
    // Text in a table goes to its cell. Any other ends the table before it.
    const { align, left, right, first, before, after, line, rightToLeft } = paragraph;
    const styles: string[] = [`margin:${px(clamp(before, 0, 5000))} ${px(clamp(right, -2000, 20_000))} ${px(clamp(after, 0, 5000))} ${px(clamp(left, -2000, 20_000))}`];
    if (first !== 0) styles.push(`text-indent:${px(clamp(first, -20_000, 20_000))}`);
    if (align) styles.push(`text-align:${align}`);
    // Lines are counted in 240ths of one, where \slmult says so: near enough for the rest too.
    if (line > 240) styles.push(`line-height:${String(Math.round(clamp(line, 240, 1440) / 2) / 100)}`);
    const html = `<p${rightToLeft ? ' dir="rtl"' : ''} style="${styles.join(';')}">${anchors}${runs || '<br>'}</p>`;
    runs = '';
    anchors = '';
    if (paragraph.inTable) {
      cell += html;
    } else {
      endTable();
      body += html;
    }
  }

  /** Whether the paragraph being read has any text yet. */
  const hasText = (): boolean => runs !== '' || run !== '' || pending.length > 0;

  function endRow(): void {
    if (hasText() || cell) endCell();
    const row: Row = { left: rowLeft, cells: [] };
    cells.forEach((html, i) => {
      const found = shapes[i];
      const last = row.cells.at(-1)?.shape.right ?? rowLeft;
      // A cell with no definition gets room after the one before it.
      row.cells.push({ html, shape: found && found.right > last ? found : { ...CELL, ...found, right: last + 1440 } });
    });
    cells = [];
    if (row.cells.length > 0) rows.push(row);
  }

  function endCell(): void {
    const was = paragraph.inTable;
    paragraph.inTable = true;
    if (hasText() || !cell) endParagraph();
    paragraph.inTable = was;
    cells.push(cell);
    cell = '';
  }

  /** Writes out the rows read, whose cells may end at different places: the table has a column between every two ends. */
  function endTable(): void {
    if (rows.length === 0) return;
    const table = rows;
    rows = [];
    const joined = table.map((row) => {
      const out: { left: number; right: number; html: string; shape: CellShape }[] = [];
      let { left } = row;
      for (const { shape: own, html } of row.cells) {
        const before = out.at(-1);
        if (own.across === 'rest' && before) before.right = own.right;
        else out.push({ left, right: own.right, html, shape: own });
        left = own.right;
      }
      return out;
    });
    const edges = [...new Set(joined.flatMap((row) => row.flatMap(({ left, right }) => [left, right])))].sort((a, b) => a - b)
      // Ends a hair apart are one.
      .filter((edge, i, all) => i === 0 || edge - (all[i - 1] ?? 0) > 20);
    /** The nearest of the edges, which are in order: halved until it is found, as there may be one for every row. */
    const column = (edge: number): number => {
      let low = 0;
      let high = edges.length - 1;
      while (low < high) {
        const middle = (low + high) >> 1;
        if ((edges[middle] ?? 0) < edge) low = middle + 1;
        else high = middle;
      }
      return low > 0 && edge - (edges[low - 1] ?? 0) <= (edges[low] ?? 0) - edge ? low - 1 : low;
    };
    /** For each row, the columns where the cell above goes on. */
    const goesOn = joined.map((row) => new Set(row.flatMap(({ left, shape: { down } }) => (down === 'rest' ? [column(left)] : []))));
    const widths = edges.slice(1).map((edge, i) => edge - (edges[i] ?? 0));
    let html = `<table style="width:${px(clamp((edges.at(-1) ?? 0) - (edges[0] ?? 0), 0, 40_000))};margin-left:${px(clamp(edges[0] ?? 0, -2000, 20_000))}"><colgroup>${widths.map((width) => `<col style="width:${px(width)}">`).join('')}</colgroup>`;
    joined.forEach((row, r) => {
      html += '<tr>';
      let at = 0;
      for (const { left, right, html: content, shape: own } of row) {
        const from = column(left);
        const to = Math.max(from + 1, column(right));
        if (from > at) html += `<td colspan="${String(from - at)}"></td>`;
        at = to;
        if (own.down === 'rest' && r > 0) continue;
        let span = 1;
        if (own.down === 'first') {
          while (goesOn[r + span]?.has(from)) span += 1;
        }
        const styles = [...own.borders];
        const back = colors[own.back];
        if (own.back > 0 && back) styles.push(`background-color:${back}`);
        if (own.align) styles.push(`vertical-align:${own.align}`);
        html += `<td${to - from > 1 ? ` colspan="${String(to - from)}"` : ''}${span > 1 ? ` rowspan="${String(span)}"` : ''} style="${styles.join(';')}">${content}</td>`;
      }
      html += '</tr>';
    });
    body += `${html}</table>`;
  }

  function endPicture(): void {
    if (!picture) return;
    const { type, width, height, scaleX, scaleY, data, part, count } = picture;
    picture = null;
    const all = new Uint8Array(data.reduce((sum, { length }) => sum + length, count));
    let at = 0;
    for (const piece of data) { all.set(piece, at); at += piece.length; }
    all.set(part.subarray(0, count), at);
    if (isVisible()) {
      const size = [width > 0 ? `width:${px(clamp(width * scaleX / 100, 1, 40_000))}` : '', height > 0 ? `height:${px(clamp(height * scaleY / 100, 1, 40_000))}` : ''].filter(Boolean).join(';');
      // One of a kind no WebView draws (WMF, EMF) has no source, which leaves the placeholder that says so.
      put(type ? `<img alt="" src="${String(pictures.length)}" style="${size}">` : '<img alt="Drawing">');
      if (type) pictures.push({ type, bytes: all });
    }
  }

  function endFont(): void {
    if (!pendingFont) return;
    const { number, charset, name } = pendingFont;
    pendingFont = null;
    const clean = name.split(';')[0]?.trim() ?? '';
    fonts.set(number, { name: clean, encoding: CHARSETS[charset] ?? documentEncoding, symbol: /^symbol$/i.test(clean) ? 'symbol' : /^(?:wingdings|webdings)/i.test(clean) ? 'wingdings' : null });
  }

  function open(): void {
    flush();
    if (stack.length >= MAX_DEPTH) throw new RangeError('The groups are nested too deep.');
    stack.push(group);
    group = { ...group };
  }

  function close(): void {
    flush();
    toSkip = 0;
    if (group.destination === 'fonts') endFont();
    const depth = stack.length;
    const ended = group;
    group = stack.pop() ?? group;
    if (ended.destination === 'picture' && group.destination !== 'picture') endPicture();
    if (ended.destination === 'bookmark' && group.destination !== 'bookmark') {
      if (bookmark.trim()) anchors += `<a id="${escape(placeOf(bookmark))}"></a>`;
      bookmark = '';
    }
    if (note?.depth === depth) {
      if (hasText()) endParagraph();
      endTable();
      notes.push(body);
      const back = note;
      note = null;
      ({ runs, paragraph, cell, body, rows, cells } = back);
      put(`<sup>${String(notes.length)}</sup>`);
    }
    const field = fields.at(-1);
    if (field?.depth === depth) {
      fields.pop();
      if (field.open) put('</a>');
    }
  }


  function word(name: string, value: number | null, starred: boolean): void {
    const on = value !== 0;
    const character = CHARACTERS[name];
    if (character !== undefined) {
      sign(character);
      return;
    }
    const isShown = group.destination === 'body';
    switch (name) {
      // The document.
      case 'ansicpg': documentEncoding = encodingOfPage(value ?? 1252); return;
      case 'mac': documentEncoding = 'macintosh'; return;
      case 'deff': defaultFont = value ?? 0; return;
      case 'paperw': page.width = clamp(value ?? page.width, 2000, 60_000); return;
      case 'margl': page.left = clamp(value ?? 0, 0, 10_000); return;
      case 'margr': page.right = clamp(value ?? 0, 0, 10_000); return;
      case 'margt': page.top = clamp(Math.abs(value ?? 0), 0, 10_000); return;
      case 'margb': page.bottom = clamp(Math.abs(value ?? 0), 0, 10_000); return;
      // Where a group's text goes.
      case 'fonttbl': group.destination = 'fonts'; return;
      case 'colortbl': group.destination = 'colors'; return;
      case 'pict':
        if (isShown) {
          group.destination = 'picture';
          picture = { type: '', width: 0, height: 0, scaleX: 100, scaleY: 100, data: [], hex: -1, count: 0, part: new Uint8Array(65_536) };
        } else group.destination = 'skip';
        return;
      case 'shppict': return;
      case 'field': if (isShown) fields.push({ depth: stack.length, instruction: '', open: false }); return;
      case 'fldinst': if (isShown) group.destination = 'instruction'; return;
      case 'fldrslt': {
        const field = fields.at(-1);
        const link = field && !field.open ? linkOf(field.instruction) : null;
        if (field && link !== null && isShown) {
          put(`<a href="${escape(link)}">`);
          field.open = true;
        }
        return;
      }
      // A shape's own values are no text, but the text in it is.
      case 'shpinst': if (isShown) group.destination = 'quiet'; return;
      case 'shptxt': if (group.destination === 'quiet') group.destination = 'body'; return;
      case 'footnote':
        if (!isShown || note) { group.destination = 'skip'; return; }
        setAnchors();
        endRun();
        note = { depth: stack.length, runs, paragraph, cell, body, rows, cells };
        runs = ''; cell = ''; body = ''; rows = []; cells = [];
        paragraph = { ...PARAGRAPH };
        return;
      case 'bkmkstart': group.destination = isShown ? 'bookmark' : 'skip'; return;
      // The font and colour tables.
      case 'f':
        if (group.destination === 'fonts') { endFont(); pendingFont = { number: value ?? 0, charset: 1, name: '' }; } else group.font = value ?? defaultFont;
        return;
      case 'fcharset': if (pendingFont) pendingFont.charset = value ?? 1; return;
      case 'red': color = { ...color, red: clamp(value ?? 0, 0, 255), given: true }; return;
      case 'green': color = { ...color, green: clamp(value ?? 0, 0, 255), given: true }; return;
      case 'blue': color = { ...color, blue: clamp(value ?? 0, 0, 255), given: true }; return;
      // Pictures.
      case 'pngblip': if (picture) picture.type = 'image/png'; return;
      case 'jpegblip': if (picture) picture.type = 'image/jpeg'; return;
      case 'picwgoal': if (picture) picture.width = value ?? 0; return;
      case 'pichgoal': if (picture) picture.height = value ?? 0; return;
      case 'picscalex': if (picture) picture.scaleX = value ?? 100; return;
      case 'picscaley': if (picture) picture.scaleY = value ?? 100; return;
      // Characters.
      case 'plain': { const { destination, fallback } = group; group = { ...PLAIN, destination, fallback }; return; }
      case 'b': group.bold = on; return;
      case 'i': group.italic = on; return;
      case 'ul': case 'uld': case 'uldb': case 'ulw': case 'uldash': case 'ulth': case 'ulwave': group.underline = on; return;
      case 'ulnone': group.underline = false; return;
      case 'strike': case 'striked': group.strike = on; return;
      case 'v': group.hidden = on; return;
      // Text that is still there only because its deletion is tracked, whether it is hidden or not.
      case 'deleted': group.deleted = on; return;
      case 'caps': group.caps = on; return;
      case 'scaps': group.smallCaps = on; return;
      case 'super': group.raised = on ? 'super' : null; return;
      case 'sub': group.raised = on ? 'sub' : null; return;
      case 'nosupersub': group.raised = null; return;
      case 'fs': group.size = value ?? 24; return;
      case 'cf': group.color = value ?? 0; return;
      case 'highlight': group.back = value ?? 0; return;
      case 'cb': case 'chcbpat': group.back = -(value ?? 0); return;
      case 'uc': group.fallback = Math.max(0, value ?? 1); return;
      // Paragraphs.
      case 'pard': paragraph = { ...PARAGRAPH }; return;
      case 'par': if (isShown) endParagraph(); return;
      case 'line': put('<br>'); return;
      case 'page': if (isShown) { if (hasText()) endParagraph(); endTable(); body += '<hr>'; } return;
      case 'sect': if (isShown && hasText()) endParagraph(); return;
      case 'ql': paragraph.align = 'left'; return;
      case 'qr': paragraph.align = 'right'; return;
      case 'qc': paragraph.align = 'center'; return;
      case 'qj': paragraph.align = 'justify'; return;
      case 'li': case 'lin': paragraph.left = value ?? 0; return;
      case 'ri': case 'rin': paragraph.right = value ?? 0; return;
      case 'fi': paragraph.first = value ?? 0; return;
      case 'sb': paragraph.before = value ?? 0; return;
      case 'sa': paragraph.after = value ?? 0; return;
      case 'sl': paragraph.line = Math.max(0, value ?? 0); return;
      case 'rtlpar': paragraph.rightToLeft = true; return;
      case 'ltrpar': paragraph.rightToLeft = false; return;
      // Tables.
      case 'intbl': paragraph.inTable = true; return;
      case 'trowd': shapes = []; shape = { ...CELL, borders: [] }; rowLeft = 0; return;
      case 'trleft': rowLeft = value ?? 0; return;
      case 'cellx': shapes.push({ ...shape, right: value ?? 0 }); shape = { ...CELL, borders: [] }; return;
      case 'clmgf': shape.across = 'first'; return;
      case 'clmrg': shape.across = 'rest'; return;
      case 'clvmgf': shape.down = 'first'; return;
      case 'clvmrg': shape.down = 'rest'; return;
      case 'clcbpat': shape.back = value ?? 0; return;
      case 'clvertalc': shape.align = 'middle'; return;
      case 'clvertalb': shape.align = 'bottom'; return;
      case 'clbrdrt': shape.borders.push('border-top:1px solid'); return;
      case 'clbrdrr': shape.borders.push('border-right:1px solid'); return;
      case 'clbrdrb': shape.borders.push('border-bottom:1px solid'); return;
      case 'clbrdrl': shape.borders.push('border-left:1px solid'); return;
      // The side just named has none after all.
      case 'brdrnone': case 'brdrnil': shape.borders.pop(); return;
      case 'cell': if (isShown) endCell(); return;
      case 'row': if (isShown) endRow(); return;
      // A table in a cell is laid out as lines.
      case 'nestcell': flush(); show('\t'); return;
      case 'nestrow': put('<br>'); return;
      default:
        if (SKIPPED.has(name) || (starred && group.destination !== 'quiet')) group.destination = 'skip';
    }
  }

  /** A sign that stands for a character: it may stand for the `\u` before it instead. */
  function sign(character: string): void {
    flush();
    if (toSkip > 0) toSkip -= 1;
    else show(character);
  }

  /** A character of the document's text, as its byte. */
  function text(byte: number): void {
    if (toSkip > 0) toSkip -= 1;
    else pending.push(byte);
  }

  function pictureByte(byte: number): void {
    if (!picture) return;
    if (picture.count === picture.part.length) {
      picture.data.push(picture.part);
      picture.part = new Uint8Array(65_536);
      picture.count = 0;
    }
    picture.part[picture.count++] = byte;
  }
  /** One of the two digits a picture's byte is written as. */
  function pictureDigit(digit: number): void {
    if (digit < 0 || !picture) return;
    if (picture.hex < 0) {
      picture.hex = digit;
    } else {
      pictureByte(picture.hex * 16 + digit);
      picture.hex = -1;
    }
  }
  const hexOf = (byte: number | undefined): number => {
    if (byte === undefined) return -1;
    if (byte >= 0x30 && byte <= 0x39) return byte - 0x30;
    const letter = byte | 0x20;
    return letter >= 0x61 && letter <= 0x66 ? letter - 0x57 : -1;
  };

  let at = 0;
  /** Whether `\*` came just before: a reader that doesn't know the group's word leaves the group out. */
  let starred = false;
  while (at < bytes.length) {
    const byte = bytes[at++] ?? 0;
    if (byte === OPEN) { open(); starred = false; continue; }
    if (byte === CLOSE) { close(); starred = false; continue; }
    if (byte !== BACKSLASH) {
      if (byte === 0x0d || byte === 0x0a || byte === 0) continue;
      if (group.destination === 'picture') {
        pictureDigit(hexOf(byte));
      } else if (group.destination === 'colors') {
        if (byte === 0x3b) {
          colors.push(color.given ? `#${[color.red, color.green, color.blue].map((part) => part.toString(16).padStart(2, '0')).join('')}` : '');
          color = { red: 0, green: 0, blue: 0, given: false };
        }
      } else if (group.destination !== 'skip') text(byte);
      continue;
    }
    const next = bytes[at] ?? 0;
    const isLetter = (code: number): boolean => (code >= 0x61 && code <= 0x7a) || (code >= 0x41 && code <= 0x5a);
    if (!isLetter(next)) {
      at += 1;
      if (next === 0x27) {
        const high = hexOf(bytes[at]);
        const low = hexOf(bytes[at + 1]);
        at += 2;
        if (high >= 0 && low >= 0 && group.destination !== 'skip') text(high * 16 + low);
      } else if (next === 0x2a) starred = true;
      else if (next === BACKSLASH || next === OPEN || next === CLOSE) text(next);
      else if (next === 0x7e) sign('\u00a0');
      else if (next === 0x5f) sign('\u2011');
      // A place a word may break at: only what it stands for matters.
      else if (next === 0x2d) sign('');
      else if (next === 0x0a || next === 0x0d) { if (group.destination === 'body') endParagraph(); }
      continue;
    }
    let end = at;
    while (isLetter(bytes[end] ?? 0)) end += 1;
    const name = String.fromCharCode(...bytes.subarray(at, Math.min(end, at + 32)));
    at = end;
    const negative = bytes[at] === 0x2d;
    let digits = negative ? at + 1 : at;
    let value: number | null = null;
    while ((bytes[digits] ?? 0) >= 0x30 && (bytes[digits] ?? 0) <= 0x39) {
      value = Math.min(2_147_483_647, (value ?? 0) * 10 + (bytes[digits] ?? 0) - 0x30);
      digits += 1;
    }
    if (value !== null) {
      at = digits;
      if (negative) value = -value;
    }
    if (bytes[at] === 0x20) at += 1;
    if (name === 'bin') {
      const data = bytes.subarray(at, at + Math.max(0, value ?? 0));
      at += data.length;
      if (group.destination === 'picture') for (const each of data) pictureByte(each);
    } else if (name === 'u') {
      flush();
      if (group.destination !== 'skip') {
        const code = ((value ?? 0) + 65_536) % 65_536;
        // Symbol fonts keep their signs at U+F000 on.
        if (code >= 0xf000 && code <= 0xf0ff) show((/wingdings/i.test(fontOf()?.name ?? '') ? WINGDINGS : SYMBOLS).get(code - 0xf000) ?? '▪');
        else show(String.fromCharCode(code));
      }
      toSkip = group.fallback;
    } else {
      // What changes how text looks or where it goes comes after the text before it.
      flush();
      word(name, value, starred);
    }
    starred = false;
  }
  flush();
  // What a file cut short left open.
  while (stack.length > 0) close();
  if (hasText() || cell) { endRun(); paragraph.inTable = false; runs = cell + runs; cell = ''; endParagraph(); }
  if (cells.length > 0) endRow();
  endTable();
  body += anchors;
  if (notes.length > 0) body += `<hr class="notes">${notes.map((html, i) => `<div class="note"><sup>${String(i + 1)}</sup>${html}</div>`).join('')}`;
  const pixels = Object.fromEntries(Object.entries(page).map(([side, twips]) => [side, Math.round(twips * TWIP)])) as unknown as RtfDocument['page'];
  return { html: body, pictures, page: pixels };
}
