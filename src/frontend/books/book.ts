/** What every kind of e-book is to the book viewer: sections shown one at a time, and contents that lead to them. */

/** A place in a book: a section, from 0, and the element in it to scroll to, by its `data-prysmix-id` (markup.ts). */
export interface BookTarget {
  section: number;
  anchor: string | null;
}

/** A line of a book's contents. `depth` is 0 for the top level. */
export interface TocEntry {
  label: string;
  depth: number;
  /** The section it leads to, without looking for the place in it; null if nowhere. */
  section: () => Promise<number | null>;
  open: () => Promise<BookTarget | null>;
}

/** A section ready to show: cleaned, with nothing in it that names a file or the web but its web links. */
export interface BookPage {
  /** The page's `<html>` element, in a document of its own that loads nothing. */
  root: Element;
  /** Its style, in order. */
  styles: string[];
  /** The size it was laid out for, in CSS pixels, if the book lays out each page itself. */
  size: { width: number; height: number } | null;
  /** Frees its pictures. */
  release(): void;
}

export interface Book {
  /** '' if it has none. */
  readonly title: string;
  readonly sectionCount: number;
  readonly toc: readonly TocEntry[];
  page(section: number, signal: AbortSignal): Promise<BookPage>;
  /** Where a link inside the book leads, from the `data-prysmix-href` of a link in `section`; null if nowhere in it. */
  follow(section: number, href: string): Promise<BookTarget | null>;
}

/** The most bytes one section's text and markup may take. Checked before it is parsed or converted. */
export const MAX_CHAPTER_BYTES = 32 * 1024 * 1024;

/** The most lines of contents kept, and the deepest they may nest. */
export const MAX_TOC_ENTRIES = 5000;
export const MAX_TOC_DEPTH = 8;

