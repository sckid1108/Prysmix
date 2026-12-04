// The memory rule (spec/testing, Memory) on its own, with nothing from Playwright, so a unit test can check it.

/** The JS heap may grow by this share between the two readings of a memory test... */
export const HEAP_GROWTH_RATIO = 0.2;
/** ...or by this many bytes, whichever is larger. A leaked document, table or model is far bigger. */
export const HEAP_GROWTH_FLOOR_BYTES = 1024 * 1024;

/** How many bytes the heap may grow by from a first reading of `first` bytes: 20% of it, or 1 MB, whichever is larger. */
export function allowedHeapGrowth(first: number): number {
  return Math.max(first * HEAP_GROWTH_RATIO, HEAP_GROWTH_FLOOR_BYTES);
}

/** Whether the heap growing from `first` to `last` bytes keeps to the memory rule. */
export function isSteadyHeap(first: number, last: number): boolean {
  return last - first <= allowedHeapGrowth(first);
}
