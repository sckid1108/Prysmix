/**
 * Converts a film or sound the WebView can't play into one it can, as it plays: FFmpeg (WASM) reads and decodes
 * the file, and the WebView's own encoders (WebCodecs) make H.264 and Opus of it, in pieces of MP4 for the page
 * to append (convert.ts). Runs in a worker of its own (convert.worker.ts).
 */
import { ViewerError } from '../viewers/types';
import type { Decode } from './ffmpeg/decode';
import type { Demux } from './ffmpeg/demux';
import type { FromConverter, TrackKind } from './messages';
import { AUDIO_SCALE, fragment, type Sample, type Track, trackStart, VIDEO_SCALE } from './mp4';
import { JumpCheck, MAX_JUMP } from './times';

const SECOND = 1_000_000;
/** How long a piece of a track is, in microseconds: the first ones short, so that it starts soon. */
const PIECE = SECOND;
const FIRST_PIECE = SECOND / 5;
/** The longest the picture goes without one that stands alone, for seeking within what is converted. */
const KEY_EVERY = 2 * SECOND;
/** How far sound may be from where it should be before silence fills the gap, or the overlap is dropped. */
const DRIFT = SECOND / 20;
/** How far the picture may be ahead of the sound before the sound is taken to have a gap. */
const SOUND_LAG = 5 * SECOND;
/** Pictures, or stretches of sound, waiting for the encoder before what makes them waits for it. */
const MAX_QUEUED = 8;
/** How far before the place asked for to look, at most, for a picture to start from. */
const MAX_BACK = 32 * SECOND;
/** How long to work before letting messages in, in ms. */
const TURN_MS = 10;
/** Broken packets in a row before the stream is given up. */
const MAX_BROKEN = 200;
/** Packets to look through for a first picture, where the file doesn't say how large its pictures are. */
const MAX_MEASURED = 500;

/** One stream of the file, as demux.c describes it. */
interface Stream {
  codec: number; name: string; tag: number; format: number; profile: number; level: number; bitRate: number; blockAlign: number; codedBits: number; rawBits: number;
  width: number; height: number; aspect: number; frameRate: number; turn: number; sampleRate: number; channels: number;
}

/** The converter's surroundings. Unit tests pass their own. */
export interface Engines {
  demux: Demux;
  decode: Decode;
  send: (message: FromConverter, transfer?: Transferable[]) => void;
}

/** H.264 levels, and the most 16 x 16 blocks a picture and a second may have at each (Table A-1). */
const LEVELS: readonly (readonly [level: string, picture: number, second: number])[] = [
  ['1e', 1620, 40_500], ['1f', 3600, 108_000], ['28', 8192, 245_760], ['2a', 8704, 522_240], ['32', 22_080, 589_824], ['33', 36_864, 983_040], ['34', 36_864, 2_073_600],
];

/** How the picture is encoded: H.264 High, else Baseline, at a rate that leaves nothing to see. Null if it can't be. */
async function videoConfig(width: number, height: number, frameRate: number): Promise<VideoEncoderConfig | null> {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  const rate = frameRate > 0 && frameRate <= 120 ? frameRate : 30;
  const level = LEVELS.find(([, picture, second]) => blocks <= picture && blocks * rate <= second)?.[0];
  if (level === undefined || typeof VideoEncoder === 'undefined') return null;
  const bitrate = Math.round(Math.min(40e6, Math.max(4e6, width * height * rate * 0.2)));
  for (const profile of ['6400', '4d00', '42e0']) {
    // No picture may be left out to keep up, which `realtime` allows: the film waits instead.
    const config: VideoEncoderConfig = { codec: `avc1.${profile}${level}`, width, height, bitrate, framerate: rate, latencyMode: 'quality', avc: { format: 'avc' } };
    if ((await VideoEncoder.isConfigSupported(config).catch(() => null))?.supported) return config;
  }
  return null;
}

const SOUND: AudioEncoderConfig = { codec: 'opus', sampleRate: AUDIO_SCALE, numberOfChannels: 2, bitrate: 192_000 };

/** Turns encoded chunks into pieces of one track's MP4. */
class TrackWriter {
  private readonly samples: Sample[] = [];
  /** The newest chunk: how long it lasts is only known from the next. */
  private last: Sample | null = null;
  private pieces = 0;
  private started = '';

  constructor(
    private readonly kind: TrackKind,
    /** What the track is like, once its encoder has said how it encodes. */
    private readonly track: (config: Uint8Array) => Track,
    private readonly send: (bytes: Uint8Array<ArrayBuffer>) => void,
  ) {}

  private readonly ticks = (micros: number): number => Math.round((micros * (this.kind === 'video' ? VIDEO_SCALE : AUDIO_SCALE)) / SECOND);

  add(chunk: EncodedVideoChunk | EncodedAudioChunk, config?: AllowSharedBufferSource): void {
    if (config) this.begin(config);
    const bytes = new Uint8Array(chunk.byteLength);
    chunk.copyTo(bytes);
    const time = this.ticks(chunk.timestamp);
    const sample: Sample = { bytes, time, duration: Math.max(1, this.ticks(chunk.duration ?? 0)), key: chunk.type === 'key' };
    if (this.last) {
      this.last.duration = Math.max(1, time - this.last.time);
      this.samples.push(this.last);
    }
    this.last = sample;
    const [first] = this.samples;
    const length = this.ticks(this.pieces < 4 ? FIRST_PIECE : PIECE);
    if (first && time - first.time >= length) this.flush();
  }

  /** Writes the track's start, the first time and whenever the encoder has a new way of encoding. */
  private begin(config: AllowSharedBufferSource): void {
    const view = ArrayBuffer.isView(config) ? new Uint8Array(config.buffer, config.byteOffset, config.byteLength) : new Uint8Array(config);
    const start = trackStart(this.track(Uint8Array.from(view)));
    const same = start.join();
    if (same === this.started) return;
    this.end();
    this.started = same;
    this.send(start);
  }

  private flush(): void {
    if (this.samples.length === 0) return;
    this.pieces += 1;
    this.send(fragment(this.pieces, this.samples));
    this.samples.length = 0;
  }

  /** Writes out all there is. */
  end(): void {
    if (this.last) this.samples.push(this.last);
    this.last = null;
    this.flush();
  }
}

/** Lets waiting messages in: a promise alone would never let the worker hear that it should stop. */
function breathe(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => { port1.close(); resolve(); };
    port2.postMessage(null);
  });
}

/** Whether the run was told to stop, which may be while anything is waited for. */
const isOver = (run: Run): boolean => run.stopped;

/** Waits until the encoder has room for more. */
async function roomIn(encoder: VideoEncoder | AudioEncoder | null, run: Run): Promise<void> {
  while (encoder?.state === 'configured' && encoder.encodeQueueSize > MAX_QUEUED && !run.stopped) {
    await new Promise<void>((resolve) => {
      const done = (): void => { clearTimeout(timer); encoder.removeEventListener('dequeue', done); resolve(); };
      // Not every WebView says so.
      const timer = setTimeout(done, 20);
      encoder.addEventListener('dequeue', done);
    });
  }
}

/** One stretch of converting, from one place in the film on. */
interface Run {
  readonly id: number;
  stopped: boolean;
  /** How far to convert for now, in microseconds. */
  until: number;
  /** Wakes the run when it may go on, or has to stop. */
  wake: () => void;
}

export class Converter {
  private picture: Stream | null = null;
  private sound: Stream | null = null;
  private config: VideoEncoderConfig | null = null;
  /** What the file's own times start from. */
  private origin = 0;
  private run: Run | null = null;
  /** Settles when the run under way has stopped: FFmpeg can only be asked one thing at a time. */
  private idle: Promise<void> = Promise.resolve();
  private untouched = true;

  constructor(private readonly engines: Engines) {}

  private stream(kind: 0 | 1): Stream | null {
    const { demux, decode } = this.engines;
    const text = demux.UTF8ToString(demux._demux_stream(kind));
    if (!text) return null;
    const s = JSON.parse(text) as Stream;
    const size = demux._demux_extradata_size(kind);
    const from = demux._demux_extradata(kind);
    const extradata = size > 0 ? decode._malloc(size) : 0;
    if (extradata) decode.HEAPU8.set(demux.HEAPU8.subarray(from, from + size), extradata);
    const err = decode._decode_open(kind, s.codec, s.tag, s.format, s.profile, s.level, s.bitRate, s.blockAlign, s.codedBits, s.rawBits, s.width, s.height, s.sampleRate, s.channels, extradata, extradata ? size : 0);
    if (extradata) decode._free(extradata);
    return err < 0 ? null : s;
  }

  /** Opens the file and says what is in it. Rejects with a ViewerError if there is nothing to be made of it. */
  async open(name: string, size: number): Promise<void> {
    const { demux, send } = this.engines;
    // Only the ending: it helps to tell formats apart, and FFmpeg has no use for the rest.
    const err = await demux.ccall('demux_open', 'number', ['number', 'string'], [size, `film${/\.\w{1,8}$/.exec(name)?.[0] ?? ''}`], { async: true });
    if (err < 0) throw new ViewerError('codec');
    this.origin = demux._demux_start() * SECOND;
    const hasPicture = demux.UTF8ToString(demux._demux_stream(0)) !== '';
    this.picture = this.stream(0);
    this.sound = this.stream(1);
    // A film whose picture can't be decoded is not its sound alone.
    if (hasPicture && !this.picture) throw new ViewerError('codec');
    if (this.picture) {
      if (this.picture.width < 2 || this.picture.height < 2) await this.measure(this.picture);
      const { width, height, frameRate } = this.picture;
      this.config = await videoConfig(width & ~1, height & ~1, frameRate);
      if (!this.config) throw new ViewerError('codec');
    }
    if (this.sound && (typeof AudioEncoder === 'undefined' || !(await AudioEncoder.isConfigSupported(SOUND).catch(() => null))?.supported)) this.sound = null;
    if (!this.picture && !this.sound) throw new ViewerError('codec');
    send({
      kind: 'opened',
      duration: demux._demux_duration(),
      types: { ...(this.config ? { video: `video/mp4; codecs="${this.config.codec}"` } : {}), ...(this.sound ? { audio: 'audio/mp4; codecs="opus"' } : {}) },
    });
  }

  /** Finds how large the pictures are from the first of them: an FLV may not say. */
  private async measure(picture: Stream): Promise<void> {
    const { demux, decode } = this.engines;
    this.untouched = false;
    for (let i = 0; i < MAX_MEASURED; i++) {
      const kind = await demux.ccall('demux_next', 'number', [], [], { async: true });
      if (kind < 0) break;
      if (kind !== 0) continue;
      this.pass(0);
      if (decode._decode_next(0) <= 0 || !decode._frame_picture()) continue;
      picture.width = decode._picture_width();
      picture.height = decode._picture_height();
      return;
    }
    throw new ViewerError('codec');
  }

  /** Gives the packet just read to its decoder. False if the decoder can't use it. */
  private pass(kind: 0 | 1): boolean {
    const { demux, decode } = this.engines;
    const size = demux._packet_size();
    const room = size > 0 ? decode._decode_room(size) : 0;
    // An empty packet stands for a picture that is the same as the last.
    if (!room) return true;
    const at = demux._packet_data();
    decode.HEAPU8.set(demux.HEAPU8.subarray(at, at + size), room);
    return decode._decode_send(kind, demux._packet_pts(), demux._packet_dts(), demux._packet_duration(), demux._packet_flags(), 0) >= 0;
  }

  /** Converts from `time` on, as far as `until` (both in seconds), in place of the run under way. */
  start(id: number, time: number, until: number): void {
    this.stop();
    const run: Run = { id, stopped: false, until: until * SECOND, wake: () => undefined };
    this.run = run;
    this.idle = this.idle.then(async () => {
      // Overtaken while it waited for the one before it to stop.
      if (this.run !== run) return;
      try {
        await this.convert(run, time * SECOND);
      } catch (err) {
        if (!run.stopped) this.fail(err);
      }
    });
  }

  /** Lets the run go on, as far as this. */
  more(until: number): void {
    if (!this.run) return;
    this.run.until = Math.max(this.run.until, until * SECOND);
    this.run.wake();
  }

  stop(): void {
    if (!this.run) return;
    this.run.stopped = true;
    this.run.wake();
  }

  fail(err: unknown): void {
    this.stop();
    this.engines.send({ kind: 'failed', reason: err instanceof ViewerError ? err.reason : 'damaged', detail: err instanceof Error ? err.message : String(err) });
  }

  /** Goes to `time`. False if the file can't be looked up a time in, nor read from its start again. */
  private async go(time: number): Promise<boolean> {
    const { demux, decode } = this.engines;
    const err = await demux.ccall('demux_seek', 'number', ['number'], [time + this.origin], { async: true });
    decode._decode_flush();
    return err >= 0;
  }

  /** Whether the first picture that can be decoded from here is the one at `from`, or before it. */
  private async reaches(run: Run, from: number, { frameRate }: Stream): Promise<boolean> {
    const { demux, decode } = this.engines;
    for (let i = 0; i < MAX_MEASURED && !run.stopped; i++) {
      const kind = await demux.ccall('demux_next', 'number', [], [], { async: true });
      if (kind < 0) break;
      if (kind !== 0) continue;
      this.pass(0);
      // One with no time of its own can't be told.
      if (decode._decode_next(0) > 0) return !(decode._frame_time() - this.origin > from + 1.5 * (frameRate > 0 ? SECOND / frameRate : SECOND / 25));
    }
    return false;
  }

  /**
   * Goes to where to decode from, for the picture at `from` to be there: what is before it is decoded and left out. An
   * MPEG, a VOB or a transport stream says nothing of which pictures stand alone, so the first that can be decoded
   * after a seek may be well past it, or there may be none: then further back it is, and at last to the file's start.
   */
  private async seek(run: Run, from: number): Promise<void> {
    /** Looks from `time` on, and goes back there if the picture can be had from there. */
    const settles = async (time: number): Promise<boolean> => await this.go(time) && (!this.picture || (await this.reaches(run, from, this.picture) && this.go(time)));
    for (let back = 0; !run.stopped; back = back === 0 ? SECOND : back * 2) {
      const at = Math.max(0, from - back);
      if (await settles(at)) return;
      if (at > 0 && back < MAX_BACK) continue;
      // No time of its own is as early as this, so it is the file's first byte, which a seek to its first time may miss.
      if (at === 0 && await settles(-this.origin - MAX_BACK)) return;
      // The picture may start later than that, or be too far from the one before it.
      if (!isOver(run) && !await this.go(at) && !await this.go(0)) throw new ViewerError('damaged');
      return;
    }
  }

  private async convert(run: Run, from: number): Promise<void> {
    const { demux, decode, send } = this.engines;
    if (!this.untouched || from > 0) await this.seek(run, from);
    if (isOver(run)) return;
    this.untouched = false;

    const errors: Error[] = [];
    const piece = (track: TrackKind) => (bytes: Uint8Array<ArrayBuffer>): void => {
      if (!run.stopped) send({ kind: 'piece', run: run.id, track, bytes }, [bytes.buffer]);
    };
    const pictures = this.picture && this.config ? new PictureEncoder(this.picture, this.config, from, piece('video'), errors) : null;
    const sounds = this.sound ? new SoundEncoder(from, piece('audio'), errors) : null;
    try {
      let turn = performance.now();
      let broken = 0;
      /** Lets messages in, when it has worked for long enough. */
      const pause = async (): Promise<void> => {
        if (performance.now() - turn <= TURN_MS) return;
        await breathe();
        turn = performance.now();
      };
      const rest = async (): Promise<void> => {
        send({ kind: 'resting', run: run.id });
        await new Promise<void>((resolve) => { run.wake = resolve; });
        run.wake = () => undefined;
      };
      /** Takes all the decoder has ready. */
      const drain = async (kind: 0 | 1): Promise<void> => {
        for (;;) {
          const got = decode._decode_next(kind);
          if (got < 0) broken += 1;
          if (got <= 0 || run.stopped) return;
          broken = 0;
          const time = decode._frame_time() - this.origin;
          if (kind === 0) await pictures?.add(decode, time);
          else sounds?.add(decode, time);
        }
      };
      while (!run.stopped) {
        // Far enough: both tracks, as the player needs both.
        const ready = Math.min(pictures?.end ?? Infinity, sounds?.end ?? Infinity);
        if (ready >= run.until) {
          await rest();
          continue;
        }
        // Silence that is still to be made for a gap comes before any more of the file.
        if (sounds?.isBehind && sounds.end < run.until) {
          await sounds.advance(run, pause);
          continue;
        }
        const kind = await demux.ccall('demux_next', 'number', [], [], { async: true });
        if (kind < 0) break;
        if (kind === 0 ? pictures : sounds) {
          if (!this.pass(kind as 0 | 1)) broken += 1;
          await drain(kind as 0 | 1);
          if (broken > MAX_BROKEN) throw new ViewerError('damaged');
        }
        if (pictures && sounds && pictures.end - sounds.end > SOUND_LAG) sounds.expect(pictures.end - SOUND_LAG / 2);
        await sounds?.advance(run, pause);
        const [err] = errors;
        if (err) throw err;
        if (pictures) await pictures.catchUp(run);
        await pause();
      }
      if (run.stopped) return;
      for (const kind of [0, 1] as const) {
        if (!(kind === 0 ? pictures : sounds)) continue;
        decode._decode_send(kind, NaN, NaN, 0, 0, 1);
        await drain(kind);
      }
      // The file has ended, but not what is made of its sound.
      while (sounds?.isBehind && !isOver(run)) {
        if (sounds.end >= run.until) await rest();
        else await sounds.advance(run, pause);
      }
      if (isOver(run)) return;
      await Promise.all([pictures?.finish(), sounds?.finish()]);
      const [err] = errors;
      if (err) throw err;
      send({ kind: 'end', run: run.id });
    } finally {
      pictures?.close();
      sounds?.close();
      // A decoder told that its stream has ended takes nothing more until it is flushed.
      decode._decode_flush();
    }
  }
}

/** Encodes the picture from one place in the film on. */
class PictureEncoder {
  /** How far it has got, in microseconds. */
  end: number;
  private encoder: VideoEncoder | null = null;
  private readonly writer: TrackWriter;
  private size = { width: 0, height: 0, aspect: 1 };
  private lastKey = -Infinity;
  private lastTime = -Infinity;
  private readonly jumps = new JumpCheck();
  private readonly usual: number;

  constructor(private readonly stream: Stream, private readonly config: VideoEncoderConfig, private readonly from: number, send: (bytes: Uint8Array<ArrayBuffer>) => void, private readonly errors: Error[]) {
    this.end = from;
    this.usual = stream.frameRate > 0 ? SECOND / stream.frameRate : SECOND / 25;
    // FFmpeg counts turns the other way round.
    const turn = ((Math.round(-stream.turn / 90) % 4) + 4) % 4 * 90;
    this.writer = new TrackWriter('video', (config) => ({ kind: 'video', ...this.size, turn, config }), send);
  }

  async add(decode: Decode, at: number): Promise<void> {
    let time = Number.isNaN(at) ? Math.max(this.lastTime + this.usual, this.from) : at;
    if (!this.jumps.takes(time, Math.max(this.end, this.lastTime))) return;
    // A damaged file may be as wrong about this.
    const duration = Math.min(decode._frame_duration() || this.usual, MAX_JUMP);
    // What only leads up to the place asked for is decoded, and no more.
    if (time + duration <= this.from) {
      this.lastTime = time;
      return;
    }
    // The first picture stands from the start, wherever its own time is.
    if (this.end === this.from) time = this.from;
    if (time <= this.lastTime) return;
    const at0 = decode._frame_picture();
    if (!at0) throw new ViewerError('codec');
    const width = decode._picture_width();
    const height = decode._picture_height();
    if (!this.encoder || width !== this.size.width || height !== this.size.height) await this.begin(width, height, decode._picture_aspect() || this.stream.aspect);
    const matrix = decode._picture_matrix() === 1 ? 'bt709' : 'smpte170m';
    const frame = new VideoFrame(decode.HEAPU8.slice(at0, at0 + (width * height * 3) / 2), {
      format: 'I420', codedWidth: width, codedHeight: height, timestamp: Math.round(time), duration: Math.round(duration),
      colorSpace: { matrix, primaries: matrix, transfer: 'bt709', fullRange: false },
    });
    const keyFrame = time - this.lastKey >= KEY_EVERY;
    if (keyFrame) this.lastKey = time;
    this.encoder?.encode(frame, { keyFrame });
    frame.close();
    this.lastTime = time;
    this.end = time + duration;
  }

  /** Starts encoding pictures of this size: a stream's may change on the way. */
  private async begin(width: number, height: number, aspect: number): Promise<void> {
    await this.finish();
    this.close();
    this.size = { width, height, aspect: aspect > 0.1 && aspect < 10 ? aspect : 1 };
    this.lastKey = -Infinity;
    const config = width === this.config.width && height === this.config.height ? this.config : await videoConfig(width, height, this.config.framerate ?? 30);
    if (!config) throw new ViewerError('codec');
    this.encoder = new VideoEncoder({
      output: (chunk, metadata) => { this.writer.add(chunk, metadata?.decoderConfig?.description); },
      error: (err) => { this.errors.push(err); },
    });
    this.encoder.configure(config);
  }

  /** Waits until the encoder has room for more. */
  catchUp(run: Run): Promise<void> {
    return roomIn(this.encoder, run);
  }

  async finish(): Promise<void> {
    if (this.encoder?.state === 'configured') await this.encoder.flush();
    this.writer.end();
  }

  close(): void {
    if (this.encoder && this.encoder.state !== 'closed') this.encoder.close();
    this.encoder = null;
  }
}

/** Encodes the sound from one place in the film on, without a gap: the player would stop at one. */
class SoundEncoder {
  private readonly encoder: AudioEncoder;
  private readonly writer: TrackWriter;
  /** Samples encoded, of each channel. */
  private count = 0;
  /** Sound that was decoded and is still to be encoded: what is before it, silence too, goes first. */
  private readonly held: { at: number; data: Float32Array<ArrayBuffer> }[] = [];
  /** Where the last of it ends, and how far silence is wanted if there is none. */
  private reach: number;
  private wanted: number;
  private readonly jumps = new JumpCheck();

  constructor(private readonly from: number, send: (bytes: Uint8Array<ArrayBuffer>) => void, errors: Error[]) {
    this.reach = from;
    this.wanted = from;
    this.writer = new TrackWriter('audio', (config) => ({ kind: 'audio', config }), send);
    this.encoder = new AudioEncoder({
      output: (chunk, metadata) => { this.writer.add(chunk, metadata?.decoderConfig?.description); },
      error: (err) => { errors.push(err); },
    });
    this.encoder.configure(SOUND);
  }

  /** How far it has got, in microseconds. */
  get end(): number { return this.from + (this.count * SECOND) / AUDIO_SCALE; }

  /** Takes the sound just decoded: `advance` encodes it. */
  add(decode: Decode, time: number): void {
    const count = decode._frame_sound();
    if (count <= 0) return;
    const end = Math.max(this.end, this.reach);
    const at = Number.isNaN(time) ? end : time;
    if (!this.jumps.takes(at, end)) return;
    const start = decode._sound_data() / 4;
    this.held.push({ at, data: decode.HEAPF32.slice(start, start + count * 2) });
    this.reach = Math.max(end, at + (count * SECOND) / AUDIO_SCALE);
  }

  /** Wants silence as far as `time`, unless there is sound. */
  expect(time: number): void {
    if (this.held.length === 0) this.wanted = Math.max(this.wanted, time);
  }

  /** Whether there is anything to encode of what it has been given. */
  get isBehind(): boolean { return this.held.length > 0 || this.samplesTo(this.wanted) > 0; }

  private samplesTo(time: number): number { return Math.round(((time - this.end) * AUDIO_SCALE) / SECOND); }

  /**
   * Encodes what it has been given, with silence in the gaps, but no silence past `run.until`: a gap may be hours long.
   * `pause` lets messages in, so that it can be stopped.
   */
  async advance(run: Run, pause: () => Promise<void>): Promise<void> {
    while (!run.stopped) {
      const [next] = this.held;
      const away = next ? this.samplesTo(next.at) : this.samplesTo(this.wanted);
      // The first is put exactly in its place: whatever it is out by, all the rest would be too.
      const slack = next && this.count > 0 ? (DRIFT * AUDIO_SCALE) / SECOND : 0;
      if (away > slack) {
        const room = Math.ceil(((run.until - this.end) * AUDIO_SCALE) / SECOND);
        if (room <= 0) return;
        this.encode(new Float32Array(Math.min(away, room, AUDIO_SCALE) * 2));
      } else if (next) {
        this.held.shift();
        const skip = -away > slack ? -away : 0;
        if (skip * 2 < next.data.length) this.encode(next.data.subarray(skip * 2));
      } else return;
      await roomIn(this.encoder, run);
      await pause();
    }
  }

  private encode(data: Float32Array<ArrayBuffer>): void {
    const numberOfFrames = data.length / 2;
    const sound = new AudioData({ format: 'f32', sampleRate: AUDIO_SCALE, numberOfChannels: 2, numberOfFrames, timestamp: Math.round(this.end), data });
    this.encoder.encode(sound);
    sound.close();
    this.count += numberOfFrames;
  }

  async finish(): Promise<void> {
    if (this.encoder.state === 'configured') await this.encoder.flush();
    this.writer.end();
  }

  close(): void {
    if (this.encoder.state !== 'closed') this.encoder.close();
  }
}
