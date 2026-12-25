/** The parts of foliate-js's mobi.js that Prysmix uses (mobi.ts). */
export interface FoliateTocItem {
  label: string;
  href: string;
  subitems?: FoliateTocItem[];
}
export interface FoliateBook {
  /** A KF8 section that holds no text has no `createDocument`. */
  sections: { createDocument?: () => Promise<Document>; /** Its bytes, markup included. */ size?: number }[];
  toc?: FoliateTocItem[];
  metadata?: { title?: string };
  rendition?: { layout?: string; viewport?: { width?: string; height?: string } };
  /** Parses each section's markup. */
  parser: Pick<DOMParser, 'parseFromString'>;
  mobi: { loadResource(index: number): Promise<ArrayBuffer | Uint8Array> };
  /** KF8 only: part `index` of the text's own files (style sheets and SVG). */
  loadFlow?: (index: number) => Promise<Uint8Array | undefined>;
  resolveHref(href: string): Promise<FoliateTarget | undefined> | FoliateTarget | undefined;
}
export interface FoliateTarget {
  index: number;
  anchor(doc: Document): Element | null;
}
export class MOBI {
  constructor(options: { unzlib: (data: Uint8Array) => Promise<Uint8Array> });
  open(file: { slice(start: number, end?: number): { arrayBuffer(): Promise<ArrayBuffer> } }): Promise<FoliateBook>;
}
