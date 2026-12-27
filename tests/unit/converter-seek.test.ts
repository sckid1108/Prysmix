import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Converter } from '../../src/frontend/media/converter';
import createDecode from '../../src/frontend/media/ffmpeg/decode';
import createDemux from '../../src/frontend/media/ffmpeg/demux';
import type { FromConverter } from '../../src/frontend/media/messages';

/** What the encoders were given: each picture's time, in ms, and what is in it, and where the sound starts and ends. */
let pictures: { time: number; picture: string }[];
let sound: { from: number; to: number } | null;

const encoder = (encode: (given: never) => void) => class {
  static isConfigSupported = (): Promise<{ supported: boolean }> => Promise.resolve({ supported: true });
  state = 'configured';
  encodeQueueSize = 0;
  configure(): void { /* Always configured. */ }
  encode(given: never): void { encode(given); }
  flush(): Promise<void> { return Promise.resolve(); }
  close(): void { this.state = 'closed'; }
};
beforeEach(() => {
  pictures = [];
  sound = null;
  vi.stubGlobal('VideoFrame', class { constructor(readonly data: Uint8Array, readonly init: { timestamp: number }) { /* Kept. */ } close(): void { /* Nothing held. */ } });
  vi.stubGlobal('AudioData', class { constructor(readonly init: { timestamp: number; numberOfFrames: number }) { /* Kept. */ } close(): void { /* Nothing held. */ } });
  vi.stubGlobal('VideoEncoder', encoder(({ data, init }: { data: Uint8Array; init: { timestamp: number } }) => {
    pictures.push({ time: Math.round(init.timestamp / 1000), picture: createHash('sha1').update(data).digest('hex') });
  }));
  vi.stubGlobal('AudioEncoder', encoder(({ init: { timestamp, numberOfFrames } }: { init: { timestamp: number; numberOfFrames: number } }) => {
    sound = { from: sound?.from ?? timestamp / 1000, to: timestamp / 1000 + numberOfFrames / 48 };
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

const engine = (name: string) => readFileSync(new URL(`../../src/frontend/media/ffmpeg/${name}.wasm`, import.meta.url));

/** Converts a fixture with FFmpeg itself, from `from` seconds to its end, once it has started from `before`, if that is given. */
async function convert(name: string, from: number, before?: number): Promise<{ pictures: typeof pictures; sound: typeof sound }> {
  const file = new Uint8Array(readFileSync(new URL(`../fixtures/video/${name}`, import.meta.url)));
  const read = (at: number, length: number): Promise<Uint8Array> => Promise.resolve(file.subarray(at, at + length));
  const [demux, decode] = await Promise.all([createDemux({ wasmBinary: engine('demux'), read }), createDecode({ wasmBinary: engine('decode') })]);
  const sent: FromConverter[] = [];
  const converter = new Converter({ demux, decode, send: (message) => { sent.push(message); } });
  await converter.open(name, file.length);
  if (before !== undefined) {
    converter.start(1, before, before + 0.1);
    await vi.waitFor(() => { expect(sent.at(-1)?.kind).toBe('resting'); });
  }
  [pictures, sound] = [[], null];
  converter.start(2, from, 3600);
  await vi.waitFor(() => { expect(['end', 'failed']).toContain(sent.at(-1)?.kind); }, 20_000);
  expect(sent.at(-1)?.kind).toBe('end');
  return { pictures, sound };
}

describe('a seek, with FFmpeg itself', () => {
  it.each(['sample.mpg', 'sample.mpeg', 'sample.vob', 'sample.m2v', 'sample.avi', 'sample.wmv', 'sample.ts'])('shows the pictures of %s that are there when it is played through', async (name) => {
    const through = await convert(name, 0);
    const after = await convert(name, 1);
    expect(after.pictures[0]?.time).toBe(1000);
    // The first stands from the place asked for, though its own time is up to a picture before that.
    const same = through.pictures.filter(({ time }) => time > 1000);
    expect(after.pictures.slice(-same.length)).toEqual(same);
    expect(after.pictures.length - same.length).toBeLessThanOrEqual(1);
    // Round again: all of them, from the first.
    expect((await convert(name, 0, 1)).pictures).toEqual(through.pictures);
    if (through.sound) {
      expect(after.sound?.from).toBe(1000);
      expect(after.sound?.to).toBeCloseTo(through.sound.to, -2);
    }
  });
});
