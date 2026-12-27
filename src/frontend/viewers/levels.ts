import { BAND_CENTRES, bandLevels, FFT_SIZE, FLOOR_DB } from '../media/bands';

/** Chromium's `captureStream`, which TypeScript's DOM types leave out and WebKit doesn't have. */
type Capturable = HTMLMediaElement & { captureStream(): MediaStream };

/** How fast a column and its peak mark fall, in dB a second. They rise at once. */
const FALL = 60;
const PEAK_FALL = 15;

/** One colour a band, from low to high, as the approved mockup has them. */
const COLOURS = ['#1c9a8c', '#2bbdd3', '#2f9ad2', '#3c9fbb', '#3fae8a', '#4cc79b', '#efbb45', '#fbb347', '#f58449', '#f5655b'];
const UNLIT = '#e3eaeb';
const INK = '#202c30';
const MUTED = '#4d5e63';

const AXIS_WIDTH = 52;
const LABEL_HEIGHT = 22;
const GAP = 3;
/** Half the height of the text, so the top mark isn't cut off where the segments are thinner than it. */
const TEXT_HALF = 6;
/** The room a display needs for 3 dB segments. A lower one, in a small window, has 5 dB ones. */
const TALL = 220;

/** As equalizers label them: 31.25 and 62.5 Hz go by the round numbers 32 and 64. */
const label = (hz: number): string => (hz >= 1000 ? `${String(hz / 1000)}K` : String(hz < 100 ? 2 ** Math.ceil(Math.log2(hz)) : hz));

function draw(canvas: HTMLCanvasElement, levels: readonly number[], peaks: readonly number[]): void {
  const ratio = canvas.ownerDocument.defaultView?.devicePixelRatio ?? 1;
  const { clientWidth: width, clientHeight: height } = canvas;
  const ctx = canvas.getContext('2d');
  if (!ctx || !width || !height) return;
  const pixels = [Math.round(width * ratio), Math.round(height * ratio)] as const;
  // Setting a canvas's size clears it, even to the size it has.
  if (canvas.width !== pixels[0] || canvas.height !== pixels[1]) [canvas.width, canvas.height] = pixels;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const segments = height >= TALL ? 20 : 12;
  const dbEach = -FLOOR_DB / segments;
  const pitch = (height - LABEL_HEIGHT + GAP) / segments;
  const lit = (db: number): number => Math.ceil((db - FLOOR_DB) / dbEach);

  ctx.font = '12px Consolas, monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  ctx.fillStyle = MUTED;
  for (let db = 0; db >= FLOOR_DB; db -= height >= TALL ? 15 : 30) {
    // Each mark is beside the segment that ends there, but the lowest, which is beside the last.
    const row = Math.min(segments - 1, -db / dbEach);
    ctx.fillText(db === 0 ? '0 dB' : `−${String(-db)}`, AXIS_WIDTH - 12, Math.max(TEXT_HALF, row * pitch + (pitch - GAP) / 2));
  }

  const column = (width - AXIS_WIDTH) / BAND_CENTRES.length;
  const bar = Math.min(44, column - 8);
  ctx.textAlign = 'center';
  for (const [i, hz] of BAND_CENTRES.entries()) {
    const left = AXIS_WIDTH + column * i + (column - bar) / 2;
    const top = lit(levels[i] ?? FLOOR_DB);
    const peak = lit(peaks[i] ?? FLOOR_DB);
    for (let segment = 1; segment <= segments; segment++) {
      ctx.fillStyle = segment <= top || segment === peak ? COLOURS[i] ?? INK : UNLIT;
      ctx.beginPath();
      ctx.roundRect(left, (segments - segment) * pitch, bar, pitch - GAP, 2);
      ctx.fill();
    }
    ctx.fillStyle = INK;
    ctx.fillText(label(hz), left + bar / 2, height - LABEL_HEIGHT / 2 + 2);
  }
}

/** True where the WebView can copy what a player plays: WebView2. Elsewhere the card has no level display. */
export function canShowLevels(el: HTMLMediaElement): el is Capturable {
  return typeof (el as Partial<Capturable>).captureStream === 'function' && typeof AudioContext === 'function';
}

/**
 * Shows on `canvas` how loud `el` is in ten octave bands as it plays. It listens to a copy of the
 * sound (`captureStream`), never routing the player's own through Web Audio, so whatever goes wrong
 * here the file plays as it would without it. Returns what stops it.
 */
export function showLevels(el: Capturable, canvas: HTMLCanvasElement): () => void {
  const silent = BAND_CENTRES.map(() => FLOOR_DB);
  let levels = silent;
  let peaks = silent;
  let context: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let bins = new Float32Array(FFT_SIZE / 2);
  let source: MediaStreamAudioSourceNode | null = null;
  let track: MediaStreamTrack | undefined;
  let frame = 0;
  let last = 0;

  /** Listens to what is playing. A copy ends with its file, so one that played to its end and plays again needs a new one. */
  const listen = (): void => {
    if (!context || !analyser) {
      context = new AudioContext();
      analyser = context.createAnalyser();
      analyser.fftSize = FFT_SIZE;
      analyser.smoothingTimeConstant = 0;
      bins = new Float32Array(analyser.frequencyBinCount);
    }
    // Playing, the page has what a context needs to run too: the user's gesture, or leave to do without.
    void context.resume().catch(() => undefined);
    if (track?.readyState === 'live') return;
    const stream = el.captureStream();
    [track] = stream.getAudioTracks();
    source?.disconnect();
    source = null;
    if (!track) return;
    source = context.createMediaStreamSource(stream);
    source.connect(analyser);
  };

  const tick = (now: number): void => {
    const seconds = Math.min(0.1, (now - last) / 1000);
    last = now;
    let heard = silent;
    if (!el.paused && source && analyser && context) {
      analyser.getFloatFrequencyData(bins);
      heard = bandLevels(bins, context.sampleRate);
    }
    levels = levels.map((db, i) => Math.max(heard[i] ?? FLOOR_DB, db - FALL * seconds, FLOOR_DB));
    peaks = peaks.map((db, i) => Math.max(levels[i] ?? FLOOR_DB, db - PEAK_FALL * seconds));
    draw(canvas, levels, peaks);
    // Paused, it draws on only until the last peak has fallen.
    frame = el.paused && peaks.every((db) => db <= FLOOR_DB) ? 0 : requestAnimationFrame(tick);
  };

  const onPlaying = (): void => {
    try {
      listen();
    } catch {
      // No display for this file, then: it plays all the same.
    }
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  // Told once as it starts too, which draws the empty display.
  const resized = new ResizeObserver(() => { draw(canvas, levels, peaks); });
  resized.observe(canvas);
  el.addEventListener('playing', onPlaying);

  return () => {
    el.removeEventListener('playing', onPlaying);
    resized.disconnect();
    cancelAnimationFrame(frame);
    source?.disconnect();
    track?.stop();
    void context?.close().catch(() => undefined);
  };
}
