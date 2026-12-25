import { fileSize, readFileBytes, readFileErrorOf } from '../../shared/bridge';
import { getExtension } from '../../shared/formats';
import type { DecodedPicture, MagickReply, MagickRequest } from '../images/magick-decode';
import { type JobOutcome, WorkerJobs } from '../worker-jobs';
import type { Picture } from './picture';
import { ViewerError } from './types';

/** Decodes pictures on one background worker (WorkerJobs), kept with ImageMagick in it from the first file on. */
export class MagickDecoder {
  private readonly jobs: WorkerJobs<MagickRequest, MagickReply, DecodedPicture>;

  constructor(makeWorker: () => Worker) {
    this.jobs = new WorkerJobs(
      makeWorker,
      (reply): JobOutcome<DecodedPicture> => ('picture' in reply ? { value: reply.picture } : { error: new ViewerError(reply.reason), restart: reply.restart }),
      () => new ViewerError('damaged'),
    );
  }

  /** The picture in `bytes`, a file with the extension `ext`. Rejects with ViewerError, or with `signal`'s reason. */
  decode(bytes: Uint8Array, ext: string, signal: AbortSignal): Promise<DecodedPicture> {
    return this.jobs.run((id) => ({ id, bytes, ext }), signal);
  }
}

/** The session's decoder, with its worker bundled by Vite. */
const sessionDecoder = new MagickDecoder(() => new Worker(new URL('../images/magick.worker.ts', import.meta.url), { type: 'module' }));

/** Why the bridge couldn't read the file, as the card for it, or `damaged` for anything else. */
function readError(err: unknown): ViewerError {
  return new ViewerError(readFileErrorOf(err) ?? 'damaged');
}

/** The most bytes a file may have for ImageMagick to read it whole: checked before any of it is read. */
export const MAX_MAGICK_SOURCE_BYTES = 256 * 1024 * 1024;

/** The whole file, if it's within MAX_MAGICK_SOURCE_BYTES. Rejects with a ViewerError. */
async function readWithin(path: string): Promise<Uint8Array> {
  const size = await fileSize(path).catch((err: unknown) => { throw readError(err); });
  if (size > MAX_MAGICK_SOURCE_BYTES) throw new ViewerError('too-large');
  return readFileBytes(path).catch((err: unknown) => { throw readError(err); });
}

/**
 * The file decoded by ImageMagick, as a blob URL for the image viewer to load.
 * Its release frees the blob. An abort stops a decode under way.
 */
export async function magickPicture(
  path: string,
  signal: AbortSignal,
  read: () => Promise<Uint8Array> = () => readWithin(path),
  decoder: MagickDecoder = sessionDecoder,
): Promise<Picture> {
  const bytes = await read();
  signal.throwIfAborted();
  const picture = await decoder.decode(bytes, getExtension(path), signal);
  signal.throwIfAborted();
  const url = URL.createObjectURL(new Blob([picture.bytes], { type: picture.type }));
  return { url, release: () => { URL.revokeObjectURL(url); } };
}
