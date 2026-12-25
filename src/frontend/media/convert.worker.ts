// The background worker that converts one film or sound (converter.ts). The page starts one for each file it
// needs it for and stops it when the file is closed, which frees all its memory (convert.ts).
import { ViewerError } from '../viewers/types';
import { Converter } from './converter';
import createDecode from './ffmpeg/decode';
import decodeUrl from './ffmpeg/decode.wasm?url';
import createDemux from './ffmpeg/demux';
import demuxUrl from './ffmpeg/demux.wasm?url';
import type { FromConverter, ToConverter } from './messages';

/** The file is read a block at a time, and the last few kept: a film's index and its sound are often far from its picture. */
const BLOCK = 1024 * 1024;
const MAX_BLOCKS = 12;

const send = (message: FromConverter, transfer: Transferable[] = []): void => { self.postMessage(message, { transfer }); };

const waiting = new Map<number, (bytes: Uint8Array | null) => void>();
let reads = 0;
const blocks = new Map<number, Promise<Uint8Array | null>>();

/** Block `index` of the file, asked of the page unless it is still here. */
function blockAt(index: number): Promise<Uint8Array | null> {
  const known = blocks.get(index);
  // The one used last is last.
  if (known) blocks.delete(index);
  const block = known ?? new Promise<Uint8Array | null>((resolve) => {
    reads += 1;
    waiting.set(reads, resolve);
    send({ kind: 'read', id: reads, position: index * BLOCK, length: BLOCK });
  });
  blocks.set(index, block);
  const [oldest] = blocks.keys();
  if (blocks.size > MAX_BLOCKS && oldest !== undefined) blocks.delete(oldest);
  return block;
}

async function read(position: number, length: number): Promise<Uint8Array | null> {
  const index = Math.floor(position / BLOCK);
  const block = await blockAt(index);
  if (!block) return null;
  const at = position - index * BLOCK;
  // A read that goes on into the next block finds it on its way.
  if (block.length === BLOCK && at > BLOCK / 2) void blockAt(index + 1);
  return block.subarray(at, at + length);
}

let converter: Converter | null = null;

async function open(name: string, size: number): Promise<void> {
  const [demux, decode] = await Promise.all([createDemux({ locateFile: () => demuxUrl, read }), createDecode({ locateFile: () => decodeUrl })]);
  converter = new Converter({ demux, decode, send });
  await converter.open(name, size);
}

self.addEventListener('message', (event: MessageEvent<ToConverter>) => {
  const message = event.data;
  if (message.kind === 'bytes') {
    waiting.get(message.id)?.(message.bytes);
    waiting.delete(message.id);
  } else if (message.kind === 'open') {
    open(message.name, message.size).catch((err: unknown) => {
      send({ kind: 'failed', reason: err instanceof ViewerError ? err.reason : 'codec', detail: err instanceof Error ? err.message : String(err) });
    });
  } else if (message.kind === 'start') {
    converter?.start(message.run, message.time, message.until);
  } else {
    converter?.more(message.until);
  }
});
