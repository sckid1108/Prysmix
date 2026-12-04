// The background worker that reads 3D CAD files with OpenCascade, so the window never waits on it.
// The page starts it when the first CAD file opens (cad3d.ts); OpenCascade's WASM is bundled by Vite.
import occtimportjs from 'occt-import-js';
import occtWasmUrl from 'occt-import-js/dist/occt-import-js.wasm?url';
import { cadRequestHandler, type CadRequest } from './cad3d-parts';

// The project's types are the page's (DOM), whose postMessage takes the same { transfer } option a worker's does.
const handle = cadRequestHandler(
  () => occtimportjs({ locateFile: () => occtWasmUrl }),
  (reply, transfer) => { self.postMessage(reply, { transfer }); },
);
self.addEventListener('message', (event: MessageEvent<CadRequest>) => { void handle(event.data); });
