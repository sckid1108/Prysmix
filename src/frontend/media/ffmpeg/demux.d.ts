/** scripts/ffmpeg/demux.c, as Emscripten gives it. Times are in microseconds, NaN where the file gives none. */
export interface Demux {
  readonly HEAPU8: Uint8Array;
  UTF8ToString(pointer: number): string;
  /** For the calls that read the file, which wait for `read`: demux_open, demux_next and demux_seek. */
  ccall(name: string, returns: 'number', argTypes: string[], args: (number | string)[], options: { async: true }): Promise<number>;
  _demux_duration(): number;
  _demux_start(): number;
  _demux_stream(kind: number): number;
  _demux_extradata(kind: number): number;
  _demux_extradata_size(kind: number): number;
  _packet_data(): number;
  _packet_size(): number;
  _packet_flags(): number;
  _packet_pts(): number;
  _packet_dts(): number;
  _packet_duration(): number;
}
export default function createDemux(options: {
  locateFile?: () => string;
  wasmBinary?: Uint8Array;
  /** Up to `length` of the file's bytes from `position`, none at its end; null if they can't be read. */
  read(position: number, length: number): Promise<Uint8Array | null>;
}): Promise<Demux>;
