import { expect, type Page } from '@playwright/test';

/**
 * Records every image the page puts on the clipboard, as base64 PNG, read back
 * with `clips`. Install it before the mock: it wraps the bridge as the mock puts it on the window.
 */
export async function recordClipboard(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const clips: string[] = [];
    let bridge: { clipboard: { write: (data: { image: string }) => Promise<void> } } | undefined;
    Object.assign(window, { __clips: clips });
    // Another wrapper, such as media-helpers.ts's serveFileBytes, may be waiting for the bridge too.
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called below with `window` as `this`
    const earlier = Object.getOwnPropertyDescriptor(window, 'tiny')?.set;
    Object.defineProperty(window, 'tiny', {
      configurable: true,
      get: () => bridge,
      set: (value: NonNullable<typeof bridge>) => {
        value.clipboard.write = (data) => {
          clips.push(data.image);
          return Promise.resolve();
        };
        bridge = value;
        earlier?.call(window, value);
      },
    });
  });
}

export function clips(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __clips: string[] }).__clips);
}

/** A PNG's size, from its IHDR chunk. */
export function pngSize(base64: string): { width: number; height: number } {
  const bytes = Buffer.from(base64, 'base64');
  expect(bytes.subarray(0, 8).toString('hex'), 'PNG signature').toBe('89504e470d0a1a0a');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}
