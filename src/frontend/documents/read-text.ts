import { fileSize, readFileBytes, readFileErrorOf } from '../../shared/bridge';
import { decodeText, MAX_TEXT_BYTES } from '../../shared/text';
import { ViewerError } from '../viewers/types';

/** The file's text. Throws ViewerError('damaged') where the bytes aren't text (src/shared/text.ts). */
export function readText(bytes: Uint8Array): string {
  const text = decodeText(bytes);
  if (text === null) throw new ViewerError('damaged');
  return text;
}

/**
 * Reads a text file for a viewer. The size is checked first, so a file over the limit is never
 * read across the bridge. Rejects with the ViewerError that says why it can't be shown, and
 * stops if `signal` aborts (the file was overtaken) between steps.
 */
export async function readTextFile(path: string, signal: AbortSignal): Promise<string> {
  const asViewerError = (err: unknown): ViewerError => new ViewerError(readFileErrorOf(err) ?? 'damaged');
  const size = await fileSize(path).catch((err: unknown) => { throw asViewerError(err); });
  signal.throwIfAborted();
  if (size > MAX_TEXT_BYTES) throw new ViewerError('too-large');
  const bytes = await readFileBytes(path).catch((err: unknown) => { throw asViewerError(err); });
  signal.throwIfAborted();
  return readText(bytes);
}
