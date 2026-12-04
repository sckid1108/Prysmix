import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readText, readTextFile } from '../../src/frontend/documents/read-text';
import { ViewerError } from '../../src/frontend/viewers/types';
import { fileSize, readFileBytes } from '../../src/shared/bridge';
import { MAX_TEXT_BYTES } from '../../src/shared/text';

vi.mock('../../src/shared/bridge', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/shared/bridge')>()),
  fileSize: vi.fn(),
  readFileBytes: vi.fn(),
}));

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

/** What a ViewerError's reason is, or what else was thrown. */
const reasonOf = (fn: () => unknown): unknown => {
  try {
    fn();
  } catch (err) {
    return err instanceof ViewerError ? err.reason : err;
  }
  return undefined;
};

describe('readText', () => {
  it('reads UTF-8, and Windows-1252 text, as text', () => {
    expect(readText(bytes('naïve ✓'))).toBe('naïve ✓');
    expect(readText(Uint8Array.of(0x63, 0x61, 0x66, 0xe9, 0x20, 0xa3, 0x35))).toBe('café £5');
  });

  it('throws the damaged card for bytes with a zero in them', () => {
    expect(reasonOf(() => readText(Uint8Array.of(0x50, 0x4b, 0x00, 0x04)))).toBe('damaged');
    expect(reasonOf(() => readText(Uint8Array.of(0x61, 0x00, 0x62, 0x00)))).toBe('damaged');
  });
});

describe('readTextFile', () => {
  const signal = new AbortController().signal;
  beforeEach(() => {
    vi.mocked(fileSize).mockResolvedValue(5);
    vi.mocked(readFileBytes).mockResolvedValue(bytes('hello'));
  });

  it('gives the file\'s text', async () => {
    await expect(readTextFile('C:\\a.txt', signal)).resolves.toBe('hello');
  });

  it('gives the too-large card for a file over 50 MB without reading it', async () => {
    vi.mocked(fileSize).mockResolvedValue(MAX_TEXT_BYTES + 1);
    await expect(readTextFile('C:\\big.txt', signal)).rejects.toMatchObject({ reason: 'too-large' });
    expect(readFileBytes).not.toHaveBeenCalled();
  });

  it('reads a file of exactly 50 MB', async () => {
    vi.mocked(fileSize).mockResolvedValue(MAX_TEXT_BYTES);
    await expect(readTextFile('C:\\edge.txt', signal)).resolves.toBe('hello');
  });

  it('gives the card the backend\'s reason names: not found, no permission', async () => {
    vi.mocked(fileSize).mockRejectedValue('not-found');
    await expect(readTextFile('C:\\gone.txt', signal)).rejects.toMatchObject({ reason: 'not-found' });
    vi.mocked(fileSize).mockResolvedValue(5);
    vi.mocked(readFileBytes).mockRejectedValue(new Error('no-permission'));
    await expect(readTextFile('C:\\locked.txt', signal)).rejects.toMatchObject({ reason: 'no-permission' });
  });

  it('gives the damaged card for any other failure, and for binary content', async () => {
    vi.mocked(readFileBytes).mockRejectedValue(new Error('EIO'));
    await expect(readTextFile('C:\\bad.txt', signal)).rejects.toMatchObject({ reason: 'damaged' });
    vi.mocked(readFileBytes).mockResolvedValue(Uint8Array.of(1, 0, 2));
    await expect(readTextFile('C:\\bin.txt', signal)).rejects.toMatchObject({ reason: 'damaged' });
  });

  it('stops without reading once the file is overtaken', async () => {
    const controller = new AbortController();
    vi.mocked(fileSize).mockImplementation(() => { controller.abort(); return Promise.resolve(5); });
    await expect(readTextFile('C:\\a.txt', controller.signal)).rejects.toThrow();
    expect(readFileBytes).not.toHaveBeenCalled();
  });
});
