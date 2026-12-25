import { describe, expect, it } from 'vitest';
import { fragment, trackStart } from '../../src/frontend/media/mp4';

/** The boxes in `bytes`, by their path, each with its body. */
function boxes(bytes: Uint8Array, path = ''): Map<string, Uint8Array> {
  const HOLDERS: Record<string, number> = { moov: 0, trak: 0, mdia: 0, minf: 0, stbl: 0, mvex: 0, moof: 0, traf: 0, dinf: 0, stsd: 8, avc1: 78, Opus: 28 };
  const found = new Map<string, Uint8Array>();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 0;
  while (at < bytes.length) {
    const size = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (size < 8 || at + size > bytes.length) throw new Error(`${path}/${type} is ${String(size)} bytes long, with ${String(bytes.length - at)} left`);
    const body = bytes.subarray(at + 8, at + size);
    found.set(`${path}/${type}`, body);
    const skip = HOLDERS[type];
    if (skip !== undefined) for (const [inner, value] of boxes(body.subarray(skip), `${path}/${type}`)) found.set(inner, value);
    at += size;
  }
  return found;
}
const u32 = (bytes: Uint8Array | undefined, at: number): number => {
  if (!bytes) throw new Error('no such box');
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(at);
};
const u16 = (bytes: Uint8Array | undefined, at: number): number => u32(bytes, at) >>> 16;

describe('trackStart', () => {
  const config = Uint8Array.of(1, 100, 0, 30, 255);

  it('describes a picture track: its size, its encoder\'s own record and the shape of its pixels', () => {
    const all = boxes(trackStart({ kind: 'video', width: 720, height: 576, aspect: 16 / 15, turn: 0, config }));
    const entry = all.get('/moov/trak/mdia/minf/stbl/stsd/avc1');
    expect([u16(entry, 24), u16(entry, 26)]).toEqual([720, 576]);
    expect([...all.get('/moov/trak/mdia/minf/stbl/stsd/avc1/avcC') ?? []]).toEqual([...config]);
    const pasp = all.get('/moov/trak/mdia/minf/stbl/stsd/avc1/pasp');
    expect(u32(pasp, 0) / u32(pasp, 4)).toBeCloseTo(16 / 15, 3);
  });

  it('describes a sound track from the encoder\'s OpusHead', () => {
    // RFC 7845: version 1, 2 channels, 312 samples to skip, 48 kHz, no gain, family 0, all little-endian.
    const head = Uint8Array.of(...new TextEncoder().encode('OpusHead'), 1, 2, 0x38, 0x01, 0x80, 0xbb, 0, 0, 0, 0, 0);
    const all = boxes(trackStart({ kind: 'audio', config: head }));
    // "Encapsulation of Opus in ISO Base Media File Format" 4.3.2: version 0, and big-endian.
    expect([...all.get('/moov/trak/mdia/minf/stbl/stsd/Opus/dOps') ?? []]).toEqual([0, 2, 0x01, 0x38, 0, 0, 0xbb, 0x80, 0, 0, 0]);
  });
});

describe('fragment', () => {
  const samples = [
    { bytes: Uint8Array.of(1, 2, 3), time: 5_000_000_000, duration: 3600, key: true },
    { bytes: Uint8Array.of(4, 5), time: 5_000_003_600, duration: 1800, key: false },
  ];
  const piece = fragment(7, samples);
  const all = boxes(piece);

  it('says where in the film it goes, past 32 bits too', () => {
    const tfdt = all.get('/moof/traf/tfdt');
    expect(tfdt?.[0]).toBe(1);
    expect(u32(tfdt, 4) * 2 ** 32 + u32(tfdt, 8)).toBe(5_000_000_000);
    expect(u32(all.get('/moof/mfhd'), 4)).toBe(7);
  });

  it('gives each sample its length, size and whether it stands alone, and where the first begins', () => {
    const trun = all.get('/moof/traf/trun');
    expect(u32(trun, 4)).toBe(2);
    const offset = u32(trun, 8);
    expect([...piece.subarray(offset, offset + 5)]).toEqual([1, 2, 3, 4, 5]);
    expect([u32(trun, 12), u32(trun, 16), u32(trun, 24), u32(trun, 28)]).toEqual([3600, 3, 1800, 2]);
    // sample_is_non_sync_sample (ISO/IEC 14496-12, 8.8.3.1).
    expect([u32(trun, 20) & 0x10000, u32(trun, 32) & 0x10000]).toEqual([0, 0x10000]);
  });
});
