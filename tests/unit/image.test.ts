import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { MAX_SVG_BYTES, unzipSvg } from '../../src/frontend/viewers/image';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>';

describe('unzipSvg', () => {
  it('gives the SVG in a .svgz, typed as one', async () => {
    const svg = await unzipSvg(new Uint8Array(gzipSync(SVG)));
    expect(svg.type).toBe('image/svg+xml');
    expect(await svg.text()).toBe(SVG);
  });

  it('takes a .svgz that was never zipped as it is', async () => {
    expect(await (await unzipSvg(new TextEncoder().encode(SVG))).text()).toBe(SVG);
  });

  it('gives a broken one the damaged card, and one that unpacks past the limit the too-large card', async () => {
    await expect(unzipSvg(new Uint8Array(gzipSync(SVG)).slice(0, 30))).rejects.toMatchObject({ reason: 'damaged' });
    await expect(unzipSvg(new Uint8Array(gzipSync(Buffer.alloc(MAX_SVG_BYTES + 1, 32))))).rejects.toMatchObject({ reason: 'too-large' });
  });
});
