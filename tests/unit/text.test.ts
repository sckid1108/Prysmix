import { describe, expect, it } from 'vitest';
import { decodeText, MAX_TEXT_BYTES } from '../../src/shared/text';

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

/** The text's UTF-16 bytes with `bom` first. */
function utf16(text: string, bom: 'le' | 'be'): Uint8Array {
  const out = new Uint8Array(2 + text.length * 2);
  out.set(bom === 'le' ? [0xff, 0xfe] : [0xfe, 0xff]);
  const view = new DataView(out.buffer);
  for (let i = 0; i < text.length; i++) view.setUint16(2 + i * 2, text.charCodeAt(i), bom === 'le');
  return out;
}

describe('decodeText', () => {
  it('reads UTF-8 with no byte-order mark', () => {
    expect(decodeText(utf8('héllo, 世界 😀\r\nline 2'))).toBe('héllo, 世界 😀\r\nline 2');
  });

  it('reads UTF-8 with a byte-order mark, dropping the mark', () => {
    expect(decodeText(Uint8Array.of(0xef, 0xbb, 0xbf, ...utf8('héllo')))).toBe('héllo');
  });

  it('reads UTF-16 little-endian and big-endian with a byte-order mark, dropping the mark', () => {
    expect(decodeText(utf16('héllo 世界', 'le'))).toBe('héllo 世界');
    expect(decodeText(utf16('héllo 世界', 'be'))).toBe('héllo 世界');
  });

  it('reads an empty file as empty text', () => {
    expect(decodeText(new Uint8Array())).toBe('');
  });

  it('gives null for a file full of zero bytes', () => {
    expect(decodeText(new Uint8Array(64))).toBeNull();
  });

  it('gives null for bytes with a NUL among them, as a binary file has', () => {
    expect(decodeText(Uint8Array.of(...utf8('PK'), 0x03, 0x04, 0x00, 0x00))).toBeNull();
    expect(decodeText(utf16('ab\0cd', 'le'))).toBeNull();
  });

  it('gives null for UTF-16 with no byte-order mark, whose Latin letters are half zero bytes', () => {
    expect(decodeText(Uint8Array.of(0x68, 0x00, 0x69, 0x00))).toBeNull();
  });

  it('reads other text with no byte-order mark as Windows-1252', () => {
    // "café £5, €10 – “quoted”" as Windows-1252 writes it: é E9, £ A3, € 80, – 96, “ 93, ” 94.
    const bytes = Uint8Array.of(
      ...utf8('caf'), 0xe9, ...utf8(' '), 0xa3, ...utf8('5, '), 0x80, ...utf8('10 '), 0x96, ...utf8(' '), 0x93, ...utf8('quoted'), 0x94,
    );
    expect(decodeText(bytes)).toBe('café £5, €10 – “quoted”');
  });

  it('still reads valid UTF-8 as UTF-8, not as Windows-1252', () => {
    expect(decodeText(utf8('café £5'))).toBe('café £5');
  });

  it('gives null for a file with a NUL byte late in it, far past its start', () => {
    const late = new Uint8Array(100_000).fill(0x61);
    late[90_000] = 0;
    expect(decodeText(late)).toBeNull();
    late[90_000] = 0x61;
    expect(decodeText(late)).toBe('a'.repeat(100_000));
  });

  it('gives null for Windows-1252 text with a NUL among it', () => {
    expect(decodeText(Uint8Array.of(0x63, 0x61, 0x66, 0xe9, 0x00))).toBeNull();
  });

  it('gives null for UTF-16 or UTF-8 a byte-order mark promised but the bytes are not', () => {
    expect(decodeText(utf16('hi', 'le').subarray(0, 5))).toBeNull(); // cut in the middle of a unit
    expect(decodeText(Uint8Array.of(0xef, 0xbb, 0xbf, 0x63, 0xff))).toBeNull();
  });
});

describe('MAX_TEXT_BYTES', () => {
  it('is the 50 MB limit of spec/requirements/documents', () => {
    expect(MAX_TEXT_BYTES).toBe(50 * 1024 * 1024);
  });
});
