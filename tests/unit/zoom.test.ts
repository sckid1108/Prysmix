import { describe, expect, it } from 'vitest';
import {
  actualSize, fit, fitScale, MAX_SCALE, MIN_SCALE, pan, percent, resize, type View, wheelScale, withinLimits, zoomAt,
} from '../../src/frontend/viewers/zoom';

const WINDOW = { width: 1024, height: 768 };

/** The picture point (in image pixels) under window point (px, py). */
const pointUnder = (view: View, px: number, py: number) => ({ x: (px - view.x) / view.scale, y: (py - view.y) / view.scale });

describe('fit', () => {
  it('shows an image smaller than the window at actual size, centred', () => {
    expect(fit({ width: 320, height: 240 }, WINDOW)).toEqual({ x: 352, y: 264, scale: 1, fitted: true });
  });

  it('scales a wide image down to the window width, centred top to bottom', () => {
    const view = fit({ width: 4096, height: 1024 }, WINDOW);
    expect(view.scale).toBe(0.25);
    expect(view).toMatchObject({ x: 0, y: (768 - 256) / 2 });
  });

  it('scales a tall image down to the window height, centred side to side', () => {
    const view = fit({ width: 1000, height: 3072 }, WINDOW);
    expect(view.scale).toBe(0.25);
    expect(view).toMatchObject({ x: (1024 - 250) / 2, y: 0 });
  });

  it('never fits below 5%', () => {
    expect(fitScale({ width: 16_384, height: 1 }, { width: 100, height: 100 })).toBe(MIN_SCALE);
  });

  it('centres an image that still overflows the window at 5%', () => {
    // 16,000 x 400 at 5% is 800 x 20, wider than a 100 x 100 window.
    const view = fit({ width: 16_000, height: 400 }, { width: 100, height: 100 });
    expect(view).toEqual({ x: (100 - 800) / 2, y: (100 - 20) / 2, scale: MIN_SCALE, fitted: true });
  });
});

describe('zoomAt', () => {
  const image = { width: 2000, height: 1500 };

  it('keeps the point under the pointer where it was, in and out', () => {
    let view = fit(image, WINDOW);
    for (const [scale, px, py] of [[1.5, 100, 600], [4, 900, 50], [2, 512, 384]] as const) {
      const before = pointUnder(view, px, py);
      view = zoomAt(view, image, WINDOW, scale, px, py);
      expect(view.scale).toBe(scale);
      expect(pointUnder(view, px, py).x).toBeCloseTo(before.x, 9);
      expect(pointUnder(view, px, py).y).toBeCloseTo(before.y, 9);
      expect(view.fitted).toBe(false);
    }
  });

  it('stays between 5% and 3200%', () => {
    const view = fit(image, WINDOW);
    expect(zoomAt(view, image, WINDOW, 100, 0, 0).scale).toBe(MAX_SCALE);
    expect(zoomAt(view, image, WINDOW, 0.001, 0, 0).scale).toBe(MIN_SCALE);
  });

  it('centres an image zoomed out below the window size', () => {
    const view = zoomAt(fit(image, WINDOW), image, WINDOW, 0.1, 0, 0);
    expect(view).toMatchObject({ x: (1024 - 200) / 2, y: (768 - 150) / 2 });
  });
});

describe('actualSize', () => {
  it('shows 100% with the window centre on the same picture point', () => {
    const image = { width: 4000, height: 3000 };
    const before = fit(image, WINDOW);
    const view = actualSize(before, image, WINDOW);
    expect(view.scale).toBe(1);
    expect(pointUnder(view, 512, 384).x).toBeCloseTo(pointUnder(before, 512, 384).x, 9);
    expect(pointUnder(view, 512, 384).y).toBeCloseTo(pointUnder(before, 512, 384).y, 9);
  });
});

describe('pan', () => {
  const image = { width: 2000, height: 600 };
  const zoomed: View = { x: -100, y: 84, scale: 1, fitted: false };

  it('moves a picture larger than the window', () => {
    expect(pan(zoomed, image, WINDOW, -50, 0).x).toBe(-150);
  });

  it("doesn't move it on an axis where it fits", () => {
    expect(pan(zoomed, image, WINDOW, 0, 200).y).toBe(84);
  });

  it('opens no gap at either edge', () => {
    expect(pan(zoomed, image, WINDOW, 500, 0).x).toBe(0);
    expect(pan(zoomed, image, WINDOW, -5000, 0).x).toBe(1024 - 2000);
  });
});

describe('resize', () => {
  const image = { width: 4000, height: 3000 };
  const bigger = { width: 1600, height: 1000 };

  it('keeps a fitted image fitted', () => {
    expect(resize(fit(image, WINDOW), image, WINDOW, bigger)).toEqual(fit(image, bigger));
  });

  it("keeps a zoomed image's centre where it was", () => {
    const view = zoomAt(fit(image, WINDOW), image, WINDOW, 1, 300, 200);
    const after = resize(view, image, WINDOW, bigger);
    expect(after.scale).toBe(1);
    expect(pointUnder(after, 800, 500)).toEqual(pointUnder(view, 512, 384));
  });
});

describe('readout and wheel', () => {
  it('reads as a whole percentage', () => {
    expect(percent(1.5)).toBe('150%');
    expect(percent(0.05)).toBe('5%');
    expect(percent(0.3333)).toBe('33%');
  });

  it('zooms in on a wheel up, out on a wheel down, by the same factor', () => {
    const up = wheelScale(1, -100);
    const down = wheelScale(1, 100);
    expect(up).toBeGreaterThan(1);
    expect(down).toBeLessThan(1);
    expect(up * down).toBeCloseTo(1, 9);
  });

  it('counts a line as 16 pixels', () => {
    expect(wheelScale(1, 3, 1)).toBeCloseTo(wheelScale(1, 48), 9);
  });

  it('stays between 5% and 3200%', () => {
    expect(wheelScale(30, -10_000)).toBe(MAX_SCALE);
    expect(wheelScale(0.06, 10_000)).toBe(MIN_SCALE);
  });
});

describe('withinLimits', () => {
  it('allows up to 16,384 px on a side and 256 megapixels', () => {
    expect(withinLimits({ width: 16_384, height: 15_625 })).toBe(true);
    expect(withinLimits({ width: 16_385, height: 10 })).toBe(false);
    expect(withinLimits({ width: 10, height: 16_385 })).toBe(false);
    expect(withinLimits({ width: 16_384, height: 16_384 })).toBe(false);
  });
});
