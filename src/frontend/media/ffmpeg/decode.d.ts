/** scripts/ffmpeg/decode.c, as Emscripten gives it. `kind` is 0 for the picture and 1 for the sound. */
export interface Decode {
  readonly HEAPU8: Uint8Array;
  readonly HEAPF32: Float32Array;
  _malloc(size: number): number;
  _free(pointer: number): void;
  _decode_open(
    kind: number, codec: number, tag: number, format: number, profile: number, level: number, bitRate: number, blockAlign: number, codedBits: number,
    rawBits: number, width: number, height: number, sampleRate: number, channels: number, extradata: number, extradataSize: number,
  ): number;
  _decode_room(size: number): number;
  _decode_send(kind: number, pts: number, dts: number, duration: number, flags: number, end: number): number;
  _decode_next(kind: number): number;
  _decode_flush(): void;
  _frame_time(): number;
  _frame_duration(): number;
  _frame_picture(): number;
  _picture_width(): number;
  _picture_height(): number;
  _picture_matrix(): number;
  _picture_aspect(): number;
  _frame_sound(): number;
  _sound_data(): number;
}
export default function createDecode(options: { locateFile?: () => string; wasmBinary?: Uint8Array }): Promise<Decode>;
