// @vitest-environment jsdom
import { describe, expect, it, type Mock, vi } from 'vitest';
import { followLink } from '../../src/frontend/documents/bind';
import { cleanPage } from '../../src/frontend/documents/clean';
import { cssBudget, FRAME_PAGE, FRAME_POLICY, localizeCss, localStyles, MAX_CSS_IMPORTS, MAX_LINKED_SHEETS, MAX_SHEET_CSS, readHtml, type StyleLoader } from '../../src/frontend/documents/html';

const open = vi.hoisted(() => vi.fn());
vi.mock('../../src/shared/bridge', () => ({ tiny: () => ({ app: { shell: { open } } }) }));

const tagsIn = (root: ParentNode): string[] => [...root.querySelectorAll('*')].map((el) => el.tagName.toLowerCase());

/** A loader with these pictures (by the reference it is asked for, as in-memory URLs) and style sheets (by reference, as text). */
function loaderOf(pictures: Record<string, string> = {}, sheets: Record<string, string> = {}): {
  load: Mock<(ref: string, fonts?: boolean) => Promise<string | null>>;
  loadStylesheet: Mock<(ref: string) => Promise<string | null>>;
} & StyleLoader {
  return {
    load: vi.fn((ref: string) => Promise.resolve(pictures[ref] ?? null)),
    loadStylesheet: vi.fn((ref: string) => Promise.resolve(sheets[ref] ?? null)),
  };
}

describe('cleanPage', () => {
  it('keeps the whole page, with its styles, and drops what runs or fetches', () => {
    const root = cleanPage([
      '<!doctype html><html lang="fr" class="page"><head><title>T</title><meta http-equiv="refresh" content="0;url=https://example.invalid/"><base href="https://example.invalid/">',
      '<script>window.__pwned = 1</script><link rel="stylesheet" href="a.css"><style>p { color: red }</style></head>',
      '<body class="wide" style="margin: 0" onload="window.__pwned = 1"><h1 onclick="window.__pwned = 1" style="color: blue">Bench</h1>',
      '<iframe src="https://example.invalid/"></iframe><form action="https://example.invalid/"><input></form><img src="a.png" srcset="b.png 2x" alt="A">',
      '<video src="v.mp4" poster="p.png"></video><audio src="a.mp3"></audio><a href="https://example.com/" target="_blank" ping="https://example.invalid/">link</a></body></html>',
    ].join(''));
    expect(root.localName).toBe('html');
    expect(root.getAttribute('lang')).toBe('fr');
    expect(root.getAttribute('class')).toBe('page');
    const body = root.querySelector('body');
    expect(body?.getAttribute('class')).toBe('wide');
    expect(body?.getAttribute('style')).toBe('margin: 0');
    expect(root.querySelector('h1')?.getAttribute('style')).toBe('color: blue');
    // Styles stay; scripts, frames, forms, a base and a meta refresh do not, and neither does any handler or srcset.
    expect(root.querySelector('style')?.textContent).toBe('p { color: red }');
    expect(root.querySelector('link')?.getAttribute('href')).toBe('a.css');
    expect(root.querySelectorAll('script, iframe, form, input, base, meta, video, audio')).toHaveLength(0);
    expect([root, ...root.querySelectorAll('*')].flatMap((el) => el.getAttributeNames()).filter((name) => name.startsWith('on') || ['srcset', 'poster', 'target', 'ping'].includes(name))).toEqual([]);
    expect(root.querySelector('a')?.getAttribute('href')).toBe('https://example.com/');
  });

  it('belongs to an inert document', () => {
    expect(cleanPage('<img src="https://example.invalid/x.png">').ownerDocument).not.toBe(document);
  });
});

describe('readHtml', () => {
  it('keeps the page and takes its styles out, in the order they are written, from the head and the body', () => {
    const { root, styles } = readHtml([
      '<html><head><link rel="stylesheet" href="one.css"><style>h1 { color: red }</style>',
      '<link rel="Preload STYLESHEET" href="two.css"></head>',
      '<body><p>Text</p><style>p { margin: 0 }</style><link rel="stylesheet" href="three.css"></body></html>',
    ].join(''));
    expect(styles).toEqual([
      { kind: 'sheet', href: 'one.css' },
      { kind: 'css', css: 'h1 { color: red }' },
      { kind: 'sheet', href: 'two.css' },
      { kind: 'css', css: 'p { margin: 0 }' },
      { kind: 'sheet', href: 'three.css' },
    ]);
    // They are taken out of the page, so they are not shown twice, or raw.
    expect(tagsIn(root)).toEqual(['head', 'body', 'p']);
  });

  it('does not take a link that is not a style sheet, or has no address, for one, and drops it', () => {
    const { root, styles } = readHtml('<link rel="icon" href="a.ico"><link rel="stylesheet"><link href="b.css"><link rel="alternate stylesheet-not" href="c.css"><p>Text</p>');
    expect(styles).toEqual([]);
    expect(root.querySelector('link')).toBeNull();
  });

  it('never lists a script as style, and gives an empty page nothing', () => {
    expect(readHtml('<script>alert(1)</script>').styles).toEqual([]);
    const empty = readHtml('');
    expect(empty.styles).toEqual([]);
    expect(empty.root.querySelector('body')?.childNodes).toHaveLength(0);
  });

  it('reads no style from markup the cleaning drops: it is read from what is left', () => {
    const { styles } = readHtml('<svg><style>svg { fill: red }</style></svg><iframe srcdoc="&lt;style&gt;p{color:red}&lt;/style&gt;"></iframe><p>Text</p>');
    expect(styles).toEqual([]);
  });
});

describe('localizeCss', () => {
  it('gives each url() the in-memory URL of its picture or font, quoted or not, and an empty one where it is skipped', async () => {
    const loader = loaderOf({ 'a.png': 'blob:x/1', 'b c.png': 'blob:x/2', 'd.png': 'blob:x/3', 'e.woff2': 'blob:x/4' });
    const css = await localizeCss(
      'a { background: url(a.png) } b { background: URL( "b c.png" ) } c { background: url(\'d.png\') } d { background: url(https://example.invalid/e.png) } e { background: url(missing.png) } @font-face { src: url(e.woff2) format("woff2") }',
      '', loader
    );
    expect(css).toBe('a { background: url("blob:x/1") } b { background: url("blob:x/2") } c { background: url("blob:x/3") } d { background: url("") } e { background: url("") } @font-face { src: url("blob:x/4") format("woff2") }');
    // A style sheet's references may be pictures or fonts: the loader is told to take both.
    expect(loader.load.mock.calls).toEqual([['a.png', true], ['b c.png', true], ['d.png', true], ['https://example.invalid/e.png', true], ['missing.png', true], ['e.woff2', true]]);
  });

  it('reads a url() in a style attribute the same way', async () => {
    expect(await localizeCss('background: url(a.png) no-repeat; color: red', '', loaderOf({ 'a.png': 'blob:x/1' }))).toBe('background: url("blob:x/1") no-repeat; color: red');
  });

  it('replaces an @import of a sheet in the folder with that sheet\'s CSS, made local from its own folder', async () => {
    const loader = loaderOf({ 'css/a.png': 'blob:x/1' }, { 'css/base.css': 'p { background: url(a.png) }' });
    const css = await localizeCss('@import url(css/base.css);\n@import "css/base.css";@import \'css/base.css\';\nh1 { color: red }', '', loader);
    expect(css).toBe('p { background: url("blob:x/1") }\np { background: url("blob:x/1") }p { background: url("blob:x/1") }\nh1 { color: red }');
    expect(loader.load).toHaveBeenCalledWith('css/a.png', true);
  });

  it('puts an import that names media inside @media, and drops one with layers or conditions', async () => {
    const loader = loaderOf({}, { 'print.css': 'p { color: black }' });
    expect(await localizeCss('@import url(print.css) print and (min-width: 600px);', '', loader)).toBe('@media print and (min-width: 600px) {\np { color: black }\n}');
    expect(await localizeCss('@import "print.css" layer(base); @import "print.css" supports(display: grid);', '', loader)).toBe(' ');
    expect(loader.loadStylesheet).toHaveBeenCalledTimes(1);
  });

  it('drops an @import of the web, outside the folder or missing, and one it cannot read, loading nothing for the web', async () => {
    const loader = loaderOf({}, {});
    const css = await localizeCss('@import url(https://example.invalid/a.css);\n@import "//example.invalid/b.css";\n@import "../up.css";\n@import url(gone.css);\n@import url(;\nh1 { color: red }', '', loader);
    expect(css.trim().endsWith('h1 { color: red }')).toBe(true);
    expect(css).not.toMatch(/import|example\.invalid|up\.css|gone\.css/);
  });

  it('drops an import of a sheet already importing it, so a loop expands once', async () => {
    const loader = loaderOf({}, { 'loop.css': '@import "./loop.css"; p { color: red }', 'a.css': '@import "B.css"; a {}', 'B.css': '@import "a.css"; b {}' });
    expect((await localizeCss('@import "loop.css";', '', loader)).match(/p \{ color: red \}/g)).toHaveLength(1);
    const css = await localizeCss('@import "a.css";', '', loader);
    expect(css.match(/a \{\}/g)).toHaveLength(1);
    expect(css.match(/b \{\}/g)).toHaveLength(1);
  });

  it('expands a sheet imported in separate branches each time', async () => {
    const loader = loaderOf({}, { 'x.css': '@import "base.css"; x {}', 'y.css': '@import "base.css"; y {}', 'base.css': 'base {}' });
    const css = await localizeCss('@import "x.css"; @import "y.css";', '', loader);
    expect(css.match(/base \{\}/g)).toHaveLength(2);
  });

  it(`stops expanding imports past ${String(MAX_CSS_IMPORTS)} for the page, however small the CSS asking for them`, async () => {
    // Each sheet imports the next twice: 2 + 4 + 8 + 16 imports down to the depth limit.
    const sheets: Record<string, string> = {};
    for (let i = 0; i < 5; i++) sheets[`s${String(i)}.css`] = `@import "s${String(i + 1)}.css"; @import "s${String(i + 1)}.css"; p${String(i)} {}`;
    const loader = loaderOf({}, sheets);
    const budget = cssBudget();
    // 30 imports each: three style sheets of one page pass the budget together.
    for (let i = 0; i < 3; i++) await localizeCss('@import "s0.css"; @import "s0.css";', '', loader, budget);
    expect(budget.imports).toBe(MAX_CSS_IMPORTS);
    expect(vi.mocked(loader.loadStylesheet).mock.calls.length).toBeLessThanOrEqual(MAX_CSS_IMPORTS);
  });

  it('reads a reference from the folder of the sheet it is in, but passes one with a scheme or a slash on as it is', async () => {
    const loader = loaderOf();
    await localizeCss('a { background: url(../img/a.png) } b { background: url(/abs.png) } c { background: url(data:image/png;base64,AA==) } d { background: url(http://x.invalid/a.png) }', 'css/theme/', loader);
    expect(loader.load.mock.calls.map(([ref]) => ref)).toEqual(['css/theme/../img/a.png', '/abs.png', 'data:image/png;base64,AA==', 'http://x.invalid/a.png']);
  });

  it('cannot be made to leave url("...") by a URL with a quote, a backslash or a line break in it', async () => {
    const hostile = 'data:image/svg+xml,a"); } body { background: url(https://example.invalid/x) } /*\\"\r\n\f';
    const css = await localizeCss('a { background: url(a.png) }', '', loaderOf({ 'a.png': hostile }));
    expect(css).toBe('a { background: url("data:image/svg+xml,a\\"); } body { background: url(https://example.invalid/x) } /*\\\\\\"\\d \\a \\c ") }');
    // Read back as CSS, it is one string in one url(), so the rule after it is the page's own.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    expect(sheet.cssRules).toHaveLength(1);
    expect((sheet.cssRules[0] as CSSStyleRule).style.getPropertyValue('background')).toContain('example.invalid');
  });

  it('leaves text that looks like where an import goes alone, and puts an import only where it was written', async () => {
    const loader = loaderOf({}, { 'a.css': 'p { color: red }' });
    const css = await localizeCss('b::after { content: "/*import-0*/ /*import-1*/" } @import "a.css"; i { content: \'/*import-0*/\' }', '', loader);
    expect(css).toBe('b::after { content: "/*import-0*/ /*import-1*/" } p { color: red } i { content: \'/*import-0*/\' }');
  });

  it('does not read an @import or a url() that is commented out, and keeps what follows the comment', async () => {
    const loader = loaderOf({ 'a.png': 'blob:x/1' }, { 'a.css': 'p { color: red }' });
    const css = await localizeCss('/* @import "a.css"; */ h1 { color: blue } /* url(a.png) */ b { background: url(a.png) } /* never closed @import "a.css";', '', loader);
    expect(css).toBe('  h1 { color: blue }   b { background: url("blob:x/1") }  ');
    expect(loader.loadStylesheet).not.toHaveBeenCalled();
    expect(loader.load).toHaveBeenCalledTimes(1);
  });

  it('is not broken by a sheet with */ in it, or a comment mark in a string', async () => {
    const loader = loaderOf({ 'a.png': 'blob:x/1' }, { 'a.css': '/* x */ p { color: red }' });
    const css = await localizeCss('/* @import "a.css"; */ @import "a.css"; i::after { content: "*/ /* x" } u { background: url(a.png) }', '', loader);
    expect(css).toBe('    p { color: red } i::after { content: "*/ /* x" } u { background: url("blob:x/1") }');
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    expect(sheet.cssRules).toHaveLength(3);
  });

  it('reads a string that goes over a CRLF line, and one a bare CR or FF ends, so a commented-out @import after it is still not read', async () => {
    const loader = loaderOf({}, { 'a.css': 'p { color: red }' });
    const comment = '/* @import "a.css"; */';
    // An escaped CRLF goes on inside the string; an unclosed string ends at CR, LF or FF.
    for (const head of ['a { content: "x\\\r\ny"; } ', 'a { content: "x\r } ', 'a { content: "x\f } ', "a { content: 'x\\\r\ny'; } ", "a { content: 'x\r } "]) {
      const css = await localizeCss(`${head}${comment}`, '', loader);
      expect(css, JSON.stringify(head)).toBe(`${head} `);
    }
    expect(loader.loadStylesheet).not.toHaveBeenCalled();
  });

  it('leaves CSS with no reference as it was', async () => {
    expect(await localizeCss('h1 { color: red; background: none }', '', loaderOf())).toBe('h1 { color: red; background: none }');
  });
});

describe('localStyles', () => {
  it('gives the CSS in the order it is written, a sheet as its file\'s text, and leaves out a sheet that is skipped', async () => {
    const loader = loaderOf({ 'css/a.png': 'blob:x/1' }, { 'one.css': 'h1 { color: red }', 'css/two.css': 'p { background: url(a.png) }' });
    const page = readHtml('<p>x</p>');
    page.styles.push(
      { kind: 'sheet', href: 'one.css' },
      { kind: 'css', css: 'h2 { background: url(b.png) }' },
      { kind: 'sheet', href: 'https://example.invalid/web.css' },
      { kind: 'sheet', href: 'css/two.css' },
    );
    expect(await localStyles(page, loader)).toEqual(['h1 { color: red }', 'h2 { background: url("") }', 'p { background: url("blob:x/1") }']);
    expect(loader.loadStylesheet.mock.calls.map(([ref]) => ref)).toEqual(['one.css', 'https://example.invalid/web.css', 'css/two.css']);
  });

  it('makes the url() in every style attribute local, the page\'s own <html> and <body> included, and leaves other attributes alone', async () => {
    const { root, styles } = readHtml(
      '<html style="background: url(a.png)"><body style="background: url(https://example.invalid/b.png)"><p style="background-image: url(a.png); color: red" class="x">T</p><p>U</p></body></html>'
    );
    expect(await localStyles({ root, styles }, loaderOf({ 'a.png': 'blob:x/1' }))).toEqual([]);
    expect(root.getAttribute('style')).toBe('background: url("blob:x/1")');
    expect(root.querySelector('body')?.getAttribute('style')).toBe('background: url("")');
    const [first, second] = root.querySelectorAll('p');
    expect(first?.getAttribute('style')).toBe('background-image: url("blob:x/1"); color: red');
    expect(first?.getAttribute('class')).toBe('x');
    expect(second?.hasAttribute('style')).toBe(false);
  });

  const links = (hrefs: readonly string[]) => readHtml(`${hrefs.map((href) => `<link rel="stylesheet" href="${href}">`).join('')}<p>x</p>`);
  const total = (styles: readonly string[]): number => styles.reduce((sum, css) => sum + css.length, 0);

  it('stops adding a sheet linked over and over once the page has its fill, and works on no more than it adds', async () => {
    const sheet = `h1 { background: url(a.png) }${' '.repeat(65_507)}`;
    const loader = loaderOf({ 'a.png': 'blob:x/1' }, { 'a.css': sheet });
    const styles = await localStyles(links(Array.from({ length: 200 }, () => 'a.css')), loader);
    expect(total(styles)).toBeLessThanOrEqual(MAX_SHEET_CSS);
    expect(total(styles)).toBeGreaterThan(MAX_SHEET_CSS - 2 * sheet.length);
    // A sheet that isn't added has none of its pictures looked for either.
    expect(loader.load.mock.calls.length).toBeLessThanOrEqual(styles.length + 1);
  });

  it('takes no more links than the limit, however small the sheet', async () => {
    const loader = loaderOf({}, { 'a.css': 'p{}' });
    expect(await localStyles(links(Array.from({ length: MAX_LINKED_SHEETS + 50 }, () => 'a.css')), loader)).toHaveLength(MAX_LINKED_SHEETS);
    expect(loader.loadStylesheet).toHaveBeenCalledTimes(MAX_LINKED_SHEETS);
  });

  it('counts imports, linked sheets and the addresses put into them together', async () => {
    const big = `a {}${' '.repeat(1_000_000)}`;
    const loader = loaderOf({ 'p.png': `blob:${'x'.repeat(50)}` }, {
      'x.css': '@import "big.css"; @import "big.css"; x {}', 'big.css': big, 'urls.css': 'b { background: url(p.png) }'.repeat(200_000),
    });
    const styles = await localStyles(links(['x.css', 'big.css', 'x.css', 'big.css', 'urls.css', 'x.css', 'last.css']), loader);
    expect(total(styles)).toBeLessThanOrEqual(MAX_SHEET_CSS);
  });

  it("keeps an ordinary page's two sheets and its own style in the order they are written, however large its own is", async () => {
    const own = `p { color: red }${' '.repeat(MAX_SHEET_CSS)}`;
    const page = readHtml(`<link rel="stylesheet" href="a.css"><style>${own}</style><link rel="stylesheet" href="b.css"><p>x</p>`);
    expect(await localStyles(page, loaderOf({}, { 'a.css': 'p { color: blue }', 'b.css': 'p { color: green }' }))).toEqual(['p { color: blue }', own, 'p { color: green }']);
  });
});

describe('the frame the preview draws into', () => {
  it('allows no network: nothing but this page, blob: copies and data: pictures and fonts', () => {
    expect(FRAME_POLICY).toBe("default-src 'none'; img-src blob: data:; font-src data: blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'");
    expect(FRAME_POLICY).not.toMatch(/https?:|\*|script-src|connect-src|frame-src|media-src/);
    // These two don't fall back to default-src, so they have to be said.
    expect(FRAME_POLICY).toContain("base-uri 'none'");
    expect(FRAME_POLICY).toContain("form-action 'none'");
  });

  it('sets the policy before anything else the page can load, and holds nothing that runs', () => {
    const page = new DOMParser().parseFromString(FRAME_PAGE, 'text/html');
    const policy = page.querySelector('meta[http-equiv="Content-Security-Policy"]');
    expect(policy?.getAttribute('content')).toBe(FRAME_POLICY);
    expect(page.head.firstElementChild?.localName).toBe('meta');
    expect(page.head.querySelector('meta[charset]')).not.toBeNull();
    expect(policy?.compareDocumentPosition(page.querySelector('style') as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(page.querySelectorAll('script, link, img, iframe')).toHaveLength(0);
    expect(page.body.childNodes).toHaveLength(0);
  });
});

describe('followLink', () => {
  /** A click, or another mouse event, on `target`, as the viewer's region or frame hears it. */
  function press(markup: string, selector: string, type: 'click' | 'auxclick' = 'click'): MouseEvent {
    const holder = document.createElement('div');
    holder.append(new DOMParser().parseFromString(markup, 'text/html').body.firstElementChild as Node);
    const event = new MouseEvent(type, { bubbles: true, cancelable: true });
    holder.addEventListener(type, followLink);
    holder.querySelector(selector)?.dispatchEvent(event);
    return event;
  }

  it('opens a web link in the browser, from a click on the link or on something inside it, and goes nowhere in the page', () => {
    open.mockClear();
    expect(press('<p><a href="https://example.com/a">web</a></p>', 'a').defaultPrevented).toBe(true);
    expect(press('<p><a href="http://example.com/b"><b>bold</b></a></p>', 'b').defaultPrevented).toBe(true);
    expect(open.mock.calls).toEqual([['https://example.com/a'], ['http://example.com/b']]);
  });

  it('does nothing, and goes nowhere, for any other link or a click that is not a click', () => {
    open.mockClear();
    for (const href of ['notes.md', '#top', 'mailto:a@example.com', 'file:///C:/x', 'javascript:alert(1)', 'ftp://example.com/x']) {
      expect(press(`<p><a href="${href}">x</a></p>`, 'a').defaultPrevented, href).toBe(true);
    }
    expect(press('<p><a>none</a></p>', 'a').defaultPrevented).toBe(true);
    // A middle click is a link's other way to open, and is stopped without opening anything.
    expect(press('<p><a href="https://example.com/">web</a></p>', 'a', 'auxclick').defaultPrevented).toBe(true);
    expect(open).not.toHaveBeenCalled();
  });

  it('leaves a click away from any link alone', () => {
    open.mockClear();
    expect(press('<p>text</p>', 'p').defaultPrevented).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });
});
