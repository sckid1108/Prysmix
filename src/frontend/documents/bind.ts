import { tiny } from '../../shared/bridge';

/** A reference to the web: a URL with http or https, or one that takes the page's own scheme (`//host/x`). */
const WEB_REFERENCE = /^\s*(?:https?:)?\/\//i;

/** The URL of a link that opens in the browser (http or https), or null for any other. Relative links have no base to be read against, so they're null. */
export function webLink(href: string | null): string | null {
  if (href === null) return null;
  try {
    const url = new URL(href);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** What stands in for a picture that was skipped: its description, and why it isn't there. */
function placeholder(doc: Document, alt: string, web: boolean): HTMLElement {
  const figure = doc.createElement('figure');
  figure.className = 'skipped';
  const name = doc.createElement('strong');
  name.textContent = alt || 'Picture';
  const why = doc.createElement('small');
  why.textContent = web ? 'Web picture skipped' : 'Picture skipped';
  figure.append(name, why);
  return figure;
}

/**
 * Settles every picture under `root` (a fragment or an element) before it reaches the page, so none loads from anywhere
 * else: each gets the URL `load` returns for its `src`, or, where that is null, a placeholder.
 * `load` is a PictureLoader's, so only files in the document's own folder come through.
 */
export async function bindPictures(root: ParentNode, load: (ref: string) => Promise<string | null>): Promise<void> {
  await Promise.all([...root.querySelectorAll('img')].map(async (img) => {
    const ref = img.getAttribute('src');
    const url = ref === null ? null : await load(ref);
    if (url === null) img.replaceWith(placeholder(img.ownerDocument, img.getAttribute('alt') ?? '', WEB_REFERENCE.test(ref ?? '')));
    else img.setAttribute('src', url);
  }));
}

/**
 * A click on a link in a document: a web link opens in the default browser, and a link of any other
 * kind, or any other button, does nothing. It never lets the app's own page (or a preview frame) navigate.
 * The link may belong to another document, such as a preview frame's, so the target is not tested with `instanceof`.
 */
export function followLink(event: MouseEvent): void {
  const target = event.target;
  const link = target !== null && 'closest' in target ? (target as Element).closest('a') : null;
  if (!link) return;
  event.preventDefault();
  const url = event.type === 'click' ? webLink(link.getAttribute('href')) : null;
  if (url !== null) tiny().app.shell.open(url);
}

/** Keeps the web address of each link that opens in the browser, and takes the address off every other link: those do nothing. */
export function bindLinks(root: ParentNode): void {
  for (const link of root.querySelectorAll('a')) {
    const url = webLink(link.getAttribute('href'));
    if (url === null) {
      link.removeAttribute('href');
    } else {
      link.setAttribute('href', url);
      link.setAttribute('rel', 'noopener noreferrer');
    }
  }
}
