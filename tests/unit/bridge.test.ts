import { describe, expect, it, vi } from 'vitest';
import { tiny, tjs } from '../../src/shared/bridge';

describe('bridge', () => {
  it('explains when the tinyjs globals are missing', () => {
    expect(() => tiny()).toThrow(/tiny\) is not available/);
    expect(() => tjs()).toThrow(/tjs\) is not available/);
  });

  it('returns whatever the runtime, or a test, installed on globalThis', () => {
    const fakeTiny = { log: vi.fn() };
    const fakeTjs = { readFile: vi.fn() };
    vi.stubGlobal('tiny', fakeTiny);
    vi.stubGlobal('tjs', fakeTjs);
    expect(tiny()).toBe(fakeTiny);
    expect(tjs()).toBe(fakeTjs);
  });
});
