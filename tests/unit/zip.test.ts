import { describe, expect, it } from 'vitest';
import { MAX_ZIP_ENTRIES, openZip, recoverZip, type ZipArchive } from '../../src/frontend/archives/zip';
import type { ViewerError } from '../../src/frontend/viewers/types';
import { sourceOf, zip, type ZipPart } from './zip-build';

const text = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);
const open = (parts: readonly ZipPart[], options?: Parameters<typeof zip>[1]) => openZip(sourceOf(zip(parts, options)));
/** The bytes of the file called `name`, the first if there are more. */
async function read(archive: ZipArchive, name: string, limit = 5000): Promise<Uint8Array> {
  const entry = archive.entries.find((e) => e.name === name);
  if (!entry) throw new Error(`No ${name}`);
  return archive.read(entry, limit);
}
async function reason(promise: Promise<unknown>): Promise<string> {
  const err = await promise.then(() => null, (e: unknown) => e);
  expect(err).toMatchObject({ name: 'ViewerError' });
  return (err as ViewerError).reason;
}
const PARTS: ZipPart[] = [{ name: 'a.txt', data: 'alpha '.repeat(500) }, { name: 'deep/b ü.txt', data: 'beta', stored: true }];

describe('openZip', () => {
  it('lists the files and reads each, deflated or stored', async () => {
    const archive = await open([...PARTS, { name: 'deep/', data: '' }]);
    expect(archive.entries.map((e) => [e.name, e.size])).toEqual([['a.txt', 3000], ['deep/b ü.txt', 4]]);
    expect(text(await read(archive, 'a.txt', 5000))).toBe('alpha '.repeat(500));
    expect(text(await read(archive, 'deep/b ü.txt', 5000))).toBe('beta');
  });

  it('reads only the file asked for, not the archive', async () => {
    const source = sourceOf(zip([{ name: 'big.bin', data: new Uint8Array(200_000).map((_, i) => (i * 7919) >> 3), stored: true }, ...PARTS]));
    const archive = await openZip(source);
    source.reads.length = 0;
    await read(archive, 'a.txt', 5000);
    expect(source.reads.reduce((sum, [, length]) => sum + length, 0)).toBeLessThan(1000);
  });

  it('finds the directory behind a comment, after data before the archive, and in a ZIP64 one', async () => {
    for (const options of [{ comment: 'Scanned in 2026. PK' }, { lead: 77 }, { zip64: true }, { zip64: true, lead: 5 }]) {
      const archive = await open(PARTS, options);
      expect(text(await read(archive, 'deep/b ü.txt', 100)), JSON.stringify(options)).toBe('beta');
    }
  });

  it('gives a file that is no ZIP, or a cut-off one, the damaged card', async () => {
    expect(await reason(openZip(sourceOf(new Uint8Array(100))))).toBe('damaged');
    expect(await reason(openZip(sourceOf(new Uint8Array())))).toBe('damaged');
    expect(await reason(openZip(sourceOf(zip(PARTS).slice(0, -30))))).toBe('damaged');
  });

  it('gives an entry that is broken or packed another way the damaged card', async () => {
    const archive = await open([{ name: 'x', data: 'x', method: 14 }, { name: 'y', data: Uint8Array.of(1, 2, 3, 4), stored: true, method: 8, claimedSize: 100 }]);
    for (const name of ['x', 'y']) expect(await reason(read(archive, name)), name).toBe('damaged');
  });

  it('gives an encrypted entry the protected card', async () => {
    const archive = await open([{ name: 'x', data: 'x', flags: 1 }]);
    expect(archive.entries[0]?.encrypted).toBe(true);
    expect(await reason(read(archive, 'x', 1000))).toBe('protected');
  });

  it('refuses an entry over the limit, whether it says so or not', async () => {
    const archive = await open([{ name: 'honest', data: 'a'.repeat(5000) }, { name: 'bomb', data: 'a'.repeat(5_000_000), claimedSize: 10 }]);
    expect(await reason(read(archive, 'honest', 4999))).toBe('too-large');
    expect(await reason(read(archive, 'bomb', 1000))).toBe('damaged');
  });

  it('refuses more files than the limit', async () => {
    const bytes = zip(PARTS);
    new DataView(bytes.buffer).setUint16(bytes.length - 22 + 10, 0xfffe, true);
    // More files claimed than the directory holds: it is damaged, not read past its end.
    expect(await reason(openZip(sourceOf(bytes)))).toBe('damaged');
    expect(MAX_ZIP_ENTRIES).toBeGreaterThan(65_535);
  });

  it.each([true, false])("gives a file whose bytes aren't the ones that were packed the damaged card, but not its neighbour (stored: %s)", async (stored) => {
    const bytes = zip([{ name: 'a', data: 'ABC'.repeat(50), stored, claimedCrc: 0x1234 }, { name: 'b', data: 'good', stored }, { name: 'empty', data: '', stored }]);
    const archive = await openZip(sourceOf(bytes));
    expect(await reason(read(archive, 'a'))).toBe('damaged');
    expect(text(await read(archive, 'b'))).toBe('good');
    expect(text(await read(archive, 'empty'))).toBe('');
    // One changed byte of a stored file, its length the same.
    const changed = zip([{ name: 'a', data: 'ABC', stored: true }]);
    changed[changed.indexOf(0x43, 30)] = 0x44;
    expect(await reason(read(await openZip(sourceOf(changed)), 'a'))).toBe('damaged');
  });

  it('reads files whose sizes follow their data', async () => {
    const archive = await open(PARTS.map((part) => ({ ...part, descriptor: 'signed' as const })));
    expect(text(await read(archive, 'a.txt'))).toBe('alpha '.repeat(500));
  });

  it('reads each of two files with one name', async () => {
    const archive = await open([{ name: '1.png', data: 'A' }, { name: '1.png', data: 'B' }]);
    expect(await Promise.all(archive.entries.map(async (entry) => text(await archive.read(entry, 10))))).toEqual(['A', 'B']);
  });
});

describe('recoverZip', () => {
  /** Bytes that don't pack, so that a cut falls where it is meant to. */
  const noise = (seed: number): Uint8Array => {
    let x = seed;
    return new Uint8Array(3000).map(() => (x = (x * 48_271) % 2_147_483_647) >> 8);
  };
  const parts: ZipPart[] = [{ name: 'a', data: noise(1) }, { name: 'dir/', data: '' }, { name: 'dir/b', data: noise(2) }, { name: 'c', data: noise(3) }];
  const contents = async (archive: ZipArchive): Promise<[string, boolean][]> => Promise.all(archive.entries.map(async (entry): Promise<[string, boolean]> => {
    const want = parts.find(({ name }) => name === entry.name)?.data as Uint8Array;
    return [entry.name, Buffer.from(await archive.read(entry, 5000)).equals(want)];
  }));

  it.each([undefined, 'signed', 'bare'] as const)('finds the whole files of an archive that lost its directory, or was cut inside a file (descriptor: %s)', async (descriptor) => {
    const whole = zip(parts.map((part) => ({ ...part, descriptor })));
    const noEnd = whole.slice(0, -22);
    expect(await reason(openZip(sourceOf(noEnd)))).toBe('damaged');
    expect(await contents(await recoverZip(sourceOf(noEnd)))).toEqual([['a', true], ['dir/b', true], ['c', true]]);
    expect(await contents(await recoverZip(sourceOf(whole.slice(0, 8000))))).toEqual([['a', true], ['dir/b', true]]);
  });

  it('finds none where there is no whole file, reading the file no more than about once', async () => {
    const source = sourceOf(zip([{ name: 'a', data: noise(1), descriptor: 'signed' }]).slice(0, 2000));
    expect((await recoverZip(source)).entries).toEqual([]);
    expect(source.reads.reduce((sum, [, length]) => sum + length, 0)).toBeLessThan(3 * 2000);
    expect((await recoverZip(sourceOf(new Uint8Array(500)))).entries).toEqual([]);
  });
});
