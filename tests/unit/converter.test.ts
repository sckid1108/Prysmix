import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Converter } from '../../src/frontend/media/converter';
import type { Decode } from '../../src/frontend/media/ffmpeg/decode';
import type { Demux } from '../../src/frontend/media/ffmpeg/demux';
import type { FromConverter } from '../../src/frontend/media/messages';

/** One packet of sound: 48 samples to the millisecond, all of them `value`. */
interface Sound { time: number; ms: number; value: number }

/** What was handed to the sound's encoder, as stretches of one value: [value, samples of each channel]. */
let encoded: [value: number, samples: number][];

/** How much the encoder says it still has to do. */
let encodeQueueSize = 0;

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
  get encodeQueueSize(): number { return encodeQueueSize; }
  addEventListener(): void { /* It never says so: the wait has a time of its own. */ }
  removeEventListener(): void { /* Nothing was added. */ }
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
  encodeQueueSize = 0;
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

  /** Waits for the run to rest, and gives what has been encoded, in ms. */
  const resting = async (sent: FromConverter[], times: number): Promise<[value: number, ms: number][]> => {
    await vi.waitFor(() => { expect(sent.filter(({ kind }) => kind === 'resting')).toHaveLength(times); });
    return encoded.map(([value, samples]) => [value, samples / 48]);
  };

  it('fills a gap of a minute no further than it was asked to go, and the rest of it as it is asked for more', async () => {
    const { sent, engines: given } = engines([{ time: 0, ms: 100, value: 0.5 }, { time: 60_900, ms: 100, value: 1 }, { time: 61_000, ms: 100, value: 0.25 }]);
    const converter = new Converter(given);
    await converter.open('a.avi', 100);
    converter.start(1, 0, 20);
    expect(await resting(sent, 1)).toEqual([[0.5, 100], [0, 19_900]]);
    converter.more(40);
    expect(await resting(sent, 2)).toEqual([[0.5, 100], [0, 39_900]]);
    converter.more(3600);
    await vi.waitFor(() => { expect(sent.at(-1)?.kind).toBe('end'); });
    // The first after a gap is left out, as only the next shows that it is one.
    expect(encoded.map(([value, samples]) => [value, samples / 48])).toEqual([[0.5, 100], [0, 60_900], [0.25, 100]]);
  });

  it('stops filling a gap for a seek, and waits for an encoder that has enough to do', async () => {
    const { sent, engines: given } = engines([{ time: 0, ms: 100, value: 0.5 }, { time: 3_600_000, ms: 100, value: 1 }, { time: 3_600_100, ms: 100, value: 1 }]);
    const converter = new Converter(given);
    await converter.open('a.avi', 100);
    encodeQueueSize = 9;
    converter.start(1, 0, 4000);
    await vi.waitFor(() => { expect(encoded.length).toBeGreaterThan(0); });
    await new Promise((resolve) => { setTimeout(resolve, 60); });
    const before = encoded.reduce((sum, [, samples]) => sum + samples, 0) / 48_000;
    expect(before).toBeLessThan(10);
    encodeQueueSize = 0;
    converter.start(2, 1, 2);
    await vi.waitFor(() => { expect(sent.at(-1)).toMatchObject({ run: 2 }); });
    expect(encoded.reduce((sum, [, samples]) => sum + samples, 0) / 48_000).toBeLessThan(before + 10);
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

describe('a seek in a film that doesn\'t say which pictures stand alone', () => {
  /** What the picture's encoder was given: each one's time, in ms. */
  let shown: number[];
  class FakeVideoEncoder {
    static isConfigSupported = (): Promise<{ supported: boolean }> => Promise.resolve({ supported: true });
    state = 'configured';
    encodeQueueSize = 0;
    configure(): void { /* Always configured. */ }
    encode({ timestamp }: { timestamp: number }): void { shown.push(timestamp / 1000); }
    flush(): Promise<void> { return Promise.resolve(); }
    close(): void { this.state = 'closed'; }
  }
  beforeEach(() => {
    shown = [];
    vi.stubGlobal('VideoEncoder', FakeVideoEncoder);
    vi.stubGlobal('VideoFrame', class { readonly timestamp: number; constructor(_: unknown, init: { timestamp: number }) { this.timestamp = init.timestamp; } close(): void { /* Nothing held. */ } });
  });

  /** 25 pictures a second for 20 s, of which one in every `every` stands alone. A seek goes to exactly the time asked for. */
  function film(every: number, fails: (micros: number) => boolean = () => false) {
    const heap = new Uint8Array(64 * 48 * 2);
    let next = 0;
    let now = 0;
    let whole = false;
    let ready = false;
    const seeks: number[] = [];
    const sent: FromConverter[] = [];
    const demux = {
      HEAPU8: new Uint8Array(64),
      UTF8ToString: (at: number) => (at === 0 ? '' : JSON.stringify(STREAM)),
      ccall: (name: string, _type: string, _types: string[], [micros = 0]: number[]) => {
        if (name === 'demux_seek') {
          seeks.push(micros / 1000);
          if (fails(micros)) return Promise.resolve(-1);
          next = Math.round(micros / 40_000);
        }
        if (name !== 'demux_next') return Promise.resolve(0);
        now = next++;
        return Promise.resolve(now < 500 ? 0 : -1);
      },
      _demux_stream: (kind: number) => (kind === 0 ? 1 : 0),
      _demux_extradata_size: () => 0, _demux_extradata: () => 0, _demux_start: () => 0, _demux_duration: () => 20,
      _packet_size: () => 8, _packet_data: () => 0, _packet_pts: () => now * 40_000, _packet_dts: () => NaN, _packet_duration: () => 40_000, _packet_flags: () => 0,
    } as unknown as Demux;
    const decode = {
      HEAPU8: heap,
      _decode_open: () => 0, _decode_room: () => 8,
      _decode_send: (_kind: number, ...rest: number[]) => { if (now % every === 0) whole = true; ready = whole && rest.at(-1) === 0; return 0; },
      _decode_next: () => { const had = ready; ready = false; return had ? 1 : 0; },
      _decode_flush: () => { whole = false; ready = false; },
      _frame_time: () => now * 40_000, _frame_duration: () => 40_000, _frame_picture: () => 8, _picture_width: () => 64, _picture_height: () => 48, _picture_aspect: () => 1, _picture_matrix: () => 1,
    } as unknown as Decode;
    return { seeks, sent, engines: { demux, decode, send: (message: FromConverter) => { sent.push(message); } } };
  }
  async function from(seconds: number, made: ReturnType<typeof film>): Promise<FromConverter[]> {
    const converter = new Converter(made.engines);
    await converter.open('a.vob', 100);
    converter.start(1, seconds, seconds + 0.2);
    await vi.waitFor(() => { expect(['resting', 'failed']).toContain(made.sent.at(-1)?.kind); });
    return made.sent;
  }

  it('starts from further back, so that the picture asked for is there and the next follow at once', async () => {
    const made = film(75);
    await from(10, made);
    expect(shown).toEqual([10_000, 10_040, 10_080, 10_120, 10_160]);
    // 9 s is itself a picture that stands alone.
    expect(made.seeks).toEqual([10_000, 9000, 9000]);
  });

  it('looks no further back than it must, and not at all from the start', async () => {
    const exact = film(25);
    await from(10, exact);
    expect(exact.seeks).toEqual([10_000, 10_000]);
    const early = film(400);
    await from(1, early);
    expect(early.seeks).toEqual([1000, 0, 0]);
    expect(shown.slice(-5)).toEqual([1000, 1040, 1080, 1120, 1160]);
  });

  it('decodes a file that can\'t be looked up a time in from its start, and gives up if it can\'t go there either', async () => {
    await from(2, film(50, (micros) => micros > 0));
    expect(shown[0]).toBe(2000);
    expect((await from(2, film(50, () => true))).at(-1)).toMatchObject({ kind: 'failed', reason: 'damaged' });
  });
});
