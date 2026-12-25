import { describe, expect, it } from 'vitest';
import { JumpCheck, MAX_JUMP } from '../../src/frontend/media/times';

describe('JumpCheck', () => {
  it('takes times that follow on, in any order the decoder gives them', () => {
    const check = new JumpCheck();
    expect([0, 40_000, 20_000, MAX_JUMP].map((time) => check.takes(time, 0))).toEqual([true, true, true, true]);
  });

  it('leaves out one time far ahead of the rest, as in a damaged file, and goes on where it was', () => {
    const check = new JumpCheck();
    expect(check.takes(13_907_000_000, 1_000_000)).toBe(false);
    expect(check.takes(1_040_000, 1_000_000)).toBe(true);
    // Forgotten since: another one far ahead is as much in doubt as the first.
    expect(check.takes(13_907_000_000, 1_040_000)).toBe(false);
  });

  it('takes a real gap from its second time on', () => {
    const check = new JumpCheck();
    expect(check.takes(60_000_000, 1_000_000)).toBe(false);
    expect(check.takes(60_040_000, 1_000_000)).toBe(true);
  });

  it('takes no two wrong times that don\'t follow on from each other for a gap', () => {
    const check = new JumpCheck();
    expect(check.takes(60_000_000, 0)).toBe(false);
    expect(check.takes(9_000_000_000, 0)).toBe(false);
    expect(check.takes(70_000_000, 0)).toBe(false);
  });
});
