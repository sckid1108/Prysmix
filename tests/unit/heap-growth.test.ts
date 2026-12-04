import { describe, expect, it } from 'vitest';
import { isSteadyHeap } from '../e2e/heap-growth';

const MB = 1024 * 1024;

describe('the memory rule: the heap may grow by 20% or 1 MB, whichever is larger', () => {
  it('passes growth of exactly the allowance, and fails a byte more', () => {
    // A 10 MB heap may grow by 20% of it, 2 MB; a 2 MB heap by the 1 MB floor.
    expect(isSteadyHeap(10 * MB, 12 * MB)).toBe(true);
    expect(isSteadyHeap(10 * MB, 12 * MB + 1)).toBe(false);
    expect(isSteadyHeap(2 * MB, 3 * MB)).toBe(true);
    expect(isSteadyHeap(2 * MB, 3 * MB + 1)).toBe(false);
  });

  it('allows a small heap the 1 MB floor, though that is far over 20% of it', () => {
    // 20% of 2.4 MB is under 0.5 MB: the table test's 20.9% growth on such a heap passes.
    const first = 2.4 * MB;
    expect(isSteadyHeap(first, first + 0.9 * MB)).toBe(true);
    expect(isSteadyHeap(first, first + 1.1 * MB)).toBe(false);
  });

  it('allows a large heap 20% of it, though that is far over 1 MB', () => {
    const first = 30 * MB;
    expect(isSteadyHeap(first, first + 5.9 * MB)).toBe(true);
    expect(isSteadyHeap(first, first + 6.1 * MB)).toBe(false);
  });

  it('passes a heap that shrank', () => {
    expect(isSteadyHeap(10 * MB, 8 * MB)).toBe(true);
  });
});
