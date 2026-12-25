/**
 * Writes fragmented MP4 (ISO/IEC 14496-12) for a SourceBuffer: one track of H.264 or Opus, as the WebView's
 * own encoders give them. A track's start is written once, then its samples a run at a time.
 */

/** Ticks a second for each kind of track. */
export const VIDEO_SCALE = 90_000;
export const AUDIO_SCALE = 48_000;

export type Track =
  | {
    kind: 'video';
    width: number;
    height: number;
    /** How wide a pixel is for its height. */
    aspect: number;
    /** How far the picture is to be turned clockwise, in degrees: 0, 90, 180 or 270. */
    turn: number;
    /** The encoder's AVCDecoderConfigurationRecord. */
    config: Uint8Array;
  }
  | {
    kind: 'audio';
    /** The encoder's OpusHead (RFC 7845, 5.1). */
    config: Uint8Array;
  };

/** One encoded picture, or packet of sound. Times are in the track's ticks. */
export interface Sample {
  bytes: Uint8Array;
  time: number;
  duration: number;
  key: boolean;
}

type Part = Uint8Array | number[] | string;

const u16 = (n: number): number[] => [(n >>> 8) & 255, n & 255];
const u32 = (n: number): number[] => [...u16(n >>> 16), ...u16(n & 0xffff)];
/** A 16.16 fixed-point number. */
const fixed = (n: number): number[] => u32(Math.round(n * 65_536) | 0);
const zeros = (count: number): number[] => new Array<number>(count).fill(0);

function join(parts: readonly Part[]): Uint8Array<ArrayBuffer> {
  const pieces = parts.map((part) => (typeof part === 'string' ? Uint8Array.from(part, (char) => char.charCodeAt(0)) : part));
  const out = new Uint8Array(pieces.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const piece of pieces) {
    out.set(piece, at);
    at += piece.length;
  }
  return out;
}

function box(type: string, ...parts: Part[]): Uint8Array<ArrayBuffer> {
  const body = join(parts);
  return join([u32(body.length + 8), type, body]);
}
const fullBox = (type: string, version: number, flags: number, ...parts: Part[]): Uint8Array<ArrayBuffer> => box(type, u32((version << 24) | flags), ...parts);

/** The transformation that turns a picture, as `tkhd` has it: 3 x 3, the last column in 2.30. */
function matrix(turn = 0): number[] {
  const [cos = 1, sin = 0] = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] }[turn] ?? [];
  return [...fixed(cos), ...fixed(sin), ...u32(0), ...fixed(-sin), ...fixed(cos), ...u32(0), ...u32(0), ...u32(0), ...u32(0x40000000)];
}

function sampleEntry(track: Track): Uint8Array<ArrayBuffer> {
  if (track.kind === 'audio') {
    const head = new DataView(track.config.buffer, track.config.byteOffset, track.config.byteLength);
    // dOps is OpusHead without its magic, and big-endian (Encapsulation of Opus in ISO BMFF, 4.3.2).
    const dOps = box('dOps', [0, head.getUint8(9)], u16(head.getUint16(10, true)), u32(head.getUint32(12, true)), u16(head.getUint16(16, true)), [0]);
    return box('Opus', zeros(6), u16(1), zeros(8), u16(head.getUint8(9)), u16(16), zeros(4), u32(AUDIO_SCALE * 65_536), dOps);
  }
  const pasp = box('pasp', u32(Math.round(track.aspect * 10_000)), u32(10_000));
  return box('avc1', zeros(6), u16(1), zeros(16), u16(track.width), u16(track.height), u32(0x00480000), u32(0x00480000), u32(0), u16(1), zeros(32), u16(24), u16(0xffff),
    box('avcC', track.config), pasp);
}

/** What comes before a track's samples: `ftyp` and `moov`. */
export function trackStart(track: Track): Uint8Array<ArrayBuffer> {
  const video = track.kind === 'video';
  const scale = video ? VIDEO_SCALE : AUDIO_SCALE;
  const size = video ? [...fixed(track.width * track.aspect), ...fixed(track.height)] : zeros(8);
  return join([
    box('ftyp', 'iso6', u32(0), 'iso6mp41'),
    box('moov',
      fullBox('mvhd', 0, 0, zeros(8), u32(1000), u32(0), u32(0x00010000), u16(0x0100), zeros(10), matrix(), zeros(24), u32(2)),
      box('trak',
        fullBox('tkhd', 0, 3, zeros(8), u32(1), zeros(4), u32(0), zeros(8), u16(0), u16(0), u16(video ? 0 : 0x0100), u16(0), matrix(video ? track.turn : 0), size),
        box('mdia',
          fullBox('mdhd', 0, 0, zeros(8), u32(scale), u32(0), u16(0x55c4), u16(0)),
          fullBox('hdlr', 0, 0, u32(0), video ? 'vide' : 'soun', zeros(12), 'Prysmix\0'),
          box('minf',
            video ? fullBox('vmhd', 0, 1, zeros(8)) : fullBox('smhd', 0, 0, zeros(4)),
            box('dinf', fullBox('dref', 0, 0, u32(1), fullBox('url ', 0, 1))),
            box('stbl', fullBox('stsd', 0, 0, u32(1), sampleEntry(track)), fullBox('stts', 0, 0, u32(0)), fullBox('stsc', 0, 0, u32(0)),
              fullBox('stsz', 0, 0, u32(0), u32(0)), fullBox('stco', 0, 0, u32(0)))))),
      box('mvex', fullBox('trex', 0, 0, u32(1), u32(1), u32(0), u32(0), u32(0)))),
  ]);
}

/** A run of samples: `moof` and `mdat`. `number` counts the runs, from 1. */
export function fragment(number: number, samples: readonly Sample[]): Uint8Array<ArrayBuffer> {
  const start = samples[0]?.time ?? 0;
  const table = samples.flatMap(({ bytes, duration, key }) => [
    ...u32(duration), ...u32(bytes.length),
    // One that others are decoded from and needs none itself, or one that needs others.
    ...u32(key ? 0x02000000 : 0x01010000),
  ]);
  const moof = (dataOffset: number): Uint8Array<ArrayBuffer> => box('moof',
    fullBox('mfhd', 0, 0, u32(number)),
    box('traf',
      fullBox('tfhd', 0, 0x020000, u32(1)),
      fullBox('tfdt', 1, 0, u32(Math.floor(start / 2 ** 32)), u32(start % 2 ** 32)),
      fullBox('trun', 0, 0x000701, u32(samples.length), u32(dataOffset), table)));
  return join([moof(moof(0).length + 8), box('mdat', ...samples.map(({ bytes }) => bytes))]);
}
