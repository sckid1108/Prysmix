/** The ten octave bands an audio file's level display shows, by their centres in Hz. */
export const BAND_CENTRES: readonly number[] = Array.from({ length: 10 }, (_, i) => 31.25 * 2 ** i);
/** Samples in each reading. At 48 kHz its bins are 5.9 Hz apart, so the lowest band, 22 to 44 Hz, has four. */
export const FFT_SIZE = 8192;
/** The bottom of the display, in dB below full scale. */
export const FLOOR_DB = -60;

/** The mean square of the Blackman window an AnalyserNode applies (Web Audio API, "Blackman window", alpha 0.16). */
const WINDOW_POWER = 0.42 ** 2 + 0.5 ** 2 / 2 + 0.08 ** 2 / 2;

/**
 * Each band's level, in dB relative to a full-scale sine and no lower than `FLOOR_DB`, from an
 * AnalyserNode's `getFloatFrequencyData` with no smoothing. A band's power is the sum of its bins':
 * each holds |X|^2 of one half of the spectrum, scaled by the window's power, and a full-scale
 * sine's mean square is 1/2, hence the 4.
 */
export function bandLevels(bins: Float32Array, sampleRate: number): number[] {
  const perHz = (bins.length * 2) / sampleRate;
  return BAND_CENTRES.map((centre) => {
    const end = Math.min(bins.length, Math.ceil(centre * Math.SQRT2 * perHz));
    let power = 0;
    for (let i = Math.ceil(centre * Math.SQRT1_2 * perHz); i < end; i++) power += 10 ** ((bins[i] ?? -Infinity) / 10);
    return Math.max(FLOOR_DB, 10 * Math.log10((4 * power) / WINDOW_POWER));
  });
}
