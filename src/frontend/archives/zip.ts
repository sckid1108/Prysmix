/**
 * Reads ZIP files: comics (.cbz) and e-books (.epub, .fbz). The directory at the archive's end is
 * read when it is opened, and each file inside only when it's asked for, so a large comic opens as
 * fast as a small one. Inflating is the WebView's own (DecompressionStream).
 */
import type { FileSource } from '../../shared/bridge';
import { ViewerError } from '../viewers/types';

/** A file in an archive. Two may have the same name, so it is read by this, never by its name. */
export interface ZipEntry {
  /** Its path in the archive, with `/` between folders. */
  readonly name: string;
  /** Its size unpacked, as the archive says. */
  readonly size: number;
  readonly encrypted: boolean;
  /** The CRC-32 of its bytes, as the archive says. */
  readonly crc: number;
  /** Its size as packed, how it is packed, and where its local header is in the file. */
  readonly packed: number;
  readonly method: number;
  readonly offset: number;
}

export interface ZipArchive {
  /** Every file, in the archive's order. Folders are left out. */
  readonly entries: readonly ZipEntry[];
  /**
   * The bytes of one of `entries`. Rejects with a ViewerError: `too-large` if it is over `limit` bytes
   * unpacked, `protected` if it is encrypted, else `damaged`, also if its bytes aren't the ones packed.
   */
  read(entry: ZipEntry, limit: number): Promise<Uint8Array<ArrayBuffer>>;
  /** Rejects as `read` does if one of `entries` isn't whole, without keeping its bytes: for a file that something else will unpack. */
  check(entry: ZipEntry): Promise<void>;
}

/** The most files an archive may list, and the most bytes its directory may take. */
export const MAX_ZIP_ENTRIES = 100_000;
const MAX_DIRECTORY_BYTES = 64 * 1024 * 1024;

const END = 0x06054b50;
const END_SIZE = 22;
const MAX_COMMENT = 0xffff;
const END64_LOCATOR = 0x07064b50;
const END64_LOCATOR_SIZE = 20;
const END64 = 0x06064b50;
const END64_SIZE = 56;
const DIRECTORY_ENTRY = 0x02014b50;
const DIRECTORY_ENTRY_SIZE = 46;
const LOCAL_HEADER = 0x04034b50;
const LOCAL_HEADER_SIZE = 30;
const DESCRIPTOR = 0x08074b50;
/** The value a 32-bit field holds when the true one is in the ZIP64 extra field. */
const IN_ZIP64 = 0xffffffff;
const STORED = 0;
const DEFLATED = 8;

const damaged = (): ViewerError => new ViewerError('damaged');
const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i;
  for (let bit = 0; bit < 8; bit++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  return c;
});

/** The bytes' CRC-32, which tells a file that was changed by accident. `before` is that of the bytes before them, if any. */
function crc32(bytes: Uint8Array, before = 0): number {
  let c = before ^ 0xffffffff;
  for (const byte of bytes) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A 64-bit field as a number. Past what a number holds exactly, no file is that large. */
function uint64(view: DataView, at: number): number {
  const value = Number(view.getBigUint64(at, true));
  if (!Number.isSafeInteger(value)) throw damaged();
  return value;
}

/** Exactly `length` bytes from `offset`, or `damaged`: a source gives fewer near the file's end. */
async function readExactly(source: FileSource, offset: number, length: number): Promise<Uint8Array> {
  if (offset < 0 || offset + length > source.size) throw damaged();
  const bytes = await source.read(offset, length);
  if (bytes.length !== length) throw damaged();
  return bytes;
}

/** Where the directory is, and how many files it lists. `base` is where the archive starts in the file. */
interface Directory {
  offset: number;
  size: number;
  count: number;
  base: number;
}

async function findDirectory(source: FileSource): Promise<Directory> {
  const tailStart = Math.max(0, source.size - END_SIZE - MAX_COMMENT);
  const tail = await readExactly(source, tailStart, source.size - tailStart);
  const view = viewOf(tail);
  for (let at = tail.length - END_SIZE; at >= 0; at--) {
    if (view.getUint32(at, true) !== END || at + END_SIZE + view.getUint16(at + 20, true) > tail.length) continue;
    const end = tailStart + at;
    const count = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 12, true);
    const offset = view.getUint32(at + 16, true);
    if (count !== 0xffff && size !== IN_ZIP64 && offset !== IN_ZIP64) return { offset: end - size, size, count, base: end - size - offset };
    // A ZIP64 archive's own end record is just before its locator, which is just before this one.
    if (end < END64_LOCATOR_SIZE + END64_SIZE) throw damaged();
    const records = viewOf(await readExactly(source, end - END64_LOCATOR_SIZE - END64_SIZE, END64_LOCATOR_SIZE + END64_SIZE));
    if (records.getUint32(END64_SIZE, true) !== END64_LOCATOR) return { offset: end - size, size, count, base: end - size - offset };
    if (records.getUint32(0, true) !== END64) throw damaged();
    const size64 = uint64(records, 40);
    const start = end - END64_LOCATOR_SIZE - END64_SIZE - size64;
    return { offset: start, size: size64, count: uint64(records, 32), base: start - uint64(records, 48) };
  }
  throw damaged();
}

/** Names are UTF-8 where the entry says so, or where they read as it; older ones are taken as Latin letters. */
function decodeName(bytes: Uint8Array): string {
  let name: string;
  try {
    name = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    name = new TextDecoder('windows-1252').decode(bytes);
  }
  return name.replace(/\\/g, '/');
}

/**
 * The values given, those that a 32-bit field had no room for taken in turn from the ZIP64 field of the
 * extra data between `from` and `to`: it holds only those, always in the same order.
 */
function fromZip64(view: DataView, from: number, to: number, values: number[]): number[] {
  for (let extra = from; extra + 4 <= to; extra += 4 + view.getUint16(extra + 2, true)) {
    if (view.getUint16(extra, true) !== 1) continue;
    let field = extra + 4;
    const end = Math.min(to, field + view.getUint16(extra + 2, true));
    return values.map((value) => {
      if (value !== IN_ZIP64 || field + 8 > end) return value;
      field += 8;
      return uint64(view, field - 8);
    });
  }
  return values;
}

function parseDirectory(bytes: Uint8Array, { count, base }: Directory): ZipEntry[] {
  const view = viewOf(bytes);
  const entries: ZipEntry[] = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    if (at + DIRECTORY_ENTRY_SIZE > bytes.length || view.getUint32(at, true) !== DIRECTORY_ENTRY) throw damaged();
    const flags = view.getUint16(at + 8, true);
    const nameEnd = at + DIRECTORY_ENTRY_SIZE + view.getUint16(at + 28, true);
    const extraEnd = nameEnd + view.getUint16(at + 30, true);
    if (extraEnd > bytes.length) throw damaged();
    const [size = 0, packed = 0, offset = 0] = fromZip64(view, nameEnd, extraEnd, [24, 20, 42].map((field) => view.getUint32(at + field, true)));
    const name = decodeName(bytes.subarray(at + DIRECTORY_ENTRY_SIZE, nameEnd));
    if (!name.endsWith('/')) entries.push({ name, size, packed, offset: base + offset, crc: view.getUint32(at + 16, true), method: view.getUint16(at + 10, true), encrypted: (flags & 1) !== 0 });
    at = extraEnd + view.getUint16(at + 32, true);
  }
  return entries;
}

/** Inflates `packed` a piece at a time, into exactly `size` bytes, or `damaged`: it stops as soon as there would be more. */
async function inflate(packed: Uint8Array<ArrayBuffer>, size: number, take: (piece: Uint8Array, at: number) => void): Promise<void> {
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  // Their failure comes out of the reader too, where it's handled.
  writer.write(packed).catch(() => undefined);
  writer.close().catch(() => undefined);
  const reader = stream.readable.getReader();
  let at = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (at + value.length > size) throw damaged();
      take(value, at);
      at += value.length;
    }
  } catch {
    void reader.cancel().catch(() => undefined);
    throw damaged();
  }
  if (at !== size) throw damaged();
}

/** An archive of these entries, each read from `source` when it is asked for. */
function archiveOf(source: FileSource, entries: ZipEntry[]): ZipArchive {
  /** The entry's bytes as they are packed. */
  const packedOf = async (entry: ZipEntry): Promise<Uint8Array<ArrayBuffer>> => {
    if (entry.encrypted) throw new ViewerError('protected');
    if (entry.method !== STORED && entry.method !== DEFLATED) throw damaged();
    // Packed data is no larger than its file but for a little overhead, so nothing longer is worth reading.
    if (entry.method === STORED ? entry.packed !== entry.size : entry.packed > entry.size * 1.01 + 1024) throw damaged();
    const header = viewOf(await readExactly(source, entry.offset, LOCAL_HEADER_SIZE));
    if (header.getUint32(0, true) !== LOCAL_HEADER) throw damaged();
    const start = entry.offset + LOCAL_HEADER_SIZE + header.getUint16(26, true) + header.getUint16(28, true);
    return await readExactly(source, start, entry.packed) as Uint8Array<ArrayBuffer>;
  };
  return {
    entries,
    async read(entry, limit) {
      if (!entry.encrypted && entry.size > limit) throw new ViewerError('too-large');
      let bytes = await packedOf(entry);
      if (entry.method === DEFLATED) {
        const out = new Uint8Array(entry.size);
        await inflate(bytes, entry.size, (piece, at) => { out.set(piece, at); });
        bytes = out;
      }
      if (crc32(bytes) !== entry.crc) throw damaged();
      return bytes;
    },
    async check(entry) {
      const packed = await packedOf(entry);
      let crc = 0;
      if (entry.method === DEFLATED) await inflate(packed, entry.size, (piece) => { crc = crc32(piece, crc); });
      else crc = crc32(packed);
      if (crc !== entry.crc) throw damaged();
    },
  };
}

/** Opens a ZIP file, reading its directory. Rejects with a ViewerError (`damaged`, `too-large`), or as `source.read` does. */
export async function openZip(source: FileSource): Promise<ZipArchive> {
  const directory = await findDirectory(source);
  if (directory.count > MAX_ZIP_ENTRIES || directory.size > MAX_DIRECTORY_BYTES) throw new ViewerError('too-large');
  return archiveOf(source, parseDirectory(await readExactly(source, directory.offset, directory.size), directory));
}

/** The most bytes looked through, in all, for the ends of files whose headers don't give their sizes. */
const MAX_SCAN_BYTES = 512 * 1024 * 1024;
const SCAN_CHUNK = 1024 * 1024;
/** The longest record that follows a file (its signature, its CRC, and its sizes in 64 bits), and the signature after it. */
const MAX_DESCRIPTOR = 28;

/** What a file's descriptor, after its data, says of it, and where it ends. */
interface Descriptor {
  crc: number;
  packed: number;
  size: number;
  end: number;
}

/**
 * The descriptor of the file whose data starts at `start`, which is the only place its sizes are: the first
 * that gives as its packed size how far it is from there. It may have a signature of its own, or none, and
 * then the next header is what shows where it is. Null if there is none before the file ends, or `budget` does.
 */
async function findDescriptor(source: FileSource, start: number, budget: { left: number }): Promise<Descriptor | null> {
  for (let from = start; from < source.size && budget.left > 0; from += SCAN_CHUNK) {
    // A little either side, so that no record is split between two reads.
    const base = Math.max(start, from - MAX_DESCRIPTOR);
    const window = await readExactly(source, base, Math.min(source.size, from + SCAN_CHUNK + MAX_DESCRIPTOR) - base);
    budget.left -= SCAN_CHUNK;
    const view = viewOf(window);
    /** The CRC and sizes at `at`, in 32 or 64 bits, if they are of the data that ends at `dataEnd`. */
    const recordAt = (at: number, dataEnd: number, wide: boolean): Descriptor | null => {
      const length = wide ? 20 : 12;
      if (at < 0 || at + length > window.length) return null;
      const packed = base + dataEnd - start;
      if (wide ? view.getBigUint64(at + 4, true) !== BigInt(packed) : view.getUint32(at + 4, true) !== packed) return null;
      return { crc: view.getUint32(at, true), packed, size: wide ? Number(view.getBigUint64(at + 12, true)) : view.getUint32(at + 8, true), end: base + at + length };
    };
    /** Whether a header comes next, or what there is of the file ends. */
    const isEnd = ({ end }: Descriptor): boolean => end - base + 4 > window.length || [LOCAL_HEADER, DIRECTORY_ENTRY].includes(view.getUint32(end - base, true));
    /** The record after a signature. In 64 bits it reads as one in 32 whose size is 0, so what follows it tells. */
    const signedAt = (at: number): Descriptor | null => {
      const [short, long] = [recordAt(at + 4, at, false), recordAt(at + 4, at, true)];
      return long && !(short && isEnd(short)) ? long : short;
    };
    for (let at = window.indexOf(0x50); at >= 0 && at + 4 <= window.length; at = window.indexOf(0x50, at + 1)) {
      const signature = view.getUint32(at, true);
      const found = signature === DESCRIPTOR ? signedAt(at)
        : signature === LOCAL_HEADER || signature === DIRECTORY_ENTRY ? recordAt(at - 20, at - 20, true) ?? recordAt(at - 12, at - 12, false)
          : null;
      if (found) return found;
    }
  }
  return null;
}

/** The bytes read at first of a file's local header: its names are seldom longer. */
const HEADER_BYTES = LOCAL_HEADER_SIZE + 512;

/**
 * The files of a ZIP whose directory is gone or can't be read, as in one cut short: each is found by the
 * header before it, from the start on, and those that are whole are the archive's. It goes through the
 * file once, reading only headers where they say how long each file is, and stops at the first place that
 * makes no sense. Rejects only as `source.read` does.
 */
export async function recoverZip(source: FileSource): Promise<ZipArchive> {
  const entries: ZipEntry[] = [];
  const budget = { left: MAX_SCAN_BYTES };
  let offset = 0;
  while (entries.length < MAX_ZIP_ENTRIES && offset + LOCAL_HEADER_SIZE <= source.size) {
    let bytes = await readExactly(source, offset, Math.min(HEADER_BYTES, source.size - offset));
    let view = viewOf(bytes);
    if (view.getUint32(0, true) !== LOCAL_HEADER) break;
    const flags = view.getUint16(6, true);
    const nameEnd = LOCAL_HEADER_SIZE + view.getUint16(26, true);
    const start = nameEnd + view.getUint16(28, true);
    if (offset + start > source.size) break;
    if (start > bytes.length) {
      bytes = await readExactly(source, offset, start);
      view = viewOf(bytes);
    }
    const name = decodeName(bytes.subarray(LOCAL_HEADER_SIZE, nameEnd));
    let crc = view.getUint32(14, true);
    let [size = 0, packed = 0] = fromZip64(view, nameEnd, start, [view.getUint32(22, true), view.getUint32(18, true)]);
    const described = (flags & 8) !== 0;
    let next = offset + start + packed;
    if (described) {
      const found = await findDescriptor(source, offset + start, budget);
      if (!found) break;
      ({ crc, size, packed, end: next } = found);
    }
    if (next > source.size) break;
    if (!name.endsWith('/')) entries.push({ name, size, packed, offset, crc, method: view.getUint16(8, true), encrypted: (flags & 1) !== 0 });
    offset = next;
  }
  return archiveOf(source, entries);
}
