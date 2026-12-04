import { afterEach, describe, expect, it, vi } from 'vitest';
import { sortNatural } from '../../src/shared/sort';

describe('sortNatural without Intl, as on txiki.js', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  /** A fresh copy of sort.ts, imported while Intl is missing. */
  async function loadWithoutIntl(): Promise<typeof import('../../src/shared/sort')> {
    vi.resetModules();
    vi.stubGlobal('Intl', undefined);
    expect(globalThis.Intl).toBeUndefined();
    return import('../../src/shared/sort');
  }

  it('imports without touching Intl', async () => {
    await expect(loadWithoutIntl()).resolves.toHaveProperty('sortNatural');
  });

  it('still sorts numbers as numbers and ignores case', async () => {
    const { sortNatural: plain } = await loadWithoutIntl();
    expect(plain(['img10.png', 'IMG2.png', 'img1.png', 'b.jpg', 'A.jpg'])).toEqual([
      'A.jpg',
      'b.jpg',
      'img1.png',
      'IMG2.png',
      'img10.png',
    ]);
    expect(plain(['C:\\Pics\\shot 20.jpg', 'C:\\Pics\\Shot 3.jpg', 'C:\\Pics\\shot 003b.jpg'])).toEqual([
      'C:\\Pics\\Shot 3.jpg',
      'C:\\Pics\\shot 003b.jpg',
      'C:\\Pics\\shot 20.jpg',
    ]);
    expect(plain(['a10b', 'a10', 'a9z'])).toEqual(['a9z', 'a10', 'a10b']);
  });
});

describe('sortNatural', () => {
  it('puts img2 before img10, as numbers, not characters', () => {
    expect(sortNatural(['img10.png', 'img2.png', 'img1.png'])).toEqual(['img1.png', 'img2.png', 'img10.png']);
  });

  it('ignores case, so B.jpg sorts with b.jpg', () => {
    expect(sortNatural(['c.jpg', 'B.jpg', 'a.jpg'])).toEqual(['a.jpg', 'B.jpg', 'c.jpg']);
    expect(sortNatural(['IMG10.png', 'img9.png'])).toEqual(['img9.png', 'IMG10.png']);
  });

  it('sorts full paths and leaves its input alone', () => {
    const input = ['C:\\Pics\\shot 20.jpg', 'C:\\Pics\\Shot 3.jpg'];
    expect(sortNatural(input)).toEqual(['C:\\Pics\\Shot 3.jpg', 'C:\\Pics\\shot 20.jpg']);
    expect(input[0]).toBe('C:\\Pics\\shot 20.jpg');
  });
});
