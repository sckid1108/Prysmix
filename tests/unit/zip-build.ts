import { crc32, deflateRawSync } from 'node:zlib';
import type { FileSource } from '../../src/shared/bridge';

export interface ZipPart {
  name: string;
  data: Uint8Array | string;
  /** Stored as it is, not deflated. */
  stored?: boolean;
  /** Flag bits beyond UTF-8 names: 1 is encrypted. */
  flags?: number;
  /** Another compression method than the one its data is in. */
  method?: number;
  /** The size its directory entry claims, if not the true one. */
  claimedSize?: number;
  /** The CRC-32 its headers claim, if not the true one. */
  claimedCrc?: number;
  /** Its CRC and sizes come after its data, as a writer that can't seek back leaves them, with the descriptor's own signature or not. */
  descriptor?: 'signed' | 'bare';
}

const u16 = (n: number): number[] => [n & 255, (n >> 8) & 255];
const u32 = (n: number): number[] => [...u16(n & 0xffff), ...u16(Math.floor(n / 65_536))];

/** A ZIP file of `parts`, in order, with `comment` at its end and `lead` before it. */
export function zip(parts: readonly ZipPart[], { comment = '', lead = 0, zip64 = false } = {}): Uint8Array {
  const out: number[] = new Array<number>(lead).fill(0x20);
  const directory: number[] = [];
  for (const part of parts) {
    const data = typeof part.data === 'string' ? new TextEncoder().encode(part.data) : part.data;
    const packed = part.stored ? data : new Uint8Array(deflateRawSync(data));
    const name = [...new TextEncoder().encode(part.name)];
    const method = part.method ?? (part.stored ? 0 : 8);
    const sums = [...u32(part.claimedCrc ?? crc32(data)), ...u32(packed.length), ...u32(part.claimedSize ?? data.length)];
    const fields = (local: boolean): number[] => [...u16(0x0800 | (part.flags ?? 0) | (part.descriptor ? 8 : 0)), ...u16(method), ...u32(0), ...(local && part.descriptor ? new Array<number>(12).fill(0) : sums), ...u16(name.length)];
    const offset = out.length - lead;
    // The local header has an extra field the directory's doesn't, as real writers do.
    out.push(...u32(0x04034b50), ...u16(20), ...fields(true), ...u16(4), ...name, 0xfe, 0xca, 0, 0);
    for (const byte of packed) out.push(byte);
    if (part.descriptor) out.push(...(part.descriptor === 'signed' ? u32(0x08074b50) : []), ...sums);
    const extra = zip64 ? [...u16(1), ...u16(8), ...u32(offset), ...u32(0)] : [];
    directory.push(...u32(0x02014b50), ...u16(20), ...u16(20), ...fields(false), ...u16(extra.length), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(zip64 ? 0xffffffff : offset), ...name, ...extra);
  }
  const start = out.length - lead;
  out.push(...directory);
  if (zip64) {
    const record = out.length - lead;
    out.push(...u32(0x06064b50), ...u32(44), ...u32(0), ...u16(45), ...u16(45), ...u32(0), ...u32(0));
    for (const n of [parts.length, parts.length, directory.length, start]) out.push(...u32(n), ...u32(0));
    out.push(...u32(0x07064b50), ...u32(0), ...u32(record), ...u32(0), ...u32(1));
  }
  const count = zip64 ? 0xffff : parts.length;
  out.push(...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(count), ...u16(count), ...u32(zip64 ? 0xffffffff : directory.length), ...u32(zip64 ? 0xffffffff : start), ...u16(comment.length), ...new TextEncoder().encode(comment));
  return Uint8Array.from(out);
}

/** Bytes as an opened file, noting every read. */
export function sourceOf(bytes: Uint8Array): FileSource & { reads: [number, number][] } {
  const reads: [number, number][] = [];
  return {
    size: bytes.length,
    reads,
    read: (offset, length) => {
      reads.push([offset, length]);
      return Promise.resolve(bytes.slice(offset, offset + length));
    },
  };
}
