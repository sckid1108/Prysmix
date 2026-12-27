import { describe, expect, it } from 'vitest';
import { BAND_CENTRES, bandLevels, FFT_SIZE, FLOOR_DB } from '../../src/frontend/media/bands';
import { nextMedia, normalizeAtEnd } from '../../src/frontend/playback';

describe('Play next', () => {
  const folder = ['a.mp3', 'cover.jpg', 'b.mkv', 'notes.txt'];
  it('goes to the next video or song, past other files, and to none after the last', () => {
    expect(nextMedia(folder, 'a.mp3')).toBe('b.mkv');
    expect(nextMedia(folder, 'b.mkv')).toBeNull();
    expect(nextMedia(folder, 'gone.mp3')).toBeNull();
  });
});

it('the stored choice is off unless it is one Prysmix stores', () => {
  expect([undefined, null, true, 'loop', 'repeat', 'next'].map(normalizeAtEnd)).toEqual(['stop', 'stop', 'stop', 'stop', 'repeat', 'next']);
});

describe('level display', () => {
  const RATE = 48_000;
  /** What an AnalyserNode gives for a sine: the Web Audio API's Blackman window, then |X|/N in dB, worked out near the sine. */
  function analyse(hz: number, amplitude: number): Float32Array {
    const bins = new Float32Array(FFT_SIZE / 2).fill(-Infinity);
    const near = Math.round((hz * FFT_SIZE) / RATE);
    for (let k = Math.max(0, near - 8); k <= near + 8; k++) {
      let re = 0;
      let im = 0;
      for (let n = 0; n < FFT_SIZE; n++) {
        const turn = (2 * Math.PI * n) / FFT_SIZE;
        const x = amplitude * Math.sin((2 * Math.PI * hz * n) / RATE) * (0.42 - 0.5 * Math.cos(turn) + 0.08 * Math.cos(2 * turn));
        re += x * Math.cos(turn * k);
        im -= x * Math.sin(turn * k);
      }
      bins[k] = 20 * Math.log10(Math.hypot(re, im) / FFT_SIZE);
    }
    return bins;
  }

  it('shows a full-scale sine as 0 dB in its own band, and one a tenth as strong as -20 dB', () => {
    for (const [band, hz] of BAND_CENTRES.entries()) {
      const levels = bandLevels(analyse(hz, 1), RATE);
      expect(levels[band], `${String(hz)} Hz`).toBeCloseTo(0, 1);
      expect(levels.indexOf(Math.max(...levels))).toBe(band);
    }
    expect(bandLevels(analyse(1000, 0.1), RATE)[5]).toBeCloseTo(-20, 1);
  });

  it('shows silence as the bottom of the display', () => {
    expect(bandLevels(new Float32Array(FFT_SIZE / 2).fill(-Infinity), RATE)).toEqual(BAND_CENTRES.map(() => FLOOR_DB));
  });
});
