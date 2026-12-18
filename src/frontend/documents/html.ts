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
/** The most characters of imported CSS one page gets in all: past this, further imports are dropped. */
export const MAX_IMPORTED_CSS = 8 * 1024 * 1024;

/** What one page's imports have used so far, shared by all its style sheets and attributes. */
export interface CssBudget {
  imports: number;
  chars: number;
}

export const cssBudget = (): CssBudget => ({ imports: 0, chars: 0 });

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
 * reference that climbs above the page's folder is skipped by the loader.
 */
export async function localizeCss(
  css: string,
  folder: string,
  loader: StyleLoader,
  budget: CssBudget = cssBudget(),
  chain: readonly string[] = []
): Promise<string> {
  const from = (ref: string): string => (ABSOLUTE_REFERENCE.test(ref) ? ref : `${folder}${ref}`);

  // The CSS between imports has its references made local; an import's own, already local CSS is set
  // in between as it is, so it is never read again from the wrong folder and nothing in the page's text
  // can be taken for where an import goes. Comments are gone first, so a commented-out rule is not read.
  const source = css.replace(CSS_COMMENT_OR_STRING, (token) => (token.startsWith('/*') ? ' ' : token));
  const parts: Promise<string>[] = [];
  let last = 0;
  for (const rule of source.matchAll(CSS_IMPORT)) {
    parts.push(localizeUrls(source.slice(last, rule.index), from, loader));
    const ref = rule[1] ?? rule[2] ?? rule[3] ?? rule[4] ?? rule[5] ?? '';
    parts.push(importedCss(from(ref), (rule[6] ?? '').trim(), loader, budget, chain));
    last = rule.index + rule[0].length;
  }
  parts.push(localizeUrls(source.slice(last), from, loader));
  return (await Promise.all(parts)).join('');
}

/** CSS with no `@import` it can read: any other is dropped, and each `url(...)` becomes the loader's in-memory URL for it. */
async function localizeUrls(css: string, from: (ref: string) => string, loader: StyleLoader): Promise<string> {
  const rest = css.replace(CSS_ANY_IMPORT, '');
  const urls = [...rest.matchAll(CSS_URL)].map((match) => match[1] ?? match[2] ?? match[3] ?? '');
  const loaded = await Promise.all(urls.map((ref) => loader.load(from(ref), true)));
  let i = 0;
  return rest.replace(CSS_URL, () => `url("${cssString(loaded[i++] ?? '')}")`);
}

/** Text for inside a CSS string in double quotes: a quote, a backslash or a line break can't end the string or the url(). */
function cssString(text: string): string {
  return text.replace(/[\\"\r\n\f]/g, (char) => (char === '\\' || char === '"' ? `\\${char}` : `\\${char.charCodeAt(0).toString(16)} `));
}

/**
 * The CSS of a style sheet imported at `ref` (from the page's folder), or nothing if it is
 * skipped, too deep, imports itself on the way (`chain`, the sheets importing it), or the
 * page's imports are past MAX_CSS_IMPORTS or MAX_IMPORTED_CSS. A sheet imported twice in
 * separate branches is expanded each time, as a browser would.
 */
async function importedCss(ref: string, after: string, loader: StyleLoader, budget: CssBudget, chain: readonly string[]): Promise<string> {
  // Layers and conditions are not carried over: such an import is dropped, never loaded unconditionally.
  if (chain.length >= MAX_IMPORT_DEPTH || /^(?:layer|supports)\b/i.test(after)) return '';
  const key = sheetKey(ref);
  if (chain.includes(key) || budget.imports >= MAX_CSS_IMPORTS || budget.chars > MAX_IMPORTED_CSS) return '';
  budget.imports += 1;
  const css = await loader.loadStylesheet(ref);
  if (css === null) return '';
  const local = await localizeCss(css, ref.replace(/[^\\/]*$/, ''), loader, budget, [...chain, key]);
  budget.chars += local.length;
  if (budget.chars > MAX_IMPORTED_CSS) return '';
  return after === '' ? local : `@media ${after} {\n${local}\n}`;
}

/**
 * The CSS the page asks for, in the order it is written, with every reference local (`localizeCss`):
 * a style sheet is the text of the file in the page's folder, and one that is missing, on the web,
 * outside the folder or too big is left out. The page's `style` attributes are made local in place.
 */
export async function localStyles(page: HtmlPage, loader: StyleLoader): Promise<string[]> {
  // One budget for the whole page: imports in every sheet and attribute count together.
  const budget = cssBudget();
  const attributes = [page.root, ...page.root.querySelectorAll('[style]')].map(async (element) => {
    const style = element.getAttribute('style');
    if (style !== null) element.setAttribute('style', await localizeCss(style, '', loader, budget));
  });
  const sheets = page.styles.map(async (source) => {
    if (source.kind === 'css') return localizeCss(source.css, '', loader, budget);
    const css = await loader.loadStylesheet(source.href);
    return css === null ? null : localizeCss(css, source.href.replace(/[^\\/]*$/, ''), loader, budget);
  });
  const [, ...local] = await Promise.all([Promise.all(attributes), ...sheets]);
  return local.filter((css): css is string => typeof css === 'string');
}

/**
 * Reads a page for the safe preview: cleans it first (`cleanPage`), then takes the styles out of what is
 * left, so a `<style>` or `<link>` hidden in markup the cleaning drops is never read.
 */
export function readHtml(html: string): HtmlPage {
  const root = cleanPage(html);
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
