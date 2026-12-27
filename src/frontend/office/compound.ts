/** Looks into a compound file (MS-CFB: what `.xls` is, and what Office puts an encrypted `.docx`, `.xlsx` or `.pptx` in). */

/** How one starts. */
const SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const HEADER_SIZE = 512;
/** Where the header lists the first sectors of the allocation table, and how many it has room for. */
const TABLE_LIST = 76;
const TABLE_LIST_LENGTH = 109;
/** Sector numbers from here up mean something else: the end of a chain, or no sector. */
const NO_SECTOR = 0xfffffffa;
const DIRECTORY_ENTRY = 128;
const NO_ENTRY = 0xffffffff;

export const isCompound = (bytes: Uint8Array): boolean => SIGNATURE.every((byte, i) => bytes[i] === byte);

/**
 * The names of what is at the top of the file: its own streams and folders, not those of a file put inside it. As many
 * as can be found: a damaged one is for whatever reads the whole file to refuse.
 */
export function topNames(bytes: Uint8Array): ReadonlySet<string> {
  const names = new Set<string>();
  if (!isCompound(bytes) || bytes.length < HEADER_SIZE) return names;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const shift = view.getUint16(30, true);
  if (shift !== 9 && shift !== 12) return names;
  const sectorSize = 2 ** shift;
  const sectors = Math.floor(bytes.length / sectorSize);
  const startOf = (sector: number): number => (sector + 1) * sectorSize;
  const has = (sector: number): boolean => sector < NO_SECTOR && startOf(sector) + sectorSize <= bytes.length;
  const perSector = sectorSize / 4;

  // The sectors of the allocation table: the header lists the first, and a chain of sectors the rest.
  const table: number[] = [];
  for (let i = 0; i < TABLE_LIST_LENGTH; i++) table.push(view.getUint32(TABLE_LIST + i * 4, true));
  let more = view.getUint32(68, true);
  for (let i = 0; i < sectors && has(more); i++) {
    for (let at = 0; at < perSector - 1; at++) table.push(view.getUint32(startOf(more) + at * 4, true));
    more = view.getUint32(startOf(more) + sectorSize - 4, true);
  }
  const next = (sector: number): number => {
    const part = table[Math.floor(sector / perSector)] ?? NO_SECTOR;
    return has(part) ? view.getUint32(startOf(part) + (sector % perSector) * 4, true) : NO_SECTOR;
  };

  /** Where each sector of the directory is. */
  const directory: number[] = [];
  for (let sector = view.getUint32(48, true); directory.length < sectors && has(sector); sector = next(sector)) directory.push(startOf(sector));
  const perDirectorySector = sectorSize / DIRECTORY_ENTRY;
  const entryAt = (id: number): number | null => {
    const sector = directory[Math.floor(id / perDirectorySector)];
    return sector === undefined ? null : sector + (id % perDirectorySector) * DIRECTORY_ENTRY;
  };

  // The first entry is the file itself. What is in it is a tree: each entry leads to two more beside it.
  const root = entryAt(0);
  const waiting = root === null ? [] : [view.getUint32(root + 76, true)];
  const seen = new Set<number>();
  for (let id = waiting.pop(); id !== undefined; id = waiting.pop()) {
    if (id === NO_ENTRY || seen.has(id)) continue;
    seen.add(id);
    const at = entryAt(id);
    if (at === null) continue;
    const length = Math.min(64, view.getUint16(at + 64, true));
    names.add(new TextDecoder('utf-16le').decode(bytes.subarray(at, at + Math.max(0, length - 2))));
    waiting.push(view.getUint32(at + 68, true), view.getUint32(at + 72, true));
  }
  return names;
}
