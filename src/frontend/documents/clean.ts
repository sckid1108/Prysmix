import DOMPurify from 'dompurify';

/**
 * What a document's HTML may not keep, beyond what DOMPurify's HTML profile already drops
 * (scripts, event handlers, `javascript:` URLs, frames and objects): everything that can run
 * something, fetch something or take input (spec/requirements/documents, "Markdown"). Listed
 * here so the rule reads in one place, and doesn't depend on DOMPurify's defaults staying put.
 */
const FORBIDDEN_TAGS = [
  'script', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'link', 'meta', 'base', 'style',
  'form', 'input', 'button', 'select', 'option', 'optgroup', 'textarea', 'datalist', 'fieldset', 'label',
  // Media and the elements that point it at a file: a page's pictures go through the picture loader alone.
  'audio', 'video', 'source', 'track', 'picture',
  // An image map's `<area href>` is a link the viewer's link handling never sees (it handles `<a>` alone).
  'map', 'area',
];

/**
 * An inline style can fetch (`background: url(...)`), `srcset` and `poster` name files the picture
 * loader never sees, `target` and the form attributes lead somewhere, and `srcdoc` is a page of its own.
 */
const FORBIDDEN_ATTRIBUTES = [
  'style', 'srcset', 'poster', 'background', 'ping', 'target', 'action', 'formaction', 'srcdoc', 'usemap',
];

/**
 * A whole page, cleaned for the safe preview: the `<html>` element with its head and body. Unlike
 * `cleanHtml` it keeps what styles a page: `<style>`, `<link>` (the caller reads the stylesheet ones, then
 * removes them) and `style` attributes. These can fetch, so the caller makes every `url()` and `@import`
 * in them local before anything is shown, and the frame's policy stops what is left. Everything else
 * `cleanHtml` forbids stays forbidden: scripts, handlers, frames, forms, media, `<base>`, `<meta>`.
 * The element belongs to an inert document, so nothing in it loads until it is added to a page.
 * With `mathMl`, for the pages of an e-book, formulas (MathML) are kept too.
 */
export function cleanPage(html: string, { mathMl = false } = {}): Element {
  const root = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true, mathMl },
    ADD_TAGS: ['link'],
    FORBID_TAGS: FORBIDDEN_TAGS.filter((tag) => tag !== 'style' && tag !== 'link'),
    FORBID_ATTR: FORBIDDEN_ATTRIBUTES.filter((attribute) => attribute !== 'style'),
    WHOLE_DOCUMENT: true,
    RETURN_DOM: true,
  });
  // DOMPurify has nothing to return only where it can't run (no DOM): then nothing is shown, never the uncleaned HTML.
  if (!root) throw new Error('The page could not be cleaned here.');
  return root;
}

/**
 * HTML as a cleaned fragment: only the HTML elements and attributes that show text, structure,
 * links and pictures, and nothing that runs or fetches. The fragment belongs to an inert
 * document, so nothing in it loads until it is added to the page: the caller sets each
 * picture's source first. Inserting this fragment is the one way a document's markup reaches the page.
 */
export function cleanHtml(html: string): DocumentFragment {
  const cleaned = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: FORBIDDEN_TAGS,
    FORBID_ATTR: FORBIDDEN_ATTRIBUTES,
    RETURN_DOM_FRAGMENT: true,
  });
  // DOMPurify has nothing to return only where it can't run (no DOM): then nothing is shown, never the uncleaned HTML.
  return cleaned ?? new DocumentFragment();
}
