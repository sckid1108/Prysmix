/** The furthest one picture or piece of sound may be from the last before it is doubted, in microseconds. */
export const MAX_JUMP = 10_000_000;

/**
 * Tells a real gap in a stream from a wrong time in a damaged file, which may be hours ahead: filling that with
 * silence, or waiting for the rest to catch up with it, would be the end of the film. After a gap, the next time
 * follows on from the first; after a wrong one it doesn't. All times are in microseconds.
 */
export class JumpCheck {
  /** The last time that was in doubt. */
  private doubted: number | null = null;

  /** Whether to use what belongs at `time`, `end` being how far the stream has got. The first after a gap is left out. */
  takes(time: number, end: number): boolean {
    if (time - end <= MAX_JUMP) {
      this.doubted = null;
      return true;
    }
    const follows = this.doubted !== null && time >= this.doubted && time - this.doubted <= MAX_JUMP;
    this.doubted = follows ? null : time;
    return follows;
  }
}
