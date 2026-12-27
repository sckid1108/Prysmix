// Reads one Rich Text file, so that a large one never freezes the window: the page stops it when the file is closed (office/document.ts).
import { readRtf, type RtfDocument } from './rtf';

export type FromRtf = { document: RtfDocument } | { failed: true };

self.addEventListener('message', ({ data }: MessageEvent<Uint8Array>) => {
  try {
    const document = readRtf(data);
    self.postMessage({ document } satisfies FromRtf, { transfer: document.pictures.map(({ bytes }) => bytes.buffer) });
  } catch {
    self.postMessage({ failed: true } satisfies FromRtf);
  }
});
