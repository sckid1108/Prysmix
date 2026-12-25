/**
 * Syntax highlighting for the text and code viewer (spec/requirements/documents, "Text and code"),
 * and the layout of JSON. highlight.js is the core with only the languages below registered, so
 * the build holds no others. The result is plain data (runs of text), never HTML, so the viewer
 * builds its DOM from text nodes and spans and no markup is ever parsed.
 */
import hljs from 'highlight.js/lib/core';
import armasm from 'highlight.js/lib/languages/armasm';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import dos from 'highlight.js/lib/languages/dos';
import go from 'highlight.js/lib/languages/go';
import ini from 'highlight.js/lib/languages/ini';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import kotlin from 'highlight.js/lib/languages/kotlin';
import latex from 'highlight.js/lib/languages/latex';
import lua from 'highlight.js/lib/languages/lua';
import php from 'highlight.js/lib/languages/php';
import powershell from 'highlight.js/lib/languages/powershell';
import python from 'highlight.js/lib/languages/python';
import ruby from 'highlight.js/lib/languages/ruby';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import tcl from 'highlight.js/lib/languages/tcl';
import typescript from 'highlight.js/lib/languages/typescript';
import verilog from 'highlight.js/lib/languages/verilog';
import vhdl from 'highlight.js/lib/languages/vhdl';
import x86asm from 'highlight.js/lib/languages/x86asm';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

const LANGUAGES = {
  armasm, bash, c, cpp, csharp, css, diff, dos, go, ini, java, javascript, json, kotlin, latex, lua, php, powershell,
  python, ruby, rust, sql, swift, tcl, typescript, verilog, vhdl, x86asm, xml, yaml,
};
for (const [name, definition] of Object.entries(LANGUAGES)) hljs.registerLanguage(name, definition);

/** The highlight.js language for each extension of the data and code kinds (formats.ts). The text kind has none. */
const LANGUAGE_BY_EXTENSION: Readonly<Record<string, keyof typeof LANGUAGES>> = {
  json: 'json', xml: 'xml', yaml: 'yaml', yml: 'yaml',
  // highlight.js's ini reads TOML's tables, keys and values too.
  ini: 'ini', toml: 'ini',
  js: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript', py: 'python',
  c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', hpp: 'cpp', cs: 'csharp', java: 'java', kt: 'kotlin',
  swift: 'swift', go: 'go', rs: 'rust', rb: 'ruby', php: 'php', lua: 'lua',
  sh: 'bash', ps1: 'powershell', bat: 'dos', css: 'css', sql: 'sql',
  v: 'verilog', vh: 'verilog', sv: 'verilog', svh: 'verilog', vhd: 'vhdl', vhdl: 'vhdl',
  // Vivado's .xdc and the .sdc timing constraints are Tcl. A bare .s is mostly GNU assembler for ARM, .asm for x86.
  tcl: 'tcl', xdc: 'tcl', sdc: 'tcl', s: 'armasm', asm: 'x86asm',
  diff: 'diff', patch: 'diff', tex: 'latex',
};

/** The language `extension` (lower case, no dot) is highlighted as, or null for plain text. */
export function languageFor(extension: string): string | null {
  return LANGUAGE_BY_EXTENSION[extension] ?? null;
}

/**
 * Text longer than this (in characters) is shown plain: highlighting and laying out JSON run on
 * the main thread, and a very long file would stall the window while it did. (highlight.js
 * takes about 2 ms per thousand characters of code.)
 */
export const HIGHLIGHT_LIMIT = 200_000;

/**
 * Text with a line longer than this is shown plain too. highlight.js slows down quadratically
 * on one long token (50,000 letters in a row take it 12 s), and a line this long is minified
 * code or a data blob, which highlighting wouldn't make easier to read.
 */
export const HIGHLIGHT_LINE_LIMIT = 5_000;

/** Whether `source` is short enough, in whole and by line, to be worked on without a stall. */
function isWorkable(source: string): boolean {
  if (source.length > HIGHLIGHT_LIMIT) return false;
  let lineStart = 0;
  for (let at = source.indexOf('\n'); ; at = source.indexOf('\n', lineStart)) {
    const lineEnd = at < 0 ? source.length : at;
    if (lineEnd - lineStart > HIGHLIGHT_LINE_LIMIT) return false;
    if (at < 0) return true;
    lineStart = at + 1;
  }
}

/** A stretch of text and the highlight.js classes it carries, space-separated; '' for plain text. */
export interface Run {
  text: string;
  classes: string;
}

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', '#x27': "'" };

/** highlight.js's output is escaped text in `<span class="...">` elements, and nothing else. */
const TOKEN = /<span class="([^"]*)">|<\/span>/y;

/**
 * Reads highlight.js's HTML into runs. Nested spans give their text every class on the way down.
 * Only a span's class names made of letters, digits, `_` and `-` are kept, and no other tag is
 * understood: a `<` that starts neither a span nor its end is text.
 */
export function parseHighlighted(html: string): Run[] {
  const runs: Run[] = [];
  const stack: string[] = [];
  const add = (text: string): void => {
    if (!text) return;
    const classes = stack.filter(Boolean).join(' ');
    const last = runs[runs.length - 1];
    if (last?.classes === classes) last.text += text;
    else runs.push({ text, classes });
  };
  let at = 0;
  while (at < html.length) {
    TOKEN.lastIndex = at;
    const tag = TOKEN.exec(html);
    if (tag) {
      if (tag[1] === undefined) stack.pop();
      else stack.push(tag[1].split(' ').filter((name) => /^[\w-]+$/.test(name)).join(' '));
      at = TOKEN.lastIndex;
      continue;
    }
    // Text up to the next tag (or the `<` that wasn't one).
    const next = html.indexOf('<', at + 1);
    const end = next < 0 ? html.length : next;
    add(html.slice(at, end).replace(/&(amp|lt|gt|quot|#x27);/g, (_, name: string) => ENTITIES[name] ?? ''));
    at = end;
  }
  return runs;
}

/**
 * `source` as highlighted runs for the file's extension, or null where it is shown plain: a
 * type with no language, or a text over the limits.
 */
export function highlight(source: string, extension: string): Run[] | null {
  const language = languageFor(extension);
  if (language === null || !isWorkable(source)) return null;
  return parseHighlighted(hljs.highlight(source, { language, ignoreIllegals: true }).value);
}

/** The deepest nesting prettyJson lays out: past it, the file is shown as it is. */
export const PRETTY_JSON_DEPTH = 64;
/**
 * The most characters prettyJson makes: its indents grow with the nesting, so a small file
 * can lay out to many times its size. Past this, the file is shown as it is.
 */
export const PRETTY_JSON_LIMIT = 4 * HIGHLIGHT_LIMIT;

/**
 * JSON laid out with two-space indents, or null if `text` isn't valid JSON, or is over the
 * limit for the whole, nests deeper than PRETTY_JSON_DEPTH or would lay out past
 * PRETTY_JSON_LIMIT (it is then left as it is). The text is re-spaced, not re-written:
 * numbers, strings and the order of keys stay as they are in the file (JSON.stringify would
 * round a long number and reorder numeric keys).
 */
export function prettyJson(text: string): string | null {
  // The limit on a line is what a one-line (minified) file would break, but laying it out is what
  // fixes that, so only the whole is limited.
  if (text.length > HIGHLIGHT_LIMIT) return null;
  try {
    JSON.parse(text);
  } catch {
    return null;
  }
  const parts: string[] = [];
  let size = 0;
  /** Adds `piece`, or says false once the output would pass the limit. */
  const put = (piece: string): boolean => {
    size += piece.length;
    parts.push(piece);
    return size <= PRETTY_JSON_LIMIT;
  };
  const indent = (depth: number): string => '  '.repeat(depth);
  let depth = 0;
  let inString = false;
  let start = 0; // Where the run of string or literal characters being copied began.
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') {
        inString = false;
        if (!put(text.slice(start, i + 1))) return null;
      }
      continue;
    }
    let piece: string | null = null;
    if (ch === '"') {
      inString = true;
      start = i;
    } else if (ch === '{' || ch === '[') {
      // An empty object or array stays on one line.
      let j = i + 1;
      while (/\s/.test(text.charAt(j))) j++;
      const close = ch === '{' ? '}' : ']';
      if (text.charAt(j) === close) {
        piece = ch + close;
        i = j;
      } else {
        if (++depth > PRETTY_JSON_DEPTH) return null;
        piece = `${ch}\n${indent(depth)}`;
      }
    } else if (ch === '}' || ch === ']') {
      depth--;
      piece = `\n${indent(depth)}${ch}`;
    } else if (ch === ',') {
      piece = `,\n${indent(depth)}`;
    } else if (ch === ':') {
      piece = ': ';
    } else if (!/\s/.test(ch)) {
      piece = ch;
    }
    if (piece !== null && !put(piece)) return null;
  }
  return parts.join('');
}
