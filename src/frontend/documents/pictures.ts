import { openSibling } from '../../shared/bridge';
import { encodeBase64 } from '../../shared/bytes';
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
  /**
   * A picture as a `data:` URI, or null to skip it, as `load` would: for a drawing, which can show no picture
   * but those written into it. One used in several places is there again each time, and counts each time
   * towards a total of its own, as large as the pictures'.
   */
  loadInline(ref: string): Promise<string | null>;
  /** The URL to show for a drawing (SVG) made here, freed with the others. */
  addDrawing(svg: string): string;
  /** Frees every in-memory copy made so far. */
  release(): void;
}

/** What a document's reference means to a ResourceSource: a file it can open, with its type where its name doesn't say, or a `data:` URI. */
export type ResourceRef = { kind: 'file'; path: string; type?: string } | { kind: 'inline' };

/** Where a document's pictures, fonts and style sheets are kept: the folder it is in, or the book it is part of. */
export interface ResourceSource {
  /** What `ref` means, or null to skip it. */
  resolve(ref: string): ResourceRef | null;
  /** Opens a file `resolve` gave the path of, reading none of it yet, or null if it isn't there. */
  open(path: string): Promise<{ size: number; read(): Promise<Uint8Array> } | null>;
}

/** A loader for the pictures and style sheets of the document at `documentPath`, from its own folder. */
export function createPictureLoader(documentPath: string, signal: AbortSignal): PictureLoader {
  return createResourceLoader({
    resolve: (ref) => resolveSibling(documentPath, ref),
    open: (path) => openSibling(documentPath, path),
  }, signal);
}

/** The types a picture or font may have, which are those its extension could give it. */
const IS_PICTURE_TYPE = new Set(Object.values(PICTURE_TYPES));
const IS_FONT_TYPE = new Set(Object.values(FONT_TYPES));

/** A loader for the pictures and style sheets a document takes from `source`. */
export function createResourceLoader(source: ResourceSource, signal: AbortSignal): PictureLoader {
  /** Each file once, so a picture used twice is read and held once. */
  const loaded = new Map<string, Promise<string | null>>();
  const sheets = new Map<string, Promise<string | null>>();
  const urls: string[] = [];
  const inlined = new Map<string, Promise<string | null>>();
  let budget = MAX_PICTURES_BYTES;
  let inlineBudget = MAX_PICTURES_BYTES;

  /**
   * The file's bytes, or null if it is over `max` or the budget left, or can't be read, or
   * isn't really in the document's folder: openSibling follows no link out of it.
   */
  const readLimited = async (path: string, max: number): Promise<Uint8Array | null> => {
    try {
      const file = await source.open(path);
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

  const urlOf = (content: BlobPart, type: string): string => {
    const url = URL.createObjectURL(new Blob([content], { type }));
    urls.push(url);
    return url;
  };

  const loadPicture = async (path: string, type: string): Promise<string | null> => {
    const bytes = await readLimited(path, MAX_PICTURE_BYTES);
    return bytes && urlOf(bytes as Uint8Array<ArrayBuffer>, type);
  };

  const inlinePicture = async (path: string, type: string): Promise<string | null> => {
    const bytes = await readLimited(path, MAX_PICTURE_BYTES);
    return bytes && `data:${type};base64,${encodeBase64(bytes)}`;
  };

  const loadSheet = async (path: string): Promise<string | null> => {
    const bytes = await readLimited(path, MAX_STYLESHEET_BYTES);
    return bytes ? decodeText(bytes) : null;
  };

  /** The type of a file: what its source says, or else what its extension means. */
  const typeOf = (path: string, type?: string): string => {
    if (type) return type;
    const extension = getExtension(path);
    return [PICTURE_TYPES, FONT_TYPES].find((types) => Object.hasOwn(types, extension))?.[extension] ?? (extension === 'css' ? 'text/css' : '');
  };

  /** What `ref` names in the source, made once per file by `make`; null if it is not a file of a type `accepts` takes. */
  const once = (
    ref: string,
    accepts: (type: string) => boolean,
    cache: Map<string, Promise<string | null>>,
    make: (path: string, type: string) => Promise<string | null>
  ): Promise<string | null> => {
    const target = source.resolve(ref);
    if (target?.kind !== 'file') return Promise.resolve(null);
    const type = typeOf(target.path, target.type);
    if (!accepts(type)) return Promise.resolve(null);
    let result = cache.get(target.path);
    if (!result) {
      result = make(target.path, type);
      cache.set(target.path, result);
    }
    return result;
  };

  return {
    load(ref, fonts = false) {
      if (source.resolve(ref)?.kind === 'inline') {
        return Promise.resolve(PICTURE_DATA_URI.test(ref) || (fonts && FONT_DATA_URI.test(ref)) ? ref.trim() : null);
      }
      return once(ref, (type) => IS_PICTURE_TYPE.has(type) || (fonts && IS_FONT_TYPE.has(type)), loaded, loadPicture);
    },

    loadStylesheet(ref) {
      return once(ref, (type) => type === 'text/css', sheets, loadSheet);
    },

    async loadInline(ref) {
      const uri = source.resolve(ref)?.kind === 'inline'
        ? (PICTURE_DATA_URI.test(ref) ? ref.trim() : null)
        : await once(ref, (type) => IS_PICTURE_TYPE.has(type), inlined, inlinePicture);
      if (uri === null || uri.length > inlineBudget) return null;
      inlineBudget -= uri.length;
      return uri;
    },

    addDrawing: (svg) => urlOf(svg, 'image/svg+xml'),

    release() {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.length = 0;
      loaded.clear();
      sheets.clear();
      inlined.clear();
    },
  };
}
