// occt-import-js ships no type declarations. These cover the parts Prysmix uses.
declare module 'occt-import-js' {
  /** An RGB colour, each channel 0 to 1, in linear RGB. */
  export type OcctColor = [number, number, number];

  /** One face of the source B-rep: its triangles, first to last inclusive, and its colour if the file gives one. */
  export interface OcctBrepFace {
    first: number;
    last: number;
    color: OcctColor | null;
  }

  export interface OcctMesh {
    name?: string;
    color?: OcctColor;
    brep_faces?: OcctBrepFace[];
    attributes: {
      position: { array: number[] };
      normal?: { array: number[] };
    };
    index?: { array: number[] };
  }

  export interface OcctResult {
    success: boolean;
    /** Absent when the file can't be read. */
    meshes?: OcctMesh[];
  }

  export interface OcctImport {
    ReadStepFile(content: Uint8Array, params: object | null): OcctResult;
    ReadIgesFile(content: Uint8Array, params: object | null): OcctResult;
    ReadBrepFile(content: Uint8Array, params: object | null): OcctResult;
  }

  export default function occtimportjs(options?: { locateFile?: (path: string) => string }): Promise<OcctImport>;
}
