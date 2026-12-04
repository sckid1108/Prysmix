import { Dwg_Error, LibreDwg, type DwgDatabase, type LibreDwgEx } from '@mlightcad/libredwg-web';
import type * as THREE from 'three';
import { getExtension } from '../../shared/formats';
import { ViewerError } from '../viewers/types';
import { databaseToGroup } from './entities';

/**
 * LibreDWG's DWG_ERR_CRITICAL (include/dwg.h): from CLASSESNOTFOUND up, the file couldn't
 * be read. Lower bits are warnings about a drawing that still loaded.
 */
const CRITICAL_ERROR: number = Dwg_Error.CLASSESNOTFOUND;

let libredwg: Promise<LibreDwgEx> | null = null;

/** LibreDWG's WASM engine, started the first time a drawing opens and kept for later ones. */
function engine(): Promise<LibreDwgEx> {
  libredwg ??= LibreDwg.create().catch((err: unknown) => {
    libredwg = null;
    throw err;
  });
  return libredwg;
}

/** What `dwg_read_file` and `dxf_read_file` return: LibreDWG's error bits and a `Dwg_Data` pointer. */
interface ReadResult {
  error: number;
  data: number;
}

/**
 * Reads the file into LibreDWG's heap. LibreDwg.dwg_read_data does the same but drops the
 * error bits, and LibreDWG hands back a pointer even for a file it couldn't read.
 */
function read(dwg: LibreDwgEx, bytes: Uint8Array, dxf: boolean): ReadResult {
  const name = dxf ? 'prysmix-open.dxf' : 'prysmix-open.dwg';
  dwg.FS.writeFile(name, bytes);
  try {
    return (dxf ? dwg.dxf_read_file(name) : dwg.dwg_read_file(name)) as ReadResult;
  } finally {
    dwg.FS.unlink(name);
  }
}

/**
 * Parses a .dwg or .dxf file with LibreDWG, frees its copy in the WASM heap straight away,
 * and returns a Three.js group with one child group per layer, ready for camera.ts and
 * controls.ts. A file LibreDWG can't read rejects with ViewerError('damaged').
 */
export async function load2DCADFromBuffer(buffer: ArrayBuffer | Uint8Array, filePath = ''): Promise<THREE.Group> {
  const dwg = await engine();
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);

  let result: ReadResult;
  try {
    result = read(dwg, bytes, getExtension(filePath) === 'dxf');
  } catch {
    throw new ViewerError('damaged');
  }

  let db: DwgDatabase;
  try {
    if (!result.data || result.error >= CRITICAL_ERROR) throw new ViewerError('damaged');
    db = dwg.convert(result.data);
  } catch (err) {
    throw err instanceof ViewerError ? err : new ViewerError('damaged');
  } finally {
    // The converted database doesn't need LibreDWG's copy, read or not, so free it before building geometry.
    if (result.data) dwg.dwg_free(result.data);
  }
  try {
    // databaseToGroup skips entities it can't draw; this is for a database whose tables are garbled.
    // Nothing it made has reached the GPU yet, so there's nothing to free if it throws.
    return databaseToGroup(db);
  } catch {
    throw new ViewerError('damaged');
  }
}
