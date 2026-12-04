/**
 * Reading a file's bytes as text, for the text, Markdown, HTML and table viewers
 * and the `.ts` check (spec/requirements/documents, "Text and code").
 */

/** Text, Markdown, HTML and table files over this many bytes get the "too large" card. */
export const MAX_TEXT_BYTES = 50 * 1024 * 1024;

/** The encodings Prysmix reads, with the byte-order mark that announces each one. */
const BOMS: readonly { mark: readonly number[]; encoding: string }[] = [
  { mark: [0xef, 0xbb, 0xbf], encoding: 'utf-8' },
  { mark: [0xff, 0xfe], encoding: 'utf-16le' },
  { mark: [0xfe, 0xff], encoding: 'utf-16be' },
];

/**
 * The file's text, or null if it isn't text. UTF-8 (with or without a byte-order
 * mark) and UTF-16 with one are read; the mark itself is dropped. Other text with
 * no mark is read as Windows-1252, as many Windows .txt and .log files are (é, £, €).
 * Not text: anything with a NUL character in it, which is what a binary file is full
 * of (so UTF-16 with no mark, whose Latin letters are half NULs, is not), and bytes
 * that a byte-order mark promised were UTF-8 or UTF-16 but aren't.
 */
export function decodeText(bytes: Uint8Array): string | null {
  const bom = BOMS.find(({ mark }) => mark.every((byte, i) => bytes[i] === byte));
  let text: string;
  try {
    text = new TextDecoder(bom?.encoding ?? 'utf-8', { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    if (bom) return null;
    // Not UTF-8 and no mark to say otherwise: Windows-1252 maps every byte, so this never fails.
    text = new TextDecoder('windows-1252').decode(bytes);
  }
  return text.includes('\0') ? null : text;
}
