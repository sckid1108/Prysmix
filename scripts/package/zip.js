// A small zip writer and reader, so the release zip needs no tool beyond Node.
// It writes deflated files, folders and symlinks with their Unix permissions (so Linux and macOS keep
// the executable bits, and a macOS .app keeps its symlinks), UTF-8 names and a fixed timestamp, which
// makes the same input give the same zip.
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const UTF8_NAMES = 0x0800;
const MAX = 0xffffffff;
// 1980-01-01 00:00, the earliest time a zip can hold.
const DOS_TIME = 0;
const DOS_DATE = 0x21;
const S_IFMT = 0o170000;
const S_IFDIR = 0o040000;
const S_IFREG = 0o100000;
const S_IFLNK = 0o120000;
const TYPES = { [S_IFDIR]: 'dir', [S_IFREG]: 'file', [S_IFLNK]: 'link' };

/**
 * Builds a zip from entries: { name, data, mode } for a file, { name, mode } with a name ending in "/"
 * for a folder, and { name, data, mode, link: true } for a symlink, whose data is the link's target
 * (stored, not deflated, as unzip tools expect). `mode` is the Unix permission bits (for example 0o755).
 */
export function zip(entries) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const { name, data = Buffer.alloc(0), mode, link = false } of entries) {
    const isDir = name.endsWith('/');
    const stored = isDir || link;
    const body = stored ? data : deflateRawSync(data);
    const label = Buffer.from(name, 'utf8');
    if (offset > MAX || data.length > MAX || body.length > MAX) throw new Error(`${name} is too big for a zip without zip64`);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(UTF8_NAMES, 6);
    local.writeUInt16LE(stored ? 0 : 8, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(isDir ? 0 : crc32(data), 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(label.length, 26);
    parts.push(local, label, body);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(CENTRAL, 0);
    entry.writeUInt16LE((3 << 8) | 20, 4); // made on Unix, so the permissions below are read
    local.copy(entry, 6, 4, 30); // version needed, flags, method, time, date, crc, sizes, name length
    entry.writeUInt32LE((((isDir ? S_IFDIR : link ? S_IFLNK : S_IFREG) | mode) << 16) >>> 0, 38);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, label);
    offset += local.length + label.length + body.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(END, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

/**
 * The entries of a zip made by zip(), read from its central directory: [{ name, type, mode, size }],
 * where type is "file", "dir" or "link".
 */
export function list(buffer) {
  return directory(buffer).map(({ name, type, mode, size }) => ({ name, type, mode, size }));
}

/**
 * The same with each entry's `data`, unpacked. Throws if any isn't what was packed: of another length or checksum than
 * the directory says, or not where it says.
 */
export function unpack(buffer) {
  return directory(buffer).map(({ name, type, mode, size, packed, crc, offset }) => {
    const broken = () => new Error(`${name} is damaged`);
    if (offset + 30 > buffer.length || buffer.readUInt32LE(offset) !== LOCAL) throw broken();
    const nameLength = buffer.readUInt16LE(offset + 26);
    const start = offset + 30 + nameLength + buffer.readUInt16LE(offset + 28);
    if (buffer.toString('utf8', offset + 30, offset + 30 + nameLength) !== name || start + packed > buffer.length) throw broken();
    const body = buffer.subarray(start, start + packed);
    let data;
    try {
      data = buffer.readUInt16LE(offset + 8) === 0 ? body : inflateRawSync(body, { maxOutputLength: Math.max(1, size) });
    } catch {
      throw broken();
    }
    if (data.length !== size || crc32(data) !== crc) throw broken();
    return { name, type, mode, size, data };
  });
}

/** What the central directory says of each entry. */
function directory(buffer) {
  const end = buffer.lastIndexOf(Buffer.from(new Uint32Array([END]).buffer));
  if (end < 0) throw new Error('not a zip file');
  const count = buffer.readUInt16LE(end + 10);
  let at = buffer.readUInt32LE(end + 16);
  const found = [];
  for (let i = 0; i < count; i++) {
    const nameLength = buffer.readUInt16LE(at + 28);
    const extra = buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
    const unix = buffer.readUInt32LE(at + 38) >>> 16;
    found.push({
      name: buffer.toString('utf8', at + 46, at + 46 + nameLength),
      type: TYPES[unix & S_IFMT],
      mode: unix & 0o7777,
      size: buffer.readUInt32LE(at + 24),
      packed: buffer.readUInt32LE(at + 20),
      crc: buffer.readUInt32LE(at + 16),
      offset: buffer.readUInt32LE(at + 42),
    });
    at += 46 + nameLength + extra;
  }
  return found;
}
