import { marked } from 'marked';
import { cleanHtml } from './clean';

/**
 * Markdown as a cleaned fragment (spec/requirements/documents, "Markdown"): marked turns it into
 * HTML, embedded HTML included, and `cleanHtml` takes out everything that runs or fetches.
 */
export function renderMarkdown(text: string): DocumentFragment {
  return cleanHtml(marked.parse(text, { async: false, gfm: true }));
}
