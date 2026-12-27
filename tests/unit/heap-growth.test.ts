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

  it('passes a heap that shrank', () => {
    expect(isSteadyHeap(10 * MB, 8 * MB)).toBe(true);
  });
});
