import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Converter } from '../../src/frontend/media/converter';
import type { Decode } from '../../src/frontend/media/ffmpeg/decode';
import type { Demux } from '../../src/frontend/media/ffmpeg/demux';
import type { FromConverter } from '../../src/frontend/media/messages';

/** One packet of sound: 48 samples to the millisecond, all of them `value`. */
interface Sound { time: number; ms: number; value: number }

/** What was handed to the sound's encoder, as stretches of one value: [value, samples of each channel]. */
let encoded: [value: number, samples: number][];

class FakeAudioData {
  readonly timestamp: number;
  constructor(init: { timestamp: number; numberOfFrames: number; data: Float32Array }) {
    this.timestamp = init.timestamp;
    for (let i = 0; i < init.data.length; i += 2) {
      const value = Math.round((init.data[i] ?? 0) * 100) / 100;
      const last = encoded.at(-1);
      if (last?.[0] === value) last[1] += 1;
      else encoded.push([value, 1]);
    }
  }
  close(): void { /* Nothing held. */ }
}
class FakeAudioEncoder {
  static isConfigSupported = (): Promise<{ supported: boolean }> => Promise.resolve({ supported: true });
  state = 'configured';
  configure(): void { /* Always configured. */ }
  encode(): void { /* What it is given is seen by FakeAudioData. */ }
  flush(): Promise<void> { return Promise.resolve(); }
  close(): void { this.state = 'closed'; }
}

const STREAM = { codec: 1, name: 'x', tag: 0, format: 0, profile: 0, level: 0, bitRate: 0, blockAlign: 0, codedBits: 0, rawBits: 0, width: 64, height: 48, aspect: 1, frameRate: 25, turn: 0, sampleRate: 48_000, channels: 2 };

/** FFmpeg's two modules, giving `sounds` one packet each. `picture` is whether the file has one, which no decoder takes. */
function engines(sounds: Sound[], picture = false) {
  const heap = new ArrayBuffer(4 << 20);
  const HEAPF32 = new Float32Array(heap);
  let next = 0;
  let now: Sound | undefined;
  let ready = false;
  const sent: FromConverter[] = [];
  const demux = {
    HEAPU8: new Uint8Array(64),
    UTF8ToString: (at: number) => (at === 0 ? '' : JSON.stringify(STREAM)),
    ccall: (name: string) => {
      if (name !== 'demux_next') return Promise.resolve(0);
      now = sounds[next++];
      return Promise.resolve(now ? 1 : -1);
    },
    _demux_stream: (kind: number) => (kind === 1 || picture ? 1 : 0),
    _demux_extradata_size: () => 0,
    _demux_extradata: () => 0,
    _demux_start: () => 0,
    _demux_duration: () => 10,
    _packet_size: () => 8,
    _packet_data: () => 0,
    _packet_pts: () => (now?.time ?? 0) * 1000,
    _packet_dts: () => NaN,
    _packet_duration: () => 0,
    _packet_flags: () => 0,
  } as unknown as Demux;
  const decode = {
    HEAPU8: new Uint8Array(heap),
    HEAPF32,
    _decode_open: (kind: number) => (kind === 0 ? -1 : 0),
    _decode_room: () => 8,
    _decode_send: (_kind: number, ...rest: number[]) => { ready = rest.at(-1) === 0; return 0; },
    _decode_next: () => { const had = ready; ready = false; return had ? 1 : 0; },
    _decode_flush: () => undefined,
    _frame_time: () => (now?.time ?? 0) * 1000,
    _frame_sound: () => { const count = (now?.ms ?? 0) * 48; HEAPF32.fill(now?.value ?? 0, 0, count * 2); return count; },
    _sound_data: () => 0,
  } as unknown as Decode;
  return { sent, engines: { demux, decode, send: (message: FromConverter) => { sent.push(message); } } };
}

/** Converts `sounds` from `from` ms to the end, and returns what was encoded, in ms. */
async function convert(sounds: Sound[], from = 0): Promise<[value: number, ms: number][]> {
  const { sent, engines: given } = engines(sounds);
  const converter = new Converter(given);
  await converter.open('a.avi', 100);
  converter.start(1, from / 1000, 3600);
  await vi.waitFor(() => { expect(sent.at(-1)?.kind).toBe('end'); });
  return encoded.map(([value, samples]) => [value, samples / 48]);
}

beforeEach(() => {
  encoded = [];
  vi.stubGlobal('AudioData', FakeAudioData);
  vi.stubGlobal('AudioEncoder', FakeAudioEncoder);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('Converter', () => {
  it('cuts the first sound at exactly the place asked for, so that it stays with the picture', async () => {
    expect(await convert([{ time: 960, ms: 80, value: 0.5 }, { time: 1040, ms: 80, value: 0.25 }], 1000)).toEqual([[0.5, 40], [0.25, 80]]);
  });

  it('starts with silence where the sound starts later than the film', async () => {
    expect(await convert([{ time: 30, ms: 80, value: 0.5 }])).toEqual([[0, 30], [0.5, 80]]);
  });

  it('fills a gap in the sound with silence, but lets a little unevenness be', async () => {
    expect(await convert([{ time: 0, ms: 100, value: 0.5 }, { time: 110, ms: 100, value: 0.25 }, { time: 1000, ms: 100, value: 0.5 }]))
      .toEqual([[0.5, 100], [0.25, 100], [0, 800], [0.5, 100]]);
  });

  it('leaves out a sound that a damaged file puts hours ahead, rather than fill the hours with silence', async () => {
    expect(await convert([{ time: 0, ms: 100, value: 0.5 }, { time: 13_907_000, ms: 100, value: 1 }, { time: 100, ms: 100, value: 0.25 }]))
      .toEqual([[0.5, 100], [0.25, 100]]);
  });

  it('takes a film whose picture can\'t be decoded for one that can\'t be played, not for its sound alone', async () => {
    const { engines: given } = engines([], true);
    await expect(new Converter(given).open('a.avi', 100)).rejects.toMatchObject({ reason: 'codec' });
  });

  it('rests once it is far enough ahead, and goes on when told', async () => {
    const { sent, engines: given } = engines(Array.from({ length: 50 }, (_, i) => ({ time: i * 100, ms: 100, value: 0.5 })));
    const converter = new Converter(given);
    await converter.open('a.avi', 100);
    converter.start(1, 0, 2);
    await vi.waitFor(() => { expect(sent.at(-1)).toEqual({ kind: 'resting', run: 1 }); });
    expect(encoded).toEqual([[0.5, 2 * 48_000]]);
    converter.more(3600);
    await vi.waitFor(() => { expect(sent.at(-1)).toEqual({ kind: 'end', run: 1 }); });
    expect(encoded).toEqual([[0.5, 5 * 48_000]]);
  });

  it('drops the run under way for a new one', async () => {
    const { sent, engines: given } = engines(Array.from({ length: 50 }, (_, i) => ({ time: i * 100, ms: 100, value: 0.5 })));
    const converter = new Converter(given);
    await converter.open('a.avi', 100);
    converter.start(1, 0, 1);
    await vi.waitFor(() => { expect(sent.at(-1)?.kind).toBe('resting'); });
    converter.start(2, 1, 3600);
    await vi.waitFor(() => { expect(sent.at(-1)).toEqual({ kind: 'end', run: 2 }); });
    expect(sent.filter((m) => m.kind === 'end')).toHaveLength(1);
  });
});
