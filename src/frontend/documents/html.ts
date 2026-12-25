import { cleanPage } from './clean';
import type { PictureLoader } from './pictures';

/** A page's style, in the order it is written: a style sheet it links to, or CSS written in it. */
export type StyleSource = { kind: 'sheet'; href: string } | { kind: 'css'; css: string };

/** A page read for the safe preview: its cleaned markup, and the style it asks for. */
export interface HtmlPage {
  /**
   * The page's cleaned `<html>` element (see `cleanPage`), with its `<style>` and `<link>` elements taken
   * out into `styles`. Its `style` attributes are still to be made local (`localStyles`).
   */
  root: Element;
  styles: StyleSource[];
}

/**
 * What the sandboxed frame may load: nothing from the network. Pictures and fonts are `blob:` copies of
 * files in the page's folder or `data:` ones, and all CSS is inline (a linked sheet is read and added as
 * text). Media, frames, scripts and connections have no source at all.
 */
export const FRAME_POLICY = "default-src 'none'; img-src blob: data:; font-src data: blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

/**
 * The empty page the safe preview draws into: the policy comes first, so it holds for everything
 * added after, and a base look for text and for the placeholder of a skipped picture. The page's
 * own style comes after it and takes over.
 */
export const FRAME_PAGE = [
  '<!doctype html><html lang="en"><head><meta charset="utf-8">',
  `<meta http-equiv="Content-Security-Policy" content="${FRAME_POLICY}">`,
  '<style>',
  'body { color: #202c30; font: 15px/1.5 system-ui, sans-serif; overflow-wrap: anywhere; }',
  'img { max-width: 100%; height: auto; }',
  '.skipped { display: grid; margin: 12px 0; padding: 12px; border: 1px dashed #4d5e63; color: #4d5e63; }',
  '</style></head><body></body></html>',
].join('');

/** A CSS `url(...)`, quoted or not. */
const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s"']*))\s*\)/gi;
/** An `@import` rule: what it imports (a `url(...)` or a string) and what follows it (media, `layer(...)`, `supports(...)`). */
const CSS_IMPORT = /@import\s+(?:url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s"']*))\s*\)|"([^"]*)"|'([^']*)')\s*([^;{}]*);?/gi;
/** Any `@import` at all, such as one the form above doesn't read: it is dropped. */
const CSS_ANY_IMPORT = /@import\b[^;{}]*;?/gi;
/**
 * A CSS comment (to the end if it is never closed), or a string, which may hold the text of a comment.
 * A string ends at a line break (CR, LF, CRLF or FF, as in CSS) unless that is escaped.
 */
const CSS_COMMENT_OR_STRING = /\/\*[\s\S]*?(?:\*\/|$)|"(?:\\(?:\r\n|[\s\S])|[^"\\\r\n\f])*"?|'(?:\\(?:\r\n|[\s\S])|[^'\\\r\n\f])*'?/g;
/** A reference that doesn't start from the folder of the sheet it is in: it has a scheme, or begins with a slash. */
const ABSOLUTE_REFERENCE = /^\s*(?:[a-z][a-z0-9+.-]*:|[\\/])/i;
/** How deep sheets may import sheets, so a sheet that imports itself ends. */
const MAX_IMPORT_DEPTH = 4;
/** The most `@import`s one page's CSS has expanded, however they nest: past this, further imports are dropped. */
export const MAX_CSS_IMPORTS = 64;
/** The most style sheets one page's links add, a sheet linked twice counted twice: past this, further links are dropped. */
export const MAX_LINKED_SHEETS = 256;
/**
 * The most characters one page's CSS gains in all from the sheets it links to and imports, and from the
 * addresses put in for its own references: past this, further sheets are dropped. A sheet used again counts
 * again, as a few characters of the page can ask for all of it. CSS written in the page is as long as it is.
 */
export const MAX_SHEET_CSS = 8 * 1024 * 1024;

/** What one page's style has used so far, shared by all its style sheets and attributes. */
export interface CssBudget {
  imports: number;
  chars: number;
}

export const cssBudget = (): CssBudget => ({ imports: 0, chars: 0 });

/** Takes `chars` of the budget, before the work they stand for is begun; false, taking none, if there isn't that much left. */
function take(budget: CssBudget, chars: number): boolean {
  if (budget.chars + chars > MAX_SHEET_CSS) return false;
  budget.chars += chars;
  return true;
}

/** A sheet's reference as compared for cycles: `/` separators, no `.` steps, `..` applied, no case. */
function sheetKey(ref: string): string {
  const names: string[] = [];
  for (const name of ref.replace(/\\/g, '/').split('/')) {
    if (name === '..') names.pop();
    else if (name !== '' && name !== '.') names.push(name);
  }
  return names.join('/').toLowerCase();
}

/** What `localizeCss` needs of a PictureLoader. */
export type StyleLoader = Pick<PictureLoader, 'load' | 'loadStylesheet'>;

/**
 * A style sheet's CSS with its references made local, so that nothing in it names a file outside the
 * page's folder or the web. Each `url(...)` becomes the in-memory URL the loader gives for the picture or
 * font it names, or an empty one where the loader skips it. An `@import` of a style sheet in the page's
 * folder is replaced by that sheet's CSS, made local the same way (inside `@media` if the import names
 * media), and any other `@import` is dropped. `folder` is where the sheet is, as a reference from the
 * page ('' for CSS written in the page), because a sheet's references start from its own folder. A
 * reference that climbs above the page's folder is skipped by the loader. `ownText` is whether the CSS is
 * written in the page itself, so that only what is added to it counts towards the budget.
 */
export async function localizeCss(
  css: string,
  folder: string,
  loader: StyleLoader,
  budget: CssBudget = cssBudget(),
  chain: readonly string[] = [],
  ownText = true
): Promise<string> {
  const from = (ref: string): string => (ABSOLUTE_REFERENCE.test(ref) ? ref : `${folder}${ref}`);

  // The CSS between imports has its references made local; an import's own, already local CSS is set
  // in between as it is, so it is never read again from the wrong folder and nothing in the page's text
  // can be taken for where an import goes. Comments are gone first, so a commented-out rule is not read.
  const source = css.replace(CSS_COMMENT_OR_STRING, (token) => (token.startsWith('/*') ? ' ' : token));
  const parts: Promise<string>[] = [];
  let last = 0;
  for (const rule of source.matchAll(CSS_IMPORT)) {
    parts.push(localizeUrls(source.slice(last, rule.index), from, loader, budget, ownText));
    const ref = rule[1] ?? rule[2] ?? rule[3] ?? rule[4] ?? rule[5] ?? '';
    parts.push(importedCss(from(ref), (rule[6] ?? '').trim(), loader, budget, chain));
    last = rule.index + rule[0].length;
  }
  parts.push(localizeUrls(source.slice(last), from, loader, budget, ownText));
  return (await Promise.all(parts)).join('');
}

/**
 * CSS with no `@import` it can read: any other is dropped, and each `url(...)` becomes the loader's in-memory
 * URL for it. Nothing at all if it is past the budget.
 */
async function localizeUrls(css: string, from: (ref: string) => string, loader: StyleLoader, budget: CssBudget, ownText: boolean): Promise<string> {
  if (!ownText && !take(budget, css.length)) return '';
  const rest = css.replace(CSS_ANY_IMPORT, '');
  const matches = [...rest.matchAll(CSS_URL)];
  const loaded = await Promise.all(matches.map((match) => loader.load(from(match[1] ?? match[2] ?? match[3] ?? ''), true)));
  const urls = loaded.map((url) => `url("${cssString(url ?? '')}")`);
  const added = urls.reduce((sum, url, i) => sum + url.length - (matches[i]?.[0].length ?? 0), 0);
  if (added > 0 && !take(budget, added)) return '';
  let i = 0;
  return rest.replace(CSS_URL, () => urls[i++] ?? '');
}

/** Text for inside a CSS string in double quotes: a quote, a backslash or a line break can't end the string or the url(). */
function cssString(text: string): string {
  return text.replace(/[\\"\r\n\f]/g, (char) => (char === '\\' || char === '"' ? `\\${char}` : `\\${char.charCodeAt(0).toString(16)} `));
}

/**
 * The CSS of a style sheet imported at `ref` (from the page's folder), or nothing if it is
 * skipped, too deep, imports itself on the way (`chain`, the sheets importing it), or the
 * page is past MAX_CSS_IMPORTS or MAX_SHEET_CSS. A sheet imported twice in
 * separate branches is expanded each time, as a browser would.
 */
async function importedCss(ref: string, after: string, loader: StyleLoader, budget: CssBudget, chain: readonly string[]): Promise<string> {
  // Layers and conditions are not carried over: such an import is dropped, never loaded unconditionally.
  if (chain.length >= MAX_IMPORT_DEPTH || /^(?:layer|supports)\b/i.test(after)) return '';
  const key = sheetKey(ref);
  if (chain.includes(key) || budget.imports >= MAX_CSS_IMPORTS || budget.chars >= MAX_SHEET_CSS) return '';
  budget.imports += 1;
  const css = await loader.loadStylesheet(ref);
  if (css === null) return '';
  const local = await localizeCss(css, ref.replace(/[^\\/]*$/, ''), loader, budget, [...chain, key], false);
  return after === '' ? local : `@media ${after} {\n${local}\n}`;
}

/**
 * The CSS the page asks for, in the order it is written, with every reference local (`localizeCss`):
 * a style sheet is the text of the file in the page's folder, and one that is missing, on the web,
 * outside the folder or too big is left out, as is one past the page's limits (MAX_LINKED_SHEETS,
 * MAX_SHEET_CSS). The page's `style` attributes are made local in place.
 */
export async function localStyles(page: HtmlPage, loader: StyleLoader): Promise<string[]> {
  // One budget for the whole page: every sheet, import and attribute counts together.
  const budget = cssBudget();
  // The files are read together, each once, and then taken in turn: the first ones written are the ones
  // that fit, and no work is begun for one that doesn't.
  const linked = page.styles.filter((source) => source.kind === 'sheet').slice(0, MAX_LINKED_SHEETS);
  const texts = new Map(await Promise.all(linked.map(async (source) => [source, await loader.loadStylesheet(source.href)] as const)));
  const local: string[] = [];
  for (const source of page.styles) {
    if (source.kind === 'css') {
      local.push(await localizeCss(source.css, '', loader, budget));
      continue;
    }
    const css = texts.get(source) ?? null;
    if (css === null || budget.chars + css.length > MAX_SHEET_CSS) continue;
    local.push(await localizeCss(css, source.href.replace(/[^\\/]*$/, ''), loader, budget, [], false));
  }
  await Promise.all([page.root, ...page.root.querySelectorAll('[style]')].map(async (element) => {
    const style = element.getAttribute('style');
    if (style !== null) element.setAttribute('style', await localizeCss(style, '', loader, budget));
  }));
  return local;
}

/**
 * Reads a page for the safe preview: cleans it first (`cleanPage`), then takes the styles out of what is
 * left, so a `<style>` or `<link>` hidden in markup the cleaning drops is never read.
 */
export function readHtml(html: string, options?: Parameters<typeof cleanPage>[1]): HtmlPage {
  const root = cleanPage(html, options);
  const styles: StyleSource[] = [];
  for (const element of [...root.querySelectorAll('link, style')]) {
    if (element.localName === 'style') {
      styles.push({ kind: 'css', css: element.textContent });
    } else if (element.getAttribute('rel')?.toLowerCase().split(/\s+/).includes('stylesheet') && element.hasAttribute('href')) {
      styles.push({ kind: 'sheet', href: element.getAttribute('href') ?? '' });
    }
    element.remove();
  }
  return { root, styles };
}
