/**
 * Unpacks the pictures in a RAR, 7-Zip or TAR comic with libarchive (WASM). This side runs in a
 * worker (unpack.worker.ts), one per file: a malformed archive can trap libarchive or leave it
 * looping, so it must be something the page can stop.
 */
import type { ErrorCause } from '../viewers/types';

/** The most bytes one page may unpack to, and all of a comic's pages together. */
export const MAX_PAGE_BYTES = 100 * 1024 * 1024;
export const MAX_PAGES_BYTES = 1024 * 1024 * 1024;
/** The most files looked at in one archive. */
export const MAX_FILES = 50_000;

/** What the worker says: each picture as it comes out (no bytes for one that is too large), then the end, with why it stopped early if it did. */
export type UnpackMessage =
  | { kind: 'page'; name: string; bytes: Uint8Array<ArrayBuffer> | null }
  | { kind: 'end'; reason: ErrorCause | null };

/** How an archive is read: a ZIP by Prysmix's own reader, the others by libarchive. */
export type ArchiveKind = 'zip' | 'packed';

const startsWith = (bytes: Uint8Array, at: number, signature: readonly number[]): boolean => signature.every((byte, i) => bytes[at + i] === byte);

/** The bytes at the file's start that `archiveKind` needs. */
export const SIGNATURE_BYTES = 512;

/** What an archive is, from its first bytes: comics are often named .cbr and are ZIPs, or the other way round. Null if it is none. */
export function archiveKind(bytes: Uint8Array): ArchiveKind | null {
  if (startsWith(bytes, 0, [0x50, 0x4b, 0x03, 0x04]) || startsWith(bytes, 0, [0x50, 0x4b, 0x05, 0x06])) return 'zip';
  if (startsWith(bytes, 0, [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07])) return 'packed'; // "Rar!"
  if (startsWith(bytes, 0, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) return 'packed'; // "7z"
  if (startsWith(bytes, 257, [0x75, 0x73, 0x74, 0x61, 0x72])) return 'packed'; // "ustar"
  return null;
}

/** What is used of libarchive-wasm's module, whose own types need Emscripten's, which it doesn't bring. */
export interface Libarchive {
  module: { _malloc(size: number): number; _free(pointer: number): void; HEAP8: Int8Array<ArrayBuffer> };
  read_new_memory(pointer: number, size: number): number;
  /** The next entry, or 0 at the end or a header that can't be read. */
  read_next_entry(archive: number): number;
  read_has_encrypted_entries(archive: number): number;
  read_data(archive: number, pointer: number, size: number): number;
  read_data_skip(archive: number): number;
  /** '' or null if nothing went wrong. */
  error_string(archive: number): string | null;
  entry_filetype(entry: number): number;
  /** Null for a name that isn't text. */
  entry_pathname(entry: number): string | null;
  entry_size(entry: number): number;
  entry_is_encrypted(entry: number): number;
}

/** libarchive's file type for an ordinary file (AE_IFREG). */
const ORDINARY_FILE = 0o100000;

/**
 * Unpacks every ordinary file whose name `accept` takes, posting each that is whole. It ends by posting why it
 * stopped: null at the archive's end, `protected` for encrypted data, `too-large` past the limits,
 * else `damaged`. A WASM trap is thrown: nothing of libarchive can be used after it.
 */
export function unpackPages(
  libarchive: Libarchive,
  bytes: Uint8Array,
  accept: (name: string) => boolean,
  post: (message: UnpackMessage, transfer: ArrayBuffer[]) => void,
): void {
  let archive = 0;
  const end = (reason: ErrorCause | null): void => { post({ kind: 'end', reason }, []); };
  try {
    const source = libarchive.module._malloc(bytes.length);
    if (!source) {
      end('too-large');
      return;
    }
    libarchive.module.HEAP8.set(bytes, source);
    archive = libarchive.read_new_memory(source, bytes.length);
    let left = MAX_PAGES_BYTES;
    for (let i = 0; i < MAX_FILES; i++) {
      const entry = libarchive.read_next_entry(archive);
      if (!entry) {
        // The end, or a header it couldn't read: libarchive says which only in words.
        end(libarchive.read_has_encrypted_entries(archive) > 0 ? 'protected' : libarchive.error_string(archive) ? 'damaged' : null);
        return;
      }
      const name = libarchive.entry_pathname(entry)?.replace(/\\/g, '/') ?? '';
      const size = libarchive.entry_size(entry);
      if (libarchive.entry_filetype(entry) !== ORDINARY_FILE || size <= 0 || !accept(name)) {
        libarchive.read_data_skip(archive);
        continue;
      }
      if (libarchive.entry_is_encrypted(entry)) {
        end('protected');
        return;
      }
      const page = size <= MAX_PAGE_BYTES ? libarchive.module._malloc(size) : 0;
      if (!page) {
        // This page alone is too large: its place is kept, and the rest go on.
        post({ kind: 'page', name, bytes: null }, []);
        libarchive.read_data_skip(archive);
        continue;
      }
      left -= size;
      if (left < 0) {
        end('too-large');
        return;
      }
      if (libarchive.read_data(archive, page, size) !== size) {
        end('damaged');
        return;
      }
      // Copied out of the WASM heap, to move to the page.
      const copy = new Uint8Array(libarchive.module.HEAP8.slice(page, page + size).buffer);
      libarchive.module._free(page);
      post({ kind: 'page', name, bytes: copy }, [copy.buffer]);
    }
    end('too-large');
  } catch (err) {
    if (err instanceof WebAssembly.RuntimeError) throw err;
    end(archive && libarchive.read_has_encrypted_entries(archive) > 0 ? 'protected' : 'damaged');
  }
}
