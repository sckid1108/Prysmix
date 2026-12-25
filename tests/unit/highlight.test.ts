import { describe, expect, it } from 'vitest';
import { highlight, HIGHLIGHT_LIMIT, HIGHLIGHT_LINE_LIMIT, languageFor, parseHighlighted, PRETTY_JSON_DEPTH, PRETTY_JSON_LIMIT, prettyJson, type Run } from '../../src/frontend/documents/highlight';
import { FORMATS } from '../../src/shared/formats';

/** The text of runs, put back together. */
const textOf = (runs: readonly Run[]): string => runs.map((run) => run.text).join('');

/** The classes of the run whose text is exactly `text`. */
const classesOf = (runs: readonly Run[], text: string): string | undefined => runs.find((run) => run.text === text)?.classes;

describe('the languages', () => {
  const EXTENSIONS = FORMATS.filter((f) => f.kind === 'data' || f.kind === 'code').flatMap((f) => f.extensions);

  it('cover every data and code extension, and .ts', () => {
    for (const ext of [...EXTENSIONS, 'ts']) expect(languageFor(ext), ext).not.toBeNull();
  });

  it('give plain text, and any other extension, no language', () => {
    for (const ext of ['txt', 'log', 'cir', 'sp', 'ld', 'srt', 'vtt', 'png', '']) expect(languageFor(ext), ext).toBeNull();
  });

  it('read Verilog and SystemVerilog as Verilog, and .vhd and .vhdl as VHDL', () => {
    expect(['v', 'vh', 'sv', 'svh'].map(languageFor)).toEqual(['verilog', 'verilog', 'verilog', 'verilog']);
    expect([languageFor('vhd'), languageFor('vhdl')]).toEqual(['vhdl', 'vhdl']);
  });
});

describe('parseHighlighted', () => {
  it('turns spans into runs and decodes the five entities highlight.js writes', () => {
    const runs = parseHighlighted('a <span class="hljs-string">&quot;x&quot; &amp; &lt;b&gt; &#x27;y&#x27;</span> z');
    expect(runs).toEqual([
      { text: 'a ', classes: '' },
      { text: '"x" & <b> \'y\'', classes: 'hljs-string' },
      { text: ' z', classes: '' },
    ]);
  });

  it('gives nested text every class on the way down, and merges neighbours that carry the same', () => {
    const runs = parseHighlighted('<span class="hljs-meta">#<span class="hljs-keyword">include</span></span><span class="hljs-meta"> x</span>');
    expect(runs).toEqual([
      { text: '#', classes: 'hljs-meta' },
      { text: 'include', classes: 'hljs-meta hljs-keyword' },
      { text: ' x', classes: 'hljs-meta' },
    ]);
  });

  it('keeps only class names of word characters and dashes', () => {
    const [run] = parseHighlighted('<span class="hljs-title function_ &quot;onload=x">f</span>');
    expect(run).toEqual({ text: 'f', classes: 'hljs-title function_' });
  });

  it('reads any other markup as text, so none is ever understood', () => {
    expect(parseHighlighted('<img src=x onerror=alert(1)><script>x</script>')).toEqual([
      { text: '<img src=x onerror=alert(1)><script>x</script>', classes: '' },
    ]);
  });
});

describe('highlight', () => {
  it('colours Verilog: keywords and a comment, and the source comes back whole', () => {
    const source = '// Enable inspection.\nmodule gate (input wire a);\nassign y = a;\nendmodule\n';
    const runs = highlight(source, 'v') ?? [];
    expect(textOf(runs)).toBe(source);
    expect(classesOf(runs, '// Enable inspection.')).toContain('hljs-comment');
    expect(classesOf(runs, 'module')).toContain('hljs-keyword');
    expect(classesOf(runs, 'endmodule')).toContain('hljs-keyword');
  });

  it('colours VHDL, TypeScript, Python and JSON', () => {
    expect(classesOf(highlight('-- c\nentity e is\nend entity;\n', 'vhd') ?? [], 'entity')).toContain('hljs-keyword');
    expect(classesOf(highlight('export const answer: number = 42;\n', 'ts') ?? [], 'const')).toContain('hljs-keyword');
    expect(classesOf(highlight('def f():\n    return 1\n', 'py') ?? [], 'def')).toContain('hljs-keyword');
    const json = highlight('{\n  "part": "Cover",\n  "n": 3\n}\n', 'json') ?? [];
    expect(classesOf(json, '"part"')).toContain('hljs-attr');
    expect(classesOf(json, '"Cover"')).toContain('hljs-string');
  });

  it('colours Tcl constraints, assembly, a patch and LaTeX', () => {
    const has = (source: string, extension: string, classes: string, text: string): void => {
      expect(highlight(source, extension)).toContainEqual(expect.objectContaining({ classes: expect.stringContaining(classes) as string, text }));
    };
    has('set period 10.0\n', 'xdc', 'hljs-keyword', 'set');
    has('mov eax, 1 ; one\n', 'asm', 'hljs-comment', '; one');
    has('  bx lr @ return\n', 's', 'hljs-comment', '@ return');
    has('--- a\n+++ b\n@@ -1 +1 @@\n-old\n+new\n', 'patch', 'hljs-addition', '+new');
    has('\\section{Gain}\n', 'tex', 'hljs-keyword', '\\section');
  });

  it('shows plain text without runs', () => {
    expect(highlight('just words\n', 'txt')).toBeNull();
  });

  it('shows a text over the length limit without runs, and one at the limit with them', () => {
    const lines = (length: number): string => 'let a = 1;\n'.repeat(Math.ceil(length / 11)).slice(0, length);
    expect(highlight(lines(HIGHLIGHT_LIMIT + 1), 'js')).toBeNull();
    expect(highlight(lines(HIGHLIGHT_LIMIT), 'js')).not.toBeNull();
  });

  it('shows a text with a line over the line limit without runs, which spares highlight.js its slow case', () => {
    expect(highlight(`let a = 1;\n${'a'.repeat(HIGHLIGHT_LINE_LIMIT + 1)}\nlet b = 2;\n`, 'js')).toBeNull();
    expect(highlight('a'.repeat(HIGHLIGHT_LINE_LIMIT + 1), 'js')).toBeNull();
    expect(highlight(`let a = 1;\r\n${'a'.repeat(HIGHLIGHT_LINE_LIMIT - 1)}\r\n`, 'js')).not.toBeNull();
  });

  it('keeps markup in the source as text, never as spans', () => {
    const source = 'const html = "<script>alert(1)</script><span class=\\"x\\">";\n';
    const runs = highlight(source, 'js') ?? [];
    expect(textOf(runs)).toBe(source);
    expect(runs.every((run) => /^[\w -]*$/.test(run.classes))).toBe(true);
  });
});

describe('prettyJson', () => {
  it('leaves a small file nested past the depth limit as it is, rather than laying it out to millions of characters', () => {
    const deep = `${'['.repeat(1000)}1${']'.repeat(1000)}`;
    expect(deep.length).toBe(2001);
    expect(prettyJson(deep)).toBeNull();
    const ok = `${'['.repeat(PRETTY_JSON_DEPTH)}1${']'.repeat(PRETTY_JSON_DEPTH)}`;
    expect(prettyJson(ok)?.split('\n')).toHaveLength(2 * PRETTY_JSON_DEPTH + 1);
  });

  it(`leaves a file whose layout would pass ${String(PRETTY_JSON_LIMIT)} characters as it is`, () => {
    // Shallow but wide: every element of each of the 60 nested arrays gets a deep indent.
    const depth = 60;
    const inner = Array.from({ length: Math.ceil(HIGHLIGHT_LIMIT / 4) }, () => '1').join(',');
    const wide = `${'['.repeat(depth)}${inner}${']'.repeat(depth)}`;
    expect(wide.length).toBeLessThanOrEqual(HIGHLIGHT_LIMIT);
    expect(prettyJson(wide)).toBeNull();
  });

  it('lays out nested objects and arrays with two-space indents', () => {
    expect(prettyJson('{"a":1,"b":{"c":[1,2,{"d":null}],"e":"x, y: z"}}')).toBe(
      '{\n  "a": 1,\n  "b": {\n    "c": [\n      1,\n      2,\n      {\n        "d": null\n      }\n    ],\n    "e": "x, y: z"\n  }\n}'
    );
  });

  it('lays out text that is already spread out the same way', () => {
    expect(prettyJson('{\n\t"a" : [ 1 , 2 ]\r\n}')).toBe('{\n  "a": [\n    1,\n    2\n  ]\n}');
  });

  it('keeps empty objects and arrays on one line, and quotes and escapes inside strings as they are', () => {
    expect(prettyJson('{"a":{},"b":[ ],"c":"q\\"{[,:]}\\\\"}')).toBe('{\n  "a": {},\n  "b": [],\n  "c": "q\\"{[,:]}\\\\"\n}');
  });

  it('keeps numbers as written and keys in their order', () => {
    const pretty = prettyJson('{"b":12345678901234567890,"2":1.50,"1":1e3}');
    expect(pretty).toBe('{\n  "b": 12345678901234567890,\n  "2": 1.50,\n  "1": 1e3\n}');
  });

  it('lays out one long line, and leaves a text over the length limit as it is', () => {
    const one = `[${Array.from({ length: 2000 }, (_, i) => String(i)).join(',')}]`;
    expect(one.length).toBeGreaterThan(HIGHLIGHT_LINE_LIMIT);
    expect(prettyJson(one)?.split('\n')).toHaveLength(2002);
    expect(prettyJson(`"${'a'.repeat(HIGHLIGHT_LIMIT)}"`)).toBeNull();
  });

  it('lays out a lone value', () => {
    expect(prettyJson(' "text" ')).toBe('"text"');
    expect(prettyJson('[]')).toBe('[]');
  });

  it('gives null for text that is not valid JSON', () => {
    for (const text of ['{"a":1,}', "{'a':1}", '', 'not json', '{"a":1} x']) expect(prettyJson(text), text).toBeNull();
  });
});
