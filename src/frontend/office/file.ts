/** Opens the files office programs write, and refuses the ones Prysmix doesn't show, before a library reads them. */
import { type FileSource, openFileSource, readFileErrorOf } from '../../shared/bridge';
import { archiveKind, SIGNATURE_BYTES } from '../archives/unpack';
import { openZip, type ZipArchive } from '../archives/zip';
import { ViewerError } from '../viewers/types';
import { isCompound, topNames } from './compound';

/** The largest office file, in bytes: it is read whole. */
export const MAX_OFFICE_BYTES = 200 * 1024 * 1024;
/** The most its parts may unpack to in all, and the most any one that isn't a picture, sound or film may. */
export const MAX_UNPACKED_BYTES = 1024 * 1024 * 1024;
export const MAX_PART_BYTES = 200 * 1024 * 1024;
const MEDIA_PART = /(?:^|\/)(?:media|Pictures)\//;

/** The stream of a compound file that holds an encrypted `.docx`, `.xlsx` or `.pptx`. */
const ENCRYPTED_STREAM = 'EncryptedPackage';
/** An OpenDocument file's list of its parts, which says so if they are encrypted, and the part its text or cells are in. */
const ODF_MANIFEST = 'META-INF/manifest.xml';
const ODF_CONTENT = 'content.xml';
/** The list of an Office file's parts, which says what each is. */
const CONTENT_TYPES = '[Content_Types].xml';

export type OfficeContainer = 'zip' | 'compound' | 'other';
/** What a ZIP is, by what is in it: null for anything but these. */
export type OfficeKind = 'word' | 'excel' | 'powerpoint' | 'odf-text' | 'odf-spreadsheet';
export interface OfficeFile {
  bytes: Uint8Array;
  container: OfficeContainer;
  kind: OfficeKind | null;
}

/** An XML part's text, in the encoding it is in. */
export function xmlText(bytes: Uint8Array): string {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(encoding).decode(bytes);
}

/** What the main part of an Office file is, by its type in the list of parts: a template or one with macros is as any other. */
const MAIN_PARTS: readonly (readonly [OfficeKind, RegExp])[] = [
  ['word', /(?:wordprocessingml\.(?:document|template)|ms-word\.(?:document|template)\.macroEnabled(?:Template)?)\.main\+xml/i],
  ['excel', /(?:spreadsheetml\.(?:sheet|template)|ms-excel\.(?:sheet|template|addin)(?:\.binary)?\.macroEnabled)\.main(?:\+xml)?/i],
  ['powerpoint', /(?:presentationml\.(?:presentation|template|slideshow)|ms-powerpoint\.(?:presentation|template|slideshow|addin)\.macroEnabled)\.main\+xml/i],
];
const ODF_TYPE = /^application\/vnd\.oasis\.opendocument\.(text|spreadsheet)(?:-(?:template|master|web))?$/;
/** The element in an OpenDocument file's body that says what it is. */
const ODF_BODY = /<(?:[\w.-]+:)?body(?:\s[^>]*)?>\s*<(?:[\w.-]+:)?(text|spreadsheet)[\s/>]/;

async function kindOf(zip: ZipArchive): Promise<OfficeKind | null> {
  const textOf = async (part: string): Promise<string | null> => {
    // The names of an Office file's parts are the same in capitals or not, and some programs write them in small letters.
    const entry = zip.entries.find(({ name }) => name.toLowerCase() === part.toLowerCase());
    return entry ? xmlText(await zip.read(entry, MAX_PART_BYTES)) : null;
  };
  const content = await textOf(ODF_CONTENT);
  if (content !== null) {
    if ((await textOf(ODF_MANIFEST))?.includes('encryption-data')) throw new ViewerError('protected');
    const body = ODF_BODY.exec(content)?.[1];
    // Some programs leave the type out. One that is there has to agree.
    const type = (await textOf('mimetype'))?.trim();
    if (body === undefined || (type && ODF_TYPE.exec(type)?.[1] !== body)) return null;
    return body === 'text' ? 'odf-text' : 'odf-spreadsheet';
  }
  const types = await textOf(CONTENT_TYPES) ?? '';
  return MAIN_PARTS.find(([, type]) => type.test(types))?.[0] ?? null;
}

/** Refuses an archive that would unpack to too much, or has a part with a password. */
function checkSizes(zip: ZipArchive): void {
  let unpacked = 0;
  for (const { name, size, encrypted } of zip.entries) {
    if (encrypted) throw new ViewerError('protected');
    unpacked += size;
    if (unpacked > MAX_UNPACKED_BYTES || (size > MAX_PART_BYTES && !MEDIA_PART.test(name))) throw new ViewerError('too-large');
  }
}

/**
 * Reads the office file at `path`. Rejects with a ViewerError: `protected` for one with a password,
 * `too-large`, `damaged` for a ZIP that is, or why it can't be read; or with `signal`'s reason.
 *
 * The libraries that read the parts don't check them, and would show a number that a damaged file has wrong as if it
 * were right. So every part is checked here against its checksum, but for pictures, sounds and films: what is wrong
 * with one of those shows, and is no reason to refuse the rest.
 */
export async function readOfficeFile(path: string, signal: AbortSignal, openSource: (path: string) => Promise<FileSource> = openFileSource): Promise<OfficeFile> {
  try {
    const source = await openSource(path);
    signal.throwIfAborted();
    if (source.size > MAX_OFFICE_BYTES) throw new ViewerError('too-large');
    const head = await source.read(0, SIGNATURE_BYTES);
    signal.throwIfAborted();
    const isZip = archiveKind(head) === 'zip';
    // Its directory alone says if it is too large, before all of it is read.
    if (isZip) checkSizes(await openZip(source));
    signal.throwIfAborted();
    const bytes = await source.read(0, source.size);
    signal.throwIfAborted();
    if (bytes.length !== source.size) throw new ViewerError('damaged');
    if (!isZip) {
      if (topNames(bytes).has(ENCRYPTED_STREAM)) throw new ViewerError('protected');
      return { bytes, container: isCompound(bytes) ? 'compound' : 'other', kind: null };
    }
    // From here on it is the bytes that will be shown, whatever becomes of the file.
    const zip = await openZip({ size: bytes.length, read: (offset, length) => Promise.resolve(bytes.subarray(offset, offset + length)) });
    checkSizes(zip);
    const kind = await kindOf(zip);
    for (const entry of zip.entries) {
      signal.throwIfAborted();
      if (!MEDIA_PART.test(entry.name)) await zip.check(entry);
    }
    return { bytes, container: 'zip', kind };
  } catch (err) {
    signal.throwIfAborted();
    throw err instanceof ViewerError ? err : new ViewerError(readFileErrorOf(err) ?? 'damaged');
  }
}
