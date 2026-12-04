// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { cleanHtml } from '../../src/frontend/documents/clean';
import { bindLinks, bindPictures, webLink } from '../../src/frontend/documents/bind';
import { renderMarkdown } from '../../src/frontend/documents/markdown';

/** The fragment's markup, for a test to read. (The app never does this: it inserts the fragment.) */
function markup(fragment: DocumentFragment): string {
  const holder = document.createElement('div');
  // A copy, so the fragment is as it was after: appending moves its children out.
  holder.append(fragment.cloneNode(true));
  return holder.innerHTML;
}

const tagsIn = (fragment: DocumentFragment): string[] => [...fragment.querySelectorAll('*')].map((el) => el.tagName.toLowerCase());

describe('renderMarkdown', () => {
  it('renders headings, lists, tables, code blocks, quotes and pictures', () => {
    const fragment = renderMarkdown([
      '# Inspection notes', '', 'Check the *bearing* cover.', '', '## Surface', '', '- Inspect the rim', '- Wipe the face', '',
      '1. First', '2. Second', '', '| Part | Qty |', '| --- | --- |', '| BC-104 | 4 |', '', '> A quote', '',
      '```py', 'print("hi")', '```', '', '![Cover](cover.png)',
    ].join('\n'));
    expect(fragment.querySelector('h1')?.textContent).toBe('Inspection notes');
    expect(fragment.querySelector('h2')?.textContent).toBe('Surface');
    expect(fragment.querySelector('em')?.textContent).toBe('bearing');
    expect([...fragment.querySelectorAll('ul > li')].map((li) => li.textContent)).toEqual(['Inspect the rim', 'Wipe the face']);
    expect(fragment.querySelectorAll('ol > li')).toHaveLength(2);
    expect([...fragment.querySelectorAll('th')].map((th) => th.textContent)).toEqual(['Part', 'Qty']);
    expect(fragment.querySelector('td')?.textContent).toBe('BC-104');
    expect(fragment.querySelector('blockquote')?.textContent.trim()).toBe('A quote');
    expect(fragment.querySelector('pre > code')?.textContent).toBe('print("hi")\n');
    expect(fragment.querySelector('img')?.getAttribute('src')).toBe('cover.png');
    expect(fragment.querySelector('img')?.getAttribute('alt')).toBe('Cover');
  });

  it('belongs to an inert document, so nothing in it loads until it is added to the page', () => {
    const fragment = renderMarkdown('![x](cover.png)');
    expect(fragment.ownerDocument).not.toBe(document);
  });

  it('keeps the text of a document that is not Markdown at all', () => {
    expect(renderMarkdown('plain words').textContent.trim()).toBe('plain words');
    expect(renderMarkdown('').childNodes).toHaveLength(0);
  });
});

describe('cleaning', () => {
  it('drops scripts and their text', () => {
    const fragment = renderMarkdown('before\n\n<script>window.__pwned = 1</script>\n\nafter');
    expect(tagsIn(fragment)).not.toContain('script');
    expect(markup(fragment)).not.toContain('__pwned');
    expect(fragment.textContent).toContain('before');
    expect(fragment.textContent).toContain('after');
  });

  it('drops event handlers from any element', () => {
    const fragment = renderMarkdown([
      '<img src="a.png" onerror="window.__pwned = 1">',
      '<p onclick="window.__pwned = 1" onmouseover="x()">text</p>',
      '<a href="https://example.com" onfocus="x()">link</a>',
      '<details open ontoggle="x()"><summary>s</summary>d</details>',
    ].join('\n\n'));
    const attributes = [...fragment.querySelectorAll('*')].flatMap((el) => el.getAttributeNames());
    expect(attributes.filter((name) => name.startsWith('on'))).toEqual([]);
    expect(fragment.querySelector('p')?.textContent).toBe('text');
  });

  it('drops javascript: URLs, however they are written, from links and pictures', () => {
    const fragment = renderMarkdown([
      '[a](javascript:alert(1))',
      '<a href="  JaVaScRiPt:alert(1)">b</a>',
      '<a href="java&#x09;script:alert(1)">c</a>',
      '<a href="&#106;avascript:alert(1)">d</a>',
      '<img src="javascript:alert(1)">',
      '<a href="vbscript:x">e</a>',
    ].join('\n\n'));
    const urls = [...fragment.querySelectorAll('[href], [src]')].flatMap((el) => [el.getAttribute('href'), el.getAttribute('src')]);
    expect(urls.filter((url) => url !== null && /script/i.test(url.replace(/[\s&#x0-9a-f;]/gi, '')))).toEqual([]);
    expect(markup(fragment).toLowerCase()).not.toContain('javascript:');
  });

  it('drops frames, objects, embeds and applets, and forms with their controls', () => {
    const fragment = renderMarkdown([
      '<iframe src="https://example.com"></iframe>',
      '<object data="x.swf"></object>',
      '<embed src="x.swf">',
      '<applet code="X"></applet>',
      '<form action="https://example.com" method="post"><input name="a" value="b"><button>Go</button><select><option>1</option></select><textarea>t</textarea></form>',
    ].join('\n\n'));
    for (const tag of ['iframe', 'frame', 'object', 'embed', 'applet', 'form', 'input', 'button', 'select', 'option', 'textarea']) {
      expect(tagsIn(fragment), tag).not.toContain(tag);
    }
  });

  it('drops what fetches from the page without a picture to show: styles, media, links and srcset', () => {
    const fragment = renderMarkdown([
      '<style>body { background: url(https://example.com/x.png) }</style>',
      '<link rel="stylesheet" href="https://example.com/x.css">',
      '<meta http-equiv="refresh" content="0;url=https://example.com">',
      '<p style="background: url(https://example.com/y.png)">styled</p>',
      '<video src="https://example.com/v.mp4" poster="https://example.com/p.png"></video>',
      '<audio src="https://example.com/a.mp3"></audio>',
      '<picture><source srcset="https://example.com/s.png"><img src="a.png" srcset="https://example.com/s.png 2x"></picture>',
      '<svg><image href="https://example.com/i.png"></image><script>x()</script></svg>',
    ].join('\n\n'));
    for (const tag of ['style', 'link', 'meta', 'video', 'audio', 'source', 'picture', 'svg', 'image']) {
      expect(tagsIn(fragment), tag).not.toContain(tag);
    }
    expect(fragment.querySelector('p')?.hasAttribute('style')).toBe(false);
    expect(fragment.querySelector('img')?.hasAttribute('srcset')).toBe(false);
    expect(markup(fragment)).not.toContain('example.com/');
  });

  it('drops target and form attributes from links', () => {
    const fragment = cleanHtml('<a href="https://example.com" target="_blank" formaction="x" ping="https://example.com/p">l</a>');
    expect(fragment.querySelector('a')?.getAttributeNames()).toEqual(['href']);
  });

  it('drops image maps: an <area href> is a link the viewer never handles, and usemap points at one', () => {
    const fragment = renderMarkdown([
      '<img src="ok.svg" usemap="#m"><map name="m"><area shape="rect" coords="0,0,100,100" href="https://example.invalid/"><area shape="rect" coords="0,0,9,9" href="file:///C:/x"></map>',
    ].join('\n\n'));
    expect(tagsIn(fragment)).not.toContain('map');
    expect(tagsIn(fragment)).not.toContain('area');
    expect(fragment.querySelector('img')?.hasAttribute('usemap')).toBe(false);
    expect(fragment.querySelector('img')?.getAttribute('src')).toBe('ok.svg');
    expect(fragment.querySelector('[href]')).toBeNull();
    expect(markup(fragment)).not.toContain('example.invalid');
  });

  it('keeps ordinary HTML written in the document: text styling, tables, details, quotes and lists', () => {
    const fragment = renderMarkdown('<details><summary>More</summary><b>bold</b> <kbd>Ctrl</kbd> <sub>2</sub></details>\n\n<table><tr><td>cell</td></tr></table>');
    expect(tagsIn(fragment)).toEqual(expect.arrayContaining(['details', 'summary', 'b', 'kbd', 'sub', 'table', 'td']));
  });

  it('leaves script text written as text alone: it is text, not a script', () => {
    const fragment = renderMarkdown('Use `<script>` carefully, and \\<script\\>.');
    expect(tagsIn(fragment)).toEqual(['p', 'code']);
    expect(fragment.textContent).toContain('<script>');
  });
});

describe('bindPictures', () => {
  it('gives each picture the URL the loader returns, and keeps its other attributes', async () => {
    const fragment = renderMarkdown('![Cover](cover.png "A cover")');
    await bindPictures(fragment, (ref) => Promise.resolve(ref === 'cover.png' ? 'blob:test/1' : null));
    const img = fragment.querySelector('img');
    expect(img?.getAttribute('src')).toBe('blob:test/1');
    expect(img?.getAttribute('alt')).toBe('Cover');
    expect(img?.getAttribute('title')).toBe('A cover');
    expect(fragment.querySelector('.skipped')).toBeNull();
  });

  it('replaces each picture the loader refuses with a placeholder that says why', async () => {
    const fragment = renderMarkdown([
      '![Web one](https://example.invalid/a.png)', '', '![Relative web](//example.invalid/b.png)', '',
      '![Outside](../c.png)', '', '![](d.png)', '', '<img src="javascript:alert(1)" alt="Script">', '', '<img alt="No source">',
    ].join('\n\n'));
    const asked: string[] = [];
    await bindPictures(fragment, (ref) => { asked.push(ref); return Promise.resolve(null); });
    expect(fragment.querySelectorAll('img')).toHaveLength(0);
    const placeholders = [...fragment.querySelectorAll('figure.skipped')].map((f) => [f.querySelector('strong')?.textContent, f.querySelector('small')?.textContent]);
    expect(placeholders).toEqual([
      ['Web one', 'Web picture skipped'],
      ['Relative web', 'Web picture skipped'],
      ['Outside', 'Picture skipped'],
      ['Picture', 'Picture skipped'],
      ['Script', 'Picture skipped'],
      ['No source', 'Picture skipped'],
    ]);
    // The ones whose address was cleaned away, or never given, were never asked about.
    expect(asked).toEqual(['https://example.invalid/a.png', '//example.invalid/b.png', '../c.png', 'd.png']);
  });

  it('puts the description in as text: markup in it stays markup written out', async () => {
    const fragment = renderMarkdown('<img src="https://example.invalid/a.png" alt="<b>x</b>">');
    await bindPictures(fragment, () => Promise.resolve(null));
    expect(fragment.querySelector('strong')?.textContent).toBe('<b>x</b>');
    expect(fragment.querySelector('strong b')).toBeNull();
  });

  it('rejects when the loader does, so an overtaken document stops', async () => {
    const fragment = renderMarkdown('![x](a.png)');
    await expect(bindPictures(fragment, () => Promise.reject(new Error('aborted')))).rejects.toThrow('aborted');
  });
});

describe('links', () => {
  it('knows a web link by its http or https address, and no other', () => {
    expect(webLink('https://example.com/a?b=c')).toBe('https://example.com/a?b=c');
    expect(webLink('HTTP://Example.com')).toBe('http://example.com/');
    for (const href of [null, '', '#top', 'notes.md', '../x.md', '//example.com', 'mailto:a@example.com', 'tel:1', 'ftp://example.com',
      'file:///C:/x', 'javascript:alert(1)', 'data:text/html,x', 'C:\\x']) {
      expect(webLink(href), String(href)).toBeNull();
    }
  });

  it('keeps the address of a web link and takes it off every other link', () => {
    const fragment = renderMarkdown('[web](https://example.com) [plain](http://example.com) [file](notes.md) [top](#top) [mail](mailto:a@example.com) [tel](tel:1)');
    bindLinks(fragment);
    expect([...fragment.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['web', 'https://example.com/'],
      ['plain', 'http://example.com/'],
      ['file', null],
      ['top', null],
      ['mail', null],
      ['tel', null],
    ]);
    expect(fragment.querySelector('a')?.getAttribute('rel')).toBe('noopener noreferrer');
  });
});
