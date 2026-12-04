import { expect, type Page } from '@playwright/test';
import { allowedHeapGrowth, isSteadyHeap } from './heap-growth';

/**
 * A budget for a memory test that steps through 100 files: each one is opened, shown and waited for, and
 * the heap is read twice, which takes minutes when a full run has many browsers at once.
 */
export const MEMORY_TEST_TIMEOUT_MS = 240_000;

/**
 * How long any one file in a memory test may take to show, or to fail with its card. Playwright's default
 * 5 s is too short once a full run has many browsers at once: a test that opens 100 files meets its slowest
 * moment many times over.
 */
export const MEMORY_LOAD_TIMEOUT_MS = 30_000;

/**
 * `count` made-up paths in one folder, `C:\Memory\001-<name>` and on, taking `names` in turn, so each
 * file is a fresh one to the app and the folder lists them in that order.
 */
export function memoryPaths(names: readonly string[], count: number): string[] {
  return Array.from({ length: count }, (_, i) => `C:\\Memory\\${String(i + 1).padStart(3, '0')}-${names[i % names.length] ?? ''}`);
}

/** The fixture name behind a path from `memoryPaths`: its file name without the leading number. */
export function memoryName(path: string): string {
  return path.slice(Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')) + 1).replace(/^\d+-/, '');
}

/**
 * Returns a reader of the page's JS heap, in bytes. Each reading collects garbage twice first: one
 * collection can leave objects that only became unreachable during it, such as weak and finalised ones.
 * Only Chromium has the DevTools protocol calls this uses.
 */
export async function heapReader(page: Page): Promise<() => Promise<number>> {
  const cdp = await page.context().newCDPSession(page);
  return async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    await cdp.send('HeapProfiler.collectGarbage');
    return (await cdp.send('Runtime.getHeapUsage')).usedSize;
  };
}

/** Asserts the heap grew from `first` to `last` by at most 20% or 1 MB, whichever is larger (see heap-growth.ts). */
export function expectSteadyHeap(first: number, last: number, label: string): void {
  expect(first, `${label}: the first reading`).toBeGreaterThan(0);
  const allowed = Math.round(allowedHeapGrowth(first));
  expect(isSteadyHeap(first, last), `${label}: grew from ${String(first)} B to ${String(last)} B, by ${String(last - first)} B, allowed ${String(allowed)} B`).toBe(true);
}
