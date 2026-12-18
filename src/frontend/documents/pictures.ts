import { openSibling } from '../../shared/bridge';
import { getExtension } from '../../shared/formats';
import { resolveSibling } from '../../shared/siblings';
import { decodeText } from '../../shared/text';

/**
 * The type of each picture file a document may use, by extension. Anything else is skipped. The image
 * viewer types a picture's bytes with it too, as the WebView only reads an SVG blob typed as one.
 */
export const PICTURE_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  apng: 'image/apng',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jfif: 'image/jpeg',
  jpe: 'image/jpeg',
  pjpeg: 'image/jpeg',
  pjp: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  avif: 'image/avif',
};

/** The type of each font file a style sheet may use, by extension. */
const FONT_TYPES: Readonly<Record<string, string>> = { woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf' };

/** A `data:` picture a document carries in itself, which is used in place. */
const PICTURE_DATA_URI = /^\s*data:image\/(?:png|apng|jpeg|gif|webp|svg\+xml|bmp|avif|x-icon|vnd\.microsoft\.icon)[;,]/i;

/** A `data:` font a style sheet carries in itself, which is used in place. */
const FONT_DATA_URI = /^\s*data:(?:font\/(?:woff2|woff|ttf|otf)|application\/(?:font-woff2?|x-font-(?:woff|ttf|otf|truetype|opentype)))[;,]/i;

/** The most one picture may weigh, and the most all of a document's pictures may weigh together. */
export const MAX_PICTURE_BYTES = 50 * 1024 * 1024;
export const MAX_PICTURES_BYTES = 200 * 1024 * 1024;
/** The most one style sheet may weigh. Its bytes count towards the same total as the pictures'. */
export const MAX_STYLESHEET_BYTES = 5 * 1024 * 1024;

/** Loads a document's pictures and style sheets from its own folder, and gives them back when the document is done. */
export interface PictureLoader {
  /**
   * The URL to show for a picture a document refers to, or null to skip it: a reference outside the
   * document's folder, on the web or of any other scheme, not a picture type, missing, unreadable,
   * or past the size limits. A file inside the folder (`resolveSibling`) becomes an in-memory copy;
   * a `data:` picture is used as it is. Rejects if `signal` aborts. With `fonts` (for a style
   * sheet's `url()`), a `.woff2`, `.woff`, `.ttf` or `.otf` file and a `data:` font count too.
   */
  load(ref: string, fonts?: boolean): Promise<string | null>;
  /**
   * The text of a `.css` style sheet a document refers to, or null to skip it: any reference `load`
   * would skip, a file that isn't `.css`, a `data:` URI, or one that doesn't read as text.
   */
  loadStylesheet(ref: string): Promise<string | null>;
  /** Frees every in-memory copy made so far. */
  release(): void;
}

/** A loader for the pictures and style sheets of the document at `documentPath`. */
export function createPictureLoader(documentPath: string, signal: AbortSignal): PictureLoader {
  /** Each file once, so a picture used twice is read and held once. */
  const loaded = new Map<string, Promise<string | null>>();
  const sheets = new Map<string, Promise<string | null>>();
  const urls: string[] = [];
  let budget = MAX_PICTURES_BYTES;

  /**
   * The file's bytes, or null if it is over `max` or the budget left, or can't be read, or
   * isn't really in the document's folder: openSibling follows no link out of it.
   */
  const readLimited = async (path: string, max: number): Promise<Uint8Array | null> => {
    try {
      const file = await openSibling(documentPath, path);
      signal.throwIfAborted();
      if (!file) return null;
      const { size } = file;
      if (size > max || size > budget) return null;
      budget -= size;
      const bytes = await file.read();
      signal.throwIfAborted();
      return bytes;
    } catch {
      // A file that can't be read is skipped, but an abort is the caller's to see.
      signal.throwIfAborted();
      return null;
    }
  };

  const loadPicture = async (path: string): Promise<string | null> => {
    const bytes = await readLimited(path, MAX_PICTURE_BYTES);
    if (!bytes) return null;
    const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: PICTURE_TYPES[getExtension(path)] ?? FONT_TYPES[getExtension(path)] }));
    urls.push(url);
    return url;
  };

  const loadSheet = async (path: string): Promise<string | null> => {
    const bytes = await readLimited(path, MAX_STYLESHEET_BYTES);
    return bytes ? decodeText(bytes) : null;
  };

  /** What `ref` names in the document's folder, made once per file by `make`; null if it is not a file with an extension `accepts`. */
  const once = (
    ref: string,
    accepts: (extension: string) => boolean,
    cache: Map<string, Promise<string | null>>,
    make: (path: string) => Promise<string | null>
  ): Promise<string | null> => {
    const target = resolveSibling(documentPath, ref);
    if (target?.kind !== 'file' || !accepts(getExtension(target.path))) return Promise.resolve(null);
    let result = cache.get(target.path);
    if (!result) {
      result = make(target.path);
      cache.set(target.path, result);
    }
    return result;
  };

  return {
    load(ref, fonts = false) {
      if (resolveSibling(documentPath, ref)?.kind === 'inline') {
        return Promise.resolve(PICTURE_DATA_URI.test(ref) || (fonts && FONT_DATA_URI.test(ref)) ? ref.trim() : null);
      }
      return once(ref, (extension) => Object.hasOwn(PICTURE_TYPES, extension) || (fonts && Object.hasOwn(FONT_TYPES, extension)), loaded, loadPicture);
    },

    loadStylesheet(ref) {
      return once(ref, (extension) => extension === 'css', sheets, loadSheet);
    },

    release() {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.length = 0;
      loaded.clear();
      sheets.clear();
    },
  };
}
