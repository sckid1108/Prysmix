import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { decodeBase64, encodeBase64 } from '../../src/shared/bytes';

/** Every byte value, then lengths that end on each padding case. */
const samples: Uint8Array[] = [
  Uint8Array.from({ length: 256 }, (_, i) => i),
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((n) => randomBytes(n)),
  randomBytes(100_003),
];

describe('encodeBase64', () => {
  it.each(samples.map((bytes) => [bytes.length, bytes] as const))('writes standard base64 for %i bytes', (_, bytes) => {
    expect(encodeBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
  });

  it('writes the same text without TextDecoder, as an engine without one would', () => {
    const bytes = randomBytes(70_001); // more than one String.fromCharCode chunk
    vi.stubGlobal('TextDecoder', undefined);
    expect(encodeBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
  });

  it('pads the final group', () => {
    expect([encodeBase64(Uint8Array.of(0xff)), encodeBase64(Uint8Array.of(0xff, 0xfe))]).toEqual(['/w==', '//4=']);
  });
});

describe.each([
  ['the portable decoder', false],
  ['the default decoder', true],
])('decodeBase64 with %s', (_, useNative) => {
  it.each(samples.map((bytes) => [bytes.length, bytes] as const))('gives back %i bytes unchanged', (_n, bytes) => {
    expect(decodeBase64(Buffer.from(bytes).toString('base64'), useNative)).toEqual(new Uint8Array(bytes));
  });

  it('rejects text that is not base64', () => {
    expect(() => decodeBase64('ab*d', useNative)).toThrow(SyntaxError);
    expect(() => decodeBase64('abcde', useNative)).toThrow(SyntaxError);
  });
});

describe('decodeBase64 (portable)', () => {
  it('rejects characters beyond ASCII', () => {
    expect(() => decodeBase64('abéd', false)).toThrow(/character 2/);
  });
});
