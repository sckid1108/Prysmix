// The background worker that unpacks one comic with libarchive. The page starts one for each RAR,
// 7-Zip or TAR comic and stops it when it is done, which frees all its memory (comic.ts).
import { libarchiveWasm } from 'libarchive-wasm';
import libarchiveUrl from 'libarchive-wasm/dist/libarchive.wasm?url';
import { isPage } from './comic-pages';
import { type Libarchive, unpackPages } from './unpack';

self.addEventListener('message', (event: MessageEvent<Uint8Array>) => {
  void (async () => {
    const libarchive = (await libarchiveWasm({ locateFile: () => libarchiveUrl })) as Libarchive;
    unpackPages(libarchive, event.data, isPage, (message, transfer) => { self.postMessage(message, { transfer }); });
  })().catch(() => { self.postMessage({ kind: 'end', reason: 'damaged' }); });
});
